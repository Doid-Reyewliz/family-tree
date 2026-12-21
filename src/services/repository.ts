import { createClient } from '@supabase/supabase-js';
import type {
  BackupPayloadV1,
  ConnectionStatus,
  FamilySettings,
  FamilyTreeData,
  Person,
  PersonInput,
  Relationship,
  RelationshipType,
  SpouseMeta,
} from '../domain/types';
import { LocalDemoRepository } from './localDemoRepository';
import { SupabaseFamilyRepository, type SupabaseLikeClient } from './supabaseRepository';

export interface FamilyRepository {
  readonly mode: 'supabase' | 'demo';
  getSession(): Promise<boolean>;
  onAuthStateChange?(callback: (signedIn: boolean) => void): () => void;
  signInWithCode(code: string): Promise<{ ok: true } | { ok: false; error: string }>;
  signOut(): Promise<void>;
  fetchTree(): Promise<FamilyTreeData>;
  updateSettings(
    patch: Partial<Pick<FamilySettings, 'familyTitle' | 'rootPersonId'>>,
  ): Promise<FamilySettings>;
  createPerson(input: PersonInput): Promise<Person>;
  updatePerson(id: string, patch: Partial<PersonInput>): Promise<Person>;
  deletePerson(id: string): Promise<void>;
  addRelationship(
    type: RelationshipType,
    personAId: string,
    personBId: string,
    meta?: SpouseMeta | null,
  ): Promise<Relationship>;
  deleteRelationship(id: string): Promise<void>;
  uploadPortrait(
    personId: string,
    blob: Blob,
    contentType: string,
    extension: string,
  ): Promise<string>;
  deletePortrait(photoPath: string): Promise<void>;
  resolvePortraitUrl(photoPath: string): Promise<string | null>;
  restoreBackup(payload: BackupPayloadV1): Promise<FamilyTreeData>;
  subscribe(handlers: {
    onChange: () => void;
    onStatus: (status: ConnectionStatus) => void;
  }): () => void;
}

export function isSupabaseConfigured(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): boolean {
  const url = env.VITE_SUPABASE_URL?.trim();
  const key = env.VITE_SUPABASE_ANON_KEY?.trim();
  return Boolean(url && key);
}

export function normalizeSupabaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    return parsed.origin;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

export function createRepository(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): FamilyRepository {
  if (isSupabaseConfigured(env)) {
    const url = normalizeSupabaseUrl(env.VITE_SUPABASE_URL!);
    const anonKey = env.VITE_SUPABASE_ANON_KEY!.trim();
    const familyEmail = env.VITE_FAMILY_AUTH_EMAIL?.trim() || 'family@familytree.local';
    const client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    }) as unknown as SupabaseLikeClient;
    return new SupabaseFamilyRepository(client, familyEmail);
  }
  return new LocalDemoRepository();
}
