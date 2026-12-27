import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { postgis } from "@electric-sql/pglite-postgis";

// Minsta möjliga kopia av det Supabase tillhandahåller utanför våra migrationer.
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema extensions; grant usage on schema extensions, public to anon, authenticated, service_role;
  create schema auth; grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz,
    raw_user_meta_data jsonb default '{}', created_at timestamptz default now());
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
  create schema storage; grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated, service_role;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/')) - 1] $$;
  create publication supabase_realtime;
  create schema net; create table net.calls (id bigint generated always as identity, url text, headers jsonb, body jsonb);
  create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as
    $$ insert into net.calls (url, headers, body) values (url, headers, body) returning id $$;
  create function net.http_get(url text, timeout_milliseconds int) returns bigint language sql as
    $$ insert into net.calls (url) values (url) returning id $$;
  create table net._http_response (id bigint, status_code int, content text, timed_out boolean, error_msg text);
  create schema vault; create table vault.decrypted_secrets (id uuid default gen_random_uuid(), name text unique, decrypted_secret text);
  create function vault.create_secret(new_secret text, new_name text) returns uuid language sql as
    $$ insert into vault.decrypted_secrets (name, decrypted_secret) values (new_name, new_secret) returning id $$;
  create function vault.update_secret(secret_id uuid, new_secret text) returns void language sql as
    $$ update vault.decrypted_secrets set decrypted_secret = new_secret where id = secret_id $$;
`;

export type Row = Record<string, any>;

export async function createDb() {
  const pg = await PGlite.create({ extensions: { postgis, pg_trgm, pgcrypto } });
  await pg.exec(SUPABASE_STUB);
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const file of readdirSync(dir).sort()) {
    try {
      await pg.exec(readFileSync(join(dir, file), "utf8"));
    } catch (error) {
      throw new Error(`${file}: ${(error as Error).message}`, { cause: error });
    }
  }

  async function run(role: string, claims: object, sql: string, params: unknown[]): Promise<Row[]> {
    return pg.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await tx.exec(`set local role ${role}`);
      return (await tx.query<Row>(sql, params)).rows;
    });
  }

  return {
    pg,
    admin: async (sql: string, params: unknown[] = []) => (await pg.query<Row>(sql, params)).rows,
    anon: (sql: string, params: unknown[] = []) => run("anon", {}, sql, params),
    server: (sql: string, params: unknown[] = []) => run("service_role", {}, sql, params),
    as: (id: string, sql: string, params: unknown[] = [], aal = "aal1") =>
      run("authenticated", { sub: id, aal }, sql, params),
    async user(name: string, confirmed = true) {
      const rows = await pg.query<Row>(
        `insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3) returning id`,
        [
          `${name.toLowerCase()}@example.com`,
          confirmed ? new Date().toISOString() : null,
          JSON.stringify({ display_name: name, age_confirmed: "true" }),
        ],
      );
      return rows.rows[0]!.id as string;
    },
  };
}

export type Db = Awaited<ReturnType<typeof createDb>>;
