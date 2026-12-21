import type {
  LayoutNode,
  ParentChildEdge,
  Person,
  Relationship,
  SpouseEdge,
  TreeLayout,
  ViewMode,
} from './types';

export const CARD_DIMENSIONS: Record<ViewMode, { width: number; height: number }> = {
  photo: { width: 204, height: 228 },
  compact: { width: 196, height: 92 },
};

const COUPLE_GAP = 24;
const SIBLING_GAP = 36;
const CLUSTER_GAP = 104;
const GENERATION_GAP_Y: Record<ViewMode, number> = {
  photo: 96,
  compact: 72,
};
const CANVAS_PADDING = 64;

function extractBirthYear(birthDate: string | null): number {
  if (!birthDate) return Number.MAX_SAFE_INTEGER;
  const match = birthDate.match(/\d{4}/);
  return match ? Number(match[0]) : Number.MAX_SAFE_INTEGER;
}

function comparePeople(a: Person, b: Person): number {
  const yearDiff = extractBirthYear(a.birthDate) - extractBirthYear(b.birthDate);
  if (yearDiff !== 0) return yearDiff;
  const nameA = `${a.lastName ?? ''} ${a.firstName}`.trim();
  const nameB = `${b.lastName ?? ''} ${b.firstName}`.trim();
  const cmp = nameA.localeCompare(nameB, 'ru-RU');
  if (cmp !== 0) return cmp;
  return a.id.localeCompare(b.id);
}

function findConnectedComponents(people: Person[], relationships: Relationship[]): Person[][] {
  const byId = new Map(people.map((p) => [p.id, p]));
  const adj = new Map<string, Set<string>>();
  for (const p of people) adj.set(p.id, new Set());
  for (const r of relationships) {
    if (byId.has(r.personAId) && byId.has(r.personBId)) {
      adj.get(r.personAId)!.add(r.personBId);
      adj.get(r.personBId)!.add(r.personAId);
    }
  }

  const visited = new Set<string>();
  const components: Person[][] = [];
  const sortedPeople = [...people].sort(comparePeople);

  for (const person of sortedPeople) {
    if (visited.has(person.id)) continue;
    const comp: Person[] = [];
    const queue = [person.id];
    visited.add(person.id);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(byId.get(curr)!);
      for (const next of adj.get(curr) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    components.push(comp);
  }

  // Largest component first, then oldest member
  components.sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    const minA = [...a].sort(comparePeople)[0];
    const minB = [...b].sort(comparePeople)[0];
    return comparePeople(minA, minB);
  });

  return components;
}

function computeGenerations(
  compPeople: Person[],
  compRels: Relationship[],
): Map<string, number> {
  const rank = new Map<string, number>();
  for (const p of compPeople) rank.set(p.id, 0);

  const parentChild = compRels.filter((r) => r.type === 'parent_child');
  const spouses = compRels.filter((r) => r.type === 'spouse');

  // Iterative constraint relaxation:
  // 1) child >= parent + 1
  // 2) spouses share the same generation (max of the pair)
  // Bounded by 3 * N iterations so even unusual graphs terminate deterministically.
  const maxIterations = Math.max(8, compPeople.length * 3);
  for (let iter = 0; iter < maxIterations; iter++) {
    let changed = false;

    for (const r of parentChild) {
      const pRank = rank.get(r.personAId)!;
      const cRank = rank.get(r.personBId)!;
      if (cRank < pRank + 1) {
        rank.set(r.personBId, pRank + 1);
        changed = true;
      }
    }

    for (const r of spouses) {
      const aRank = rank.get(r.personAId)!;
      const bRank = rank.get(r.personBId)!;
      if (aRank !== bRank) {
        const unified = Math.max(aRank, bRank);
        rank.set(r.personAId, unified);
        rank.set(r.personBId, unified);
        changed = true;
      }
    }

    if (!changed) break;
  }

  // Pull parent-only roots down as close to their children as possible (rank[parent] = min(childRank) - 1)
  // when they themselves have no parents, so parents don't float artificially high above their children.
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  for (const p of compPeople) {
    parentsOf.set(p.id, []);
    childrenOf.set(p.id, []);
  }
  for (const r of parentChild) {
    parentsOf.get(r.personBId)!.push(r.personAId);
    childrenOf.get(r.personAId)!.push(r.personBId);
  }
  const spouseAdj = new Map<string, string[]>();
  for (const p of compPeople) spouseAdj.set(p.id, []);
  for (const r of spouses) {
    spouseAdj.get(r.personAId)!.push(r.personBId);
    spouseAdj.get(r.personBId)!.push(r.personAId);
  }

  // Group into spouse-connected sets on the same generation so adjusting a root couple moves both together
  const visitedSpouseGroup = new Set<string>();
  for (const p of compPeople) {
    if (visitedSpouseGroup.has(p.id)) continue;
    const group: string[] = [];
    const queue = [p.id];
    visitedSpouseGroup.add(p.id);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      group.push(curr);
      for (const s of spouseAdj.get(curr)!) {
        if (!visitedSpouseGroup.has(s) && rank.get(s) === rank.get(curr)) {
          visitedSpouseGroup.add(s);
          queue.push(s);
        }
      }
    }

    const hasAnyParent = group.some((id) => parentsOf.get(id)!.length > 0);
    const allChildren = group.flatMap((id) => childrenOf.get(id)!);
    if (!hasAnyParent && allChildren.length > 0) {
      const minChildRank = Math.min(...allChildren.map((cid) => rank.get(cid)!));
      const desired = minChildRank - 1;
      for (const id of group) {
        rank.set(id, desired);
      }
    }
  }

  // Normalize min rank to 0
  const minRank = Math.min(...rank.values());
  if (minRank !== 0) {
    for (const [id, r] of rank.entries()) {
      rank.set(id, r - minRank);
    }
  }

  return rank;
}

interface HorizontalGroup {
  memberIds: string[];
  desiredCenterX: number | null;
}

function buildRowSpouseGroups(
  rowIds: string[],
  byId: Map<string, Person>,
  spouseAdj: Map<string, string[]>,
): string[][] {
  const rowSet = new Set(rowIds);
  const visited = new Set<string>();
  const groups: string[][] = [];

  const sortedRowIds = [...rowIds].sort((a, b) => comparePeople(byId.get(a)!, byId.get(b)!));

  for (const id of sortedRowIds) {
    if (visited.has(id)) continue;
    // Collect connected spouse component within this row
    const members: string[] = [];
    const queue = [id];
    visited.add(id);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      members.push(curr);
      for (const next of spouseAdj.get(curr) ?? []) {
        if (rowSet.has(next) && !visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }

    // Order members linearly so a person with 2 spouses sits in the middle: [Spouse1, Hub, Spouse2]
    if (members.length <= 2) {
      members.sort((a, b) => comparePeople(byId.get(a)!, byId.get(b)!));
      groups.push(members);
    } else {
      const degree = (m: string) =>
        (spouseAdj.get(m) ?? []).filter((s) => members.includes(s)).length;
      const ordered: string[] = [];
      const used = new Set<string>();
      // Start from a degree-1 endpoint (or earliest person if cyclic)
      const endpoints = members
        .filter((m) => degree(m) === 1)
        .sort((a, b) => comparePeople(byId.get(a)!, byId.get(b)!));
      const start = endpoints[0] ?? members[0];
      const dfs = (curr: string) => {
        used.add(curr);
        ordered.push(curr);
        const neighbors = (spouseAdj.get(curr) ?? [])
          .filter((n) => members.includes(n) && !used.has(n))
          .sort((a, b) => {
            // Visit higher-degree hub before leaves when starting from a leaf
            const degDiff = degree(b) - degree(a);
            if (degDiff !== 0) return degDiff;
            return comparePeople(byId.get(a)!, byId.get(b)!);
          });
        for (const n of neighbors) {
          if (!used.has(n)) dfs(n);
        }
      };
      dfs(start);
      for (const m of members) {
        if (!used.has(m)) ordered.push(m);
      }
      groups.push(ordered);
    }
  }

  return groups;
}

function layoutComponent(
  compPeople: Person[],
  compRels: Relationship[],
  mode: ViewMode,
  offsetX: number,
): { nodes: LayoutNode[]; width: number } {
  const { width: cardW, height: cardH } = CARD_DIMENSIONS[mode];
  const genStepY = cardH + GENERATION_GAP_Y[mode];
  const byId = new Map(compPeople.map((p) => [p.id, p]));
  const rankMap = computeGenerations(compPeople, compRels);

  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const spouseAdj = new Map<string, string[]>();
  for (const p of compPeople) {
    parentsOf.set(p.id, []);
    childrenOf.set(p.id, []);
    spouseAdj.set(p.id, []);
  }
  for (const r of compRels) {
    if (r.type === 'parent_child') {
      parentsOf.get(r.personBId)!.push(r.personAId);
      childrenOf.get(r.personAId)!.push(r.personBId);
    } else {
      spouseAdj.get(r.personAId)!.push(r.personBId);
      spouseAdj.get(r.personBId)!.push(r.personAId);
    }
  }

  const maxGen = Math.max(...rankMap.values());
  const rows = new Map<number, string[]>();
  for (let g = 0; g <= maxGen; g++) rows.set(g, []);
  for (const p of compPeople) {
    rows.get(rankMap.get(p.id)!)!.push(p.id);
  }

  const xPos = new Map<string, number>();

  const placeRowGroups = (groups: HorizontalGroup[]) => {
    // Separate groups with desired centers from unanchored ones, sort by desiredCenterX
    const indexed = groups.map((g, idx) => ({ g, idx }));
    indexed.sort((a, b) => {
      const ca = a.g.desiredCenterX;
      const cb = b.g.desiredCenterX;
      if (ca !== null && cb !== null && ca !== cb) return ca - cb;
      if (ca !== null && cb === null) return -1;
      if (ca === null && cb !== null) return 1;
      return a.idx - b.idx;
    });

    let cursorX = 0;
    const placed: Array<{ memberIds: string[]; leftX: number; width: number }> = [];

    for (const { g } of indexed) {
      const groupWidth =
        g.memberIds.length * cardW + Math.max(0, g.memberIds.length - 1) * COUPLE_GAP;
      let leftX = cursorX;
      if (g.desiredCenterX !== null) {
        const idealLeft = g.desiredCenterX - groupWidth / 2;
        leftX = Math.max(cursorX, idealLeft);
      }
      placed.push({ memberIds: g.memberIds, leftX, width: groupWidth });
      cursorX = leftX + groupWidth + SIBLING_GAP;
    }

    for (const item of placed) {
      item.memberIds.forEach((id, i) => {
        xPos.set(id, item.leftX + i * (cardW + COUPLE_GAP));
      });
    }
  };

  // Pass 1 (top-down): order and position each generation using average parent X
  for (let g = 0; g <= maxGen; g++) {
    const rowIds = rows.get(g)!;
    const rawGroups = buildRowSpouseGroups(rowIds, byId, spouseAdj);
    const groups: HorizontalGroup[] = rawGroups.map((memberIds) => {
      // Order members inside couple so member with parents on the left stays on the left, etc.
      const parentCenters: number[] = [];
      for (const m of memberIds) {
        for (const pid of parentsOf.get(m)!) {
          const px = xPos.get(pid);
          if (px !== undefined) parentCenters.push(px + cardW / 2);
        }
      }
      const desiredCenterX =
        parentCenters.length > 0
          ? parentCenters.reduce((sum, v) => sum + v, 0) / parentCenters.length
          : null;
      return { memberIds, desiredCenterX };
    });
    placeRowGroups(groups);
  }

  // Pass 2 (bottom-up): pull parents gently over the midpoint of their children while keeping strict collision-free ordering
  for (let g = maxGen - 1; g >= 0; g--) {
    const rowIds = rows.get(g)!;
    const rawGroups = buildRowSpouseGroups(rowIds, byId, spouseAdj);
    const groups: HorizontalGroup[] = rawGroups.map((memberIds) => {
      const childCenters: number[] = [];
      for (const m of memberIds) {
        for (const cid of childrenOf.get(m)!) {
          const cx = xPos.get(cid);
          if (cx !== undefined) childCenters.push(cx + cardW / 2);
        }
      }
      const currentCenter =
        (xPos.get(memberIds[0])! +
          xPos.get(memberIds[memberIds.length - 1])! +
          cardW) /
        2;
      const desiredCenterX =
        childCenters.length > 0
          ? childCenters.reduce((sum, v) => sum + v, 0) / childCenters.length
          : currentCenter;
      return { memberIds, desiredCenterX };
    });
    placeRowGroups(groups);
  }

  // Normalize component X to start at offsetX
  const minX = Math.min(...xPos.values());
  const maxRight = Math.max(...[...xPos.values()].map((x) => x + cardW));
  const compWidth = maxRight - minX;

  const nodes: LayoutNode[] = compPeople.map((p) => {
    const gen = rankMap.get(p.id)!;
    return {
      personId: p.id,
      generation: gen,
      x: Math.round(xPos.get(p.id)! - minX + offsetX),
      y: Math.round(CANVAS_PADDING + gen * genStepY),
      width: cardW,
      height: cardH,
    };
  });

  return { nodes, width: compWidth };
}

export function computeTreeLayout(
  people: Person[],
  relationships: Relationship[],
  mode: ViewMode,
): TreeLayout {
  if (people.length === 0) {
    return {
      nodes: [],
      spouseEdges: [],
      parentChildEdges: [],
      bounds: { minX: 0, minY: 0, width: 0, height: 0 },
    };
  }

  const byId = new Map(people.map((p) => [p.id, p]));
  const validRels = relationships.filter(
    (r) => byId.has(r.personAId) && byId.has(r.personBId) && r.personAId !== r.personBId,
  );

  const components = findConnectedComponents(people, validRels);
  const allNodes: LayoutNode[] = [];
  let cursorX = CANVAS_PADDING;

  for (const compPeople of components) {
    const compIds = new Set(compPeople.map((p) => p.id));
    const compRels = validRels.filter(
      (r) => compIds.has(r.personAId) && compIds.has(r.personBId),
    );
    const { nodes, width } = layoutComponent(compPeople, compRels, mode, cursorX);
    allNodes.push(...nodes);
    cursorX += width + CLUSTER_GAP;
  }

  const nodeById = new Map(allNodes.map((n) => [n.personId, n]));

  // Build spouse edges
  const spouseEdges: SpouseEdge[] = [];
  const spousePairSet = new Set<string>();
  const spousePairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  for (const r of validRels) {
    if (r.type !== 'spouse') continue;
    const nodeA = nodeById.get(r.personAId);
    const nodeB = nodeById.get(r.personBId);
    if (!nodeA || !nodeB) continue;

    spousePairSet.add(spousePairKey(r.personAId, r.personBId));

    const left = nodeA.x <= nodeB.x ? nodeA : nodeB;
    const right = nodeA.x <= nodeB.x ? nodeB : nodeA;
    const gap = right.x - (left.x + left.width);
    const sameRow = left.y === right.y;
    const adjacent = sameRow && gap <= COUPLE_GAP + 16;

    spouseEdges.push({
      id: r.id,
      personAId: r.personAId,
      personBId: r.personBId,
      status: r.meta?.status,
      year: r.meta?.year,
      x1: adjacent ? left.x + left.width : left.x + left.width / 2,
      y1: adjacent ? left.y + left.height / 2 : left.y,
      x2: adjacent ? right.x : right.x + right.width / 2,
      y2: adjacent ? right.y + right.height / 2 : right.y,
      curved: !adjacent,
    });
  }

  // Build parent-child edges (merge couple parents into one elegant shared anchor when parents are spouses)
  const parentsByChild = new Map<string, string[]>();
  for (const r of validRels) {
    if (r.type !== 'parent_child') continue;
    const list = parentsByChild.get(r.personBId) ?? [];
    list.push(r.personAId);
    parentsByChild.set(r.personBId, list);
  }

  const parentChildEdges: ParentChildEdge[] = [];
  for (const [childId, parentIds] of parentsByChild.entries()) {
    const childNode = nodeById.get(childId);
    if (!childNode) continue;

    const remaining = new Set(parentIds);
    // Pair up any two parents of this child who are spouses
    for (let i = 0; i < parentIds.length; i++) {
      const p1 = parentIds[i];
      if (!remaining.has(p1)) continue;
      for (let j = i + 1; j < parentIds.length; j++) {
        const p2 = parentIds[j];
        if (!remaining.has(p2)) continue;
        if (spousePairSet.has(spousePairKey(p1, p2))) {
          const n1 = nodeById.get(p1)!;
          const n2 = nodeById.get(p2)!;
          const left = n1.x <= n2.x ? n1 : n2;
          const right = n1.x <= n2.x ? n2 : n1;
          const sameRow = left.y === right.y;
          const adjacent = sameRow && right.x - (left.x + left.width) <= COUPLE_GAP + 16;
          const fromX = adjacent
            ? (left.x + left.width + right.x) / 2
            : (left.x + left.width / 2 + right.x + right.width / 2) / 2;
          const fromY = adjacent
            ? left.y + left.height / 2
            : Math.max(left.y + left.height, right.y + right.height);

          parentChildEdges.push({
            id: `${[p1, p2].sort().join('+')}=>${childId}`,
            parentIds: [p1, p2],
            childId,
            fromX,
            fromY,
            toX: childNode.x + childNode.width / 2,
            toY: childNode.y,
          });
          remaining.delete(p1);
          remaining.delete(p2);
          break;
        }
      }
    }

    // Any remaining single/unpaired parents connect individually from their bottom center
    for (const pid of remaining) {
      const pNode = nodeById.get(pid);
      if (!pNode) continue;
      parentChildEdges.push({
        id: `${pid}=>${childId}`,
        parentIds: [pid],
        childId,
        fromX: pNode.x + pNode.width / 2,
        fromY: pNode.y + pNode.height,
        toX: childNode.x + childNode.width / 2,
        toY: childNode.y,
      });
    }
  }

  const minX = Math.min(...allNodes.map((n) => n.x)) - CANVAS_PADDING;
  const minY = Math.min(...allNodes.map((n) => n.y)) - CANVAS_PADDING;
  const maxX = Math.max(...allNodes.map((n) => n.x + n.width)) + CANVAS_PADDING;
  const maxY = Math.max(...allNodes.map((n) => n.y + n.height)) + CANVAS_PADDING;

  return {
    nodes: allNodes,
    spouseEdges,
    parentChildEdges,
    bounds: {
      minX,
      minY,
      width: maxX - minX,
      height: maxY - minY,
    },
  };
}
