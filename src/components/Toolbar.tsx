import { useMemo, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Database,
  Download,
  ImageOff,
  LogOut,
  Moon,
  Pencil,
  Search,
  Sun,
  UserPlus,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { formatFullName, formatLifeDates, searchPeople } from '../domain/graph';
import type { ConnectionStatus, Person, PhotoFilter, ViewMode } from '../domain/types';
import type { Theme } from '../hooks/useTheme';

interface ToolbarProps {
  familyTitle: string;
  people: Person[];
  mode: 'supabase' | 'demo';
  status: ConnectionStatus;
  theme: Theme;
  viewMode: ViewMode;
  photoFilter: PhotoFilter;
  onToggleTheme: () => void;
  onUpdateTitle: (title: string) => Promise<void>;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangePhotoFilter: (filter: PhotoFilter) => void;
  onJumpToPerson: (personId: string) => void;
  onAddPerson: () => void;
  onOpenBackup: () => void;
  onOpenDemoSetup: () => void;
  onSignOut: () => void;
}

export function Toolbar({
  familyTitle,
  people,
  mode,
  status,
  theme,
  viewMode,
  photoFilter,
  onToggleTheme,
  onUpdateTitle,
  onChangeViewMode,
  onChangePhotoFilter,
  onJumpToPerson,
  onAddPerson,
  onOpenBackup,
  onOpenDemoSetup,
  onSignOut,
}: ToolbarProps) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(familyTitle);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const matches = useMemo(() => searchPeople(people, query).slice(0, 7), [people, query]);
  const missingPhotoCount = useMemo(
    () => people.filter((p) => !p.photoPath).length,
    [people],
  );

  const handleSaveTitle = async () => {
    const clean = draftTitle.trim() || 'Семейное древо';
    setEditingTitle(false);
    if (clean !== familyTitle) {
      await onUpdateTitle(clean);
    }
  };

  const statusMeta =
    status === 'connected'
      ? { label: 'Онлайн', dot: 'bg-[var(--accent-sage)]', icon: Wifi }
      : status === 'connecting'
        ? { label: 'Подключение…', dot: 'bg-[#C49A45]', icon: Wifi }
        : status === 'demo'
          ? { label: 'Демо-режим', dot: 'bg-[var(--accent-gold)]', icon: Database }
          : { label: 'Нет связи', dot: 'bg-[var(--danger-solid)]', icon: WifiOff };

  return (
    <header className="relative z-20 bg-[var(--bg-card-translucent)] backdrop-blur border-b border-[var(--border-warm)] px-3 sm:px-5 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Editable Family Title + Status */}
        <div className="flex items-center gap-2.5 min-w-0">
          {editingTitle ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveTitle();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                aria-label="Название семейного древа"
                className="font-serif-heirloom text-xl font-semibold px-2.5 py-0.5 rounded-lg border border-[var(--accent-sage)] bg-[var(--bg-input)] text-[var(--ink-primary)] focus:outline-none w-48 sm:w-64"
                autoFocus
              />
              <button
                type="submit"
                aria-label="Сохранить название"
                className="p-1.5 rounded-lg bg-[var(--accent-sage)] text-white cursor-pointer"
              >
                <Check className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftTitle(familyTitle);
                  setEditingTitle(false);
                }}
                aria-label="Отменить"
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftTitle(familyTitle);
                setEditingTitle(true);
              }}
              title="Нажмите, чтобы изменить название семьи"
              className="group flex items-center gap-1.5 text-left min-w-0 cursor-pointer"
            >
              <h1 className="font-serif-heirloom text-2xl font-semibold text-[var(--ink-primary)] truncate">
                {familyTitle}
              </h1>
              <Pencil className="w-3.5 h-3.5 text-[var(--ink-gold)] opacity-60 group-hover:opacity-100 shrink-0" />
            </button>
          )}

          {mode === 'demo' ? (
            <button
              type="button"
              onClick={onOpenDemoSetup}
              className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-[var(--badge-warm-bg)] text-[var(--badge-warm-text)] border border-[var(--badge-warm-border)] hover:opacity-90 transition cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full bg-[var(--accent-gold)]" />
              Демо-режим • Подключить Supabase
            </button>
          ) : (
            <span
              className="hidden md:inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)] px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-warm)]"
              title="Статус синхронизации"
            >
              <span className={`w-2 h-2 rounded-full ${statusMeta.dot}`} />
              {statusMeta.label}
            </span>
          )}
        </div>

        {/* Center: Search */}
        <div className="relative flex-1 min-w-[180px] max-w-xs order-3 sm:order-2">
          <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
            placeholder="Поиск по имени, фамилии, городу…"
            aria-label="Поиск родственников"
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-xl border border-[var(--border-input)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:outline-none focus:border-[var(--accent-sage)] focus:ring-2 focus:ring-[var(--accent-sage)]/20"
          />
          {searchFocused && query.trim().length > 0 && (
            <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-warm)] shadow-lg overflow-hidden z-40">
              {matches.length === 0 ? (
                <p className="px-3.5 py-2.5 text-xs text-[var(--ink-muted)]">Никого не найдено</p>
              ) : (
                <ul className="divide-y divide-[var(--border-soft)]">
                  {matches.map((person) => (
                    <li key={person.id}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onJumpToPerson(person.id);
                          setQuery('');
                          setSearchFocused(false);
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-[var(--bg-elevated)] transition cursor-pointer"
                      >
                        <p className="text-sm font-medium text-[var(--ink-primary)] truncate">
                          {formatFullName(person)}
                        </p>
                        <p className="text-xs text-[var(--ink-muted)] truncate">
                          {[formatLifeDates(person), person.birthPlace].filter(Boolean).join(' • ') ||
                            'Без дат'}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Right: View toggle, missing-photo filter, add, backup, theme, signout */}
        <div className="flex items-center gap-1.5 sm:gap-2 order-2 sm:order-3">
          {/* View mode toggle: С фото / Без фото */}
          <div
            role="group"
            aria-label="Режим отображения"
            className="inline-flex rounded-xl bg-[var(--bg-elevated)] p-0.5 border border-[var(--border-warm)]"
          >
            <button
              type="button"
              aria-label="С фото"
              onClick={() => onChangeViewMode('photo')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                viewMode === 'photo'
                  ? 'bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">С фото</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('compact')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                viewMode === 'compact'
                  ? 'bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <CameraOff className="w-3.5 h-3.5" />
              <span>Без фото</span>
            </button>
          </div>

          {/* Missing photo filter */}
          <button
            type="button"
            onClick={() =>
              onChangePhotoFilter(photoFilter === 'all' ? 'missing_photo' : 'all')
            }
            title="Подсветить родственников, у которых пока нет фото"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
              photoFilter === 'missing_photo'
                ? 'bg-[var(--badge-warm-bg)] text-[var(--badge-warm-text)] border-[var(--badge-warm-border)]'
                : 'bg-[var(--bg-card)] text-[var(--ink-secondary)] border-[var(--border-warm)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <ImageOff className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Нет фото</span>
            <span className="text-[11px] opacity-80">({missingPhotoCount})</span>
          </button>

          {/* Add person */}
          <button
            type="button"
            onClick={onAddPerson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-dark)] text-[#FFFDF9] text-xs sm:text-sm font-medium transition shadow-xs cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span className="hidden sm:inline">Добавить</span>
          </button>

          {/* Backup export/import */}
          <button
            type="button"
            onClick={onOpenBackup}
            title="Резервная копия JSON"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] text-xs font-medium text-[var(--ink-secondary)] transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Копия</span>
          </button>

          {/* Theme toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Переключить на светлую тему' : 'Переключить на тёмную тему'}
            title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            className="p-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] text-[var(--ink-secondary)] transition cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-[var(--accent-gold)]" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          {/* Sign out (only in closed Supabase mode) */}
          {mode === 'supabase' && (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Выйти"
              title="Выйти из семейного архива"
              className="p-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-card)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] text-[var(--ink-muted)] transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile demo link */}
      {mode === 'demo' && (
        <div className="mt-2 md:hidden flex items-center justify-between text-xs bg-[var(--badge-warm-bg)] text-[var(--badge-warm-text)] px-3 py-1.5 rounded-lg border border-[var(--badge-warm-border)]">
          <span>Локальный демо-режим</span>
          <button
            type="button"
            onClick={onOpenDemoSetup}
            className="underline font-medium cursor-pointer"
          >
            Подключить Supabase
          </button>
        </div>
      )}
    </header>
  );
}
