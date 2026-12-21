import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('supabase/schema.sql security & functional contract', () => {
  const schemaPath = resolve(process.cwd(), 'supabase/schema.sql');

  it('enables strict RLS for authenticated family access on all data tables and private portraits bucket', () => {
    const sql = readFileSync(schemaPath, 'utf-8');

    expect(sql).toMatch(/ALTER TABLE\s+public\.family_settings\s+ENABLE ROW LEVEL SECURITY/i);
    expect(sql).toMatch(/ALTER TABLE\s+public\.people\s+ENABLE ROW LEVEL SECURITY/i);
    expect(sql).toMatch(/ALTER TABLE\s+public\.relationships\s+ENABLE ROW LEVEL SECURITY/i);
    expect(sql).toMatch(/GRANT SELECT, INSERT, UPDATE, DELETE ON public\.family_settings, public\.people, public\.relationships TO authenticated/i);
    expect(sql).toMatch(/REVOKE ALL ON public\.family_settings, public\.people, public\.relationships FROM anon, PUBLIC/i);
    expect(sql).toMatch(/auth\.role\(\)\s*=\s*'authenticated'/i);

    // Private bucket portraits (public = false)
    expect(sql).toMatch(/'portraits'/i);
    expect(sql).toMatch(/public.*false|values\s*\(\s*'portraits'\s*,\s*'portraits'\s*,\s*false/i);
    expect(sql).toMatch(/storage\.objects/i);
  });

  it('publishes all tables to supabase_realtime and defines ping() and restore_family_tree(payload jsonb)', () => {
    const sql = readFileSync(schemaPath, 'utf-8');

    expect(sql).toMatch(/supabase_realtime.*family_settings/is);
    expect(sql).toMatch(/supabase_realtime.*people/is);
    expect(sql).toMatch(/supabase_realtime.*relationships/is);

    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION\s+public\.ping\(\)/i);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION\s+public\.ping\(\)\s+TO\s+anon/i);

    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION\s+public\.restore_family_tree\s*\(\s*payload\s+jsonb\s*\)/i);
    expect(sql).toMatch(/SECURITY INVOKER/i);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION\s+public\.restore_family_tree\(jsonb\)\s+FROM\s+PUBLIC\s*,\s*anon/i);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION\s+public\.restore_family_tree\(jsonb\)\s+TO\s+authenticated/i);
  });

  it('uses NULL-safe IS DISTINCT FROM validation in restore_family_tree (Review #1)', () => {
    const sql = readFileSync(schemaPath, 'utf-8');
    expect(sql).toMatch(/\(payload->>'version'\)::int\s+IS DISTINCT FROM\s+1/i);
    expect(sql).toMatch(/jsonb_typeof\(payload->'people'\)\s+IS DISTINCT FROM\s+'array'/i);
    expect(sql).toMatch(/jsonb_typeof\(payload->'relationships'\)\s+IS DISTINCT FROM\s+'array'/i);
  });

  it('enforces parent_child acyclicity at database trigger level (Review #6)', () => {
    const sql = readFileSync(schemaPath, 'utf-8');
    expect(sql).toMatch(/WITH RECURSIVE/i);
    expect(sql).toMatch(/BEFORE INSERT OR UPDATE ON\s+public\.relationships/i);
  });
});
