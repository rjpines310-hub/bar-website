import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env';
import { sniffImage } from '../middleware/upload';
import { AppError, badRequest } from '../lib/errors';

export interface StoredImage {
  url: string;
  publicId: string;
  provider: 'cloudinary' | 'local';
}

if (env.cloudinaryEnabled) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

const LOCAL_PREFIX = 'local:';

/**
 * Stores an image in Cloudinary when configured, otherwise on local disk under /uploads.
 * The file's real type is verified from its bytes, never trusted from the client.
 */
export async function storeImage(buffer: Buffer, folder: string): Promise<StoredImage> {
  const ext = sniffImage(buffer);
  if (!ext) throw badRequest('The uploaded file is not a valid image.');
  const safeFolder = folder.replace(/[^a-z0-9-]/gi, '').slice(0, 30) || 'misc';

  if (env.cloudinaryEnabled) {
    const result = await new Promise<{ secure_url: string; public_id: string }>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          { folder: `${env.CLOUDINARY_FOLDER}/${safeFolder}`, resource_type: 'image', overwrite: false },
          (err, res) => (err || !res ? reject(err ?? new Error('Upload failed')) : resolve(res)),
        )
        .end(buffer);
    });
    return { url: result.secure_url, publicId: result.public_id, provider: 'cloudinary' };
  }

  if (env.isServerless)
    throw new AppError(503, 'Image uploads need Cloudinary on this host. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET, or paste an image URL instead.', 'UPLOADS_DISABLED');
  const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  const dir = path.join(env.uploadDir, safeFolder);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), buffer);
  return { url: `/uploads/${safeFolder}/${name}`, publicId: `${LOCAL_PREFIX}${safeFolder}/${name}`, provider: 'local' };
}

/** Best-effort removal of a previously stored image. Never throws. */
export async function removeImage(publicId?: string | null): Promise<void> {
  if (!publicId) return;
  try {
    if (publicId.startsWith(LOCAL_PREFIX)) {
      const rel = publicId.slice(LOCAL_PREFIX.length);
      const full = path.resolve(env.uploadDir, rel);
      if (full.startsWith(env.uploadDir + path.sep)) await fs.unlink(full);
    } else if (env.cloudinaryEnabled) {
      await cloudinary.uploader.destroy(publicId);
    }
  } catch {
    /* ignore — orphaned files are harmless */
  }
}
