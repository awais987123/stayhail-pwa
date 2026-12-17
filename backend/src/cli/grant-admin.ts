/** Grants the admin role to an existing account:  npm run grant-admin -- someone@example.com */
import pg from 'pg';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error('usage: grant-admin <email>');
const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('MIGRATION_DATABASE_URL is required');

const client = new pg.Client({ connectionString: url });
await client.connect();
const { rows } = await client.query<{ id: string }>('select id from auth.users where email = $1', [email]);
if (!rows[0]) {
  console.error(`No account with email ${email}. Sign up / sign in once first.`);
  process.exit(1);
}
await client.query(
  `insert into public.user_roles (user_id, role, status) values ($1, 'admin', 'active')
   on conflict (user_id, role) do update set status = 'active'`,
  [rows[0].id]
);
await client.query(
  `insert into public.audit_logs (actor_id, action, target_table, target_id, detail)
   values (null, 'grant_admin_cli', 'user_roles', $1, '{}'::jsonb)`,
  [rows[0].id]
);
console.log(`${email} is now an admin`);
await client.end();
