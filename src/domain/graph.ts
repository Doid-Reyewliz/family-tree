import type {
  BackupPayloadV1,
  Gender,
  Person,
  Relationship,
  RelationshipType,
  SpouseMeta,
} from './types';

export interface MonogramPalette {
  bg: string;
  ring: string;
  text: string;
  darkBg: string;
  darkRing: string;
  darkText: string;
}

const ARCHIVAL_PALETTES: readonly MonogramPalette[] = [
  { bg: '#E7EFEA', ring: '#B7C9BC', text: '#2D4838', darkBg: '#223128', darkRing: '#496754', darkText: '#C5DEC9' }, // muted sage
  { bg: '#F4EAE0', ring: '#D9BC9D', text: '#6D4826', darkBg: '#33281E', darkRing: '#6E553A', darkText: '#E9CFAF' }, // warm ochre
  { bg: '#F2E5E2', ring: '#D8B7B0', text: '#6B342B', darkBg: '#342320', darkRing: '#6F4942', darkText: '#E8C4BD' }, // antique terracotta
  { bg: '#E7ECF0', ring: '#B8C6D1', text: '#2D4659', darkBg: '#202A33', darkRing: '#485E70', darkText: '#C1D4E3' }, // slate archive
  { bg: '#EFE8EE', ring: '#CBBBC9', text: '#4E374B', darkBg: '#2E242D', darkRing: '#624C60', darkText: '#DEC9DC' }, // plum taupe
  { bg: '#ECEEE4', ring: '#C4C9AE', text: '#3E482A', darkBg: '#292D21', darkRing: '#586144', darkText: '#D4DCBF' }, // olive parchment
];

function hasAncestorPath(
  relationships: Relationship[],
  startChildId: string,
  targetAncestorId: string,
): boolean {
  const parentsByChild = new Map<string, string[]>();
  for (const rel of relationships) {
    if (rel.type === 'parent_child') {
      const list = parentsByChild.get(rel.personBId) ?? [];
      list.push(rel.personAId);
      parentsByChild.set(rel.personBId, list);
    }
  }

  const visited = new Set<string>();
  const stack = [startChildId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === targetAncestorId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const parents = parentsByChild.get(current);
    if (parents) {
      for (const p of parents) stack.push(p);
    }
  }
  return false;
}

export function validateRelationshipAdd(
  people: Person[],
  relationships: Relationship[],
  type: RelationshipType,
  personAId: string,
  personBId: string,
): { ok: true } | { ok: false; reason: string } {
  if (personAId === personBId) {
    return { ok: false, reason: 'Нельзя связать человека с самим собой' };
  }

  const ids = new Set(people.map((p) => p.id));
  if (!ids.has(personAId) || !ids.has(personBId)) {
    return { ok: false, reason: 'Один из выбранных родственников не найден' };
  }

  if (type === 'parent_child') {
    const duplicate = relationships.some(
      (r) => r.type === 'parent_child' && r.personAId === personAId && r.personBId === personBId,
    );
    if (duplicate) {
      return { ok: false, reason: 'Такая связь уже существует' };
    }
    // Adding parent (personAId) -> child (personBId) creates a cycle iff personBId is already an ancestor of personAId
    if (hasAncestorPath(relationships, personAId, personBId)) {
      return { ok: false, reason: 'Нельзя создать циклическую родственную связь' };
    }
  } else {
    const duplicateSpouse = relationships.some(
      (r) =>
        r.type === 'spouse' &&
        ((r.personAId === personAId && r.personBId === personBId) ||
          (r.personAId === personBId && r.personBId === personAId)),
    );
    if (duplicateSpouse) {
      return { ok: false, reason: 'Такая супружеская связь уже существует' };
    }
  }

  return { ok: true };
}

export function getRelativesOf(
  personId: string,
  people: Person[],
  relationships: Relationship[],
): {
  parents: Person[];
  spouses: Array<{ person: Person; relationship: Relationship }>;
  children: Person[];
  siblings: Person[];
} {
  const byId = new Map(people.map((p) => [p.id, p]));
  const parentIds = new Set<string>();
  const childIds = new Set<string>();
  const spouses: Array<{ person: Person; relationship: Relationship }> = [];
  const seenSpouseIds = new Set<string>();

  for (const rel of relationships) {
    if (rel.type === 'parent_child') {
      if (rel.personBId === personId && byId.has(rel.personAId)) {
        parentIds.add(rel.personAId);
      } else if (rel.personAId === personId && byId.has(rel.personBId)) {
        childIds.add(rel.personBId);
      }
    } else if (rel.type === 'spouse') {
      const otherId =
        rel.personAId === personId ? rel.personBId : rel.personBId === personId ? rel.personAId : null;
      if (otherId && !seenSpouseIds.has(otherId)) {
        const other = byId.get(otherId);
        if (other) {
          seenSpouseIds.add(otherId);
          spouses.push({ person: other, relationship: rel });
        }
      }
    }
  }

  const siblingIds = new Set<string>();
  if (parentIds.size > 0) {
    for (const rel of relationships) {
      if (
        rel.type === 'parent_child' &&
        parentIds.has(rel.personAId) &&
        rel.personBId !== personId &&
        byId.has(rel.personBId)
      ) {
        siblingIds.add(rel.personBId);
      }
    }
  }

  return {
    parents: [...parentIds].map((id) => byId.get(id)!),
    spouses,
    children: [...childIds].map((id) => byId.get(id)!),
    siblings: [...siblingIds].map((id) => byId.get(id)!),
  };
}

export function formatFullName(
  person: Pick<Person, 'firstName' | 'lastName' | 'maidenName' | 'patronymic'>,
): string {
  const parts: string[] = [];
  const last = person.lastName?.trim();
  const maiden = person.maidenName?.trim();
  const first = person.firstName.trim();
  const patronymic = person.patronymic?.trim();

  if (last && maiden && maiden.toLowerCase() !== last.toLowerCase()) {
    parts.push(`${last} (${maiden})`);
  } else if (last) {
    parts.push(last);
  } else if (maiden) {
    parts.push(`(${maiden})`);
  }

  if (first) parts.push(first);
  if (patronymic) parts.push(patronymic);

  return parts.join(' ');
}

export function formatShortName(
  person: Pick<Person, 'firstName' | 'lastName' | 'patronymic'>,
): string {
  const first = person.firstName.trim();
  const last = person.lastName?.trim();
  if (last) return `${first} ${last}`;
  const patronymic = person.patronymic?.trim();
  if (patronymic) return `${first} ${patronymic}`;
  return first;
}

export function getInitials(
  person: Pick<Person, 'firstName' | 'lastName' | 'patronymic'>,
): string {
  const first = person.firstName.trim();
  const second = person.lastName?.trim() || person.patronymic?.trim() || '';
  const a = first ? first[0].toLocaleUpperCase('ru-RU') : '';
  const b = second ? second[0].toLocaleUpperCase('ru-RU') : '';
  return `${a}${b}` || '?';
}

export function getMonogramPalette(personId: string): MonogramPalette {
  let hash = 2166136261;
  for (let i = 0; i < personId.length; i++) {
    hash ^= personId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = Math.abs(hash) % ARCHIVAL_PALETTES.length;
  return ARCHIVAL_PALETTES[index];
}

export function formatLifeDates(
  person: Pick<Person, 'birthDate' | 'deathDate' | 'isLiving'>,
): string {
  const birth = person.birthDate?.trim() || '';
  const death = person.deathDate?.trim() || '';

  if (person.isLiving && !death) {
    return birth ? `р. ${birth}` : '';
  }

  if (birth && death) return `${birth} — ${death}`;
  if (birth && !death) return `${birth} — ?`;
  if (!birth && death) return `? — ${death}`;
  return '';
}

export function searchPeople(people: Person[], query: string): Person[] {
  const needle = query.trim().toLocaleLowerCase('ru-RU');
  if (!needle) return [];
  return people.filter((p) => {
    const haystack = [p.firstName, p.lastName, p.maidenName, p.patronymic, p.birthPlace]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('ru-RU');
    return haystack.includes(needle);
  });
}

function asNullableString(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  return typeof value === 'string' ? value : null;
}

function asGender(value: unknown): Gender {
  if (value === 'female' || value === 'male' || value === 'other') return value;
  return null;
}

function asSpouseMeta(value: unknown): SpouseMeta | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  const meta: SpouseMeta = {};
  if (obj.status === 'married' || obj.status === 'divorced' || obj.status === 'widowed') {
    meta.status = obj.status;
  }
  if (typeof obj.year === 'string' && obj.year.trim()) {
    meta.year = obj.year.trim();
  }
  return Object.keys(meta).length > 0 ? meta : null;
}

export function validateBackupPayload(
  raw: unknown,
): { ok: true; payload: BackupPayloadV1 } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'Файл не является корректной резервной копией JSON' };
  }

  const data = raw as Record<string, unknown>;
  if (data.version !== 1) {
    return { ok: false, reason: 'Неподдерживаемая версия файла резервной копии (ожидается версия 1)' };
  }

  if (!Array.isArray(data.people) || !Array.isArray(data.relationships)) {
    return { ok: false, reason: 'В файле отсутствуют списки людей или связей' };
  }

  const now = new Date().toISOString();
  const seenPersonIds = new Set<string>();
  const people: Person[] = [];

  for (const item of data.people) {
    if (!item || typeof item !== 'object') {
      return { ok: false, reason: 'Обнаружена повреждённая карточка человека' };
    }
    const p = item as Record<string, unknown>;
    if (typeof p.id !== 'string' || !p.id.trim()) {
      return { ok: false, reason: 'У одного из родственников отсутствует идентификатор' };
    }
    if (seenPersonIds.has(p.id)) {
      return { ok: false, reason: 'В файле есть повторяющиеся идентификаторы людей' };
    }
    if (typeof p.firstName !== 'string' || !p.firstName.trim()) {
      return { ok: false, reason: 'У одного из родственников не указано имя' };
    }
    seenPersonIds.add(p.id);
    people.push({
      id: p.id.trim(),
      firstName: p.firstName.trim(),
      lastName: asNullableString(p.lastName),
      maidenName: asNullableString(p.maidenName),
      patronymic: asNullableString(p.patronymic),
      gender: asGender(p.gender),
      birthDate: asNullableString(p.birthDate),
      deathDate: asNullableString(p.deathDate),
      isLiving: typeof p.isLiving === 'boolean' ? p.isLiving : !asNullableString(p.deathDate),
      birthPlace: asNullableString(p.birthPlace),
      bio: asNullableString(p.bio),
      photoPath: asNullableString(p.photoPath),
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : now,
      updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : now,
    });
  }

  const relationships: Relationship[] = [];
  for (const item of data.relationships) {
    if (!item || typeof item !== 'object') {
      return { ok: false, reason: 'Обнаружена повреждённая запись родственной связи' };
    }
    const r = item as Record<string, unknown>;
    if (
      typeof r.id !== 'string' ||
      !r.id.trim() ||
      (r.type !== 'parent_child' && r.type !== 'spouse') ||
      typeof r.personAId !== 'string' ||
      typeof r.personBId !== 'string'
    ) {
      return { ok: false, reason: 'В файле обнаружена некорректная родственная связь' };
    }
    const check = validateRelationshipAdd(people, relationships, r.type, r.personAId, r.personBId);
    if (!check.ok) {
      return { ok: false, reason: `Ошибка в связях резервной копии: ${check.reason}` };
    }
    relationships.push({
      id: r.id.trim(),
      type: r.type,
      personAId: r.personAId,
      personBId: r.personBId,
      meta: asSpouseMeta(r.meta),
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    });
  }

  const rawSettings = (data.settings && typeof data.settings === 'object'
    ? data.settings
    : {}) as Record<string, unknown>;
  const familyTitle =
    typeof rawSettings.familyTitle === 'string' && rawSettings.familyTitle.trim()
      ? rawSettings.familyTitle.trim()
      : 'Семейное древо';
  const rawRoot = typeof rawSettings.rootPersonId === 'string' ? rawSettings.rootPersonId : null;
  const rootPersonId = rawRoot && seenPersonIds.has(rawRoot) ? rawRoot : null;

  return {
    ok: true,
    payload: {
      version: 1,
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : now,
      settings: { familyTitle, rootPersonId },
      people,
      relationships,
    },
  };
}
