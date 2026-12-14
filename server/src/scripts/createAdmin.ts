/**
 * Creates or resets a Super Admin account.
 *   npm run create-admin -- --email you@bar.com --name "Your Name" --password "S3cure-password"
 */
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { SUPER_ADMIN_ROLE } from '../constants/permissions';
import { passwordSchema } from '../validators/schemas';

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg('email')?.toLowerCase();
  const name = arg('name') ?? 'Administrator';
  const password = arg('password');
  if (!email || !password) {
    console.error('Usage: npm run create-admin -- --email you@bar.com --name "Your Name" --password "S3cure-password"');
    process.exit(1);
  }
  const check = passwordSchema.safeParse(password);
  if (!check.success) {
    console.error(`Password rejected: ${check.error.issues[0].message}`);
    process.exit(1);
  }
  const role = await prisma.role.findFirst({ where: { name: SUPER_ADMIN_ROLE, isSystem: true } });
  if (!role) {
    console.error('Super Admin role missing — run "npm run db:seed" first.');
    process.exit(1);
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, name, passwordHash, roleId: role.id, position: 'Owner' },
    update: { name, passwordHash, roleId: role.id, isActive: true, tokenVersion: { increment: 1 } },
  });
  console.info(`Super Admin ready: ${user.email} (id ${user.id})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
