import { useMemo, useState } from 'react';
import type { Person, PhotoFilter, ViewMode } from './domain/types';
import { createRepository, type FamilyRepository } from './services/repository';
import { useFamilyTree, type RelativeLinkIntent } from './hooks/useFamilyTree';
import { useTheme } from './hooks/useTheme';
import { AuthGate } from './components/AuthGate';
import { Toolbar } from './components/Toolbar';
import { TreeCanvas } from './components/TreeCanvas';
import { PersonDrawer } from './components/PersonDrawer';
import { PersonFormModal } from './components/PersonFormModal';
import { BackupModal } from './components/BackupModal';
import { DemoSetupModal } from './components/DemoSetupModal';

interface AppProps {
  repository?: FamilyRepository;
}

export function App({ repository }: AppProps) {
  const repo = useMemo(() => repository ?? createRepository(), [repository]);
  const tree = useFamilyTree(repo);
  const { theme, toggleTheme } = useTheme();

  const [viewMode, setViewMode] = useState<ViewMode>('photo');
  const [photoFilter, setPhotoFilter] = useState<PhotoFilter>('all');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ personId: string; nonce: number } | null>(null);

  const [formState, setFormState] = useState<{
    open: boolean;
    existingPerson: Person | null;
    linkIntent: RelativeLinkIntent | null;
  }>({ open: false, existingPerson: null, linkIntent: null });

  const [backupOpen, setBackupOpen] = useState(false);
  const [demoSetupOpen, setDemoSetupOpen] = useState(false);

  const selectedPerson = useMemo(
    () => tree.data.people.find((p) => p.id === selectedPersonId) ?? null,
    [tree.data.people, selectedPersonId],
  );

  const anchorPerson = useMemo(
    () =>
      formState.linkIntent
        ? (tree.data.people.find((p) => p.id === formState.linkIntent!.anchorPersonId) ?? null)
        : null,
    [tree.data.people, formState.linkIntent],
  );

  if (!tree.authChecked) {
    return (
      <main className="min-h-screen canvas-paper-bg flex items-center justify-center">
        <p className="font-serif-heirloom text-xl text-[var(--ink-muted)]">
          Открываем семейный архив…
        </p>
      </main>
    );
  }

  // Strict closed passcode gate whenever Supabase is configured and session is absent
  if (tree.mode === 'supabase' && !tree.isAuthenticated) {
    return <AuthGate theme={theme} onToggleTheme={toggleTheme} onSignIn={tree.signIn} />;
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <Toolbar
        familyTitle={tree.data.settings.familyTitle}
        people={tree.data.people}
        mode={tree.mode}
        status={tree.status}
        theme={theme}
        viewMode={viewMode}
        photoFilter={photoFilter}
        onToggleTheme={toggleTheme}
        onUpdateTitle={tree.updateFamilyTitle}
        onChangeViewMode={setViewMode}
        onChangePhotoFilter={setPhotoFilter}
        onJumpToPerson={(personId) => {
          setFocusRequest({ personId, nonce: Date.now() });
          setSelectedPersonId(personId);
        }}
        onAddPerson={() =>
          setFormState({ open: true, existingPerson: null, linkIntent: null })
        }
        onOpenBackup={() => setBackupOpen(true)}
        onOpenDemoSetup={() => setDemoSetupOpen(true)}
        onSignOut={() => {
          setSelectedPersonId(null);
          void tree.signOut();
        }}
      />

      {tree.error && (
        <div
          role="alert"
          className="px-4 py-2 bg-[var(--danger-bg)] border-b border-[var(--danger-border)] text-xs text-[var(--danger-text)] flex items-center justify-between"
        >
          <span>{tree.error}</span>
          <button
            type="button"
            onClick={() => void tree.refreshTree()}
            className="underline font-medium cursor-pointer"
          >
            Повторить
          </button>
        </div>
      )}

      {tree.loading && tree.data.people.length === 0 ? (
        <div className="flex-1 canvas-paper-bg flex items-center justify-center">
          <p className="font-serif-heirloom text-xl text-[var(--ink-muted)]">Загружаем древо…</p>
        </div>
      ) : (
        <TreeCanvas
          people={tree.data.people}
          relationships={tree.data.relationships}
          portraitUrls={tree.portraitUrls}
          viewMode={viewMode}
          photoFilter={photoFilter}
          selectedPersonId={selectedPersonId}
          focusRequest={focusRequest}
          rootPersonId={tree.data.settings.rootPersonId}
          onSelectPerson={(id) => setSelectedPersonId(id)}
          onAddFirstPerson={() =>
            setFormState({ open: true, existingPerson: null, linkIntent: null })
          }
        />
      )}

      {selectedPerson && (
        <PersonDrawer
          key={selectedPerson.id}
          person={selectedPerson}
          people={tree.data.people}
          relationships={tree.data.relationships}
          photoUrl={tree.portraitUrls[selectedPerson.id] ?? null}
          onClose={() => setSelectedPersonId(null)}
          onSelectPerson={(id) => {
            setSelectedPersonId(id);
            setFocusRequest({ personId: id, nonce: Date.now() });
          }}
          onEdit={(person) =>
            setFormState({ open: true, existingPerson: person, linkIntent: null })
          }
          onDelete={tree.deletePerson}
          onQuickAddRelative={(anchor, relation) =>
            setFormState({
              open: true,
              existingPerson: null,
              linkIntent: { anchorPersonId: anchor.id, relation },
            })
          }
          onLinkExisting={tree.linkExistingPeople}
          onUnlinkRelationship={tree.unlinkRelationship}
        />
      )}

      {formState.open && (
        <PersonFormModal
          existingPerson={formState.existingPerson}
          existingPhotoUrl={
            formState.existingPerson
              ? (tree.portraitUrls[formState.existingPerson.id] ?? null)
              : null
          }
          linkIntent={formState.linkIntent}
          anchorPerson={anchorPerson}
          onClose={() =>
            setFormState({ open: false, existingPerson: null, linkIntent: null })
          }
          onSave={async (params) => {
            const saved = await tree.savePerson(params);
            setSelectedPersonId(saved.id);
            setFocusRequest({ personId: saved.id, nonce: Date.now() });
          }}
        />
      )}

      {backupOpen && (
        <BackupModal
          data={tree.data}
          onClose={() => setBackupOpen(false)}
          onRestore={async (payload) => {
            await tree.restoreBackup(payload);
            setSelectedPersonId(null);
          }}
        />
      )}

      {demoSetupOpen && tree.mode === 'demo' && (
        <DemoSetupModal onClose={() => setDemoSetupOpen(false)} />
      )}
    </div>
  );
}
