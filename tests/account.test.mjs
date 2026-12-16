import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("account names can only update the signed-in profile and reject invalid names", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create publication supabase_realtime;`);
    await db.exec(
      await readFile(
        new URL("../supabase/schema.sql", import.meta.url),
        "utf8",
      ),
    );
    const me = "00000000-0000-4000-8000-000000000001";
    const other = "00000000-0000-4000-8000-000000000002";
    await db.query(
      "insert into auth.users values ($1,'me@example.com','{}'), ($2,'other@example.com','{}')",
      [me, other],
    );
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [me]);
    await db.exec("set role authenticated");
    await db.query("select update_profile_name($1)", ["  Full Name  "]);
    assert.equal(
      (await db.query("select name from profiles where id=$1", [me])).rows[0]
        .name,
      "Full Name",
    );
    for (const name of ["", "  ", null, "x".repeat(101)])
      await assert.rejects(db.query("select update_profile_name($1)", [name]));
    await assert.rejects(
      db.query("update profiles set name='Changed' where id=$1", [other]),
    );
    await db.exec("reset role");
    assert.equal(
      (await db.query("select name from profiles where id=$1", [other])).rows[0]
        .name,
      "other",
    );
    await db.exec("set role anon");
    await assert.rejects(db.query("select update_profile_name('Anonymous')"));
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub','',false)");
    await assert.rejects(db.query("select update_profile_name('No session')"));
  } finally {
    await db.close();
  }
});
