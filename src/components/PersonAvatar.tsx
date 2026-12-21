import { useEffect, useState, type CSSProperties } from 'react';
import { getInitials, getMonogramPalette } from '../domain/graph';
import type { Person } from '../domain/types';

interface PersonAvatarProps {
  person: Pick<Person, 'id' | 'firstName' | 'lastName' | 'patronymic'>;
  photoUrl: string | null;
  size: 'sm' | 'md' | 'lg';
  forceMonogram?: boolean;
}

const SIZE_CLASSES: Record<PersonAvatarProps['size'], string> = {
  sm: 'w-10 h-10 text-sm',
  md: 'w-[84px] h-[84px] text-2xl',
  lg: 'w-24 h-24 text-3xl',
};

export function PersonAvatar({
  person,
  photoUrl,
  size,
  forceMonogram = false,
}: PersonAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  const showImage = Boolean(photoUrl) && !forceMonogram && !imgFailed;
  const initials = getInitials(person);
  const palette = getMonogramPalette(person.id);

  if (showImage && photoUrl) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} relative rounded-full overflow-hidden shrink-0 ring-2 ring-[var(--border-input)] ring-offset-2 ring-offset-[var(--bg-card)] bg-[var(--bg-elevated)]`}
      >
        <img
          src={photoUrl}
          alt={`Портрет: ${person.firstName}`}
          className="w-full h-full object-cover"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  const vars = {
    '--m-bg': palette.bg,
    '--m-ring': palette.ring,
    '--m-text': palette.text,
    '--m-bg-d': palette.darkBg,
    '--m-ring-d': palette.darkRing,
    '--m-text-d': palette.darkText,
  } as CSSProperties;

  return (
    <div
      aria-label={`Монограмма ${initials}`}
      style={vars}
      className={`${SIZE_CLASSES[size]} monogram-medallion relative rounded-full shrink-0 border-2 flex items-center justify-center font-serif-heirloom font-semibold tracking-wider select-none shadow-inner`}
    >
      <span className="monogram-medallion-ring w-[84%] h-[84%] rounded-full border border-dashed flex items-center justify-center opacity-95">
        {initials}
      </span>
    </div>
  );
}
