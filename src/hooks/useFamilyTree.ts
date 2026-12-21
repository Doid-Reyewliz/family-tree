import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_FAMILY_SETTINGS,
  type BackupPayloadV1,
  type ConnectionStatus,
  type FamilyTreeData,
  type Person,
  type PersonInput,
  type RelationshipType,
  type SpouseMeta,
} from '../domain/types';
import type { FamilyRepository } from '../services/repository';

export interface RelativeLinkIntent {
  anchorPersonId: string;
  relation: 'parent' | 'child' | 'spouse';
  spouseMeta?: SpouseMeta | null;
}

export function useFamilyTree(repository: FamilyRepository) {
  const [authChecked, setAuthChecked] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>(
    repository.mode === 'demo' ? 'demo' : 'connecting',
  );
  const [data, setData] = useState<FamilyTreeData>({
    settings: { ...DEFAULT_FAMILY_SETTINGS },
    people: [],
    relationships: [],
  });
  const [portraitUrls, setPortraitUrls] = useState<Record<string, string | null>>({});

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const resolvePortraits = useCallback(
    async (people: Person[]) => {
      const entries = await Promise.all(
        people.map(async (p) => {
          if (!p.photoPath) return [p.id, null] as const;
          const url = await repository.resolvePortraitUrl(p.photoPath);
          return [p.id, url] as const;
        }),
      );
      if (!mountedRef.current) return;
      const next: Record<string, string | null> = {};
      for (const [id, url] of entries) {
        next[id] = url;
      }
      setPortraitUrls(next);
    },
    [repository],
  );

  const refreshTree = useCallback(async () => {
    try {
      const tree = await repository.fetchTree();
      if (!mountedRef.current) return;
      setData(tree);
      setError(null);
      await resolvePortraits(tree.people);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Не удалось загрузить семейное древо');
    }
  }, [repository, resolvePortraits]);

  // Check initial session
  useEffect(() => {
    let active = true;
    setAuthChecked(false);
    repository
      .getSession()
      .then((ok) => {
        if (!active) return;
        setIsAuthenticated(ok);
        setAuthChecked(true);
      })
      .catch(() => {
        if (!active) return;
        setIsAuthenticated(false);
        setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, [repository]);

  // Load tree & subscribe to realtime once authenticated
  useEffect(() => {
    if (!authChecked || !isAuthenticated) return;
    let active = true;
    setLoading(true);
    refreshTree().finally(() => {
      if (active) setLoading(false);
    });

    const unsubscribe = repository.subscribe({
      onChange: () => {
        void refreshTree();
      },
      onStatus: (nextStatus) => {
        if (active) setStatus(nextStatus);
      },
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [authChecked, isAuthenticated, refreshTree, repository]);

  const signIn = useCallback(
    async (code: string) => {
      const res = await repository.signInWithCode(code);
      if (res.ok) {
        setIsAuthenticated(true);
      }
      return res;
    },
    [repository],
  );

  const signOut = useCallback(async () => {
    await repository.signOut();
    setIsAuthenticated(false);
    setData({
      settings: { ...DEFAULT_FAMILY_SETTINGS },
      people: [],
      relationships: [],
    });
    setPortraitUrls({});
  }, [repository]);

  const updateFamilyTitle = useCallback(
    async (familyTitle: string) => {
      const updated = await repository.updateSettings({ familyTitle });
      setData((prev) => ({ ...prev, settings: updated }));
    },
    [repository],
  );

  const savePerson = useCallback(
    async (params: {
      existingId?: string;
      input: PersonInput;
      newPortrait?: { blob: Blob; contentType: string; extension: string } | null;
      removePortrait?: boolean;
      previousPhotoPath?: string | null;
      linkIntent?: RelativeLinkIntent | null;
    }): Promise<Person> => {
      const { existingId, input, newPortrait, removePortrait, previousPhotoPath, linkIntent } = params;

      let person: Person;
      if (existingId) {
        let nextPhotoPath = input.photoPath;
        if (removePortrait) {
          if (previousPhotoPath) {
            await repository.deletePortrait(previousPhotoPath);
          }
          nextPhotoPath = null;
        } else if (newPortrait) {
          const uploadedPath = await repository.uploadPortrait(
            existingId,
            newPortrait.blob,
            newPortrait.contentType,
            newPortrait.extension,
          );
          if (previousPhotoPath && previousPhotoPath !== uploadedPath) {
            await repository.deletePortrait(previousPhotoPath);
          }
          nextPhotoPath = uploadedPath;
        }
        person = await repository.updatePerson(existingId, {
          ...input,
          photoPath: nextPhotoPath,
        });
      } else {
        person = await repository.createPerson({ ...input, photoPath: null });
        if (newPortrait) {
          const uploadedPath = await repository.uploadPortrait(
            person.id,
            newPortrait.blob,
            newPortrait.contentType,
            newPortrait.extension,
          );
          person = await repository.updatePerson(person.id, { photoPath: uploadedPath });
        }
        if (linkIntent) {
          if (linkIntent.relation === 'parent') {
            await repository.addRelationship('parent_child', person.id, linkIntent.anchorPersonId);
          } else if (linkIntent.relation === 'child') {
            await repository.addRelationship('parent_child', linkIntent.anchorPersonId, person.id);
          } else if (linkIntent.relation === 'spouse') {
            await repository.addRelationship(
              'spouse',
              linkIntent.anchorPersonId,
              person.id,
              linkIntent.spouseMeta ?? { status: 'married' },
            );
          }
        }
      }

      await refreshTree();
      return person;
    },
    [repository, refreshTree],
  );

  const deletePerson = useCallback(
    async (person: Person) => {
      if (person.photoPath) {
        await repository.deletePortrait(person.photoPath);
      }
      await repository.deletePerson(person.id);
      await refreshTree();
    },
    [repository, refreshTree],
  );

  const linkExistingPeople = useCallback(
    async (
      type: RelationshipType,
      personAId: string,
      personBId: string,
      meta?: SpouseMeta | null,
    ) => {
      await repository.addRelationship(type, personAId, personBId, meta ?? null);
      await refreshTree();
    },
    [repository, refreshTree],
  );

  const unlinkRelationship = useCallback(
    async (relationshipId: string) => {
      await repository.deleteRelationship(relationshipId);
      await refreshTree();
    },
    [repository, refreshTree],
  );

  const restoreBackup = useCallback(
    async (payload: BackupPayloadV1) => {
      const next = await repository.restoreBackup(payload);
      setData(next);
      await resolvePortraits(next.people);
    },
    [repository, resolvePortraits],
  );

  return {
    mode: repository.mode,
    authChecked,
    isAuthenticated,
    loading,
    error,
    status,
    data,
    portraitUrls,
    signIn,
    signOut,
    updateFamilyTitle,
    savePerson,
    deletePerson,
    linkExistingPeople,
    unlinkRelationship,
    restoreBackup,
    refreshTree,
  };
}
