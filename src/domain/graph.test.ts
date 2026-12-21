import { describe, it, expect } from 'vitest';
import type { Person, Relationship } from './types';
import {
  validateRelationshipAdd,
  getRelativesOf,
  formatFullName,
  formatShortName,
  getInitials,
  getMonogramPalette,
  formatLifeDates,
  searchPeople,
  validateBackupPayload,
} from './graph';

function makePerson(id: string, overrides: Partial<Person> = {}): Person {
  return {
    id,
    firstName: 'Иван',
    lastName: 'Морозов',
    maidenName: null,
    patronymic: null,
    gender: 'male',
    birthDate: null,
    deathDate: null,
    isLiving: true,
    birthPlace: null,
    bio: null,
    photoPath: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeRel(
  id: string,
  type: Relationship['type'],
  personAId: string,
  personBId: string,
  meta: Relationship['meta'] = null,
): Relationship {
  return { id, type, personAId, personBId, meta, createdAt: '2026-01-01T00:00:00Z' };
}

describe('validateRelationshipAdd', () => {
  const a = makePerson('a', { firstName: 'Прасковья', gender: 'female' });
  const b = makePerson('b', { firstName: 'Николай' });
  const c = makePerson('c', { firstName: 'Елена', gender: 'female' });
  const people = [a, b, c];

  it('rejects self-relationship', () => {
    const res = validateRelationshipAdd(people, [], 'parent_child', 'a', 'a');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toContain('самим собой');
  });

  it('rejects missing person ids', () => {
    const res = validateRelationshipAdd(people, [], 'spouse', 'a', 'unknown');
    expect(res.ok).toBe(false);
  });

  it('rejects duplicate parent_child edge', () => {
    const rels = [makeRel('r1', 'parent_child', 'a', 'b')];
    const res = validateRelationshipAdd(people, rels, 'parent_child', 'a', 'b');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toContain('уже существует');
  });

  it('rejects symmetric duplicate spouse edge (B-A when A-B exists)', () => {
    const rels = [makeRel('r1', 'spouse', 'a', 'b')];
    const res = validateRelationshipAdd(people, rels, 'spouse', 'b', 'a');
    expect(res.ok).toBe(false);
  });

  it('rejects direct and transitive parent_child cycles (A->B->C then C->A)', () => {
    const rels = [
      makeRel('r1', 'parent_child', 'a', 'b'),
      makeRel('r2', 'parent_child', 'b', 'c'),
    ];
    const direct = validateRelationshipAdd(people, rels, 'parent_child', 'b', 'a');
    expect(direct.ok).toBe(false);

    const transitive = validateRelationshipAdd(people, rels, 'parent_child', 'c', 'a');
    expect(transitive.ok).toBe(false);
    if (!transitive.ok) expect(transitive.reason).toContain('цикл');
  });

  it('allows valid parent_child and multiple spouse edges (remarriage)', () => {
    const rels = [makeRel('r1', 'spouse', 'a', 'b')];
    expect(validateRelationshipAdd(people, rels, 'spouse', 'b', 'c')).toEqual({ ok: true });
    expect(validateRelationshipAdd(people, rels, 'parent_child', 'a', 'c')).toEqual({ ok: true });
  });
});

describe('getRelativesOf', () => {
  it('returns parents, spouses, children, and deduplicated siblings without self', () => {
    const mom = makePerson('mom', { firstName: 'Анна', gender: 'female' });
    const dad = makePerson('dad', { firstName: 'Пётр' });
    const me = makePerson('me', { firstName: 'Дмитрий' });
    const sis = makePerson('sis', { firstName: 'Ольга', gender: 'female' });
    const wife = makePerson('wife', { firstName: 'Мария', gender: 'female' });
    const kid = makePerson('kid', { firstName: 'Артём' });
    const people = [mom, dad, me, sis, wife, kid];
    const rels = [
      makeRel('r1', 'spouse', 'mom', 'dad'),
      makeRel('r2', 'parent_child', 'mom', 'me'),
      makeRel('r3', 'parent_child', 'dad', 'me'),
      makeRel('r4', 'parent_child', 'mom', 'sis'),
      makeRel('r5', 'parent_child', 'dad', 'sis'),
      makeRel('r6', 'spouse', 'wife', 'me', { status: 'married', year: '2012' }),
      makeRel('r7', 'parent_child', 'me', 'kid'),
    ];

    const res = getRelativesOf('me', people, rels);
    expect(res.parents.map((p) => p.id).sort()).toEqual(['dad', 'mom']);
    expect(res.spouses.map((s) => s.person.id)).toEqual(['wife']);
    expect(res.spouses[0].relationship.meta?.year).toBe('2012');
    expect(res.children.map((p) => p.id)).toEqual(['kid']);
    expect(res.siblings.map((p) => p.id)).toEqual(['sis']);
  });
});

describe('Russian name, initials, monogram, dates, and search helpers', () => {
  it('formats full name with maiden surname and omits missing parts gracefully', () => {
    expect(
      formatFullName({
        lastName: 'Морозова',
        maidenName: 'Белова',
        firstName: 'Прасковья',
        patronymic: 'Степановна',
      }),
    ).toBe('Морозова (Белова) Прасковья Степановна');

    expect(
      formatFullName({
        lastName: null,
        maidenName: null,
        firstName: 'Прасковья',
        patronymic: null,
      }),
    ).toBe('Прасковья');

    expect(
      formatShortName({
        lastName: 'Морозова',
        firstName: 'Прасковья',
        patronymic: 'Степановна',
      }),
    ).toBe('Прасковья Морозова');
  });

  it('computes Cyrillic uppercase initials and deterministic archival palette', () => {
    expect(
      getInitials({ firstName: 'прасковья', lastName: 'морозова', patronymic: 'Степановна' }),
    ).toBe('ПМ');
    expect(
      getInitials({ firstName: 'Прасковья', lastName: null, patronymic: 'Степановна' }),
    ).toBe('ПС');
    expect(getInitials({ firstName: 'Прасковья', lastName: null, patronymic: null })).toBe('П');

    const p1 = getMonogramPalette('person-1');
    const p2 = getMonogramPalette('person-1');
    expect(p1).toEqual(p2);
    expect(p1.bg).toMatch(/^#/);
    expect(p1.text).toMatch(/^#/);
    expect(p1.ring).toMatch(/^#/);
  });

  it('formats exact, approximate, living, and deceased dates naturally in Russian', () => {
    expect(formatLifeDates({ birthDate: '1984', deathDate: null, isLiving: true })).toBe('р. 1984');
    expect(formatLifeDates({ birthDate: 'около 1918', deathDate: '1996', isLiving: false })).toBe(
      'около 1918 — 1996',
    );
    expect(formatLifeDates({ birthDate: '1920', deathDate: null, isLiving: false })).toBe('1920 — ?');
    expect(formatLifeDates({ birthDate: null, deathDate: '1988', isLiving: false })).toBe('? — 1988');
    expect(formatLifeDates({ birthDate: null, deathDate: null, isLiving: true })).toBe('');
  });

  it('searches across first name, last name, maiden name, patronymic, and birth place', () => {
    const people = [
      makePerson('1', {
        firstName: 'Прасковья',
        lastName: 'Морозова',
        maidenName: 'Белова',
        patronymic: 'Степановна',
        birthPlace: 'Вологда',
      }),
      makePerson('2', { firstName: 'Алексей', lastName: 'Соколов', birthPlace: 'Казань' }),
    ];
    expect(searchPeople(people, 'белов').map((p) => p.id)).toEqual(['1']);
    expect(searchPeople(people, 'волог').map((p) => p.id)).toEqual(['1']);
    expect(searchPeople(people, 'СОКОЛ').map((p) => p.id)).toEqual(['2']);
    expect(searchPeople(people, '   ')).toEqual([]);
  });
});

describe('validateBackupPayload', () => {
  const p1 = makePerson('p1', { firstName: 'Прасковья' });
  const p2 = makePerson('p2', { firstName: 'Николай' });

  it('accepts a valid v1 backup payload', () => {
    const res = validateBackupPayload({
      version: 1,
      exportedAt: '2026-12-21T00:00:00Z',
      settings: { familyTitle: 'Семья Морозовых', rootPersonId: 'p1' },
      people: [p1, p2],
      relationships: [makeRel('r1', 'parent_child', 'p1', 'p2')],
    });
    expect(res.ok).toBe(true);
  });

  it('rejects wrong version, dangling references, or cyclic parent_child graphs', () => {
    expect(validateBackupPayload({ version: 2, people: [], relationships: [] }).ok).toBe(false);

    const dangling = validateBackupPayload({
      version: 1,
      exportedAt: '2026-12-21T00:00:00Z',
      settings: { familyTitle: 'Семья', rootPersonId: null },
      people: [p1],
      relationships: [makeRel('r1', 'parent_child', 'p1', 'missing')],
    });
    expect(dangling.ok).toBe(false);

    const cyclic = validateBackupPayload({
      version: 1,
      exportedAt: '2026-12-21T00:00:00Z',
      settings: { familyTitle: 'Семья', rootPersonId: null },
      people: [p1, p2],
      relationships: [
        makeRel('r1', 'parent_child', 'p1', 'p2'),
        makeRel('r2', 'parent_child', 'p2', 'p1'),
      ],
    });
    expect(cyclic.ok).toBe(false);
    if (!cyclic.ok) expect(cyclic.reason).toContain('цикл');
  });
});
