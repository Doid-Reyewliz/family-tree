import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
});
