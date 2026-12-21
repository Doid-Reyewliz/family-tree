import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Trash2, X } from 'lucide-react';
import { formatShortName } from '../domain/graph';
import type { Gender, Person, PersonInput } from '../domain/types';
import { compressPortraitFile, type CompressedPortrait } from '../services/imageCompression';
import type { RelativeLinkIntent } from '../hooks/useFamilyTree';
import { PersonAvatar } from './PersonAvatar';

interface PersonFormModalProps {
  existingPerson: Person | null;
  existingPhotoUrl: string | null;
  linkIntent: RelativeLinkIntent | null;
  anchorPerson: Person | null;
  onClose: () => void;
  onSave: (params: {
    existingId?: string;
    input: PersonInput;
    newPortrait?: CompressedPortrait | null;
    removePortrait?: boolean;
    previousPhotoPath?: string | null;
    linkIntent?: RelativeLinkIntent | null;
    onPersonCreated?: (personId: string) => void;
  }) => Promise<void>;
}

const RELATION_LABEL: Record<RelativeLinkIntent['relation'], string> = {
  parent: 'Родитель для',
  child: 'Ребёнок для',
  spouse: 'Супруг(а) для',
};

const INPUT_CLASS =
  'w-full px-3 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--bg-input)] text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:outline-none focus:border-[var(--accent-sage)]';

export function PersonFormModal({
  existingPerson,
  existingPhotoUrl,
  linkIntent,
  anchorPerson,
  onClose,
  onSave,
}: PersonFormModalProps) {
  const [firstName, setFirstName] = useState(existingPerson?.firstName ?? '');
  const [lastName, setLastName] = useState(
    existingPerson?.lastName ?? (linkIntent?.relation === 'child' ? (anchorPerson?.lastName ?? '') : ''),
  );
  const [maidenName, setMaidenName] = useState(existingPerson?.maidenName ?? '');
  const [patronymic, setPatronymic] = useState(existingPerson?.patronymic ?? '');
  const [gender, setGender] = useState<Gender>(existingPerson?.gender ?? null);
  const [birthDate, setBirthDate] = useState(existingPerson?.birthDate ?? '');
  const [isLiving, setIsLiving] = useState(existingPerson?.isLiving ?? true);
  const [deathDate, setDeathDate] = useState(existingPerson?.deathDate ?? '');
  const [birthPlace, setBirthPlace] = useState(existingPerson?.birthPlace ?? '');
  const [bio, setBio] = useState(existingPerson?.bio ?? '');

  const [newPortrait, setNewPortrait] = useState<CompressedPortrait | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(existingPhotoUrl);
  const [removePortrait, setRemovePortrait] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [createdPersonId, setCreatedPersonId] = useState<string | undefined>(existingPerson?.id);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError(null);
    setCompressing(true);
    try {
      const compressed = await compressPortraitFile(file, 600);
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
      setNewPortrait(compressed);
      setRemovePortrait(false);
      setPreviewUrl(URL.createObjectURL(compressed.blob));
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Не удалось обработать фото');
    } finally {
      setCompressing(false);
    }
  };

  const handleRemovePhoto = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setNewPortrait(null);
    setPreviewUrl(null);
    setRemovePortrait(true);
    setPhotoError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!firstName.trim()) {
      setSubmitError('Укажите хотя бы имя родственника');
      return;
    }

    setSubmitError(null);
    setSaving(true);
    try {
      const input: PersonInput = {
        firstName: firstName.trim(),
        lastName: lastName.trim() || null,
        maidenName: maidenName.trim() || null,
        patronymic: patronymic.trim() || null,
        gender,
        birthDate: birthDate.trim() || null,
        deathDate: isLiving ? null : deathDate.trim() || null,
        isLiving,
        birthPlace: birthPlace.trim() || null,
        bio: bio.trim() || null,
        photoPath: existingPerson?.photoPath ?? null,
      };
      await onSave({
        existingId: createdPersonId,
        input,
        newPortrait,
        removePortrait,
        previousPhotoPath: existingPerson?.photoPath ?? null,
        linkIntent,
        onPersonCreated: (id) => setCreatedPersonId(id),
      });
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Не удалось сохранить карточку');
    } finally {
      setSaving(false);
    }
  };

  const previewPerson = {
    id: existingPerson?.id ?? 'new-preview',
    firstName: firstName || 'Имя',
    lastName: lastName || null,
    patronymic: patronymic || null,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[var(--backdrop)] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={existingPerson ? 'Редактировать родственника' : 'Новый родственник'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] bg-[var(--bg-card)] border border-[var(--border-warm)] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-soft)]">
          <div>
            <h2 className="font-serif-heirloom text-2xl font-semibold text-[var(--ink-primary)]">
              {existingPerson ? 'Редактировать карточку' : 'Добавить родственника'}
            </h2>
            {linkIntent && anchorPerson && (
              <p className="text-xs text-[var(--accent-sage)] font-medium mt-0.5">
                {RELATION_LABEL[linkIntent.relation]}: {formatShortName(anchorPerson)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть форму"
            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Optional Photo Uploader */}
          <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-soft)]">
            <PersonAvatar person={previewPerson} photoUrl={previewUrl} size="md" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[var(--ink-primary)]">
                Фотография (необязательно)
              </p>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                Если фото нет, на древе будет аккуратный именной медальон.
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-input)] hover:bg-[var(--bg-elevated)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-[var(--accent-sage)]" />
                  <span>{compressing ? 'Сжимаем…' : previewUrl ? 'Заменить фото' : 'Загрузить фото'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    aria-label="Загрузить фото"
                    onChange={handlePhotoChange}
                    className="sr-only"
                  />
                </label>
                {previewUrl && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-[var(--danger-text)] hover:bg-[var(--danger-bg)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Удалить фото
                  </button>
                )}
              </div>
              {photoError && (
                <p role="alert" className="text-xs text-[var(--danger-text)] mt-2">
                  {photoError}
                </p>
              )}
            </div>
          </div>

          {/* Name fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="person-first-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Имя *
              </label>
              <input
                id="person-first-name"
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Прасковья"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="person-last-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Фамилия
              </label>
              <input
                id="person-last-name"
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Морозова"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="person-patronymic" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Отчество
              </label>
              <input
                id="person-patronymic"
                type="text"
                value={patronymic}
                onChange={(e) => setPatronymic(e.target.value)}
                placeholder="Степановна"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="person-maiden-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Девичья / родовая фамилия
              </label>
              <input
                id="person-maiden-name"
                type="text"
                value={maidenName}
                onChange={(e) => setMaidenName(e.target.value)}
                placeholder="Белова"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {/* Dates & gender */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="person-birth-date" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Дата или год рождения
              </label>
              <input
                id="person-birth-date"
                type="text"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                placeholder="напр. 1924 или около 1918"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="person-gender" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Пол (необязательно)
              </label>
              <select
                id="person-gender"
                value={gender ?? ''}
                onChange={(e) => setGender((e.target.value || null) as Gender)}
                className={INPUT_CLASS}
              >
                <option value="">Не указан</option>
                <option value="female">Женский</option>
                <option value="male">Мужской</option>
                <option value="other">Другой</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-sm text-[var(--ink-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={isLiving}
                onChange={(e) => setIsLiving(e.target.checked)}
                className="rounded border-[var(--border-input)] accent-[var(--accent-sage)]"
              />
              Жив(а) сейчас
            </label>
            {!isLiving && (
              <div className="flex-1 min-w-[180px]">
                <input
                  type="text"
                  aria-label="Дата или год ухода"
                  value={deathDate}
                  onChange={(e) => setDeathDate(e.target.value)}
                  placeholder="Год ухода (напр. 1994)"
                  className={INPUT_CLASS}
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="person-birth-place" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
              Место рождения
            </label>
            <input
              id="person-birth-place"
              type="text"
              value={birthPlace}
              onChange={(e) => setBirthPlace(e.target.value)}
              placeholder="Вологодская область"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="person-bio" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
              Биография, истории и заметки
            </label>
            <textarea
              id="person-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Любимые истории, профессия, откуда родом…"
              className={`${INPUT_CLASS} resize-y`}
            />
          </div>

          {submitError && (
            <p
              role="alert"
              className="text-xs text-[var(--danger-text)] bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-lg px-3 py-2"
            >
              {submitError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-soft)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--bg-card)] text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={saving || compressing}
              className="px-5 py-2 rounded-xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-dark)] disabled:opacity-60 text-white text-sm font-medium transition cursor-pointer"
            >
              {saving ? 'Сохраняем…' : 'Сохранить'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
