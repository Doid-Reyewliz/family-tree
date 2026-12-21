import { formatLifeDates, formatShortName } from '../domain/graph';
import type { Person, PhotoFilter, ViewMode } from '../domain/types';
import { PersonAvatar } from './PersonAvatar';

interface PersonCardProps {
  person: Person;
  photoUrl: string | null;
  mode: ViewMode;
  photoFilter: PhotoFilter;
  selected: boolean;
  highlighted: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  onSelect: (personId: string) => void;
}

export function PersonCard({
  person,
  photoUrl,
  mode,
  photoFilter,
  selected,
  highlighted,
  x,
  y,
  width,
  height,
  onSelect,
}: PersonCardProps) {
  const missingPhoto = !person.photoPath;
  const isMissingHighlight = photoFilter === 'missing_photo' && missingPhoto;
  const isDimmed = photoFilter === 'missing_photo' && !missingPhoto;
  const dates = formatLifeDates(person);
  const displayName = formatShortName(person);

  const ringClass = selected
    ? 'border-[var(--accent-sage)] ring-2 ring-[var(--accent-sage)]/40 shadow-lg'
    : highlighted
      ? 'border-[var(--accent-gold)] ring-4 ring-[var(--accent-gold)]/35 shadow-lg'
      : isMissingHighlight
        ? 'border-[var(--accent-gold)] ring-2 ring-[var(--accent-gold)]/35 shadow-md'
        : 'border-[var(--border-warm)] hover:border-[var(--border-hover)] shadow-[0_6px_22px_-12px_rgba(0,0,0,0.3)] hover:shadow-[0_12px_28px_-12px_rgba(0,0,0,0.38)]';

  return (
    <button
      type="button"
      data-testid={`person-card-${person.id}`}
      data-missing-photo-highlight={isMissingHighlight ? 'true' : 'false'}
      data-dimmed={isDimmed ? 'true' : 'false'}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(person.id);
      }}
      style={{
        left: `${x}px`,
        top: `${y}px`,
        width: `${width}px`,
        height: `${height}px`,
      }}
      className={`absolute rounded-2xl bg-[var(--bg-card)] border transition-all duration-200 text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--accent-sage)] ${ringClass} ${
        isDimmed ? 'opacity-40 hover:opacity-75' : 'opacity-100'
      }`}
    >
      {mode === 'photo' ? (
        <div className="h-full flex flex-col items-center justify-between px-3.5 py-4 text-center">
          <div className="relative">
            <PersonAvatar person={person} photoUrl={photoUrl} size="md" />
            {isMissingHighlight && (
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--badge-warm-bg)] text-[var(--badge-warm-text)] border border-[var(--badge-warm-border)]">
                без фото
              </span>
            )}
          </div>

          <div className="w-full min-w-0 mt-2">
            <p className="font-serif-heirloom text-[18px] leading-tight font-semibold text-[var(--ink-primary)] truncate">
              {displayName}
            </p>
            {person.maidenName && (
              <p className="text-[11px] text-[var(--ink-gold)] truncate mt-0.5">
                ур. {person.maidenName}
              </p>
            )}
            {person.patronymic && !person.maidenName && (
              <p className="text-[11px] text-[var(--ink-muted)] truncate mt-0.5">
                {person.patronymic}
              </p>
            )}
          </div>

          <div className="w-full pt-1.5 border-t border-[var(--border-soft)] flex items-center justify-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
            {dates ? (
              <span className="truncate">{dates}</span>
            ) : (
              <span className="text-[var(--ink-faint)] italic">даты не указаны</span>
            )}
          </div>
        </div>
      ) : (
        <div className="h-full flex items-center gap-3 px-3.5 py-2.5">
          <PersonAvatar person={person} photoUrl={null} size="sm" forceMonogram />
          <div className="min-w-0 flex-1">
            <p className="font-serif-heirloom text-[16px] leading-tight font-semibold text-[var(--ink-primary)] truncate">
              {displayName}
            </p>
            {person.maidenName && (
              <p className="text-[11px] text-[var(--ink-gold)] truncate">
                ур. {person.maidenName}
              </p>
            )}
            {dates && (
              <p className="text-[11px] text-[var(--ink-muted)] truncate mt-0.5">{dates}</p>
            )}
          </div>
        </div>
      )}
    </button>
  );
}
