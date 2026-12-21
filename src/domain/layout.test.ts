import { describe, it, expect } from 'vitest';
import type { LayoutNode, Person, Relationship } from './types';
import { CARD_DIMENSIONS, computeTreeLayout } from './layout';

function makePerson(id: string, firstName: string, birthDate: string | null = null): Person {
  return {
    id,
    firstName,
    lastName: 'Морозов',
    maidenName: null,
    patronymic: null,
    gender: null,
    birthDate,
    deathDate: null,
    isLiving: true,
    birthPlace: null,
    bio: null,
    photoPath: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

function makeRel(
  id: string,
  type: Relationship['type'],
  personAId: string,
  personBId: string,
): Relationship {
  return { id, type, personAId, personBId, meta: null, createdAt: '2026-01-01T00:00:00Z' };
}

function assertNoOverlaps(nodes: LayoutNode[]) {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const overlapsX = a.x < b.x + b.width && a.x + a.width > b.x;
      const overlapsY = a.y < b.y + b.height && a.y + a.height > b.y;
      expect(overlapsX && overlapsY, `Nodes ${a.personId} and ${b.personId} overlap`).toBe(false);
    }
  }
}

describe('computeTreeLayout', () => {
  it('returns empty layout for empty family', () => {
    const layout = computeTreeLayout([], [], 'photo');
    expect(layout.nodes).toEqual([]);
    expect(layout.spouseEdges).toEqual([]);
    expect(layout.parentChildEdges).toEqual([]);
    expect(layout.bounds.width).toBe(0);
    expect(layout.bounds.height).toBe(0);
  });

  it('places a single person with expected card dimensions', () => {
    const layout = computeTreeLayout([makePerson('p1', 'Прасковья')], [], 'photo');
    expect(layout.nodes).toHaveLength(1);
    expect(layout.nodes[0].width).toBe(CARD_DIMENSIONS.photo.width);
    expect(layout.nodes[0].height).toBe(CARD_DIMENSIONS.photo.height);
    expect(layout.nodes[0].generation).toBe(0);
  });

  it('places a nuclear family (couple + 5 children) on consecutive generations with zero overlaps', () => {
    const people = [
      makePerson('mom', 'Анна', '1950'),
      makePerson('dad', 'Пётр', '1948'),
      makePerson('c1', 'Ольга', '1972'),
      makePerson('c2', 'Иван', '1974'),
      makePerson('c3', 'Елена', '1976'),
      makePerson('c4', 'Сергей', '1979'),
      makePerson('c5', 'Мария', '1982'),
    ];
    const rels = [
      makeRel('s1', 'spouse', 'mom', 'dad'),
      ...['c1', 'c2', 'c3', 'c4', 'c5'].flatMap((cid, idx) => [
        makeRel(`pm${idx}`, 'parent_child', 'mom', cid),
        makeRel(`pd${idx}`, 'parent_child', 'dad', cid),
      ]),
    ];

    const layout = computeTreeLayout(people, rels, 'photo');
    assertNoOverlaps(layout.nodes);

    const byId = new Map(layout.nodes.map((n) => [n.personId, n]));
    expect(byId.get('mom')!.generation).toBe(0);
    expect(byId.get('dad')!.generation).toBe(0);
    expect(byId.get('mom')!.y).toBe(byId.get('dad')!.y);
    expect(layout.spouseEdges).toHaveLength(1);

    for (const cid of ['c1', 'c2', 'c3', 'c4', 'c5']) {
      expect(byId.get(cid)!.generation).toBe(1);
      expect(byId.get(cid)!.y).toBeGreaterThan(byId.get('mom')!.y + CARD_DIMENSIONS.photo.height);
    }
    // Each child gets one combined couple-to-child edge
    expect(layout.parentChildEdges).toHaveLength(5);
  });

  it('handles remarriages and converging in-law lineages without overlapping nodes (Review Focus #3)', () => {
    const people = [
      makePerson('p', 'Николай', '1955'),
      makePerson('s1', 'Татьяна', '1957'),
      makePerson('s2', 'Светлана', '1962'),
      makePerson('c1', 'Дмитрий', '1980'),
      makePerson('c2', 'Алина', '1991'),
      makePerson('inlaw_m', 'Галина', '1936'),
      makePerson('inlaw_f', 'Виктор', '1934'),
    ];
    const rels = [
      makeRel('r_s1', 'spouse', 'p', 's1'),
      makeRel('r_s2', 'spouse', 'p', 's2'),
      makeRel('r_c1a', 'parent_child', 'p', 'c1'),
      makeRel('r_c1b', 'parent_child', 's1', 'c1'),
      makeRel('r_c2a', 'parent_child', 'p', 'c2'),
      makeRel('r_c2b', 'parent_child', 's2', 'c2'),
      makeRel('r_in_s', 'spouse', 'inlaw_m', 'inlaw_f'),
      makeRel('r_in_m', 'parent_child', 'inlaw_m', 's2'),
      makeRel('r_in_f', 'parent_child', 'inlaw_f', 's2'),
    ];

    const layout = computeTreeLayout(people, rels, 'photo');
    assertNoOverlaps(layout.nodes);

    const byId = new Map(layout.nodes.map((n) => [n.personId, n]));
    // In-laws sit on generation 0, p/s1/s2 on generation 1, children on generation 2
    expect(byId.get('inlaw_m')!.generation).toBe(0);
    expect(byId.get('inlaw_f')!.generation).toBe(0);
    expect(byId.get('p')!.generation).toBe(1);
    expect(byId.get('s1')!.generation).toBe(1);
    expect(byId.get('s2')!.generation).toBe(1);
    expect(byId.get('c1')!.generation).toBe(2);
    expect(byId.get('c2')!.generation).toBe(2);
    expect(layout.spouseEdges).toHaveLength(3);
  });

  it('lays out disconnected clusters side-by-side without overlaps', () => {
    const people = [
      makePerson('a1', 'Прасковья'),
      makePerson('a2', 'Николай'),
      makePerson('b1', 'Степан'),
      makePerson('b2', 'Вера'),
    ];
    const rels = [
      makeRel('r1', 'parent_child', 'a1', 'a2'),
      makeRel('r2', 'spouse', 'b1', 'b2'),
    ];
    const layout = computeTreeLayout(people, rels, 'photo');
    assertNoOverlaps(layout.nodes);
    expect(layout.nodes).toHaveLength(4);
  });

  it('uses compact dimensions in compact mode with zero overlaps', () => {
    const people = [makePerson('m', 'Мать'), makePerson('f', 'Отец'), makePerson('c', 'Дочь')];
    const rels = [
      makeRel('r1', 'spouse', 'm', 'f'),
      makeRel('r2', 'parent_child', 'm', 'c'),
    ];
    const photo = computeTreeLayout(people, rels, 'photo');
    const compact = computeTreeLayout(people, rels, 'compact');
    assertNoOverlaps(compact.nodes);
    expect(compact.nodes[0].height).toBe(CARD_DIMENSIONS.compact.height);
    expect(compact.nodes[0].height).toBeLessThan(photo.nodes[0].height);
  });
});
