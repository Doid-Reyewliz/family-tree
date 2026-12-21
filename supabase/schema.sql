-- ============================================================================
-- Семейное древо — Supabase Schema, RLS Policies, Realtime, Storage & RPCs
-- Выполните этот файл целиком в Supabase -> SQL Editor -> New Query -> Run
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Таблицы
CREATE TABLE IF NOT EXISTS public.people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL CHECK (char_length(trim(first_name)) > 0),
  last_name text,
  maiden_name text,
  patronymic text,
  gender text CHECK (gender IN ('female', 'male', 'other') OR gender IS NULL),
  birth_date text,
  death_date text,
  is_living boolean NOT NULL DEFAULT true,
  birth_place text,
  bio text,
  photo_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('parent_child', 'spouse')),
  person_a_id uuid NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  person_b_id uuid NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (person_a_id <> person_b_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS relationships_parent_child_unique_idx
  ON public.relationships (person_a_id, person_b_id)
  WHERE type = 'parent_child';

CREATE UNIQUE INDEX IF NOT EXISTS relationships_spouse_unique_idx
  ON public.relationships (LEAST(person_a_id, person_b_id), GREATEST(person_a_id, person_b_id))
  WHERE type = 'spouse';

CREATE TABLE IF NOT EXISTS public.family_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  family_title text NOT NULL DEFAULT 'Семейное древо',
  root_person_id uuid REFERENCES public.people(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.family_settings (id, family_title)
VALUES (1, 'Семейное древо')
ON CONFLICT (id) DO NOTHING;

-- 2. Триггер обновления updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS people_set_updated_at ON public.people;
CREATE TRIGGER people_set_updated_at
  BEFORE UPDATE ON public.people
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS family_settings_set_updated_at ON public.family_settings;
CREATE TRIGGER family_settings_set_updated_at
  BEFORE UPDATE ON public.family_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2b. Проверка отсутствия циклов в родственных связях на уровне БД (защита при параллельном редактировании и RPC)
CREATE OR REPLACE FUNCTION public.prevent_relationship_cycle()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_has_cycle boolean;
BEGIN
  IF NEW.type <> 'parent_child' THEN
    RETURN NEW;
  END IF;

  IF NEW.person_a_id = NEW.person_b_id THEN
    RAISE EXCEPTION 'Нельзя связать человека с самим собой';
  END IF;

  WITH RECURSIVE ancestors(person_id) AS (
    SELECT NEW.person_a_id
    UNION
    SELECT r.person_a_id
    FROM public.relationships r
    INNER JOIN ancestors a ON r.person_b_id = a.person_id
    WHERE r.type = 'parent_child'
      AND (NEW.id IS NULL OR r.id <> NEW.id)
  )
  SELECT EXISTS (
    SELECT 1 FROM ancestors WHERE person_id = NEW.person_b_id
  ) INTO v_has_cycle;

  IF v_has_cycle THEN
    RAISE EXCEPTION 'Нельзя создать циклическую родственную связь';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS relationships_prevent_cycle ON public.relationships;
CREATE TRIGGER relationships_prevent_cycle
  BEFORE INSERT OR UPDATE ON public.relationships
  FOR EACH ROW EXECUTE FUNCTION public.prevent_relationship_cycle();

-- 3. Права на таблицы и строгая защита Row Level Security (только вошедшие по семейному коду)
GRANT USAGE ON SCHEMA public TO authenticated;
REVOKE ALL ON public.family_settings, public.people, public.relationships FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.family_settings, public.people, public.relationships TO authenticated;

ALTER TABLE public.family_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.relationships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "family_settings_authenticated_all" ON public.family_settings;
CREATE POLICY "family_settings_authenticated_all"
  ON public.family_settings
  FOR ALL
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "people_authenticated_all" ON public.people;
CREATE POLICY "people_authenticated_all"
  ON public.people
  FOR ALL
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "relationships_authenticated_all" ON public.relationships;
CREATE POLICY "relationships_authenticated_all"
  ON public.relationships
  FOR ALL
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

-- 4. Приватное хранилище портретов (public = false)
INSERT INTO storage.buckets (id, name, public)
VALUES ('portraits', 'portraits', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS "portraits_authenticated_select" ON storage.objects;
CREATE POLICY "portraits_authenticated_select"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'portraits' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "portraits_authenticated_insert" ON storage.objects;
CREATE POLICY "portraits_authenticated_insert"
  ON storage.objects
  FOR INSERT
  WITH CHECK (bucket_id = 'portraits' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "portraits_authenticated_update" ON storage.objects;
CREATE POLICY "portraits_authenticated_update"
  ON storage.objects
  FOR UPDATE
  USING (bucket_id = 'portraits' AND auth.role() = 'authenticated')
  WITH CHECK (bucket_id = 'portraits' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "portraits_authenticated_delete" ON storage.objects;
CREATE POLICY "portraits_authenticated_delete"
  ON storage.objects
  FOR DELETE
  USING (bucket_id = 'portraits' AND auth.role() = 'authenticated');

-- 5. Realtime-публикация для мгновенной синхронизации между родственниками
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'family_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.family_settings;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'people'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.people;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'relationships'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.relationships;
  END IF;
END $$;

-- 6. Безопасный keep-alive пинг (не раскрывает никаких семейных данных)
CREATE OR REPLACE FUNCTION public.ping()
RETURNS text
LANGUAGE sql
SECURITY INVOKER
AS $$
  SELECT 'ok'::text;
$$;

REVOKE ALL ON FUNCTION public.ping() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ping() TO anon, authenticated;

-- 7. Атомарное восстановление резервной копии JSON в одной транзакции
CREATE OR REPLACE FUNCTION public.restore_family_tree(payload jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_title text;
  v_root uuid;
BEGIN
  IF auth.role() <> 'authenticated' THEN
    RAISE EXCEPTION 'Требуется вход по семейному коду';
  END IF;

  IF payload IS NULL OR (payload->>'version')::int IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Некорректная версия резервной копии';
  END IF;

  IF jsonb_typeof(payload->'people') IS DISTINCT FROM 'array'
     OR jsonb_typeof(payload->'relationships') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Отсутствуют массивы people или relationships';
  END IF;

  UPDATE public.family_settings SET root_person_id = NULL WHERE id = 1;
  DELETE FROM public.relationships;
  DELETE FROM public.people;

  INSERT INTO public.people (
    id, first_name, last_name, maiden_name, patronymic, gender,
    birth_date, death_date, is_living, birth_place, bio, photo_path,
    created_at, updated_at
  )
  SELECT
    (elem->>'id')::uuid,
    trim(elem->>'firstName'),
    NULLIF(trim(COALESCE(elem->>'lastName', '')), ''),
    NULLIF(trim(COALESCE(elem->>'maidenName', '')), ''),
    NULLIF(trim(COALESCE(elem->>'patronymic', '')), ''),
    NULLIF(elem->>'gender', ''),
    NULLIF(trim(COALESCE(elem->>'birthDate', '')), ''),
    NULLIF(trim(COALESCE(elem->>'deathDate', '')), ''),
    COALESCE((elem->>'isLiving')::boolean, true),
    NULLIF(trim(COALESCE(elem->>'birthPlace', '')), ''),
    NULLIF(trim(COALESCE(elem->>'bio', '')), ''),
    NULLIF(trim(COALESCE(elem->>'photoPath', '')), ''),
    COALESCE((elem->>'createdAt')::timestamptz, now()),
    COALESCE((elem->>'updatedAt')::timestamptz, now())
  FROM jsonb_array_elements(payload->'people') AS elem;

  INSERT INTO public.relationships (
    id, type, person_a_id, person_b_id, meta, created_at
  )
  SELECT
    (elem->>'id')::uuid,
    elem->>'type',
    (elem->>'personAId')::uuid,
    (elem->>'personBId')::uuid,
    CASE WHEN jsonb_typeof(elem->'meta') = 'object' THEN elem->'meta' ELSE NULL END,
    COALESCE((elem->>'createdAt')::timestamptz, now())
  FROM jsonb_array_elements(payload->'relationships') AS elem;

  v_title := COALESCE(NULLIF(trim(payload->'settings'->>'familyTitle'), ''), 'Семейное древо');
  v_root := NULLIF(payload->'settings'->>'rootPersonId', '')::uuid;

  INSERT INTO public.family_settings (id, family_title, root_person_id, updated_at)
  VALUES (1, v_title, v_root, now())
  ON CONFLICT (id) DO UPDATE
    SET family_title = EXCLUDED.family_title,
        root_person_id = EXCLUDED.root_person_id,
        updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.restore_family_tree(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_family_tree(jsonb) TO authenticated;
