import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { BackupPayloadV1 } from '../domain/types';
import { createRepository, isSupabaseConfigured, normalizeSupabaseUrl } from './repository';
import { LocalDemoRepository } from './localDemoRepository';
import { SupabaseFamilyRepository, type SupabaseLikeClient } from './supabaseRepository';

describe('repository factory & env detection', () => {
  it('detects Supabase configuration strictly and never falls back to demo when configured (Review Focus #5)', () => {
    expect(isSupabaseConfigured({ VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' })).toBe(false);
    expect(
      isSupabaseConfigured({
        VITE_SUPABASE_URL: 'https://demo.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'anon-key-123',
      }),
    ).toBe(true);

    const demoRepo = createRepository({ VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' });
    expect(demoRepo.mode).toBe('demo');

    const supaRepo = createRepository({
      VITE_SUPABASE_URL: 'https://demo.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'anon-key-123',
    });
    expect(supaRepo.mode).toBe('supabase');
  });

  it('normalizes Supabase URLs pasted with /rest/v1/ or trailing slashes back to origin', () => {
    expect(normalizeSupabaseUrl('https://demo.supabase.co/rest/v1/')).toBe('https://demo.supabase.co');
    expect(normalizeSupabaseUrl(' https://demo.supabase.co/auth/v1 ')).toBe('https://demo.supabase.co');
    expect(normalizeSupabaseUrl('http://127.0.0.1:54321/rest/v1')).toBe('http://127.0.0.1:54321');
    expect(normalizeSupabaseUrl('https://demo.supabase.co/')).toBe('https://demo.supabase.co');
  });
});

describe('LocalDemoRepository', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('loads 4-generation Russian sample family including great-grandmother without photo alongside relatives with photos', async () => {
    const repo = new LocalDemoRepository();
    const tree = await repo.fetchTree();

    expect(tree.people.length).toBeGreaterThanOrEqual(8);
    const greatGrandma = tree.people.find((p) => p.firstName === 'Прасковья');
    expect(greatGrandma).toBeDefined();
    expect(greatGrandma!.photoPath).toBeNull();

    const withPhotos = tree.people.filter((p) => p.photoPath !== null);
    expect(withPhotos.length).toBeGreaterThanOrEqual(3);
  });

  it('persists CRUD operations and enforces cycle rejection on addRelationship (Review Focus #2)', async () => {
    const repo = new LocalDemoRepository();
    const p1 = await repo.createPerson({
      firstName: 'Тест1',
      lastName: 'Иванов',
      maidenName: null,
      patronymic: null,
      gender: 'male',
      birthDate: '1950',
      deathDate: null,
      isLiving: true,
      birthPlace: null,
      bio: null,
      photoPath: null,
    });
    const p2 = await repo.createPerson({
      firstName: 'Тест2',
      lastName: 'Иванов',
      maidenName: null,
      patronymic: null,
      gender: 'male',
      birthDate: '1975',
      deathDate: null,
      isLiving: true,
      birthPlace: null,
      bio: null,
      photoPath: null,
    });

    await repo.addRelationship('parent_child', p1.id, p2.id);
    await expect(repo.addRelationship('parent_child', p2.id, p1.id)).rejects.toThrow('цикл');

    const freshRepo = new LocalDemoRepository();
    const reloaded = await freshRepo.fetchTree();
    expect(reloaded.people.some((p) => p.id === p1.id)).toBe(true);
  });

  it('rejects cyclic backups atomically without mutating existing tree (Review Focus #2)', async () => {
    const repo = new LocalDemoRepository();
    const before = await repo.fetchTree();

    const badBackup: BackupPayloadV1 = {
      version: 1,
      exportedAt: '2026-12-21T00:00:00Z',
      settings: { familyTitle: 'Сломанная копия', rootPersonId: null },
      people: [before.people[0], before.people[1]],
      relationships: [
        {
          id: 'c1',
          type: 'parent_child',
          personAId: before.people[0].id,
          personBId: before.people[1].id,
          meta: null,
          createdAt: '2026-12-21T00:00:00Z',
        },
        {
          id: 'c2',
          type: 'parent_child',
          personAId: before.people[1].id,
          personBId: before.people[0].id,
          meta: null,
          createdAt: '2026-12-21T00:00:00Z',
        },
      ],
    };

    await expect(repo.restoreBackup(badBackup)).rejects.toThrow('цикл');
    const after = await repo.fetchTree();
    expect(after.people.length).toBe(before.people.length);
  });
});

describe('SupabaseFamilyRepository', () => {
  function createMockClient() {
    const signInWithPassword = vi.fn();
    const getSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const createSignedUrl = vi.fn();
    const rpc = vi.fn();

    const client: SupabaseLikeClient = {
      auth: {
        getSession,
        signInWithPassword,
        signOut,
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      },
      from: vi.fn(),
      storage: {
        from: vi.fn(() => ({
          upload: vi.fn().mockResolvedValue({ error: null }),
          remove: vi.fn().mockResolvedValue({ error: null }),
          createSignedUrl,
        })),
      },
      rpc,
      channel: vi.fn(() => ({
        on: vi.fn().mockReturnThis(),
        subscribe: vi.fn().mockReturnThis(),
      })),
      removeChannel: vi.fn(),
    };

    return { client, signInWithPassword, createSignedUrl, rpc };
  }

  it('distinguishes invalid family code from network/rate-limit auth errors (Review #9)', async () => {
    const { client, signInWithPassword } = createMockClient();
    signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'Failed to fetch' },
    });

    const repo = new SupabaseFamilyRepository(client, 'family@ourtree.local');
    const netRes = await repo.signInWithCode('our-secret-code');
    expect(netRes.ok).toBe(false);
    if (!netRes.ok) {
      expect(netRes.error).not.toBe('Неверный семейный код');
      expect(netRes.error).toMatch(/подключиться|связ/i);
    }
  });

  it('caches negative signed URL lookups so missing portraits do not spam Storage (Review #5)', async () => {
    const { client, createSignedUrl } = createMockClient();
    createSignedUrl.mockResolvedValue({
      data: null,
      error: { message: 'Object not found' },
    });

    const repo = new SupabaseFamilyRepository(client, 'family@ourtree.local');
    expect(await repo.resolvePortraitUrl('missing.webp')).toBeNull();
    expect(await repo.resolvePortraitUrl('missing.webp')).toBeNull();
    expect(createSignedUrl).toHaveBeenCalledTimes(1);
  });

  it('signs in with hidden family email and returns Russian error for invalid family code', async () => {
    const { client, signInWithPassword } = createMockClient();
    signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'Invalid login credentials' },
    });

    const repo = new SupabaseFamilyRepository(client, 'family@ourtree.local');
    const failRes = await repo.signInWithCode('wrong');
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'family@ourtree.local',
      password: 'wrong',
    });
    expect(failRes).toEqual({ ok: false, error: 'Неверный семейный код' });

    signInWithPassword.mockResolvedValueOnce({
      data: { session: { access_token: 'tok' } },
      error: null,
    });
    const okRes = await repo.signInWithCode('our-secret-code');
    expect(okRes).toEqual({ ok: true });
  });

  it('returns null instead of throwing when portrait file is missing from Storage (Review Focus #1)', async () => {
    const { client, createSignedUrl } = createMockClient();
    createSignedUrl.mockResolvedValueOnce({
      data: null,
      error: { message: 'Object not found' },
    });

    const repo = new SupabaseFamilyRepository(client, 'family@ourtree.local');
    const url = await repo.resolvePortraitUrl('deleted-photo.webp');
    expect(url).toBeNull();
  });

  it('validates backup payload and calls transactional restore_family_tree RPC', async () => {
    const { client, rpc } = createMockClient();
    rpc.mockResolvedValueOnce({ error: null });

    const repo = new SupabaseFamilyRepository(client, 'family@ourtree.local');
    // Stub fetchTree after restore
    vi.spyOn(repo, 'fetchTree').mockResolvedValueOnce({
      settings: { id: 1, familyTitle: 'Семья', rootPersonId: null, updatedAt: '2026-12-21T00:00:00Z' },
      people: [],
      relationships: [],
    });

    const payload: BackupPayloadV1 = {
      version: 1,
      exportedAt: '2026-12-21T00:00:00Z',
      settings: { familyTitle: 'Семья', rootPersonId: null },
      people: [],
      relationships: [],
    };

    await repo.restoreBackup(payload);
    expect(rpc).toHaveBeenCalledWith('restore_family_tree', { payload });
  });
});
