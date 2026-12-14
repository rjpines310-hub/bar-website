// Build script run by Vercel (see vercel.json → buildCommand).
//   1. Generate the Prisma client (incl. the Linux engine for Vercel's runtime)
//   2. Apply database migrations (over a direct, non-pooled connection when available)
//   3. Seed roles, permissions, settings and — on an empty menu — the demo content
//   4. Compile the API to server/dist and build the website to client/dist
import { execSync } from 'node:child_process';

const run = (cmd, extraEnv = {}) => {
  console.log(`\n▶ ${cmd}`);
  execSync(cmd, { stdio: 'inherit', env: { ...process.env, ...extraEnv } });
};

if (!process.env.DATABASE_URL) {
  console.error(
    '\n✖ DATABASE_URL is not set.\n' +
      '  In Vercel: Project → Storage → Create Database → Neon (free) → connect it to this project,\n' +
      '  then redeploy. See docs/DEPLOYMENT.md → "Vercel".\n',
  );
  process.exit(1);
}
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('\n✖ JWT_SECRET must be set to 32+ random characters in the Vercel project environment variables.\n');
  process.exit(1);
}

// Migrations take advisory locks, which connection poolers don't support — prefer the direct URL.
const directUrl = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;

process.chdir('server');
run('npx prisma generate');
run('npx prisma migrate deploy', { DATABASE_URL: directUrl });
if (process.env.SEED_ON_DEPLOY !== 'false') run('npx tsx prisma/seed.ts', { DATABASE_URL: directUrl });
run('npx tsc -p tsconfig.build.json');
process.chdir('..');
run('npm run build -w client');
console.log('\n✔ Build complete');
