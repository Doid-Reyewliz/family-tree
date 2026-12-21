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
  const refreshSeqRef = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const resolvePortraits = useCallback(
    async (people: Person[], requestSeq: number) => {
      const entries = await Promise.all(
        people.map(async (p) => {
          if (!p.photoPath) return [p.id, null] as const;
          const url = await repository.resolvePortraitUrl(p.photoPath);
          return [p.id, url] as const;
        }),
      );
      if (!mountedRef.current || refreshSeqRef.current !== requestSeq) return;
      const next: Record<string, string | null> = {};
      for (const [id, url] of entries) {
        next[id] = url;
      }
      setPortraitUrls(next);
    },
    [repository],
  );

  const refreshTree = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    try {
      const tree = await repository.fetchTree();
      if (!mountedRef.current || refreshSeqRef.current !== seq) return;
      setData(tree);
      setError(null);
      await resolvePortraits(tree.people, seq);
    } catch (err) {
      if (!mountedRef.current || refreshSeqRef.current !== seq) return;
      setError(err instanceof Error ? err.message : 'Не удалось загрузить семейное древо');
    }
  }, [repository, resolvePortraits]);

  // Check initial session & listen to session expiry/revocation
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

    const unsubAuth = repository.onAuthStateChange?.((signedIn) => {
      if (!active) return;
      setIsAuthenticated(signedIn);
      if (!signedIn) {
        setData({
          settings: { ...DEFAULT_FAMILY_SETTINGS },
          people: [],
          relationships: [],
        });
        setPortraitUrls({});
      }
    });

    return () => {
      active = false;
      unsubAuth?.();
    };
  }, [repository]);

  // Load tree & subscribe to debounced realtime updates once authenticated
  useEffect(() => {
    if (!authChecked || !isAuthenticated) return;
    let active = true;
    let debounceTimer: number | null = null;

    setLoading(true);
    refreshTree().finally(() => {
      if (active) setLoading(false);
    });

    const unsubscribe = repository.subscribe({
      onChange: () => {
        if (debounceTimer !== null) {
          window.clearTimeout(debounceTimer);
        }
        debounceTimer = window.setTimeout(() => {
          debounceTimer = null;
          if (active) void refreshTree();
        }, 280);
      },
      onStatus: (nextStatus) => {
        if (active) setStatus(nextStatus);
      },
    });

    return () => {
      active = false;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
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
      onPersonCreated?: (personId: string) => void;
    }): Promise<Person> => {
      const {
        existingId,
        input,
        newPortrait,
        removePortrait,
        previousPhotoPath,
        linkIntent,
        onPersonCreated,
      } = params;

      const bestEffortDelete = async (path: string | null | undefined) => {
        if (!path) return;
        try {
          await repository.deletePortrait(path);
        } catch {
          // Non-fatal Storage cleanup failure
        }
      };

      let person: Person;
      if (existingId) {
        let nextPhotoPath = input.photoPath;
        let uploadedPath: string | null = null;
        if (removePortrait) {
          nextPhotoPath = null;
        } else if (newPortrait) {
          uploadedPath = await repository.uploadPortrait(
            existingId,
            newPortrait.blob,
            newPortrait.contentType,
            newPortrait.extension,
          );
          nextPhotoPath = uploadedPath;
        }

        try {
          person = await repository.updatePerson(existingId, {
            ...input,
            photoPath: nextPhotoPath,
          });
        } catch (err) {
          // Roll back newly uploaded orphan portrait if DB write failed
          if (uploadedPath) {
            await bestEffortDelete(uploadedPath);
          }
          throw err;
        }

        // Delete previous Storage object ONLY after DB update succeeded
        if (removePortrait && previousPhotoPath) {
          await bestEffortDelete(previousPhotoPath);
        } else if (uploadedPath && previousPhotoPath && previousPhotoPath !== uploadedPath) {
          await bestEffortDelete(previousPhotoPath);
        }

        // If retrying a newly created person whose link step previously failed, wire the link now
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
      } else {
        person = await repository.createPerson({ ...input, photoPath: null });
        onPersonCreated?.(person.id);

        if (newPortrait) {
          const uploadedPath = await repository.uploadPortrait(
            person.id,
            newPortrait.blob,
            newPortrait.contentType,
            newPortrait.extension,
          );
          try {
            person = await repository.updatePerson(person.id, { photoPath: uploadedPath });
          } catch (err) {
            await bestEffortDelete(uploadedPath);
            throw err;
          }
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
      // Delete DB row FIRST; remove Storage object best-effort only after DB delete succeeds
      await repository.deletePerson(person.id);
      if (person.photoPath) {
        try {
          await repository.deletePortrait(person.photoPath);
        } catch {
          // Non-fatal Storage cleanup failure
        }
      }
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
      const seq = ++refreshSeqRef.current;
      const next = await repository.restoreBackup(payload);
      setData(next);
      await resolvePortraits(next.people, seq);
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
