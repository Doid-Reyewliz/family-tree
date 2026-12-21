import type { FamilyTreeData } from './types';

function makePortraitSvg(bg: string, coat: string, skin: string, hair: string, variant: 'woman' | 'man' | 'elder' | 'child'): string {
  const hairPath =
    variant === 'woman'
      ? `<path d="M52 72 C52 38, 108 38, 108 72 L112 108 C100 100, 96 90, 96 78 C88 84, 72 84, 64 78 C64 90, 60 100, 48 108 Z" fill="${hair}"/>`
      : variant === 'elder'
        ? `<path d="M54 68 C54 42, 106 42, 106 68 C100 56, 90 52, 80 52 C70 52, 60 56, 54 68 Z" fill="${hair}"/>`
        : variant === 'child'
          ? `<path d="M56 70 C58 46, 102 46, 104 70 C96 58, 88 55, 80 55 C70 55, 64 60, 56 70 Z" fill="${hair}"/>`
          : `<path d="M55 69 C55 42, 105 42, 105 69 C98 57, 90 54, 80 54 C70 54, 62 57, 55 69 Z" fill="${hair}"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
    <defs>
      <radialGradient id="g" cx="50%" cy="35%" r="70%">
        <stop offset="0%" stop-color="#FFFDF8" stop-opacity="0.65"/>
        <stop offset="100%" stop-color="${bg}" stop-opacity="1"/>
      </radialGradient>
    </defs>
    <rect width="160" height="160" fill="url(#g)"/>
    <circle cx="80" cy="80" r="76" fill="none" stroke="#B8935A" stroke-opacity="0.28" stroke-width="2"/>
    <path d="M26 160 C32 122, 54 110, 80 110 C106 110, 128 122, 134 160 Z" fill="${coat}"/>
    <rect x="70" y="95" width="20" height="22" rx="8" fill="${skin}"/>
    <ellipse cx="80" cy="76" rx="23" ry="27" fill="${skin}"/>
    ${hairPath}
    <circle cx="71" cy="76" r="2.2" fill="#2A2825"/>
    <circle cx="89" cy="76" r="2.2" fill="#2A2825"/>
    <path d="M74 88 Q80 93 86 88" fill="none" stroke="#6E4E42" stroke-width="2" stroke-linecap="round"/>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const TS = '2026-12-21T00:00:00.000Z';

export const SAMPLE_FAMILY_DATA: FamilyTreeData = {
  settings: {
    id: 1,
    familyTitle: 'Семья Морозовых',
    rootPersonId: 'demo-nikolay',
    updatedAt: TS,
  },
  people: [
    // Generation 0 — Great-grandparents (no surviving photos!)
    {
      id: 'demo-praskovya',
      firstName: 'Прасковья',
      lastName: 'Морозова',
      maidenName: 'Белова',
      patronymic: 'Степановна',
      gender: 'female',
      birthDate: 'около 1918',
      deathDate: '1994',
      isLiving: false,
      birthPlace: 'Вологодская область',
      bio: 'Прабабушка по отцовской линии. Фотографий, к сожалению, не сохранилось, но в семье до сих пор бережно передают её рецепт праздничного пирога с брусникой.',
      photoPath: null,
      createdAt: TS,
      updatedAt: TS,
    },
    {
      id: 'demo-vasiliy',
      firstName: 'Василий',
      lastName: 'Морозов',
      maidenName: null,
      patronymic: 'Игнатьевич',
      gender: 'male',
      birthDate: '1915',
      deathDate: '1987',
      isLiving: false,
      birthPlace: 'Вологда',
      bio: 'Столяр и мастер на все руки. Своими руками построил деревянный дом, в котором выросли дети и внуки.',
      photoPath: null,
      createdAt: TS,
      updatedAt: TS,
    },

    // Generation 1 — Grandparents (mix of photo & no-photo)
    {
      id: 'demo-nikolay',
      firstName: 'Николай',
      lastName: 'Морозов',
      maidenName: null,
      patronymic: 'Васильевич',
      gender: 'male',
      birthDate: '1944',
      deathDate: '2019',
      isLiving: false,
      birthPlace: 'Вологда',
      bio: 'Инженер-строитель, любил шахматы и долгие прогулки в лесу с внуками.',
      photoPath: makePortraitSvg('#DCE4DF', '#4A5D52', '#E5C3A6', '#B9B5AE', 'elder'),
      createdAt: TS,
      updatedAt: TS,
    },
    {
      id: 'demo-valentina',
      firstName: 'Валентина',
      lastName: 'Морозова',
      maidenName: 'Соколова',
      patronymic: 'Петровна',
      gender: 'female',
      birthDate: '14.03.1947',
      deathDate: null,
      isLiving: true,
      birthPlace: 'Ярославль',
      bio: 'Учительница литературы на пенсии. Главный хранитель семейных историй и старых писем.',
      photoPath: makePortraitSvg('#EFE4D6', '#8B6550', '#ECCBB0', '#CFCAC2', 'woman'),
      createdAt: TS,
      updatedAt: TS,
    },
    {
      id: 'demo-galina',
      firstName: 'Галина',
      lastName: 'Орлова',
      maidenName: 'Морозова',
      patronymic: 'Васильевна',
      gender: 'female',
      birthDate: '1949',
      deathDate: null,
      isLiving: true,
      birthPlace: 'Вологда',
      bio: 'Младшая сестра Николая. Врач-педиатр, живёт в Нижнем Новгороде.',
      photoPath: null,
      createdAt: TS,
      updatedAt: TS,
    },

    // Generation 2 — Parents & Aunt
    {
      id: 'demo-dmitry',
      firstName: 'Дмитрий',
      lastName: 'Морозов',
      maidenName: null,
      patronymic: 'Николаевич',
      gender: 'male',
      birthDate: '22.08.1972',
      deathDate: null,
      isLiving: true,
      birthPlace: 'Ярославль',
      bio: 'Архитектор. Инициатор оцифровки семейного архива.',
      photoPath: makePortraitSvg('#DDE5EB', '#3D5466', '#E4BE9F', '#4E3D31', 'man'),
      createdAt: TS,
      updatedAt: TS,
    },
    {
      id: 'demo-elena',
      firstName: 'Елена',
      lastName: 'Морозова',
      maidenName: 'Кузнецова',
      patronymic: 'Андреевна',
      gender: 'female',
      birthDate: '05.11.1975',
      deathDate: null,
      isLiving: true,
      birthPlace: 'Кострома',
      bio: 'Ботаник и флорист, выращивает редкие сорта роз на даче.',
      photoPath: makePortraitSvg('#F0E3E0', '#7D544E', '#EFCBB0', '#634131', 'woman'),
      createdAt: TS,
      updatedAt: TS,
    },
    {
      id: 'demo-olga',
      firstName: 'Ольга',
      lastName: 'Морозова',
      maidenName: null,
      patronymic: 'Николаевна',
      gender: 'female',
      birthDate: '1978',
      deathDate: null,
      isLiving: true,
      birthPlace: 'Ярославль',
      bio: 'Преподаватель фортепиано.',
      photoPath: makePortraitSvg('#EAE5EC', '#5E4B63', '#F0CBB3', '#523A2E', 'woman'),
      createdAt: TS,
      updatedAt: TS,
    },

    // Generation 3 — Grandchildren
    {
      id: 'demo-artem',
      firstName: 'Артём',
      lastName: 'Морозов',
      maidenName: null,
      patronymic: 'Дмитриевич',
      gender: 'male',
      birthDate: '2001',
      deathDate: null,
      isLiving: true,
      birthPlace: 'Ярославль',
      bio: 'Программист, увлекается плёночной фотографией и горными походами.',
      photoPath: makePortraitSvg('#E0E8E2', '#4F6B5A', '#E6C2A3', '#3D3028', 'man'),
      createdAt: TS,
      updatedAt: TS,
    },
    {
      id: 'demo-sofia',
      firstName: 'София',
      lastName: 'Морозова',
      maidenName: null,
      patronymic: 'Дмитриевна',
      gender: 'female',
      birthDate: '2006',
      deathDate: null,
      isLiving: true,
      birthPlace: 'Ярославль',
      bio: 'Студентка факультета дизайна, помогает собирать семейные воспоминания.',
      photoPath: makePortraitSvg('#F2EAE0', '#967248', '#F2CFB6', '#724E34', 'child'),
      createdAt: TS,
      updatedAt: TS,
    },
  ],
  relationships: [
    { id: 'rel-1', type: 'spouse', personAId: 'demo-praskovya', personBId: 'demo-vasiliy', meta: { status: 'married', year: '1941' }, createdAt: TS },
    { id: 'rel-2', type: 'parent_child', personAId: 'demo-praskovya', personBId: 'demo-nikolay', meta: null, createdAt: TS },
    { id: 'rel-3', type: 'parent_child', personAId: 'demo-vasiliy', personBId: 'demo-nikolay', meta: null, createdAt: TS },
    { id: 'rel-4', type: 'parent_child', personAId: 'demo-praskovya', personBId: 'demo-galina', meta: null, createdAt: TS },
    { id: 'rel-5', type: 'parent_child', personAId: 'demo-vasiliy', personBId: 'demo-galina', meta: null, createdAt: TS },
    { id: 'rel-6', type: 'spouse', personAId: 'demo-nikolay', personBId: 'demo-valentina', meta: { status: 'married', year: '1970' }, createdAt: TS },
    { id: 'rel-7', type: 'parent_child', personAId: 'demo-nikolay', personBId: 'demo-dmitry', meta: null, createdAt: TS },
    { id: 'rel-8', type: 'parent_child', personAId: 'demo-valentina', personBId: 'demo-dmitry', meta: null, createdAt: TS },
    { id: 'rel-9', type: 'parent_child', personAId: 'demo-nikolay', personBId: 'demo-olga', meta: null, createdAt: TS },
    { id: 'rel-10', type: 'parent_child', personAId: 'demo-valentina', personBId: 'demo-olga', meta: null, createdAt: TS },
    { id: 'rel-11', type: 'spouse', personAId: 'demo-dmitry', personBId: 'demo-elena', meta: { status: 'married', year: '1999' }, createdAt: TS },
    { id: 'rel-12', type: 'parent_child', personAId: 'demo-dmitry', personBId: 'demo-artem', meta: null, createdAt: TS },
    { id: 'rel-13', type: 'parent_child', personAId: 'demo-elena', personBId: 'demo-artem', meta: null, createdAt: TS },
    { id: 'rel-14', type: 'parent_child', personAId: 'demo-dmitry', personBId: 'demo-sofia', meta: null, createdAt: TS },
    { id: 'rel-15', type: 'parent_child', personAId: 'demo-elena', personBId: 'demo-sofia', meta: null, createdAt: TS },
  ],
};
