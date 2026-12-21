# Семейное древо Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy a warm, mobile-friendly Russian-language collaborative family tree web app on GitHub Pages backed by Supabase (closed family passcode auth, Postgres + Realtime, private portrait Storage), with first-class visual support for relatives both with and without photos.

**Architecture:** A React 19 + TypeScript + Vite SPA styled in a Warm Archival / Heirloom palette, backed by a swappable `FamilyRepository` interface (`SupabaseFamilyRepository` when Supabase env vars are configured; `LocalDemoRepository` over `localStorage` with a 4-generation Russian sample family when env vars are not yet configured). Pure TypeScript domain modules enforce relationship invariants and compute a deterministic, collision-free multi-generation layout rendered on an interactive pan/zoom SVG+HTML canvas.

**Tech Stack:** React 19, TypeScript 5, Vite 6, Tailwind CSS v4, `lucide-react`, `@supabase/supabase-js` v2, Vitest, React Testing Library, GitHub Actions (GitHub Pages deploy + 5-day Supabase keep-alive cron).

**Spec:** `docs/superpowers/specs/2026-12-21-family-tree-design.md`

## Global Constraints

- **Hosting subpath compatibility:** Vite `base: './'` (or repo subpath) so assets resolve cleanly on `https://<user>.github.io/<repo>/` with zero server-side URL rewrites.
- **Language:** 100% Russian (`ru`) UI copy, error messages, sample data, and user-facing `README.md`.
- **Closed passcode security:** When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set, the app runs strictly in closed Supabase Passcode Mode (`signInWithPassword` using `VITE_FAMILY_AUTH_EMAIL || 'family@familytree.local'` + user-entered code); zero demo data or bypass paths are shown.
- **Database & Storage RLS:** Every data table (`family_settings`, `people`, `relationships`) and the private `portraits` bucket (`public = false`) require `auth.role() = 'authenticated'`. Only `public.ping()` is callable by `anon`.
- **Optional portraits:** Every person's `photo_path` is nullable; relatives without photos render a warm archival monogram medallion matching photo cards in height and visual polish.
- **Portrait compression:** Client-side resize/crop to max `600x600` WebP (JPEG fallback) before upload.
- **Unified full-graph canvas:** Renders all relatives (~10–300 people) simultaneously, supporting couples, remarriages, converging in-law lineages, and disconnected clusters with zero overlapping cards.
- **Project directory:** `C:\Users\lux_gero\.gemini\antigravity\scratch\family-tree`.

## Review Focus

1. **Missing or broken portrait file after restore/delete:** A person has a non-null `photo_path` whose Storage object is absent or whose `<img>` emits `onError` -> UI must seamlessly fall back to the archival monogram medallion without showing a broken image icon (pinned in Task 4 & Task 6).
2. **Ancestry cycle or self-relationship (UI or JSON import):** Attempting to link a person as their own parent/spouse or creating a cycle `A -> B -> C -> A` -> rejected cleanly with a Russian error before mutating state or committing backup (pinned in Task 2 & Task 4).
3. **Remarriages and converging in-law lineages causing overlapping cards:** A person with two spouses, children from both marriages, and a spouse's own parents on the same canvas -> layout produces zero overlapping node bounding boxes (pinned in Task 3).
4. **Invalid or non-image file selected in portrait uploader:** Selecting a `.pdf`, `.txt`, or corrupt file -> `compressPortraitFile` rejects with a clear Russian error without crashing the modal (pinned in Task 4 & Task 6).
5. **Demo mode leaking when Supabase env is configured:** When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are present and user is signed out -> app renders `AuthGate` only, with no demo data or skip button (pinned in Task 4 & Task 6).

---

## File Structure

- **Root & Config:** `package.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `index.html`, `.env.example`, `.gitignore`, `README.md`
- **Supabase & CI:** `supabase/schema.sql`, `.github/workflows/deploy.yml`, `.github/workflows/supabase-keepalive.yml`
- **Domain (`src/domain/`):**
  - `src/domain/types.ts` — core domain types, layout geometry types, backup schema types
  - `src/domain/graph.ts` — relationship invariant validation, cycle detection, relative queries, Russian formatting, monogram helpers, search, backup validation
  - `src/domain/layout.ts` — deterministic multi-generation + couple-unit + multi-component tree layout engine
  - `src/domain/sampleFamily.ts` — 4-generation Russian demo family (10 people, including Прабабушка Прасковья without a photo)
- **Services (`src/services/`):**
  - `src/services/imageCompression.ts` — client-side Canvas resize/crop/compress utility
  - `src/services/repository.ts` — `FamilyRepository` interface, env detection, factory
  - `src/services/localDemoRepository.ts` — `localStorage`-backed demo repository
  - `src/services/supabaseRepository.ts` — Supabase Auth, Postgres CRUD, Realtime sync, private Storage signed URLs, `restore_family_tree` RPC
- **Hooks & UI (`src/hooks/`, `src/components/`):**
  - `src/index.css` — Tailwind v4 + heirloom CSS tokens
  - `src/hooks/useFamilyTree.ts` — state, realtime updates, signed URL resolution, actions
  - `src/components/AuthGate.tsx` — closed «Семейный код» login gate
  - `src/components/PersonCard.tsx` — photo + archival monogram + compact card
  - `src/components/TreeCanvas.tsx` — pan/zoom/pinch SVG+HTML canvas with Bézier connectors
  - `src/components/Toolbar.tsx` — editable title, search, «С фото / Без фото» toggle, filter, actions, live status
  - `src/components/PersonDrawer.tsx` — detail drawer/bottom sheet + clickable relatives + quick-add buttons
  - `src/components/PersonFormModal.tsx` — add/edit person + photo upload/remove
  - `src/components/BackupModal.tsx` — JSON export & confirmed atomic import
  - `src/components/DemoSetupModal.tsx` — 3-minute Russian Supabase setup guide shown only in Demo mode
  - `src/App.tsx`, `src/main.tsx`

---

### Task 1: Project Scaffold, Tooling, and Core Domain Types

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `.gitignore`, `.env.example`
- Create: `src/index.css`, `src/main.tsx`, `src/App.tsx`, `src/domain/types.ts`
- Test: `src/domain/types.test.ts`

**Interfaces:**
- Produces in `src/domain/types.ts`:
  - `Gender = 'female' | 'male' | 'other' | null`
  - `Person` (`id`, `firstName`, `lastName`, `maidenName`, `patronymic`, `gender`, `birthDate`, `deathDate`, `isLiving`, `birthPlace`, `bio`, `photoPath`, `createdAt`, `updatedAt`)
  - `PersonInput = Omit<Person, 'id' | 'createdAt' | 'updatedAt'>`
  - `RelationshipType = 'parent_child' | 'spouse'`
  - `SpouseMeta = { status?: 'married' | 'divorced' | 'widowed'; year?: string }`
  - `Relationship` (`id`, `type`, `personAId`, `personBId`, `meta`, `createdAt`)
  - `FamilySettings` (`id: 1`, `familyTitle: string`, `rootPersonId: string | null`, `updatedAt: string`)
  - `FamilyTreeData = { settings: FamilySettings; people: Person[]; relationships: Relationship[] }`
  - `BackupPayloadV1 = { version: 1; exportedAt: string; settings: Pick<FamilySettings, 'familyTitle' | 'rootPersonId'>; people: Person[]; relationships: Relationship[] }`
  - `ViewMode = 'photo' | 'compact'`
  - `PhotoFilter = 'all' | 'missing_photo'`
  - `ConnectionStatus = 'connected' | 'connecting' | 'offline' | 'demo'`
  - `LayoutNode`, `SpouseEdge`, `ParentChildEdge`, `TreeLayout`

- [ ] **Step 1: Initialize Git repository and scaffold package & tooling files**
  Initialize git in `C:\Users\lux_gero\.gemini\antigravity\scratch\family-tree` (preserving existing `docs/`), create `package.json` with `react`, `react-dom`, `lucide-react`, `@supabase/supabase-js`, and devDependencies `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `jsdom`. Set `base: './'` in `vite.config.ts` and configure `vitest.config.ts` with `environment: 'jsdom'` and `setupFiles`. Include Google Fonts (`Cormorant Garamond` and `Inter` with Cyrillic subsets) in `index.html` (`lang="ru"`).

- [ ] **Step 2: Write smoke test `src/domain/types.test.ts`**
  ```ts
  import { describe, it, expect } from 'vitest';
  import { DEFAULT_FAMILY_SETTINGS } from './types';

  describe('DEFAULT_FAMILY_SETTINGS', () => {
    it('uses Russian default title and singleton id 1', () => {
      expect(DEFAULT_FAMILY_SETTINGS.id).toBe(1);
      expect(DEFAULT_FAMILY_SETTINGS.familyTitle).toBe('Семейное древо');
      expect(DEFAULT_FAMILY_SETTINGS.rootPersonId).toBeNull();
    });
  });
  ```

- [ ] **Step 3: Install dependencies and verify test fails before `src/domain/types.ts` exists**
  Run: `npm install && npm test -- --run src/domain/types.test.ts`
  Expected: FAIL (cannot resolve `./types`).

- [ ] **Step 4: Implement `src/domain/types.ts`, minimal `src/index.css`, `src/main.tsx`, `src/App.tsx`**
  Define all exported interfaces above plus `DEFAULT_FAMILY_SETTINGS` in `src/domain/types.ts`. Add Warm Archival theme variables in `src/index.css` (`--bg-canvas: #FAF7F2`, `--bg-card: #FFFDF9`, `--ink-primary: #1F2A24`, `--ink-muted: #5A645E`, `--accent-sage: #4F6B5A`, `--accent-gold: #B8935A`, `--border-warm: #E5DDD0`).

- [ ] **Step 5: Run tests and production build check**
  Run: `npm test -- --run && npm run build`
  Expected: 1 test PASS, Vite build succeeds with `dist/index.html`.

- [ ] **Step 6: Commit**
  ```bash
  git add .
  git commit -m "chore: scaffold Vite React app and core domain types"
  ```

---

### Task 2: Family Graph Rules, Russian Formatting, Monograms, and Backup Validation

**Files:**
- Create: `src/domain/graph.ts`
- Test: `src/domain/graph.test.ts`

**Interfaces:**
- Consumes: `Person`, `Relationship`, `RelationshipType`, `BackupPayloadV1` from `src/domain/types.ts`
- Produces in `src/domain/graph.ts`:
  - `validateRelationshipAdd(people: Person[], relationships: Relationship[], type: RelationshipType, personAId: string, personBId: string): { ok: true } | { ok: false; reason: string }`
  - `getRelativesOf(personId: string, people: Person[], relationships: Relationship[]): { parents: Person[]; spouses: Array<{ person: Person; relationship: Relationship }>; children: Person[]; siblings: Person[] }`
  - `formatFullName(person: Pick<Person, 'firstName' | 'lastName' | 'maidenName' | 'patronymic'>): string`
  - `formatShortName(person: Pick<Person, 'firstName' | 'lastName' | 'patronymic'>): string`
  - `getInitials(person: Pick<Person, 'firstName' | 'lastName' | 'patronymic'>): string`
  - `getMonogramPalette(personId: string): { bg: string; ring: string; text: string }`
  - `formatLifeDates(person: Pick<Person, 'birthDate' | 'deathDate' | 'isLiving'>): string`
  - `searchPeople(people: Person[], query: string): Person[]`
  - `validateBackupPayload(raw: unknown): { ok: true; payload: BackupPayloadV1 } | { ok: false; reason: string }`

- [ ] **Step 1: Write failing unit tests in `src/domain/graph.test.ts`**
  Cover:
  - `validateRelationshipAdd`: rejects self-link (`A === B`), rejects duplicate `parent_child`, rejects symmetric duplicate `spouse` (`A-B` when `B-A` exists), rejects direct and transitive parent-child cycles (`A -> B -> C`, then `C -> A`), rejects >2 parents for one child only? No — allow adoptive/step parents (do NOT artificially cap at 2), allow valid edges.
  - `getRelativesOf`: returns parents, spouses with relationship metadata, children, and deduplicated siblings (excluding self).
  - `formatFullName`: renders `Петрова (Иванова) Прасковья Степановна`, omits missing parts gracefully (e.g. only `Прасковья`).
  - `getInitials` & `getMonogramPalette`: deterministic 1–2 Cyrillic uppercase initials (`ПС` or `ПП`), warm archival palette object deterministic by `personId`.
  - `formatLifeDates`: handles living with birth year (`р. 1984`), deceased with both (`1918 — 1996`), approximate text (`около 1918 — 1996`), deceased without death year (`1918 — ?`), empty (`''`).
  - `searchPeople`: case-insensitive match across `firstName`, `lastName`, `maidenName`, `patronymic`, and `birthPlace`.
  - `validateBackupPayload`: accepts valid v1 backup, rejects wrong version, missing `firstName`, dangling relationship `personAId`/`personBId`, and backups containing a parent-child cycle (Review Focus #2).

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm test -- --run src/domain/graph.test.ts`
  Expected: FAIL (module `./graph` not found).

- [ ] **Step 3: Implement `src/domain/graph.ts`**
  Implement all exported functions using pure TypeScript with Russian error reasons (e.g. `'Нельзя связать человека с самим собой'`, `'Такая связь уже существует'`, `'Нельзя создать циклическую родственную связь'`). Keep curated warm archival monogram palettes (muted sage, antique terracotta, warm ochre, slate blue-grey, plum-taupe — all WCAG AA legible).

- [ ] **Step 4: Run test to verify it passes**
  Run: `npm test -- --run src/domain/graph.test.ts`
  Expected: All tests PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/domain/graph.ts src/domain/graph.test.ts
  git commit -m "feat: add family graph invariants, Russian formatters, and backup validation"
  ```

---

### Task 3: Deterministic Multi-Generation Tree Layout Engine

**Files:**
- Create: `src/domain/layout.ts`
- Test: `src/domain/layout.test.ts`

**Interfaces:**
- Consumes: `Person`, `Relationship`, `ViewMode`, `LayoutNode`, `SpouseEdge`, `ParentChildEdge`, `TreeLayout` from `src/domain/types.ts`
- Produces in `src/domain/layout.ts`:
  - `CARD_DIMENSIONS: Record<ViewMode, { width: number; height: number }>` (`photo`: `{ width: 204, height: 228 }`, `compact`: `{ width: 196, height: 92 }`)
  - `computeTreeLayout(people: Person[], relationships: Relationship[], mode: ViewMode): TreeLayout`

- [ ] **Step 1: Write failing layout & non-overlap tests in `src/domain/layout.test.ts`**
  Include a helper `assertNoOverlaps(nodes: LayoutNode[])` checking every pair `(a, b)` has zero bounding-box intersection. Write tests for:
  - Empty family (`[]`) -> returns empty `nodes`, `spouseEdges`, `parentChildEdges`, zero bounds.
  - Single person -> 1 node at generation 0 with `CARD_DIMENSIONS[mode]`.
  - Nuclear family (2 spouses + 5 children) -> spouses share generation `y` with a `spouseEdge`; all 5 children sit on generation `y + 1` centered beneath couple with `parentChildEdges` and zero overlaps.
  - **Remarriage + converging in-law lineages (Review Focus #3):** Person P has Spouse1 (with child C1) and Spouse2 (with child C2), AND Spouse2 has parents M2 & F2 in the same database -> M2 & F2 sit above Spouse2, P/Spouse1/Spouse2 share the same generation row, C1 & C2 sit below, and `assertNoOverlaps` passes.
  - Disconnected clusters (two unrelated branches) -> both render side-by-side with clear horizontal gap and zero overlaps.
  - `compact` mode produces smaller card height (`92`) than `photo` mode (`228`) with zero overlaps.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm test -- --run src/domain/layout.test.ts`
  Expected: FAIL (module `./layout` not found).

- [ ] **Step 3: Implement `src/domain/layout.ts`**
  Algorithm outline:
  1. Partition `people` into undirected connected components (over both `parent_child` and `spouse` edges), sorted deterministically (largest component first, then oldest birth year / name).
  2. Within each component, compute generation ranks via iterative constraint relaxation: `rank[child] = max(rank[child], rank[parent] + 1)` and spouses unified to the same generation (`max` of pair, bounded iterations for safety), then shift so `minRank = 0`.
  3. On each generation row, group spouses into adjacent horizontal chains (`[Spouse1, P, Spouse2]`) ordered by average parent `x` (barycenter heuristic) so edges cross minimally, then run a strict left-to-right collision-resolution sweep guaranteeing at least `HORIZONTAL_GAP` (`32px`) between distinct units and `COUPLE_GAP` (`18px`) between spouses.
  4. Place components side-by-side with `CLUSTER_GAP` (`96px`), compute smooth SVG anchor points for `spouseEdges` (horizontal bridge between adjacent spouses or gentle arc if separated by a second spouse) and `parentChildEdges` (originating from couple midpoint when child shares both spouses, or single parent bottom center when single parent).

- [ ] **Step 4: Run test to verify it passes**
  Run: `npm test -- --run src/domain/layout.test.ts`
  Expected: All tests PASS including `assertNoOverlaps` on all topologies.

- [ ] **Step 5: Commit**
  ```bash
  git add src/domain/layout.ts src/domain/layout.test.ts
  git commit -m "feat: add deterministic multi-generation family tree layout engine"
  ```

---

### Task 4: Portrait Compression, Sample Family, and Repository Adapters (Local Demo & Supabase)

**Files:**
- Create: `src/domain/sampleFamily.ts`
- Create: `src/services/imageCompression.ts`
- Create: `src/services/repository.ts`
- Create: `src/services/localDemoRepository.ts`
- Create: `src/services/supabaseRepository.ts`
- Test: `src/services/imageCompression.test.ts`, `src/services/repository.test.ts`

**Interfaces:**
- Consumes: `src/domain/types.ts`, `validateRelationshipAdd` & `validateBackupPayload` from `src/domain/graph.ts`
- Produces:
  - `SAMPLE_FAMILY_DATA: FamilyTreeData` (10 Russian relatives across 4 generations; explicitly includes **Прасковья Степановна Морозова (девичья Белова)** with `photoPath: null` so the user immediately sees a great-grandmother without a photo alongside relatives with bundled tasteful portrait SVGs/data URIs)
  - `compressPortraitFile(file: File, maxDimension?: number): Promise<{ blob: Blob; contentType: string; extension: 'webp' | 'jpg' }>`
  - `isSupabaseConfigured(env?: Record<string, string | undefined>): boolean`
  - `FamilyRepository`:
    - `mode: 'supabase' | 'demo'`
    - `getSession(): Promise<boolean>`
    - `signInWithCode(code: string): Promise<{ ok: true } | { ok: false; error: string }>`
    - `signOut(): Promise<void>`
    - `fetchTree(): Promise<FamilyTreeData>`
    - `updateSettings(patch: Partial<Pick<FamilySettings, 'familyTitle' | 'rootPersonId'>>): Promise<FamilySettings>`
    - `createPerson(input: PersonInput): Promise<Person>`
    - `updatePerson(id: string, patch: Partial<PersonInput>): Promise<Person>`
    - `deletePerson(id: string): Promise<void>`
    - `addRelationship(type: RelationshipType, personAId: string, personBId: string, meta?: SpouseMeta): Promise<Relationship>`
    - `deleteRelationship(id: string): Promise<void>`
    - `uploadPortrait(personId: string, blob: Blob, contentType: string, extension: string): Promise<string>`
    - `deletePortrait(photoPath: string): Promise<void>`
    - `resolvePortraitUrl(photoPath: string): Promise<string | null>`
    - `restoreBackup(payload: BackupPayloadV1): Promise<FamilyTreeData>`
    - `subscribe(handlers: { onChange: () => void; onStatus: (s: ConnectionStatus) => void }): () => void`
  - `createRepository(env?: Record<string, string | undefined>): FamilyRepository`

- [ ] **Step 1: Write failing tests in `src/services/imageCompression.test.ts` and `src/services/repository.test.ts`**
  Test assertions:
  - `compressPortraitFile`: rejects non-image MIME (`application/pdf`, `text/plain`) with Russian error `'Выберите файл изображения (JPG, PNG или WebP)'`; rejects zero-byte file (Review Focus #4); compresses valid image file using mocked canvas/Image to `<= 600px` blob.
  - `createRepository`: returns `mode === 'supabase'` whenever `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are both non-empty strings (Review Focus #5); returns `mode === 'demo'` only when absent.
  - `LocalDemoRepository`: loads `SAMPLE_FAMILY_DATA` (contains great-grandmother with `photoPath === null` and at least 3 relatives with photos), persists CRUD to `localStorage`, enforces cycle rejection on `addRelationship`, performs atomic `restoreBackup` (rejects invalid/cyclic backups without mutating current tree — Review Focus #2).
  - `SupabaseFamilyRepository` (with injected mock Supabase client):
    - `signInWithCode('secret')` calls `auth.signInWithPassword({ email, password: 'secret' })` and returns Russian error `'Неверный семейный код'` on auth error.
    - `resolvePortraitUrl('missing.webp')` returns `null` (never throws) when Storage `createSignedUrl` returns an error (Review Focus #1).
    - `restoreBackup(payload)` calls `supabase.rpc('restore_family_tree', { payload })` after validating payload.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `npm test -- --run src/services/imageCompression.test.ts src/services/repository.test.ts`
  Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `sampleFamily.ts`, `imageCompression.ts`, `repository.ts`, `localDemoRepository.ts`, `supabaseRepository.ts`**
  - In `SupabaseFamilyRepository`: map snake_case Postgres columns (`first_name`, `maiden_name`, `birth_date`, `death_date`, `is_living`, `birth_place`, `photo_path`, `person_a_id`, `person_b_id`, `family_title`, `root_person_id`) <-> camelCase domain types cleanly.
  - Cache signed URLs in memory for 50 minutes (signed for 60 minutes) and evict on portrait update/delete.
  - Subscribe to `postgres_changes` (`*`) on `family_settings`, `people`, `relationships` and emit status updates.

- [ ] **Step 4: Run tests to verify they pass**
  Run: `npm test -- --run src/services/`
  Expected: All tests PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/domain/sampleFamily.ts src/services/
  git commit -m "feat: add portrait compression, sample family, local demo, and Supabase repositories"
  ```

---

### Task 5: Supabase Schema, RLS Policies, Storage, GitHub Actions, and Setup Guide

**Files:**
- Create: `supabase/schema.sql`
- Create: `.github/workflows/deploy.yml`
- Create: `.github/workflows/supabase-keepalive.yml`
- Create: `README.md`
- Test: `supabase/schema.test.ts`

**Interfaces:**
- Produces SQL contract consumed by `SupabaseFamilyRepository`:
  - Tables: `public.family_settings`, `public.people`, `public.relationships`
  - Storage bucket: `portraits` (`public = false`)
  - RPCs: `public.ping() returns text`, `public.restore_family_tree(payload jsonb) returns void`

- [ ] **Step 1: Write failing schema invariant test `supabase/schema.test.ts`**
  Read `supabase/schema.sql` and assert:
  - `ENABLE ROW LEVEL SECURITY` appears for `family_settings`, `people`, and `relationships`.
  - Policies require `auth.role() = 'authenticated'` for `family_settings`, `people`, `relationships`, and `storage.objects` (`bucket_id = 'portraits'`).
  - `portraits` bucket is created with `public = false` (`false`).
  - `supabase_realtime` publication includes `family_settings`, `people`, and `relationships`.
  - `CREATE OR REPLACE FUNCTION public.ping()` exists with `GRANT EXECUTE ON FUNCTION public.ping() TO anon`.
  - `CREATE OR REPLACE FUNCTION public.restore_family_tree(payload jsonb)` exists with `SECURITY INVOKER` and `GRANT EXECUTE` to `authenticated` only (not `anon`).

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm test -- --run supabase/schema.test.ts`
  Expected: FAIL (`supabase/schema.sql` does not exist).

- [ ] **Step 3: Write `supabase/schema.sql`, `.github/workflows/deploy.yml`, `.github/workflows/supabase-keepalive.yml`, and `README.md`**
  - In `supabase/schema.sql`: include `updated_at` trigger, `CHECK (person_a_id <> person_b_id)`, unique indexes for `parent_child` (`(type, person_a_id, person_b_id)`) and symmetric `spouse` (`(LEAST(person_a_id, person_b_id), GREATEST(person_a_id, person_b_id)) WHERE type = 'spouse'`), strict RLS, private `portraits` bucket, Realtime publication, `ping()`, and transactional `restore_family_tree(payload jsonb)`.
  - In `.github/workflows/deploy.yml`: build with `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_FAMILY_AUTH_EMAIL` from GitHub repository Secrets/Variables and deploy `dist/` via `actions/upload-pages-artifact@v3` + `actions/deploy-pages@v4`.
  - In `.github/workflows/supabase-keepalive.yml`: `cron: '0 6 */5 * *'` + `workflow_dispatch`, safely exits 0 if secrets aren't set yet, otherwise `POST $VITE_SUPABASE_URL/rest/v1/rpc/ping`.
  - In `README.md`: crisp step-by-step Russian guide for connecting Supabase in 3 minutes (create project -> paste `supabase/schema.sql` -> create 1 family user whose password is the family code -> add GitHub Secrets -> re-run deploy).

- [ ] **Step 4: Run test to verify it passes**
  Run: `npm test -- --run supabase/schema.test.ts`
  Expected: All assertions PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add supabase/ .github/ README.md
  git commit -m "feat: add Supabase schema with RLS/RPC, GitHub Pages deploy, and keep-alive workflows"
  ```

---

### Task 6: Warm Archival UI Components, Hook, and Interactive Tree Workspace

**Files:**
- Create: `src/hooks/useFamilyTree.ts`
- Create: `src/components/AuthGate.tsx`
- Create: `src/components/PersonCard.tsx`
- Create: `src/components/TreeCanvas.tsx`
- Create: `src/components/Toolbar.tsx`
- Create: `src/components/PersonDrawer.tsx`
- Create: `src/components/PersonFormModal.tsx`
- Create: `src/components/BackupModal.tsx`
- Create: `src/components/DemoSetupModal.tsx`
- Modify: `src/App.tsx`, `src/index.css`
- Test: `src/components/App.test.tsx`

**Interfaces:**
- Consumes: `src/domain/types.ts`, `src/domain/graph.ts`, `src/domain/layout.ts`, `src/services/repository.ts`, `src/services/imageCompression.ts`
- Produces: Complete interactive Russian application rendered by `App` (accepting optional `repository?: FamilyRepository` prop for clean deterministic testing).

- [ ] **Step 1: Write failing UI & integration tests in `src/components/App.test.tsx`**
  Cover all user-visible flows and Review Focus items:
  1. **Closed Supabase Passcode Gate (Review Focus #5):** With a mocked `mode: 'supabase'` repository where `getSession() => false`, `App` renders «Семейный код» input and «Войти», does NOT render any demo family names or demo banner; submitting wrong code shows Russian error; submitting right code unlocks tree.
  2. **Photo & No-Photo Rendering + Fallback (Review Focus #1):** Renders great-grandmother without photo as an archival monogram medallion (`ПМ` / initials) with no `<img>`; when a relative WITH a photo triggers `img` `error`, seamlessly switches to monogram medallion with zero broken image elements.
  3. **View Mode Toggle & Missing-Photo Filter:** Clicking «Без фото» switches canvas to compact mode; clicking filter «Без фото» highlights/filters relatives lacking portraits.
  4. **Quick-Add Relative Flow:** Clicking a person opens `PersonDrawer`, clicking «+ Ребёнок» opens `PersonFormModal` pre-wired to that parent, saving creates person + `parent_child` link and renders the new card on canvas.
  5. **Invalid Photo Upload Handling (Review Focus #4):** Uploading a `.pdf` file in `PersonFormModal` shows Russian validation error and keeps modal usable.
  6. **Backup Restore Confirmation:** Opening Backup modal and loading a valid JSON shows destructive replace confirmation before calling `restoreBackup`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm test -- --run src/components/App.test.tsx`
  Expected: FAIL (components/props not implemented yet).

- [ ] **Step 3: Implement `useFamilyTree.ts` and all UI components**
  Design & UX details:
  - **Warm Archival / Heirloom aesthetic:** warm parchment `#FAF7F2` background with subtle archival dot/linen texture, ivory `#FFFDF9` cards with soft elevation and `#E5DDD0` hairline borders, Cormorant Garamond serif headings/names paired with Inter sans-serif metadata, muted sage `#4F6B5A` primary buttons and antique gold `#B8935A` accents.
  - **`PersonCard`:**
    - `photo` mode: 84×84 circular portrait frame (or circular archival monogram medallion with double antique ring when no photo or image fails), serif name + maiden name subtitle, life dates, subtle small badge if deceased or missing photo in filter mode. Equal card dimensions whether photo exists or not!
    - `compact` («Без фото») mode: crisp horizontal archival card with compact 40×40 monogram disc, name, maiden name, and years — ideal for scanning wide multi-generation trees.
  - **`TreeCanvas`:** Pointer drag pan, wheel zoom, pinch-to-zoom (two-pointer gesture tracking), floating bottom-right controls (`+`, `−`, `По размеру`, `По центру`), smooth CSS transform transition when jumping to a searched person, SVG cubic Bézier connectors beneath cards, welcoming empty state with «Добавить первого родственника».
  - **`PersonDrawer`:** Desktop right slide-over panel / mobile bottom sheet (`max-h-[85vh] overflow-y-auto`), portrait or large monogram medallion, full info, clickable relative chips (jump directly to that relative), one-tap «+ Родитель», «+ Супруг(а)», «+ Ребёнок», «Редактировать», «Удалить» (with confirmation showing linked relatives count).
  - **`Toolbar`:** Mobile-responsive top bar with inline editable family title, instant search dropdown, segmented toggle («С фото» / «Без фото»), filter toggle («Все» / «Без фото»), «+ Добавить», backup menu, realtime status dot, and «Выйти» (plus subtle «Демо-режим • Подключить Supabase» pill ONLY when `repository.mode === 'demo'`).

- [ ] **Step 4: Run full test suite and TypeScript build**
  Run: `npm test -- --run && npm run build`
  Expected: All unit & UI integration tests PASS; `tsc` and `vite build` succeed cleanly with zero warnings/errors.

- [ ] **Step 5: Commit**
  ```bash
  git add src/
  git commit -m "feat: build heirloom family tree UI, auth gate, canvas, and person management"
  ```

---

### Task 7: Verification, Visual Inspection, Git Push, and GitHub Pages Deployment

**Files:**
- Verify all files in `C:\Users\lux_gero\.gemini\antigravity\scratch\family-tree`

- [ ] **Step 1: Run full verification suite**
  Run: `npm test -- --run && npx tsc --noEmit && npm run build`
  Expected: 100% tests pass, zero TypeScript errors, clean production bundle in `dist/`.

- [ ] **Step 2: Visual browser verification (desktop & mobile)**
  Start local preview (`npm run preview`) and inspect with the browser subagent:
  - Verify Demo family tree renders cleanly with zero overlapping cards.
  - Verify great-grandmother without photo renders as a dignified archival monogram card aligned with photo cards.
  - Toggle «Без фото» compact view and «Без фото» filter.
  - Click a person, inspect drawer, test adding a relative, and verify mobile viewport (`390×844`) layout.
  - Fix any visual/layout polish issues found, re-test, and commit.

- [ ] **Step 3: Push repository to GitHub and deploy GitHub Pages**
  - Create or connect GitHub remote repository (checking credentials/auth cleanly — if GitHub authentication or repo creation requires user confirmation/token, report clearly without bypassing access controls).
  - Push `main` branch (`git push -u origin main`).
  - Trigger/verify `.github/workflows/deploy.yml` and GitHub Pages publication.
  - Verify the live `https://<username>.github.io/<repo>/` URL loads and renders cleanly.
