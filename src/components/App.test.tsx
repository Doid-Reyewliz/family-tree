import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { App } from '../App';
import { LocalDemoRepository } from '../services/localDemoRepository';
import type { FamilyRepository } from '../services/repository';
import { SAMPLE_FAMILY_DATA } from '../domain/sampleFamily';

function createMockSupabaseRepo(initialSignedIn = false): FamilyRepository {
  let signedIn = initialSignedIn;
  const data = JSON.parse(JSON.stringify(SAMPLE_FAMILY_DATA));
  return {
    mode: 'supabase',
    getSession: vi.fn(async () => signedIn),
    signInWithCode: vi.fn(async (code: string) => {
      if (code === 'family-2026') {
        signedIn = true;
        return { ok: true as const };
      }
      return { ok: false as const, error: 'Неверный семейный код' };
    }),
    signOut: vi.fn(async () => {
      signedIn = false;
    }),
    fetchTree: vi.fn(async () => data),
    updateSettings: vi.fn(async (patch) => {
      data.settings = { ...data.settings, ...patch };
      return data.settings;
    }),
    createPerson: vi.fn(async (input) => {
      const created = {
        ...input,
        id: 'new-person-1',
        createdAt: '2026-12-21T00:00:00Z',
        updatedAt: '2026-12-21T00:00:00Z',
      };
      data.people.push(created);
      return created;
    }),
    updatePerson: vi.fn(async (id, patch) => {
      const idx = data.people.findIndex((p: { id: string }) => p.id === id);
      data.people[idx] = { ...data.people[idx], ...patch };
      return data.people[idx];
    }),
    deletePerson: vi.fn(async (id) => {
      data.people = data.people.filter((p: { id: string }) => p.id !== id);
    }),
    addRelationship: vi.fn(async (type, personAId, personBId, meta = null) => {
      const rel = {
        id: 'new-rel-1',
        type,
        personAId,
        personBId,
        meta,
        createdAt: '2026-12-21T00:00:00Z',
      };
      data.relationships.push(rel);
      return rel;
    }),
    deleteRelationship: vi.fn(async () => {}),
    uploadPortrait: vi.fn(async () => 'new-person-1/photo.webp'),
    deletePortrait: vi.fn(async () => {}),
    resolvePortraitUrl: vi.fn(async (path: string) => path),
    restoreBackup: vi.fn(async (payload) => ({
      settings: { id: 1 as const, ...payload.settings, updatedAt: '2026-12-21T00:00:00Z' },
      people: payload.people,
      relationships: payload.relationships,
    })),
    subscribe: vi.fn(({ onStatus }) => {
      onStatus('connected');
      return () => {};
    }),
  };
}

describe('App — Family Tree UI & Integration Flows', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('locks behind closed passcode gate in Supabase mode with zero demo data leaked (Review Focus #5)', async () => {
    const user = userEvent.setup();
    const repo = createMockSupabaseRepo(false);
    render(<App repository={repo} />);

    // Passcode screen appears; no family names or demo badge exposed
    const input = await screen.findByLabelText(/семейный код/i);
    expect(screen.queryByText(/Прасковья/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Демо-режим/i)).not.toBeInTheDocument();

    // Wrong code shows Russian error
    await user.type(input, 'wrong-code');
    await user.click(screen.getByRole('button', { name: /войти/i }));
    expect(await screen.findByText(/Неверный семейный код/i)).toBeInTheDocument();

    // Valid code unlocks tree
    await user.clear(input);
    await user.type(input, 'family-2026');
    await user.click(screen.getByRole('button', { name: /войти/i }));
    expect(await screen.findByText(/Прасковья/i)).toBeInTheDocument();
  });

  it('renders archival monogram for photo-less great-grandmother and falls back to monogram when an image fails to load (Review Focus #1)', async () => {
    const repo = new LocalDemoRepository();
    render(<App repository={repo} />);

    // Great-grandmother Прасковья has no photo -> renders archival monogram medallion ПМ without img
    const praskovyaCard = await screen.findByTestId('person-card-demo-praskovya');
    expect(praskovyaCard.querySelector('img')).toBeNull();
    expect(praskovyaCard).toHaveTextContent('ПМ');

    // Nikolay has a portrait img -> triggering error falls back smoothly to monogram НМ
    const nikolayCard = await screen.findByTestId('person-card-demo-nikolay');
    await waitFor(() => {
      expect(nikolayCard.querySelector('img')).not.toBeNull();
    });
    const img = nikolayCard.querySelector('img')!;
    fireEvent.error(img);
    await waitFor(() => {
      expect(nikolayCard.querySelector('img')).toBeNull();
      expect(nikolayCard).toHaveTextContent('НМ');
    });
  });

  it('toggles between "С фото" and "Без фото" compact view and supports missing-photo filter', async () => {
    const user = userEvent.setup();
    const repo = new LocalDemoRepository();
    render(<App repository={repo} />);

    await screen.findByTestId('person-card-demo-nikolay');

    // Switch to compact no-photo mode
    await user.click(screen.getByRole('button', { name: /^Без фото$/i }));
    expect(screen.getByTestId('person-card-demo-nikolay').querySelector('img')).toBeNull();

    // Filter to relatives missing photos highlights them & dims those with photos
    await user.click(screen.getByRole('button', { name: /Нет фото/i }));
    expect(screen.getByTestId('person-card-demo-praskovya')).toHaveAttribute(
      'data-missing-photo-highlight',
      'true',
    );
    expect(screen.getByTestId('person-card-demo-nikolay')).toHaveAttribute(
      'data-dimmed',
      'true',
    );
  });

  it('supports quick-adding a child directly from PersonDrawer and shows Russian error for invalid photo file (Review Focus #4)', async () => {
    const user = userEvent.setup();
    const repo = new LocalDemoRepository();
    render(<App repository={repo} />);

    await user.click(await screen.findByTestId('person-card-demo-artem'));
    expect(await screen.findByRole('dialog', { name: /карточка родственника/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /\+ Ребёнок/i }));
    const firstNameInput = await screen.findByLabelText(/^Имя/i);
    await user.type(firstNameInput, 'Михаил');

    // Upload invalid PDF file -> shows clear Russian error without crashing form
    const fileInput = screen.getByLabelText(/загрузить фото/i) as HTMLInputElement;
    const pdf = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdf] } });
    expect(await screen.findByText(/Выберите файл изображения/i)).toBeInTheDocument();

    // Form still saves cleanly without a photo, renders on canvas and focuses in drawer
    await user.click(screen.getByRole('button', { name: /Сохранить/i }));
    expect(await screen.findByText('Михаил Морозов')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Морозов Михаил' })).toBeInTheDocument();
  });

  it('requires explicit confirmation before replacing the tree from a JSON backup', async () => {
    const user = userEvent.setup();
    const repo = createMockSupabaseRepo(true);
    render(<App repository={repo} />);

    await screen.findByText(/Прасковья/i);
    await user.click(screen.getByRole('button', { name: /Копия/i }));

    const importInput = (await screen.findByLabelText(/выбрать json-файл/i)) as HTMLInputElement;
    const backupJson = JSON.stringify({
      version: 1,
      exportedAt: '2026-12-21T00:00:00Z',
      settings: { familyTitle: 'Новая семья', rootPersonId: null },
      people: [SAMPLE_FAMILY_DATA.people[0]],
      relationships: [],
    });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    // Ensure File.prototype.text works cleanly in jsdom
    Object.defineProperty(file, 'text', { value: async () => backupJson });
    fireEvent.change(importInput, { target: { files: [file] } });

    // Confirm button appears; restoreBackup not called yet
    const confirmBtn = await screen.findByRole('button', { name: /Заменить древо/i });
    expect(repo.restoreBackup).not.toHaveBeenCalled();

    await user.click(confirmBtn);
    await waitFor(() => {
      expect(repo.restoreBackup).toHaveBeenCalledTimes(1);
    });
  });

  it('does not delete portrait from Storage if DB updatePerson fails (Review #2)', async () => {
    const user = userEvent.setup();
    const repo = createMockSupabaseRepo(true);
    vi.mocked(repo.updatePerson).mockRejectedValueOnce(new Error('DB offline'));

    render(<App repository={repo} />);
    await user.click(await screen.findByTestId('person-card-demo-nikolay'));
    await user.click(screen.getByRole('button', { name: /Редактировать/i }));
    await user.click(screen.getByRole('button', { name: /Удалить фото/i }));
    await user.click(screen.getByRole('button', { name: /Сохранить/i }));

    expect(await screen.findByText(/DB offline/i)).toBeInTheDocument();
    expect(repo.deletePortrait).not.toHaveBeenCalled();
  });

  it('does not duplicate a person when retrying after a failed quick-add link step (Review #3)', async () => {
    const user = userEvent.setup();
    const repo = createMockSupabaseRepo(true);
    vi.mocked(repo.addRelationship).mockRejectedValueOnce(new Error('Временный сбой связи'));

    render(<App repository={repo} />);
    await user.click(await screen.findByTestId('person-card-demo-artem'));
    await user.click(screen.getByRole('button', { name: /\+ Ребёнок/i }));
    await user.type(await screen.findByLabelText(/^Имя/i), 'Степан');
    await user.click(screen.getByRole('button', { name: /Сохранить/i }));

    expect(await screen.findByText(/Временный сбой связи/i)).toBeInTheDocument();
    expect(repo.createPerson).toHaveBeenCalledTimes(1);

    // Clicking Сохранить again retries linking/updating without inserting a second person
    await user.click(screen.getByRole('button', { name: /Сохранить/i }));
    await waitFor(() => {
      expect(repo.addRelationship).toHaveBeenCalledTimes(2);
    });
    expect(repo.createPerson).toHaveBeenCalledTimes(1);
  });

  it('resets delete confirmation when navigating to another relative and surfaces delete errors (Review #4)', async () => {
    const user = userEvent.setup();
    const repo = createMockSupabaseRepo(true);
    vi.mocked(repo.deletePerson).mockRejectedValueOnce(new Error('Не удалось удалить запись'));

    render(<App repository={repo} />);
    await user.click(await screen.findByTestId('person-card-demo-praskovya'));
    await user.click(screen.getByRole('button', { name: /Удалить из древа/i }));
    expect(screen.getByRole('button', { name: /Да, удалить/i })).toBeInTheDocument();

    // Navigate to relative Василий -> delete confirmation must reset!
    const drawer = screen.getByRole('dialog', { name: /карточка родственника/i });
    await user.click(within(drawer).getByRole('button', { name: /Василий Морозов.*в браке/i }));
    expect(screen.queryByRole('button', { name: /Да, удалить/i })).not.toBeInTheDocument();

    // Failing delete surfaces Russian error inside drawer without unhandled rejection
    await user.click(screen.getByRole('button', { name: /Удалить из древа/i }));
    await user.click(screen.getByRole('button', { name: /Да, удалить/i }));
    expect(await screen.findByText(/Не удалось удалить запись/i)).toBeInTheDocument();
  });

  it('debounces rapid realtime change bursts into a single tree refresh (Review #5)', async () => {
    const triggerRef: { fn: (() => void) | null } = { fn: null };
    const repo = createMockSupabaseRepo(true);
    vi.mocked(repo.subscribe).mockImplementation(({ onChange, onStatus }) => {
      triggerRef.fn = onChange;
      onStatus('connected');
      return () => {};
    });

    render(<App repository={repo} />);
    await screen.findByText(/Прасковья/i);
    expect(repo.fetchTree).toHaveBeenCalledTimes(1);

    // Burst 5 realtime events
    for (let i = 0; i < 5; i++) {
      triggerRef.fn?.();
    }

    await waitFor(
      () => {
        expect(repo.fetchTree).toHaveBeenCalledTimes(2);
      },
      { timeout: 1000 },
    );
  });

  it('allows browser pinch-zoom in index.html viewport and attaches non-passive wheel zoom (Review #7 & #8)', async () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    expect(html).not.toMatch(/user-scalable=no/i);
    expect(html).not.toMatch(/maximum-scale=1/i);

    const repo = new LocalDemoRepository();
    render(<App repository={repo} />);
    const canvas = await screen.findByTestId('tree-canvas');
    const wheelEvent = new WheelEvent('wheel', { deltaY: -100, cancelable: true, bubbles: true });
    fireEvent(canvas, wheelEvent);
    expect(wheelEvent.defaultPrevented).toBe(true);
  });

  it('toggles dark theme from AuthGate and Toolbar and persists preference in localStorage', async () => {
    const user = userEvent.setup();
    document.documentElement.removeAttribute('data-theme');

    const supaRepo = createMockSupabaseRepo(false);
    const { unmount } = render(<App repository={supaRepo} />);

    const authThemeBtn = await screen.findByRole('button', { name: /тёмную тему/i });
    await user.click(authThemeBtn);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('family-tree-theme')).toBe('dark');
    unmount();

    // Persists across reload into the main workspace and toggles back to light from Toolbar
    const demoRepo = new LocalDemoRepository();
    render(<App repository={demoRepo} />);
    await screen.findByTestId('tree-canvas');
    expect(document.documentElement.dataset.theme).toBe('dark');

    const toolbarThemeBtn = screen.getByRole('button', { name: /светлую тему/i });
    await user.click(toolbarThemeBtn);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('family-tree-theme')).toBe('light');
  });

  it('supports mobile two-finger pinch-to-zoom even when starting on top of a person card', async () => {
    const repo = new LocalDemoRepository();
    render(<App repository={repo} />);

    const canvas = await screen.findByTestId('tree-canvas');
    const card = await screen.findByTestId('person-card-demo-praskovya');
    const stage = screen.getByTestId('tree-canvas-stage');

    const readScale = () => {
      const m = stage.style.transform.match(/scale\(([^)]+)\)/);
      return m ? Number(m[1]) : 1;
    };

    const initialScale = readScale();

    // Start two-finger pinch right on top of a person card button
    const touchStart = new Event('touchstart', { bubbles: true, cancelable: true }) as TouchEvent;
    Object.defineProperty(touchStart, 'touches', {
      value: [
        { identifier: 1, clientX: 120, clientY: 200 },
        { identifier: 2, clientX: 220, clientY: 200 },
      ],
    });
    fireEvent(card, touchStart);

    // Spread fingers apart (distance 100 -> 200 => ~2x zoom)
    const touchMove = new Event('touchmove', { bubbles: true, cancelable: true }) as TouchEvent;
    Object.defineProperty(touchMove, 'touches', {
      value: [
        { identifier: 1, clientX: 70, clientY: 200 },
        { identifier: 2, clientX: 270, clientY: 200 },
      ],
    });
    fireEvent(canvas, touchMove);

    expect(touchMove.defaultPrevented).toBe(true);
    expect(readScale()).toBeGreaterThan(initialScale * 1.4);

    // End pinch -> should NOT have accidentally opened the person drawer
    const touchEnd = new Event('touchend', { bubbles: true, cancelable: true }) as TouchEvent;
    Object.defineProperty(touchEnd, 'touches', { value: [] });
    fireEvent(canvas, touchEnd);

    expect(screen.queryByRole('dialog', { name: /карточка родственника/i })).not.toBeInTheDocument();
  });
});
