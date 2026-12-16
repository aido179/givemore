import pg from "pg";
import { fileURLToPath } from "node:url";
import { loadMigrations, applyMigrations } from "./lib/migrations.mjs";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error(
    "DATABASE_URL is required. Set the Supabase PostgreSQL connection URL in your environment or .env.local (never use a VITE_ prefix).",
  );
  process.exitCode = 1;
} else {
  let client;
  try {
    const migrations = await loadMigrations(
      fileURLToPath(new URL("../supabase/migrations/", import.meta.url)),
    );
    client = new pg.Client({
      connectionString,
      connectionTimeoutMillis: 15000,
      application_name: "givemore-migrations",
    });
    await client.connect();
    await applyMigrations(client, migrations);
  } catch (error) {
    // Connection failures must not echo a URL or password to deployment logs.
    let message = error.message.replaceAll(connectionString, "[database URL]");
    try {
      const password = new URL(connectionString).password;
      for (const secret of [password, decodeURIComponent(password)])
        if (secret) message = message.replaceAll(secret, "[redacted]");
    } catch {
      /* Invalid URLs are reported without echoing the supplied value. */
    }
    if (/invalid (?:url|connection)/i.test(message))
      message = "Invalid DATABASE_URL. Use a PostgreSQL connection URL.";
    console.error(`Migration failed: ${message}`);
    process.exitCode = 1;
  } finally {
    if (client) await client.end().catch(() => {});
  }
}
