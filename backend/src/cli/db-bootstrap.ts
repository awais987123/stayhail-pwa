/**
 * One-time (idempotent) database setup, run as a PostgreSQL superuser:
 * creates the RLS roles (anon, authenticated), the owner and app logins, and
 * the database. Production does the same from deploy/postgres-init/.
 *
 *   SUPERUSER_DATABASE_URL=postgres://USER:<password>@HOST:5432/postgres
 *   DB_NAME, DB_OWNER_PASSWORD, DB_APP_PASSWORD
 */
import pg from 'pg';

const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is required`);
  return v;
};

const superUrl = need('SUPERUSER_DATABASE_URL');
const dbName = process.env.DB_NAME ?? 'stayhail';
const ownerPw = need('DB_OWNER_PASSWORD');
const appPw = need('DB_APP_PASSWORD');
if (!/^[a-z_][a-z0-9_]*$/.test(dbName)) throw new Error('DB_NAME must be a simple identifier');

const admin = new pg.Client({ connectionString: superUrl });
await admin.connect();
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

async function ensureRole(name: string, attrs: string) {
  const { rowCount } = await admin.query('select 1 from pg_roles where rolname = $1', [name]);
  await admin.query(`${rowCount ? 'alter' : 'create'} role ${name} ${attrs}`);
  console.log(`${rowCount ? 'updated' : 'created'} role ${name}`);
}

await ensureRole('anon', 'nologin noinherit');
await ensureRole('authenticated', 'nologin noinherit');
await ensureRole('stayhail_owner', `login password ${lit(ownerPw)} nosuperuser nocreaterole nocreatedb`);
await ensureRole('stayhail_app', `login password ${lit(appPw)} nosuperuser nocreaterole nocreatedb noinherit`);
// The API login may switch to the RLS roles (SET ROLE) but does not inherit their rights.
await admin.query('grant anon, authenticated to stayhail_app with inherit false, set true');

const { rowCount: hasDb } = await admin.query('select 1 from pg_database where datname = $1', [dbName]);
if (!hasDb) {
  await admin.query(`create database ${dbName} owner stayhail_owner encoding 'UTF8' template template0`);
  console.log(`created database ${dbName}`);
}
await admin.query(`revoke all on database ${dbName} from public`);
await admin.query(`grant connect on database ${dbName} to stayhail_app`);
await admin.end();
console.log('bootstrap complete');
