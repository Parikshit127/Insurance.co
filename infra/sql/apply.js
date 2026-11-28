// infra/sql/apply.js
// Plain CommonJS (not .ts) — a Node --env-file / ts-node combination on
// current Node versions auto-detects `import` syntax and reparses the file as
// native ESM, which drops CommonJS globals like __dirname. Not worth fighting
// for a small ops script.
//
// Two phases, because they need two different connections and must straddle
// `prisma migrate dev`:
//   roles    — creates insurance_os_app/migrate/drainer, as the Postgres
//              bootstrap superuser. Must run BEFORE `prisma migrate dev`,
//              since migrate connects as insurance_os_migrate.
//   policies — applies 01_constraints.sql + 02_rls.sql, as insurance_os_migrate
//              (owns the tables prisma migrate just created, so it can ALTER
//              them). Must run AFTER `prisma migrate dev`.

const { Client } = require('pg');
const { readFileSync } = require('fs');
const { join } = require('path');

async function runFiles(connectionString, files) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    for (const file of files) {
      await client.query(readFileSync(file, 'utf8'));
    }
  } finally {
    await client.end();
  }
}

async function main() {
  const phase = process.argv[2];
  const superuserUrl = process.env.DATABASE_SUPERUSER_URL;
  const migrateUrl = process.env.DATABASE_MIGRATE_URL;

  if (phase === 'roles') {
    if (!superuserUrl) throw new Error('DATABASE_SUPERUSER_URL is required to create roles');
    await runFiles(superuserUrl, [join(__dirname, '00_roles.sql')]);
    console.log('Applied 00_roles.sql');
    return;
  }

  if (phase === 'policies') {
    if (!migrateUrl) throw new Error('DATABASE_MIGRATE_URL is required to apply constraints and RLS');
    await runFiles(migrateUrl, [join(__dirname, '00b_grants.sql'), join(__dirname, '01_constraints.sql'), join(__dirname, '02_rls.sql')]);
    console.log('Applied 00b_grants.sql, 01_constraints.sql, 02_rls.sql');
    return;
  }

  throw new Error(`Unknown phase "${phase}" — expected "roles" or "policies"`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
