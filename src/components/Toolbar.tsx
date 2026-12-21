import { useMemo, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Database,
  Download,
  ImageOff,
  LogOut,
  Pencil,
  Search,
  UserPlus,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { formatFullName, formatLifeDates, searchPeople } from '../domain/graph';
import type { ConnectionStatus, Person, PhotoFilter, ViewMode } from '../domain/types';

interface ToolbarProps {
  familyTitle: string;
  people: Person[];
  mode: 'supabase' | 'demo';
  status: ConnectionStatus;
  viewMode: ViewMode;
  photoFilter: PhotoFilter;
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
  viewMode,
  photoFilter,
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
      ? { label: 'Онлайн', dot: 'bg-[#4F6B5A]', icon: Wifi }
      : status === 'connecting'
        ? { label: 'Подключение…', dot: 'bg-[#C49A45]', icon: Wifi }
        : status === 'demo'
          ? { label: 'Демо-режим', dot: 'bg-[#B8935A]', icon: Database }
          : { label: 'Нет связи', dot: 'bg-[#A63D33]', icon: WifiOff };

  return (
    <header className="relative z-20 bg-[#FFFDF9]/95 backdrop-blur border-b border-[#E5DDD0] px-3 sm:px-5 py-2.5">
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
                className="font-serif-heirloom text-xl font-semibold px-2.5 py-0.5 rounded-lg border border-[#4F6B5A] bg-[#FAF7F2] text-[#1F2A24] focus:outline-none w-48 sm:w-64"
                autoFocus
              />
              <button
                type="submit"
                aria-label="Сохранить название"
                className="p-1.5 rounded-lg bg-[#4F6B5A] text-white cursor-pointer"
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
                className="p-1.5 rounded-lg text-[#5A645E] hover:bg-[#F4EFE6] cursor-pointer"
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
              <h1 className="font-serif-heirloom text-2xl font-semibold text-[#1F2A24] truncate">
                {familyTitle}
              </h1>
              <Pencil className="w-3.5 h-3.5 text-[#9B8A72] opacity-60 group-hover:opacity-100 shrink-0" />
            </button>
          )}

          {mode === 'demo' ? (
            <button
              type="button"
              onClick={onOpenDemoSetup}
              className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-[#F5EAD8] text-[#7A5724] border border-[#E2CCA6] hover:bg-[#EEDEC2] transition cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full bg-[#B8935A]" />
              Демо-режим • Подключить Supabase
            </button>
          ) : (
            <span
              className="hidden md:inline-flex items-center gap-1.5 text-xs text-[#5A645E] px-2.5 py-1 rounded-full bg-[#F4EFE6] border border-[#E5DDD0]"
              title="Статус синхронизации"
            >
              <span className={`w-2 h-2 rounded-full ${statusMeta.dot}`} />
              {statusMeta.label}
            </span>
          )}
        </div>

        {/* Center: Search */}
        <div className="relative flex-1 min-w-[180px] max-w-xs order-3 sm:order-2">
          <Search className="w-4 h-4 text-[#8A7F70] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
            placeholder="Поиск по имени, фамилии, городу…"
            aria-label="Поиск родственников"
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-xl border border-[#E2D8C8] bg-[#FAF7F2] text-[#1F2A24] placeholder:text-[#8E9590] focus:outline-none focus:border-[#4F6B5A] focus:ring-2 focus:ring-[#4F6B5A]/20"
          />
          {searchFocused && query.trim().length > 0 && (
            <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-[#FFFDF9] border border-[#E5DDD0] shadow-lg overflow-hidden z-40">
              {matches.length === 0 ? (
                <p className="px-3.5 py-2.5 text-xs text-[#6C7770]">Никого не найдено</p>
              ) : (
                <ul className="divide-y divide-[#F0E9DC]">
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
                        className="w-full text-left px-3.5 py-2 hover:bg-[#F4EFE6] transition cursor-pointer"
                      >
                        <p className="text-sm font-medium text-[#1F2A24] truncate">
                          {formatFullName(person)}
                        </p>
                        <p className="text-xs text-[#6C7770] truncate">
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

        {/* Right: View toggle, missing-photo filter, add, backup, signout */}
        <div className="flex items-center gap-1.5 sm:gap-2 order-2 sm:order-3">
          {/* View mode toggle: С фото / Без фото */}
          <div
            role="group"
            aria-label="Режим отображения"
            className="inline-flex rounded-xl bg-[#F4EFE6] p-0.5 border border-[#E5DDD0]"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('photo')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                viewMode === 'photo'
                  ? 'bg-[#FFFDF9] text-[#1F2A24] shadow-xs'
                  : 'text-[#5A645E] hover:text-[#1F2A24]'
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
                  ? 'bg-[#FFFDF9] text-[#1F2A24] shadow-xs'
                  : 'text-[#5A645E] hover:text-[#1F2A24]'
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
                ? 'bg-[#F5EAD8] text-[#7A5724] border-[#D8BC8E]'
                : 'bg-[#FFFDF9] text-[#4A554F] border-[#E5DDD0] hover:bg-[#F4EFE6]'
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#4F6B5A] hover:bg-[#3B5244] text-[#FFFDF9] text-xs sm:text-sm font-medium transition shadow-xs cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span className="hidden sm:inline">Добавить</span>
          </button>

          {/* Backup export/import */}
          <button
            type="button"
            onClick={onOpenBackup}
            title="Резервная копия JSON"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] hover:bg-[#F4EFE6] text-xs font-medium text-[#2E3A33] transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Копия</span>
          </button>

          {/* Sign out (only in closed Supabase mode) */}
          {mode === 'supabase' && (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Выйти"
              title="Выйти из семейного архива"
              className="p-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] hover:bg-[#FDF2F0] hover:text-[#A63D33] text-[#5A645E] transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile demo link */}
      {mode === 'demo' && (
        <div className="mt-2 md:hidden flex items-center justify-between text-xs bg-[#F5EAD8]/80 text-[#7A5724] px-3 py-1.5 rounded-lg border border-[#E2CCA6]">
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
