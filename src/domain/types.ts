export type Gender = 'female' | 'male' | 'other' | null;

export interface Person {
  id: string;
  firstName: string;
  lastName: string | null;
  maidenName: string | null;
  patronymic: string | null;
  gender: Gender;
  birthDate: string | null;
  deathDate: string | null;
  isLiving: boolean;
  birthPlace: string | null;
  bio: string | null;
  photoPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PersonInput = Omit<Person, 'id' | 'createdAt' | 'updatedAt'>;

export type RelationshipType = 'parent_child' | 'spouse';

export interface SpouseMeta {
  status?: 'married' | 'divorced' | 'widowed';
  year?: string;
}

export interface Relationship {
  id: string;
  type: RelationshipType;
  personAId: string;
  personBId: string;
  meta: SpouseMeta | null;
  createdAt: string;
}

export interface FamilySettings {
  id: 1;
  familyTitle: string;
  rootPersonId: string | null;
  updatedAt: string;
}

export const DEFAULT_FAMILY_SETTINGS: FamilySettings = {
  id: 1,
  familyTitle: 'Семейное древо',
  rootPersonId: null,
  updatedAt: new Date(0).toISOString(),
};

export interface FamilyTreeData {
  settings: FamilySettings;
  people: Person[];
  relationships: Relationship[];
}

export interface BackupPayloadV1 {
  version: 1;
  exportedAt: string;
  settings: Pick<FamilySettings, 'familyTitle' | 'rootPersonId'>;
  people: Person[];
  relationships: Relationship[];
}

export type ViewMode = 'photo' | 'compact';
export type PhotoFilter = 'all' | 'missing_photo';
export type ConnectionStatus = 'connected' | 'connecting' | 'offline' | 'demo';

export interface LayoutNode {
  personId: string;
  generation: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpouseEdge {
  id: string;
  personAId: string;
  personBId: string;
  status?: SpouseMeta['status'];
  year?: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  curved: boolean;
}

export interface ParentChildEdge {
  id: string;
  parentIds: string[];
  childId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

export interface TreeLayout {
  nodes: LayoutNode[];
  spouseEdges: SpouseEdge[];
  parentChildEdges: ParentChildEdge[];
  bounds: {
    minX: number;
    minY: number;
    width: number;
    height: number;
  };
}
