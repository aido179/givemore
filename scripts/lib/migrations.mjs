import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

// Split top-level statements without treating function bodies or quoted text as SQL boundaries.
export function splitStatements(sql) {
  const statements = [];
  let start = 0;
  for (let i = 0; i < sql.length; i++) {
    if (sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i + 2);
      i = end < 0 ? sql.length : end;
    } else if (sql.startsWith("/*", i)) {
      let depth = 1;
      i += 2;
      while (depth && i < sql.length) {
        if (sql.startsWith("/*", i)) {
          depth++;
          i += 2;
        } else if (sql.startsWith("*/", i)) {
          depth--;
          i += 2;
        } else i++;
      }
      if (depth) throw new Error("Unterminated SQL comment");
      i--;
    } else if (sql[i] === "'" || sql[i] === '"') {
      const quote = sql[i];
      const escapes =
        quote === "'" &&
        /[eE]/.test(sql[i - 1] || "") &&
        !/[\w$]/.test(sql[i - 2] || "");
      let closed = false;
      for (i++; i < sql.length; i++) {
        if (escapes && sql[i] === "\\") {
          i++;
          continue;
        }
        if (sql[i] !== quote) continue;
        if (sql[i + 1] === quote) {
          i++;
          continue;
        }
        closed = true;
        break;
      }
      if (!closed) throw new Error("Unterminated SQL quote");
    } else if (sql[i] === "$" && !/[\w$]/.test(sql[i - 1] || "")) {
      const tag = sql.slice(i).match(/^\$(?:[a-zA-Z_][a-zA-Z_0-9]*)?\$/)?.[0];
      if (tag) {
        const end = sql.indexOf(tag, i + tag.length);
        if (end < 0) throw new Error("Unterminated SQL function body");
        i = end + tag.length - 1;
      }
    } else if (sql[i] === ";") {
      statements.push(sql.slice(start, i).trim());
      start = i + 1;
    }
  }
  statements.push(sql.slice(start).trim());
  return statements.filter((statement) => leadingSql(statement));
}

function leadingSql(statement) {
  let rest = statement.trimStart();
  while (rest.startsWith("--") || rest.startsWith("/*")) {
    if (rest.startsWith("--")) {
      const end = rest.indexOf("\n");
      rest = end < 0 ? "" : rest.slice(end + 1).trimStart();
    } else {
      let depth = 1,
        i = 2;
      while (depth && i < rest.length) {
        if (rest.startsWith("/*", i)) {
          depth++;
          i += 2;
        } else if (rest.startsWith("*/", i)) {
          depth--;
          i += 2;
        } else i++;
      }
      rest = rest.slice(i).trimStart();
    }
  }
  return rest;
}

export function migrationStatements(sql) {
  const statements = splitStatements(sql);
  // Some files wrap themselves in BEGIN/COMMIT. The runner owns the batch transaction.
  if (
    /^BEGIN(?:\s+(?:WORK|TRANSACTION))?$/i.test(leadingSql(statements[0] || ""))
  ) {
    if (
      !/^COMMIT(?:\s+(?:WORK|TRANSACTION))?$/i.test(
        leadingSql(statements.at(-1) || ""),
      )
    ) {
      throw new Error("A migration with BEGIN must end with COMMIT");
    }
    statements.shift();
    statements.pop();
  }
  for (const statement of statements) {
    if (
      /^(?:BEGIN|COMMIT|END|ROLLBACK|ABORT|SAVEPOINT|RELEASE)\b|^START\s+TRANSACTION\b|^PREPARE\s+TRANSACTION\b/i.test(
        leadingSql(statement),
      )
    ) {
      throw new Error(
        "Migration files must not contain transaction-control statements inside the migration",
      );
    }
  }
  return statements;
}

export async function loadMigrations(directory) {
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort();
  let legacyOrder = [];
  try {
    legacyOrder = JSON.parse(
      await readFile(path.join(directory, "order.json"), "utf8"),
    );
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (
    !Array.isArray(legacyOrder) ||
    legacyOrder.some(
      (name) => typeof name !== "string" || !files.includes(name),
    ) ||
    new Set(legacyOrder).size !== legacyOrder.length
  ) {
    throw new Error(
      "Migration order.json must contain unique SQL filenames present in the migrations directory",
    );
  }
  const ordered = [
    ...legacyOrder,
    ...files.filter((name) => !legacyOrder.includes(name)),
  ];
  return Promise.all(
    ordered.map(async (name) => {
      if (!/^\d{8,14}_[a-z0-9_]+\.sql$/.test(name))
        throw new Error(`Invalid migration filename: ${name}`);
      const sql = await readFile(path.join(directory, name), "utf8");
      try {
        return {
          name,
          checksum: createHash("sha256").update(sql).digest("hex"),
          statements: migrationStatements(sql),
        };
      } catch (error) {
        throw new Error(`${name}: ${error.message}`);
      }
    }),
  );
}

export async function applyMigrations(
  client,
  migrations,
  { log = console.log } = {},
) {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL lock_timeout = '30s'");
    // A transaction-scoped lock also works through Supabase's transaction pooler.
    await client.query("SELECT pg_advisory_xact_lock(21567, 42001)");
    const {
      rows: [schema],
    } = await client.query(
      "SELECT to_regclass('public.profiles') IS NOT NULL AS installed",
    );
    if (!schema.installed)
      throw new Error(
        "Initial schema is missing. Run supabase/schema.sql on the new Supabase database first.",
      );
    await client.query("CREATE SCHEMA IF NOT EXISTS app_migrations");
    await client.query("REVOKE ALL ON SCHEMA app_migrations FROM PUBLIC");
    await client.query(`CREATE TABLE IF NOT EXISTS app_migrations.applied (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    await client.query("REVOKE ALL ON app_migrations.applied FROM PUBLIC");
    await client.query(
      "ALTER TABLE app_migrations.applied ENABLE ROW LEVEL SECURITY",
    );
    const { rows: applied } = await client.query(
      "SELECT name, checksum FROM app_migrations.applied",
    );
    const byName = new Map(
      migrations.map((migration) => [migration.name, migration]),
    );
    const appliedNames = new Set(applied.map((migration) => migration.name));
    for (const record of applied) {
      const file = byName.get(record.name);
      if (!file)
        throw new Error(
          `Applied migration is missing from this checkout: ${record.name}`,
        );
      if (file.checksum !== record.checksum)
        throw new Error(
          `Applied migration has changed: ${record.name}. Restore it and add a new migration instead.`,
        );
    }
    let pendingSeen = false;
    for (const migration of migrations) {
      if (!appliedNames.has(migration.name)) pendingSeen = true;
      else if (pendingSeen)
        throw new Error(
          `A pending migration appears before applied migration ${migration.name}. Add new migrations after the existing sequence.`,
        );
    }
    const pending = migrations.filter(
      (migration) => !appliedNames.has(migration.name),
    );
    for (const migration of pending) {
      log(`Applying ${migration.name}`);
      for (const statement of migration.statements)
        await client.query(statement);
      await client.query(
        "INSERT INTO app_migrations.applied (name, checksum) VALUES ($1, $2)",
        [migration.name, migration.checksum],
      );
    }
    await client.query("COMMIT");
    log(
      pending.length
        ? `Applied ${pending.length} migration${pending.length === 1 ? "" : "s"}.`
        : "Database is up to date.",
    );
    return pending.map((migration) => migration.name);
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* The connection may already be closed. */
    }
    throw error;
  }
}
