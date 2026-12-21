import { useMemo, useState } from 'react';
import {
  Calendar,
  Edit3,
  Heart,
  Link2,
  MapPin,
  Trash2,
  Unlink,
  UserPlus,
  X,
} from 'lucide-react';
import { formatFullName, formatLifeDates, formatShortName, getRelativesOf } from '../domain/graph';
import type { Person, Relationship, RelationshipType } from '../domain/types';
import { PersonAvatar } from './PersonAvatar';

interface PersonDrawerProps {
  person: Person;
  people: Person[];
  relationships: Relationship[];
  photoUrl: string | null;
  onClose: () => void;
  onSelectPerson: (personId: string) => void;
  onEdit: (person: Person) => void;
  onDelete: (person: Person) => Promise<void>;
  onQuickAddRelative: (anchor: Person, relation: 'parent' | 'child' | 'spouse') => void;
  onLinkExisting: (
    type: RelationshipType,
    personAId: string,
    personBId: string,
  ) => Promise<void>;
  onUnlinkRelationship: (relationshipId: string) => Promise<void>;
}

const SPOUSE_STATUS_RU: Record<string, string> = {
  married: 'в браке',
  divorced: 'в разводе',
  widowed: 'вдовец / вдова',
};

export function PersonDrawer({
  person,
  people,
  relationships,
  photoUrl,
  onClose,
  onSelectPerson,
  onEdit,
  onDelete,
  onQuickAddRelative,
  onLinkExisting,
  onUnlinkRelationship,
}: PersonDrawerProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [linkingMode, setLinkingMode] = useState<'parent' | 'child' | 'spouse' | null>(null);
  const [selectedExistingId, setSelectedExistingId] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const relatives = useMemo(
    () => getRelativesOf(person.id, people, relationships),
    [person.id, people, relationships],
  );

  const relatedRelationships = useMemo(
    () =>
      relationships.filter(
        (r) => r.personAId === person.id || r.personBId === person.id,
      ),
    [person.id, relationships],
  );

  const linkCandidates = useMemo(
    () => people.filter((p) => p.id !== person.id),
    [people, person.id],
  );

  const dates = formatLifeDates(person);

  const handleConfirmDelete = async () => {
    setDeleting(true);
    setActionError(null);
    try {
      await onDelete(person);
      onClose();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось удалить родственника');
    } finally {
      setDeleting(false);
    }
  };

  const handleUnlink = async (relationshipId: string) => {
    setActionError(null);
    try {
      await onUnlinkRelationship(relationshipId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось убрать связь');
    }
  };

  const handleLinkSubmit = async () => {
    if (!linkingMode || !selectedExistingId) return;
    setLinkError(null);
    try {
      if (linkingMode === 'parent') {
        await onLinkExisting('parent_child', selectedExistingId, person.id);
      } else if (linkingMode === 'child') {
        await onLinkExisting('parent_child', person.id, selectedExistingId);
      } else {
        await onLinkExisting('spouse', person.id, selectedExistingId);
      }
      setLinkingMode(null);
      setSelectedExistingId('');
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Не удалось создать связь');
    }
  };

  const findParentChildRelId = (parentId: string, childId: string) =>
    relationships.find(
      (r) => r.type === 'parent_child' && r.personAId === parentId && r.personBId === childId,
    )?.id;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end items-end sm:items-stretch bg-[#1F2A24]/25 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Карточка родственника"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:w-[420px] max-h-[86vh] sm:max-h-full bg-[#FFFDF9] border-t sm:border-t-0 sm:border-l border-[#E5DDD0] rounded-t-3xl sm:rounded-none shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EFE8DC]">
          <span className="text-xs uppercase tracking-[0.18em] text-[#8A7553] font-medium">
            Карточка родственника
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onEdit(person)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#2E3A33] hover:bg-[#F4EFE6] transition cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Редактировать
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть карточку"
              className="p-1.5 rounded-lg text-[#5A645E] hover:bg-[#F4EFE6] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {actionError && (
            <p
              role="alert"
              className="text-xs text-[#A63D33] bg-[#FDF2F0] border border-[#F0CFCB] rounded-lg px-3 py-2"
            >
              {actionError}
            </p>
          )}
          {/* Header with portrait or archival monogram */}
          <div className="flex items-start gap-4">
            <PersonAvatar person={person} photoUrl={photoUrl} size="lg" />
            <div className="min-w-0 flex-1">
              <h2 className="font-serif-heirloom text-2xl font-semibold text-[#1F2A24] leading-snug">
                {formatFullName(person)}
              </h2>
              {!person.photoPath && (
                <p className="inline-block mt-1.5 text-[11px] px-2.5 py-0.5 rounded-full bg-[#F5EAD8] text-[#7A5724] border border-[#E2CCA6]">
                  Фотографии пока нет
                </p>
              )}
              <div className="mt-2.5 space-y-1 text-sm text-[#4A554F]">
                {dates && (
                  <p className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-[#8A7553] shrink-0" />
                    <span>{dates}</span>
                  </p>
                )}
                {person.birthPlace && (
                  <p className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[#8A7553] shrink-0" />
                    <span>{person.birthPlace}</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Bio / Memories */}
          {person.bio && (
            <div className="rounded-2xl bg-[#FAF7F2] border border-[#ECE4D7] p-4">
              <p className="text-xs uppercase tracking-[0.14em] text-[#8A7553] mb-1.5">
                История и воспоминания
              </p>
              <p className="text-sm text-[#2E3A33] leading-relaxed whitespace-pre-wrap">
                {person.bio}
              </p>
            </div>
          )}

          {/* Quick-add relative buttons */}
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-[#8A7553] mb-2.5">
              Быстро добавить родственника
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onQuickAddRelative(person, 'parent')}
                className="flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl border border-[#DFD4C3] bg-[#FFFDF9] hover:bg-[#F4EFE6] text-xs font-medium text-[#2E3A33] transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-[#4F6B5A]" />
                + Родитель
              </button>
              <button
                type="button"
                onClick={() => onQuickAddRelative(person, 'spouse')}
                className="flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl border border-[#DFD4C3] bg-[#FFFDF9] hover:bg-[#F4EFE6] text-xs font-medium text-[#2E3A33] transition cursor-pointer"
              >
                <Heart className="w-4 h-4 text-[#B8935A]" />
                + Супруг(а)
              </button>
              <button
                type="button"
                onClick={() => onQuickAddRelative(person, 'child')}
                className="flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl border border-[#DFD4C3] bg-[#FFFDF9] hover:bg-[#F4EFE6] text-xs font-medium text-[#2E3A33] transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-[#4F6B5A]" />
                + Ребёнок
              </button>
            </div>
          </div>

          {/* Link to an existing person */}
          {linkCandidates.length > 0 && (
            <div>
              {!linkingMode ? (
                <button
                  type="button"
                  onClick={() => {
                    setLinkingMode('parent');
                    setLinkError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F6B5A] hover:underline cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Связать с уже добавленным человеком
                </button>
              ) : (
                <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#2E3A33]">
                      Связать существующего родственника
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLinkingMode(null);
                        setLinkError(null);
                      }}
                      className="text-xs text-[#6C7770] hover:text-[#1F2A24] cursor-pointer"
                    >
                      Отмена
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['parent', 'Родитель'],
                        ['spouse', 'Супруг(а)'],
                        ['child', 'Ребёнок'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setLinkingMode(value)}
                        className={`py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                          linkingMode === value
                            ? 'bg-[#4F6B5A] text-white border-[#4F6B5A]'
                            : 'bg-white text-[#435048] border-[#DFD4C3]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <select
                    value={selectedExistingId}
                    onChange={(e) => setSelectedExistingId(e.target.value)}
                    aria-label="Выберите родственника"
                    className="w-full px-3 py-2 rounded-lg border border-[#DDD3C3] bg-white text-sm text-[#1F2A24]"
                  >
                    <option value="">Выберите человека…</option>
                    {linkCandidates.map((p) => (
                      <option key={p.id} value={p.id}>
                        {formatFullName(p)}
                      </option>
                    ))}
                  </select>
                  {linkError && <p className="text-xs text-[#A63D33]">{linkError}</p>}
                  <button
                    type="button"
                    disabled={!selectedExistingId}
                    onClick={handleLinkSubmit}
                    className="w-full py-2 rounded-lg bg-[#4F6B5A] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
                  >
                    Создать связь
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Relative lists */}
          <div className="space-y-4">
            <RelativeGroup
              title="Родители"
              items={relatives.parents.map((p) => ({
                person: p,
                relId: findParentChildRelId(p.id, person.id),
              }))}
              onSelect={onSelectPerson}
              onUnlink={handleUnlink}
            />
            <RelativeGroup
              title="Супруги"
              items={relatives.spouses.map(({ person: sp, relationship }) => ({
                person: sp,
                relId: relationship.id,
                subtitle: [
                  relationship.meta?.status ? SPOUSE_STATUS_RU[relationship.meta.status] : null,
                  relationship.meta?.year ? `с ${relationship.meta.year}` : null,
                ]
                  .filter(Boolean)
                  .join(', '),
              }))}
              onSelect={onSelectPerson}
              onUnlink={handleUnlink}
            />
            <RelativeGroup
              title="Братья и сёстры"
              items={relatives.siblings.map((p) => ({ person: p }))}
              onSelect={onSelectPerson}
            />
            <RelativeGroup
              title="Дети"
              items={relatives.children.map((p) => ({
                person: p,
                relId: findParentChildRelId(person.id, p.id),
              }))}
              onSelect={onSelectPerson}
              onUnlink={handleUnlink}
            />
          </div>
        </div>

        {/* Footer: Delete */}
        <div className="px-5 py-3.5 border-t border-[#EFE8DC] bg-[#FAF7F2]/60">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A63D33] hover:underline cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Удалить из древа
            </button>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-[#7D2B24] leading-relaxed">
                Удалить карточку «{formatShortName(person)}»? Также будут удалены связанные с ней родственные связи ({relatedRelationships.length}).
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="px-3.5 py-1.5 rounded-lg bg-[#A63D33] hover:bg-[#8B3128] text-white text-xs font-medium cursor-pointer"
                >
                  {deleting ? 'Удаляем…' : 'Да, удалить'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[#DDD3C3] bg-white text-xs font-medium text-[#435048] cursor-pointer"
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

function RelativeGroup({
  title,
  items,
  onSelect,
  onUnlink,
}: {
  title: string;
  items: Array<{ person: Person; relId?: string; subtitle?: string }>;
  onSelect: (personId: string) => void;
  onUnlink?: (relationshipId: string) => Promise<void>;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-xs uppercase tracking-[0.14em] text-[#8A7553] mb-2">{title}</p>
      <div className="flex flex-wrap gap-2">
        {items.map(({ person, relId, subtitle }) => (
          <div
            key={person.id}
            className="inline-flex items-center rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] overflow-hidden"
          >
            <button
              type="button"
              onClick={() => onSelect(person.id)}
              className="px-3 py-1.5 text-xs font-medium text-[#1F2A24] hover:bg-[#EFE7DA] transition cursor-pointer"
            >
              {formatShortName(person)}
              {subtitle && <span className="text-[#7A6B56] font-normal ml-1">({subtitle})</span>}
            </button>
            {relId && onUnlink && (
              <button
                type="button"
                onClick={() => void onUnlink(relId)}
                title="Убрать связь"
                aria-label={`Убрать связь с ${formatShortName(person)}`}
                className="px-2 py-1.5 text-[#8E8272] hover:text-[#A63D33] hover:bg-[#FDF2F0] transition border-l border-[#E5DDD0] cursor-pointer"
              >
                <Unlink className="w-3 h-3" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
