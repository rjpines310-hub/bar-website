/**
 * Integration tests run against a DISPOSABLE database given by TEST_DATABASE_URL.
 * It must already be migrated and seeded:
 *   DATABASE_URL=$TEST_DATABASE_URL npx prisma migrate reset --force
 */
if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Set TEST_DATABASE_URL to a disposable, migrated + seeded database before running tests.');
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET ??= 'test-secret-test-secret-test-secret-123456';
