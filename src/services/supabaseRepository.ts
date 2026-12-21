import { validateBackupPayload, validateRelationshipAdd } from '../domain/graph';
import {
  DEFAULT_FAMILY_SETTINGS,
  type BackupPayloadV1,
  type ConnectionStatus,
  type FamilySettings,
  type FamilyTreeData,
  type Gender,
  type Person,
  type PersonInput,
  type Relationship,
  type RelationshipType,
  type SpouseMeta,
} from '../domain/types';
import type { FamilyRepository } from './repository';

const PORTRAITS_BUCKET = 'portraits';
const SIGNED_URL_TTL_SECONDS = 3600;
const SIGNED_URL_CACHE_MS = 50 * 60 * 1000;
const NEGATIVE_URL_CACHE_MS = 2 * 60 * 1000;

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface SupabaseLikeClient {
  auth: {
    getSession(): Promise<{ data: { session: unknown | null }; error: { message: string } | null }>;
    signInWithPassword(creds: {
      email: string;
      password: string;
    }): Promise<{
      data: { session: unknown | null };
      error: { message: string; status?: number } | null;
    }>;
    signOut(): Promise<{ error: { message: string } | null }>;
    onAuthStateChange?(
      callback: (event: string, session: unknown | null) => void,
    ): { data: { subscription: { unsubscribe: () => void } } };
  };
  from(table: string): any;
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        data: Blob,
        options?: { contentType?: string; upsert?: boolean },
      ): Promise<{ error: { message: string } | null }>;
      remove(paths: string[]): Promise<{ error: { message: string } | null }>;
      createSignedUrl(
        path: string,
        expiresIn: number,
      ): Promise<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
    };
  };
  rpc(fn: string, args?: Record<string, unknown>): Promise<{ error: { message: string } | null }>;
  channel(name: string): {
    on(event: string, filter: Record<string, unknown>, callback: () => void): any;
    subscribe(callback?: (status: string) => void): any;
  };
  removeChannel(channel: unknown): void;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

interface DbPersonRow {
  id: string;
  first_name: string;
  last_name: string | null;
  maiden_name: string | null;
  patronymic: string | null;
  gender: Gender;
  birth_date: string | null;
  death_date: string | null;
  is_living: boolean;
  birth_place: string | null;
  bio: string | null;
  photo_path: string | null;
  created_at: string;
  updated_at: string;
}

interface DbRelationshipRow {
  id: string;
  type: RelationshipType;
  person_a_id: string;
  person_b_id: string;
  meta: SpouseMeta | null;
  created_at: string;
}

interface DbSettingsRow {
  id: 1;
  family_title: string;
  root_person_id: string | null;
  updated_at: string;
}

function mapPersonFromDb(row: DbPersonRow): Person {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    maidenName: row.maiden_name,
    patronymic: row.patronymic,
    gender: row.gender,
    birthDate: row.birth_date,
    deathDate: row.death_date,
    isLiving: row.is_living,
    birthPlace: row.birth_place,
    bio: row.bio,
    photoPath: row.photo_path,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPersonPatchToDb(patch: Partial<PersonInput>): Record<string, unknown> {
  const mapped: Record<string, unknown> = {};
  if (patch.firstName !== undefined) mapped.first_name = patch.firstName.trim();
  if (patch.lastName !== undefined) mapped.last_name = patch.lastName?.trim() || null;
  if (patch.maidenName !== undefined) mapped.maiden_name = patch.maidenName?.trim() || null;
  if (patch.patronymic !== undefined) mapped.patronymic = patch.patronymic?.trim() || null;
  if (patch.gender !== undefined) mapped.gender = patch.gender;
  if (patch.birthDate !== undefined) mapped.birth_date = patch.birthDate?.trim() || null;
  if (patch.deathDate !== undefined) mapped.death_date = patch.deathDate?.trim() || null;
  if (patch.isLiving !== undefined) mapped.is_living = patch.isLiving;
  if (patch.birthPlace !== undefined) mapped.birth_place = patch.birthPlace?.trim() || null;
  if (patch.bio !== undefined) mapped.bio = patch.bio?.trim() || null;
  if (patch.photoPath !== undefined) mapped.photo_path = patch.photoPath;
  return mapped;
}

function mapRelFromDb(row: DbRelationshipRow): Relationship {
  return {
    id: row.id,
    type: row.type,
    personAId: row.person_a_id,
    personBId: row.person_b_id,
    meta: row.meta,
    createdAt: row.created_at,
  };
}

function mapSettingsFromDb(row: DbSettingsRow | null): FamilySettings {
  if (!row) return { ...DEFAULT_FAMILY_SETTINGS };
  return {
    id: 1,
    familyTitle: row.family_title,
    rootPersonId: row.root_person_id,
    updatedAt: row.updated_at,
  };
}

export class SupabaseFamilyRepository implements FamilyRepository {
  readonly mode = 'supabase' as const;
  private signedUrlCache = new Map<string, { url: string | null; expiresAt: number }>();

  constructor(
    private readonly client: SupabaseLikeClient,
    private readonly familyEmail: string,
  ) {}

  async getSession(): Promise<boolean> {
    const { data, error } = await this.client.auth.getSession();
    if (error) return false;
    return Boolean(data.session);
  }

  onAuthStateChange(callback: (signedIn: boolean) => void): () => void {
    if (!this.client.auth.onAuthStateChange) {
      return () => {};
    }
    const { data } = this.client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        this.signedUrlCache.clear();
        callback(false);
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        callback(Boolean(session));
      }
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }

  async signInWithCode(code: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const trimmed = code.trim();
    if (!trimmed) {
      return { ok: false, error: 'Введите семейный код' };
    }
    try {
      const { data, error } = await this.client.auth.signInWithPassword({
        email: this.familyEmail,
        password: trimmed,
      });
      if (error) {
        const msg = (error.message || '').toLowerCase();
        if (
          msg.includes('invalid login credentials') ||
          msg.includes('invalid_credentials') ||
          error.status === 400
        ) {
          return { ok: false, error: 'Неверный семейный код' };
        }
        if (error.status === 429 || msg.includes('rate limit') || msg.includes('too many')) {
          return {
            ok: false,
            error: 'Слишком много попыток входа — подождите минуту и попробуйте снова',
          };
        }
        return {
          ok: false,
          error: 'Не удалось подключиться к серверу. Проверьте интернет и настройки Supabase.',
        };
      }
      if (!data.session) {
        return { ok: false, error: 'Неверный семейный код' };
      }
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Не удалось подключиться к серверу. Проверьте интернет-соединение.',
      };
    }
  }

  async signOut(): Promise<void> {
    this.signedUrlCache.clear();
    await this.client.auth.signOut();
  }

  async fetchTree(): Promise<FamilyTreeData> {
    const [settingsRes, peopleRes, relsRes] = await Promise.all([
      this.client.from('family_settings').select('*').eq('id', 1).maybeSingle(),
      this.client.from('people').select('*').order('created_at', { ascending: true }),
      this.client.from('relationships').select('*').order('created_at', { ascending: true }),
    ]);

    if (settingsRes.error) throw new Error(settingsRes.error.message);
    if (peopleRes.error) throw new Error(peopleRes.error.message);
    if (relsRes.error) throw new Error(relsRes.error.message);

    return {
      settings: mapSettingsFromDb(settingsRes.data as DbSettingsRow | null),
      people: ((peopleRes.data as DbPersonRow[]) ?? []).map(mapPersonFromDb),
      relationships: ((relsRes.data as DbRelationshipRow[]) ?? []).map(mapRelFromDb),
    };
  }

  async updateSettings(
    patch: Partial<Pick<FamilySettings, 'familyTitle' | 'rootPersonId'>>,
  ): Promise<FamilySettings> {
    const updateData: Record<string, unknown> = { id: 1 };
    if (patch.familyTitle !== undefined) updateData.family_title = patch.familyTitle.trim() || 'Семейное древо';
    if (patch.rootPersonId !== undefined) updateData.root_person_id = patch.rootPersonId;

    const { data, error } = await this.client
      .from('family_settings')
      .upsert(updateData, { onConflict: 'id' })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return mapSettingsFromDb(data as DbSettingsRow);
  }

  async createPerson(input: PersonInput): Promise<Person> {
    const { data, error } = await this.client
      .from('people')
      .insert(mapPersonPatchToDb(input))
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return mapPersonFromDb(data as DbPersonRow);
  }

  async updatePerson(id: string, patch: Partial<PersonInput>): Promise<Person> {
    const { data, error } = await this.client
      .from('people')
      .update(mapPersonPatchToDb(patch))
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return mapPersonFromDb(data as DbPersonRow);
  }

  async deletePerson(id: string): Promise<void> {
    const { error } = await this.client.from('people').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  async addRelationship(
    type: RelationshipType,
    personAId: string,
    personBId: string,
    meta: SpouseMeta | null = null,
  ): Promise<Relationship> {
    const current = await this.fetchTree();
    const check = validateRelationshipAdd(
      current.people,
      current.relationships,
      type,
      personAId,
      personBId,
    );
    if (!check.ok) {
      throw new Error(check.reason);
    }

    const { data, error } = await this.client
      .from('relationships')
      .insert({
        type,
        person_a_id: personAId,
        person_b_id: personBId,
        meta,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return mapRelFromDb(data as DbRelationshipRow);
  }

  async deleteRelationship(id: string): Promise<void> {
    const { error } = await this.client.from('relationships').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  async uploadPortrait(
    personId: string,
    blob: Blob,
    contentType: string,
    extension: string,
  ): Promise<string> {
    const path = `${personId}/${Date.now()}.${extension}`;
    const { error } = await this.client.storage.from(PORTRAITS_BUCKET).upload(path, blob, {
      contentType,
      upsert: true,
    });
    if (error) throw new Error(`Не удалось загрузить фото: ${error.message}`);
    this.signedUrlCache.delete(path);
    return path;
  }

  async deletePortrait(photoPath: string): Promise<void> {
    if (!photoPath || photoPath.startsWith('data:')) return;
    this.signedUrlCache.delete(photoPath);
    await this.client.storage.from(PORTRAITS_BUCKET).remove([photoPath]);
  }

  async resolvePortraitUrl(photoPath: string): Promise<string | null> {
    if (!photoPath) return null;
    if (photoPath.startsWith('data:') || photoPath.startsWith('http://') || photoPath.startsWith('https://')) {
      return photoPath;
    }

    const cached = this.signedUrlCache.get(photoPath);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.url;
    }

    try {
      const { data, error } = await this.client.storage
        .from(PORTRAITS_BUCKET)
        .createSignedUrl(photoPath, SIGNED_URL_TTL_SECONDS);
      if (error || !data?.signedUrl) {
        this.signedUrlCache.set(photoPath, {
          url: null,
          expiresAt: Date.now() + NEGATIVE_URL_CACHE_MS,
        });
        return null;
      }
      this.signedUrlCache.set(photoPath, {
        url: data.signedUrl,
        expiresAt: Date.now() + SIGNED_URL_CACHE_MS,
      });
      return data.signedUrl;
    } catch {
      this.signedUrlCache.set(photoPath, {
        url: null,
        expiresAt: Date.now() + NEGATIVE_URL_CACHE_MS,
      });
      return null;
    }
  }

  async restoreBackup(payload: BackupPayloadV1): Promise<FamilyTreeData> {
    const check = validateBackupPayload(payload);
    if (!check.ok) {
      throw new Error(check.reason);
    }

    const { error } = await this.client.rpc('restore_family_tree', {
      payload: check.payload,
    });
    if (error) {
      throw new Error(`Не удалось восстановить резервную копию: ${error.message}`);
    }
    this.signedUrlCache.clear();
    return this.fetchTree();
  }

  subscribe(handlers: {
    onChange: () => void;
    onStatus: (status: ConnectionStatus) => void;
  }): () => void {
    handlers.onStatus('connecting');
    const channel = this.client
      .channel('family-tree-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'people' }, handlers.onChange)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'relationships' },
        handlers.onChange,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'family_settings' },
        handlers.onChange,
      )
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') handlers.onStatus('connected');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          handlers.onStatus('offline');
        } else {
          handlers.onStatus('connecting');
        }
      });

    return () => {
      this.client.removeChannel(channel);
    };
  }
}
