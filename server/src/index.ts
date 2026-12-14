import { env } from './config/env';
import { createApp } from './app';
import { prisma } from './lib/prisma';

async function main() {
  await prisma.$connect();
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.info(`[api] The Gilded Hour API listening on http://localhost:${env.PORT}`);
    console.info(`[api] images: ${env.cloudinaryEnabled ? 'Cloudinary' : 'local disk (/uploads)'} · mail: ${env.smtpEnabled ? 'SMTP' : 'console'}`);
  });

  const shutdown = async (signal: string) => {
    console.info(`[api] ${signal} received, shutting down`);
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch(async (err) => {
  console.error('[api] failed to start', err);
  await prisma.$disconnect();
  process.exit(1);
});
