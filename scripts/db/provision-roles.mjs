// Runs scripts/db/provision-roles.sql with node-postgres, for environments
// without `psql` (the Playwright container in CI). Same variables as psql:
//
//   node scripts/db/provision-roles.mjs "$SUPERUSER_URL" \
//     database=alfoli_test owner=alfoli_owner owner_password=... \
//     app=alfoli_app app_password=...
//
// It understands only what that file uses: `:"name"` (identifier), `:'name'`
// (literal) and one `\connect`.
import { readFileSync } from 'node:fs';
import pg from 'pg';

const [url, ...pairs] = process.argv.slice(2);
const vars = Object.fromEntries(pairs.map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]));
const quote = (value, q) => q + value.replaceAll(q, q + q) + q;
const value = (name) => {
  if (!(name in vars)) throw new Error(`Missing variable: ${name}`);
  return vars[name];
};

const sql = readFileSync(new URL('./provision-roles.sql', import.meta.url), 'utf8')
  .replace(/^--.*$/gm, '')
  .replace(/:"(\w+)"/g, (_, n) => quote(value(n), '"'))
  .replace(/:'(\w+)'/g, (_, n) => quote(value(n), "'"));
const [beforeConnect, afterConnect] = sql.split(/^\\connect .*$/m);
const statements = (text) => text.split(';').map((s) => s.trim()).filter(Boolean);

async function run(connectionString, text) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    for (const statement of statements(text)) await client.query(statement);
  } finally {
    await client.end();
  }
}

await run(url, beforeConnect);
const target = new URL(url);
target.pathname = `/${vars.database}`;
await run(target.toString(), afterConnect);
