// infra/deploy/release.js
// Hosted-environment counterpart of `make migrate`: runs before each deploy
// goes live (Railway preDeployCommand). Idempotent — safe on every deploy.
//
//   1. create the database named in DATABASE_SUPERUSER_URL if it is missing
//   2. apply.js roles      — create the three roles (as superuser)
//   3. set each role's password from its connection URL, so the URLs are the
//      single source of truth and the 'changeme' in 00_roles.sql never survives
//   4. prisma migrate deploy (as insurance_os_migrate)
//   5. apply.js policies   — grants, constraints, RLS
//   6. prisma db seed, only when RUN_SEED=1
//
// Plain CommonJS for the same reason as infra/sql/apply.js.

const { Client } = require('pg');
const { execFileSync } = require('child_process');
const { join } = require('path');

const ROOT = join(__dirname, '..', '..');
const BACKEND = join(ROOT, 'backend');
const APPLY = join(ROOT, 'infra', 'sql', 'apply.js');

const ROLE_URL_VARS = {
  insurance_os_app: 'DATABASE_URL',
  insurance_os_migrate: 'DATABASE_MIGRATE_URL',
  insurance_os_drainer: 'DATABASE_DRAINER_URL',
};

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function withClient(connectionString, fn) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function ensureDatabase(superuserUrl) {
  const target = new URL(superuserUrl);
  const dbName = decodeURIComponent(target.pathname.slice(1));
  const maintenance = new URL(superuserUrl);
  maintenance.pathname = '/postgres';

  await withClient(maintenance.toString(), async (client) => {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (rowCount) return;
    await client.query(`CREATE DATABASE ${client.escapeIdentifier(dbName)}`);
    console.log(`Created database ${dbName}`);
  });
}

async function setRolePasswords(superuserUrl) {
  await withClient(superuserUrl, async (client) => {
    for (const [role, envVar] of Object.entries(ROLE_URL_VARS)) {
      const url = process.env[envVar];
      if (!url) {
        if (role === 'insurance_os_drainer') continue; // nothing connects as it yet
        throw new Error(`${envVar} is required`);
      }
      const parsed = new URL(url);
      const user = decodeURIComponent(parsed.username);
      const password = decodeURIComponent(parsed.password);
      // A connection pooler (e.g. Supabase's) addresses a role as "<role>.<tenant>".
      if (user !== role && !user.startsWith(`${role}.`)) {
        throw new Error(`${envVar} must connect as ${role}, not ${user}`);
      }
      if (!password || password === 'changeme') {
        throw new Error(`${envVar} still uses the placeholder password — set a real one`);
      }
      await client.query(`ALTER ROLE ${client.escapeIdentifier(role)} PASSWORD ${client.escapeLiteral(password)}`);
    }
  });
  console.log('Set role passwords from connection URLs');
}

function run(command, args, options = {}) {
  execFileSync(command, args, { stdio: 'inherit', ...options });
}

async function main() {
  const superuserUrl = requireEnv('DATABASE_SUPERUSER_URL');
  const migrateUrl = requireEnv('DATABASE_MIGRATE_URL');
  const asMigrate = { cwd: BACKEND, env: { ...process.env, DATABASE_URL: migrateUrl } };

  await ensureDatabase(superuserUrl);
  run(process.execPath, [APPLY, 'roles']);
  await setRolePasswords(superuserUrl);
  run('npx', ['prisma', 'migrate', 'deploy'], asMigrate);
  run(process.execPath, [APPLY, 'policies']);

  if (process.env.RUN_SEED === '1') {
    run('npx', ['prisma', 'db', 'seed'], asMigrate);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
