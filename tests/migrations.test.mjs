import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { PGlite } from "@electric-sql/pglite";
import {
  loadMigrations,
  applyMigrations,
  migrationStatements,
  splitStatements,
} from "../scripts/lib/migrations.mjs";

const quiet = { log: () => {} };
async function fixture(t, files) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "givemore-migrations-"));
  const db = new PGlite();
  t.after(async () => {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  });
  await db.exec("create table public.profiles(id int primary key);");
  for (const [name, contents] of Object.entries(files))
    await writeFile(path.join(dir, name), contents);
  return { dir, db };
}

test("applies pending files in order once and picks up new migrations on later runs", async (t) => {
  const { dir, db } = await fixture(t, {
    "202611250001_first.sql":
      "begin; create table events(id int); insert into events values (1); commit;",
    "202611250002_second.sql": "insert into events values (2);",
  });
  const files = await loadMigrations(dir);
  assert.deepEqual(
    await applyMigrations(db, files, quiet),
    files.map((f) => f.name),
  );
  assert.deepEqual(await applyMigrations(db, files, quiet), []);
  await writeFile(
    path.join(dir, "202611250003_third.sql"),
    "insert into events values (3);",
  );
  assert.deepEqual(
    await applyMigrations(db, await loadMigrations(dir), quiet),
    ["202611250003_third.sql"],
  );
  assert.deepEqual((await db.query("select * from events order by id")).rows, [
    { id: 1 },
    { id: 2 },
    { id: 3 },
  ]);
  assert.equal(
    (await db.query("select count(*)::int n from app_migrations.applied"))
      .rows[0].n,
    3,
  );
});

test("rolls back the pending batch while keeping earlier applied migrations", async (t) => {
  const { dir, db } = await fixture(t, {
    "202611250001_first.sql":
      "create table events(id int); insert into events values (1);",
  });
  await applyMigrations(db, await loadMigrations(dir), quiet);
  await writeFile(
    path.join(dir, "202611250002_second.sql"),
    "begin; insert into events values (2); commit;",
  );
  await writeFile(
    path.join(dir, "202611250003_bad.sql"),
    "insert into missing_table values (3);",
  );
  const files = await loadMigrations(dir);
  await assert.rejects(
    () => applyMigrations(db, files, quiet),
    /missing_table/,
  );
  assert.deepEqual((await db.query("select * from events")).rows, [{ id: 1 }]);
  assert.equal(
    (await db.query("select count(*)::int n from app_migrations.applied"))
      .rows[0].n,
    1,
  );
  await writeFile(
    path.join(dir, "202611250003_bad.sql"),
    "insert into events values (3);",
  );
  assert.equal(
    (await applyMigrations(db, await loadMigrations(dir), quiet)).length,
    2,
  );
  assert.equal(
    (await db.query("select count(*)::int n from events")).rows[0].n,
    3,
  );
});

test("refuses edited or missing applied files before making pending changes", async (t) => {
  const { dir, db } = await fixture(t, {
    "202611250001_first.sql": "create table events(id int);",
  });
  await applyMigrations(db, await loadMigrations(dir), quiet);
  await writeFile(
    path.join(dir, "202611250001_first.sql"),
    "create table events(id bigint);",
  );
  await writeFile(
    path.join(dir, "202611250002_second.sql"),
    "insert into events values (2);",
  );
  const changed = await loadMigrations(dir);
  await assert.rejects(
    () => applyMigrations(db, changed, quiet),
    /Applied migration has changed/,
  );
  assert.equal(
    (await db.query("select count(*)::int n from events")).rows[0].n,
    0,
  );
  await rm(path.join(dir, "202611250001_first.sql"));
  const missing = await loadMigrations(dir);
  await assert.rejects(
    () => applyMigrations(db, missing, quiet),
    /missing from this checkout/,
  );
});

test("preserves an explicit order file and appends later migrations by filename", async (t) => {
  const { dir } = await fixture(t, {
    "20261125_b.sql": "select 1;",
    "20261125_a.sql": "select 2;",
    "202611260001_new.sql": "select 3;",
    "order.json": JSON.stringify(["20261125_b.sql", "20261125_a.sql"]),
  });
  assert.deepEqual(
    (await loadMigrations(dir)).map((f) => f.name),
    ["20261125_b.sql", "20261125_a.sql", "202611260001_new.sql"],
  );
  await writeFile(
    path.join(dir, "order.json"),
    JSON.stringify(["20261125_b.sql", "20261125_b.sql"]),
  );
  await assert.rejects(() => loadMigrations(dir), /unique SQL filenames/);
});

test("refuses inserting a new migration before one already applied", async (t) => {
  const { dir, db } = await fixture(t, {
    "202611250002_second.sql": "select 1;",
  });
  await applyMigrations(db, await loadMigrations(dir), quiet);
  await writeFile(path.join(dir, "202611250001_first.sql"), "select 2;");
  const files = await loadMigrations(dir);
  await assert.rejects(
    () => applyMigrations(db, files, quiet),
    /appears before applied migration/,
  );
});

test("handles function bodies, strings, identifiers, nested comments and outer transaction wrappers", () => {
  const sql = `-- comment;\nBEGIN;
 CREATE FUNCTION f() RETURNS text LANGUAGE plpgsql AS $fn$ BEGIN RETURN 'COMMIT;'; END $fn$;
 /* outer /* nested; */ comment; */ CREATE TABLE "semi;colon" (value text);
 INSERT INTO "semi;colon" VALUES ('it''s; fine');
 COMMIT; -- end`;
  const parts = migrationStatements(sql);
  assert.equal(parts.length, 3);
  assert.match(parts[0], /RETURN 'COMMIT;'/);
  assert.match(parts[1], /CREATE TABLE/);
  assert.equal(
    splitStatements("select E'escaped\\';quote'; select 2;").length,
    2,
  );
  for (const invalid of [
    "COMMIT; SELECT 1;",
    "SELECT 1; ROLLBACK;",
    "BEGIN; SELECT 1;",
    "SELECT 1; BEGIN; SELECT 2; COMMIT;",
  ])
    assert.throws(() => migrationStatements(invalid), /transaction|COMMIT/);
  assert.throws(() => splitStatements("select $fn$missing;"), /Unterminated/);
  assert.throws(() => splitStatements("select 'missing;"), /Unterminated/);
  assert.throws(() => splitStatements("/* missing"), /Unterminated/);
});

test("fails clearly without initial schema and without a connection URL", async (t) => {
  const { db } = await fixture(t, {});
  await db.exec("drop table profiles");
  await assert.rejects(
    () => applyMigrations(db, [], quiet),
    /Initial schema is missing/,
  );
  const root = fileURLToPath(new URL("../", import.meta.url));
  const result = spawnSync(process.execPath, ["scripts/migrate.mjs"], {
    cwd: root,
    env: { PATH: process.env.PATH },
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DATABASE_URL is required/);
});
