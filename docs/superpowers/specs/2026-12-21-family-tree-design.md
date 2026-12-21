# Семейное древо — Design Specification

**Date:** 2026-12-21  
**Status:** Ready for user approval (builder review completed)  
**Target Repository Path:** `C:\Users\lux_gero\.gemini\antigravity\scratch\family-tree`

---

## 1. Intent & The Why

A warm, heirloom-quality web application hosted on GitHub Pages that allows an extended family to collaboratively preserve, explore, and grow their family tree together in real time.

A core motivating insight from the user: **photos must be optional per person, and relatives without photos (for example, a great-grandmother whose photograph has not survived) must look just as dignified, intentional, and harmonious on the tree as relatives with photos.** Missing photos are a natural part of family history—not an error state or an "incomplete" card.

Because relatives span generations and devices (especially smartphones), entering the site must be effortless (a single shared family passcode, no individual registration), while still keeping all family names, dates, stories, and photos strictly private from strangers who might stumble upon the public GitHub Pages URL or Git repository.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Closed family access by a single family code («вход по коду»):**
   - Both viewing and editing require entering the family code.
   - No family data (names, dates, notes, relationships, or photos) is exposed in the frontend bundle, public Git repo, or unauthenticated API responses.
2. **Real-time collaborative editing:**
   - Any signed-in relative can add, edit, or delete family members, link relationships, and upload/replace/remove portrait photos.
   - Updates synchronize live across all open sessions without manual page refreshes.
3. **First-class support for people WITH and WITHOUT photos:**
   - Every person's portrait photo is optional.
   - People **with** a photo display a crisp portrait (automatically resized & compressed client-side before upload).
   - People **without** a photo display a dignified typographic monogram/initials medallion styled in warm archival tones matching the rest of the card (no generic grey silhouettes, no broken image icons, no uneven card heights).
   - A global display mode switch lets relatives view the tree **«С фото»** (portraits + monograms for those without) or **«Без фото (компактно)»** (clean text/monogram-only compact on-screen mode for scanning wide multi-generation trees).
4. **Culturally natural Russian-language family records:**
   - Full Russian UI (`ru`).
   - Person fields: Фамилия (last name), Девичья фамилия (maiden/birth surname, optional), Имя (first name), Отчество (patronymic, optional), Пол (optional, for respectful Russian labels), Дата рождения (supports exact date or approximate/year-only text such as `1924` or `около 1918`), Жив(а) / Дата ухода (supports exact or approximate text), Место рождения, Биография / воспоминания (notes), Фото (optional).
   - Relationships: parents, children, spouses/partners (including multiple marriages/remarriages, with optional marriage status/years), and automatically inferred siblings from shared parents.
5. **Interactive, mobile-friendly unified visual tree:**
   - **Unified full-graph canvas** (Builder Call): renders all people in the family simultaneously on one pannable/zoomable canvas (designed for typical extended families of ~10–300 people), including converging in-law lineages and multiple disconnected branches laid out neatly side-by-side without overlapping nodes.
   - Smooth pan & zoom canvas (mouse drag, wheel zoom, pinch-to-zoom on touch screens, zoom controls, fit-to-screen, center-on-tree/root).
   - Editable family header title (e.g., «Семья Ивановых») and optional designated focal/root person stored in `family_settings`.
   - Instant search by name, maiden name, or birthplace with smooth jump & highlight on the tree.
   - Tap/click a person to inspect full biography and trigger quick actions: edit, upload/remove photo, add parent, add child, add spouse, or delete (with confirmation).
6. **GitHub Pages deployment + turnkey Supabase setup:**
   - Automated GitHub Pages deployment via GitHub Actions.
   - Turnkey Supabase SQL migration (`supabase/schema.sql`) setting up tables, RLS, Realtime, private Storage bucket, a transactional `restore_family_tree(payload jsonb)` RPC, and a zero-data `ping()` RPC.
   - Automated keep-alive GitHub Actions cron workflow (every 5 days) calling `ping()` so Supabase free tier does not auto-pause during quiet weeks between family visits.
   - JSON backup export/import inside the authenticated app so the family always retains a portable copy of their tree data (metadata-only snapshot; atomic replace on import via Postgres RPC with confirmation modal and automatic monogram fallback if a Storage photo is absent).

### Non-Goals (v1)
- Individual user accounts, email sign-up flows, or role-based permissions (everyone with the family code has equal view & edit access).
- Multi-photo albums or video galleries per person (v1 supports one primary portrait photo per person).
- GEDCOM import/export (v1 uses structured JSON export/import; GEDCOM may be added later).
- Dedicated print tiling, PDF, or raster/vector image export (v1 «Без фото (компактно)» is an on-screen overview mode; print/export can be added in v2 if needed).
- In-app chat, comments, or notifications feed.

### Anti-Goals (Failure Modes to Avoid)
- **Fake client-side passcode:** Never hardcode the family code in JS or leave Supabase tables/storage readable by `anon`. Security must be enforced server-side via Supabase Auth + RLS.
- **Second-class cards for ancestors without photos:** Cards without photos must never look broken, hollow, or misaligned compared to cards with photos.
- **Desktop-only or brittle tree canvas:** Unusable touch navigation, clipped modals on phones, or tangled/overlapping connector lines when a family has remarriages or 5+ children.
- **Bloated raw photo uploads:** Uploading raw 5–10 MB phone photos directly without client-side compression/resizing.

---

## 3. Constraints

- **Static Hosting:** GitHub Pages (`https://<username>.github.io/<repo>/`). Must work cleanly under a repository subpath (Vite `base` configuration; no server-side URL rewrites required).
- **Backend Tier:** Supabase Free Tier (Postgres + Auth + Realtime + Storage; no credit card required).
- **Server-side Passcode Architecture («вход по коду»):**
  - The user sees **only** a single «Семейный код» input screen (no email field, no signup button).
  - Under the hood, the app authenticates against Supabase Auth via `signInWithPassword({ email: VITE_FAMILY_AUTH_EMAIL, password: enteredCode })`, where the family owner creates one dedicated Auth user in Supabase whose password *is* the family code.
  - The family code is never stored in source code, environment variables, or Git.
  - Session persists in browser storage (remembered on the relative's device until they click «Выйти» or the family code is rotated).
  - Every Postgres table (`people`, `relationships`) and the private Storage bucket (`portraits`, `public = false`) enforces strict RLS: `auth.role() = 'authenticated'`. Unauthenticated (`anon`) requests receive zero rows and cannot read or write Storage objects.
  - Portrait images are loaded via short-lived signed URLs (`createSignedUrl`) or authenticated Storage downloads so photo URLs are never publicly guessable.
- **Demo / Preview Fallback (Builder Call — clearly flagged for user check):**
  - When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are **configured**, the app runs strictly in **Closed Supabase Passcode Mode** with zero demo data and zero bypass.
  - When Supabase env vars are **not yet configured** (e.g., immediately after initial GitHub Pages deployment before the owner connects their Supabase project), the app runs in a clearly badged **«Демо-режим (локально)»** using `localStorage` and a tasteful 4-generation Russian sample family (including a great-grandmother without a photo alongside relatives with photos), plus a built-in setup checklist showing how to connect Supabase and switch to private live family mode.
- **Keep-Alive without Data Leaks:**
  - A `public.ping()` SQL function returning `'ok'` (`SECURITY INVOKER`, granted to `anon`) allows a scheduled GitHub Actions workflow every 5 days to keep the Supabase free project awake without exposing any table data.
- **Language:** Russian (`ru`) for all UI text, validation messages, sample data, and user-facing setup documentation.

---

## 4. Approaches Considered

| Approach | How It Works | Trade-offs | Outcome |
|---|---|---|---|
| **1. GitHub Pages (React + Vite) + Supabase** | Static SPA on GitHub Pages; Supabase Postgres + Realtime + private Storage + Auth-backed single family passcode; optional 5-day GitHub Actions keep-alive ping. | Real server-side security even with a public repo; 1 GB free file storage without a credit card; clean SQL relations. Free tier pauses after 7 idle days unless keep-alive ping is enabled. | **Selected by user** |
| **2. GitHub Pages (React + Vite) + Firebase (Firestore + Auth)** | Static SPA on GitHub Pages; Firestore `onSnapshot` realtime sync + Auth-backed family passcode. | Never pauses from inactivity; built-in offline cache. Firebase Storage now requires Blaze plan (credit card), forcing compressed base64 portraits inside Firestore documents. | Not selected |
| **3. GitHub Pages + Cloudflare Workers + D1** | Static SPA talking to a custom Cloudflare Worker API backed by SQLite (D1). | Full API control, no pause. Requires deploying and maintaining a separate backend service and lacks out-of-the-box Realtime push. | Not selected |

---

## 5. Decisions Made & Builder Calls

### Decided by the User
- **Audience:** Extended family / relatives.
- **Optional photos:** Cards with photos and cards without photos (such as a great-grandmother with no surviving photo) must coexist seamlessly and respectfully.
- **Collaboration model:** Live shared editing directly on the website so relatives see each other's additions and photos in real time.
- **Privacy & access:** Closed family access protected by a family code («1 по коду») — both viewing and editing require the code.
- **Stack & hosting:** Supabase backend + Git repo + deployed to GitHub Pages.

### Proposed & Accepted / Builder Calls (for User Verification)
- **Card fields & flexible dates:** Include maiden name (`девичья фамилия`), patronymic (`отчество`), birthplace, biography/notes, and free-form/flexible birth & death date fields (e.g., `1924`, `около 1918`, `12.05.1952`) because exact dates for older generations are often unknown.
- **View modes:** Support both **«С фото»** (portraits + archival monogram medallions for photo-less relatives) and **«Без фото (компактно)»** (text/monogram compact view across the whole tree), plus a quick filter to find relatives without photos.
- **Visual design direction:** Warm Archival / Heirloom aesthetic — warm linen/parchment canvas, deep forest-charcoal ink, muted sage and soft antique gold accents, refined serif typography for names paired with clean legible sans-serif for dates and UI controls, smooth organic curved connector lines.
- **Client-side photo processing:** Automatic client-side resize/crop & compression (max 600×600px WebP/JPEG, ~50–80 KB) before upload to keep mobile loading fast and maximize free-tier storage capacity.
- **Data portability (Builder Call):** Authenticated metadata-only JSON backup export (`family_settings`, `people`, `relationships`) and atomic replace-all import via a transactional Postgres RPC (`restore_family_tree`) behind an explicit confirmation modal. Missing Storage portraits on restore gracefully fall back to monogram medallions without errors.
- **Unified full-tree view & scale (Builder Call):** Display all relatives simultaneously on one interactive canvas (target scale ~10–300 people) rather than a focal-person-only hourglass, so relatives immediately see the entire family including in-laws and side branches.
- **On-screen compact view only in v1 (Builder Call):** «Без фото (компактно)» is designed for on-screen overview; dedicated print/PDF/PNG export is deferred from v1.
- **Demo mode before Supabase keys are added:** Allows the user to immediately inspect, test, and show the live GitHub Pages site before creating a Supabase account, while strictly disabling Demo mode the moment Supabase credentials are configured.
- **Project directory:** `C:\Users\lux_gero\.gemini\antigravity\scratch\family-tree`.

---

## 6. High-Level Data & Functional Architecture

### Core Data Model (Supabase Postgres)
1. **`family_settings`** (singleton row, `id = 1`)
   - `id` (`integer`, PK, `CHECK (id = 1)`)
   - `family_title` (`text`, not null, default `'Семейное древо'`)
   - `root_person_id` (`uuid`, nullable, FK -> `people.id` `ON DELETE SET NULL`)
   - `updated_at` (`timestamptz`, default `now()`)
2. **`people`**
   - `id` (`uuid`, PK, default `gen_random_uuid()`)
   - `first_name` (`text`, required)
   - `last_name` (`text`, optional — some early ancestors may only have first name/patronymic known)
   - `maiden_name` (`text`, optional)
   - `patronymic` (`text`, optional)
   - `gender` (`text`, `'female' | 'male' | 'other' | null`)
   - `birth_date` (`text`, optional — supports exact or approximate strings like `1924`, `около 1918`, `14.03.1956`)
   - `death_date` (`text`, optional)
   - `is_living` (`boolean`, default `true`)
   - `birth_place` (`text`, optional)
   - `bio` (`text`, optional)
   - `photo_path` (`text`, optional — path inside private `portraits` bucket, or `null` when no photo exists)
   - `created_at` (`timestamptz`), `updated_at` (`timestamptz`)
3. **`relationships`**
   - `id` (`uuid`, PK, default `gen_random_uuid()`)
   - `type` (`text`, `'parent_child' | 'spouse'`)
   - `person_a_id` (`uuid`, FK -> `people.id` `ON DELETE CASCADE`) — for `parent_child`, this is the **parent**; for `spouse`, one partner
   - `person_b_id` (`uuid`, FK -> `people.id` `ON DELETE CASCADE`) — for `parent_child`, this is the **child**; for `spouse`, the other partner
   - `meta` (`jsonb`, optional — e.g. `{ status: 'married' | 'divorced' | 'widowed', year: '1978' }`)
   - `created_at` (`timestamptz`)
   - Constraints: `person_a_id <> person_b_id`; unique constraint preventing duplicate edges of the same type between the same pair (and canonicalized pair ordering or unique symmetric check for `spouse`).
4. **RPC Functions**
   - `public.ping() returns text` — returns `'ok'`, granted to `anon` for the 5-day GitHub Actions keep-alive cron without exposing any table data.
   - `public.restore_family_tree(payload jsonb) returns void` — `SECURITY INVOKER` (requires `authenticated`), atomically replaces `relationships`, `people`, and `family_settings` inside a single Postgres transaction after validating structure.

### Core User Flows
1. **Passcode Gate (`AuthGate`):** Single centered heirloom card with title, «Семейный код» input, show/hide toggle, and «Войти» button. Clear Russian error on wrong code. Persists session across reloads; header includes «Выйти».
2. **Tree Workspace (`TreeCanvas`):**
   - Top toolbar: Editable family title, Search input (instant dropdown + pan/zoom focus), View toggle («С фото» / «Без фото»), Filter («Все» / «Без фото — заполнить»), «+ Добавить человека», Backup menu (Export/Import JSON), «Выйти».
   - Interactive unified full-graph canvas with multi-generation tree, couple groupings, curved parent-child connectors, zoom controls (`+`, `−`, `По размеру`), and empty-state onboarding when the tree has 0 people.
3. **Person Drawer / Modal (`PersonSheet` & `PersonForm`):**
   - Clicking any card opens a side drawer (desktop) / bottom sheet (mobile) showing full portrait or monogram medallion, full name (with maiden name), dates, birthplace, biography, and clickable chips for parents, spouses, siblings, and children.
   - Quick-add buttons directly from any person: «+ Родитель», «+ Супруг(а)», «+ Ребёнок» (pre-wiring the relationship automatically so non-technical relatives don't have to manage abstract edges!).
   - Edit form with optional drag-and-drop / camera-roll photo uploader (with instant preview, auto-compression, and «Удалить фото» button).
   - Delete confirmation modal warning which links will be removed.
4. **Realtime Sync:**
   - Subscribes to `postgres_changes` on `family_settings`, `people`, and `relationships`.
   - Shows a subtle live connection indicator («Онлайн • синхронизировано» / «Переподключение...»).
   - Reconciles incoming inserts/updates/deletes cleanly without clobbering an open form.
   - When a signed Storage URL fails to load (e.g., deleted/missing file after backup restore), gracefully falls back to the person's monogram medallion.

---

## 7. What Is Left to the Builder

- Exact choice of tree layout algorithm (deterministic custom generation-rank/couple-unit layout engine or vetted family-graph layout library) — must cleanly handle remarriages, single parents, missing parents, and disconnected clusters without overlapping nodes.
- Specific React component structure, state store implementation, CSS/Tailwind styling tokens, and typography pairing (using Google Fonts with full Cyrillic support).
- Image compression utility implementation (Canvas API -> WebP with JPEG fallback).
- Comprehensive automated tests (relationship invariants such as cycle prevention, layout geometry non-overlap checks, data adapter tests, and UI component tests).
- Git initialization, GitHub repository push, and GitHub Pages deployment setup (including verifying the live deployed build).
