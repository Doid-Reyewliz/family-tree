import { validateBackupPayload, validateRelationshipAdd } from '../domain/graph';
import { SAMPLE_FAMILY_DATA } from '../domain/sampleFamily';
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
import type { FamilyRepository } from './repository';

const STORAGE_KEY = 'family-tree-demo-v1';

function cloneData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Не удалось прочитать изображение'));
    reader.readAsDataURL(blob);
  });
}

export class LocalDemoRepository implements FamilyRepository {
  readonly mode = 'demo' as const;
  private listeners = new Set<() => void>();

  private readState(): FamilyTreeData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as FamilyTreeData;
        if (parsed && Array.isArray(parsed.people) && Array.isArray(parsed.relationships)) {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted local storage and reset to sample
    }
    const fresh = cloneData(SAMPLE_FAMILY_DATA);
    this.writeState(fresh);
    return fresh;
  }

  private writeState(data: FamilyTreeData): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    for (const listener of this.listeners) {
      listener();
    }
  }

  async getSession(): Promise<boolean> {
    return true;
  }

  async signInWithCode(_code: string): Promise<{ ok: true } | { ok: false; error: string }> {
    return { ok: true };
  }

  async signOut(): Promise<void> {
    // No-op in demo mode
  }

  async fetchTree(): Promise<FamilyTreeData> {
    return cloneData(this.readState());
  }

  async updateSettings(
    patch: Partial<Pick<FamilySettings, 'familyTitle' | 'rootPersonId'>>,
  ): Promise<FamilySettings> {
    const state = this.readState();
    const updated: FamilySettings = {
      ...state.settings,
      ...patch,
      id: 1,
      updatedAt: new Date().toISOString(),
    };
    state.settings = updated;
    this.writeState(state);
    return cloneData(updated);
  }

  async createPerson(input: PersonInput): Promise<Person> {
    const state = this.readState();
    const now = new Date().toISOString();
    const person: Person = {
      ...input,
      id: generateId(),
      firstName: input.firstName.trim(),
      createdAt: now,
      updatedAt: now,
    };
    state.people.push(person);
    this.writeState(state);
    return cloneData(person);
  }

  async updatePerson(id: string, patch: Partial<PersonInput>): Promise<Person> {
    const state = this.readState();
    const index = state.people.findIndex((p) => p.id === id);
    if (index === -1) throw new Error('Человек не найден');
    const updated: Person = {
      ...state.people[index],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    state.people[index] = updated;
    this.writeState(state);
    return cloneData(updated);
  }

  async deletePerson(id: string): Promise<void> {
    const state = this.readState();
    state.people = state.people.filter((p) => p.id !== id);
    state.relationships = state.relationships.filter(
      (r) => r.personAId !== id && r.personBId !== id,
    );
    if (state.settings.rootPersonId === id) {
      state.settings.rootPersonId = null;
    }
    this.writeState(state);
  }

  async addRelationship(
    type: RelationshipType,
    personAId: string,
    personBId: string,
    meta: SpouseMeta | null = null,
  ): Promise<Relationship> {
    const state = this.readState();
    const check = validateRelationshipAdd(
      state.people,
      state.relationships,
      type,
      personAId,
      personBId,
    );
    if (!check.ok) {
      throw new Error(check.reason);
    }
    const rel: Relationship = {
      id: generateId(),
      type,
      personAId,
      personBId,
      meta,
      createdAt: new Date().toISOString(),
    };
    state.relationships.push(rel);
    this.writeState(state);
    return cloneData(rel);
  }

  async deleteRelationship(id: string): Promise<void> {
    const state = this.readState();
    state.relationships = state.relationships.filter((r) => r.id !== id);
    this.writeState(state);
  }

  async uploadPortrait(
    _personId: string,
    blob: Blob,
    _contentType: string,
    _extension: string,
  ): Promise<string> {
    return blobToDataUrl(blob);
  }

  async deletePortrait(_photoPath: string): Promise<void> {
    // Data URLs live directly on the person record in local demo mode
  }

  async resolvePortraitUrl(photoPath: string): Promise<string | null> {
    if (!photoPath) return null;
    if (photoPath.startsWith('data:') || photoPath.startsWith('http://') || photoPath.startsWith('https://')) {
      return photoPath;
    }
    return null;
  }

  async restoreBackup(payload: BackupPayloadV1): Promise<FamilyTreeData> {
    const check = validateBackupPayload(payload);
    if (!check.ok) {
      throw new Error(check.reason);
    }
    const next: FamilyTreeData = {
      settings: {
        id: 1,
        familyTitle: check.payload.settings.familyTitle,
        rootPersonId: check.payload.settings.rootPersonId,
        updatedAt: new Date().toISOString(),
      },
      people: cloneData(check.payload.people),
      relationships: cloneData(check.payload.relationships),
    };
    this.writeState(next);
    return cloneData(next);
  }

  subscribe(handlers: {
    onChange: () => void;
    onStatus: (status: ConnectionStatus) => void;
  }): () => void {
    handlers.onStatus('demo');
    this.listeners.add(handlers.onChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        handlers.onChange();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      this.listeners.delete(handlers.onChange);
      window.removeEventListener('storage', onStorage);
    };
  }
}
