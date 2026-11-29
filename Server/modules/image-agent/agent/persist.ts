import { createHash } from 'node:crypto';

import { Storage } from '@/Server/data-sources/google/index.js';
import { Assets } from '@/Server/data-sources/mongodb/assets/model.js';
import {
  imageContentType,
  imageExtension,
} from '@/Server/helpers/image-format.js';
import type { CreatedAsset } from '@/Server/data-sources/mongodb/assets/model.js';
import type { GeneratedImage } from '@/Server/data-sources/ai/image/types.js';

/** Agent output sits under its own prefix in the pipeline bucket. */
const OBJECT_PREFIX = 'agent/';

/**
 * Content-addressed like the taxon plates, so the immutable cache header the
 * proxy sends stays true: new bytes get a new URL.
 */
function objectName(jobId: string, buffer: Buffer): string {
  const digest = createHash('sha256').update(buffer).digest('hex').slice(0, 12);
  return `${OBJECT_PREFIX}${jobId}-${digest}.${imageExtension(buffer)}`;
}

export async function persistImage(
  jobId: string,
  image: GeneratedImage
): Promise<CreatedAsset> {
  const { path } = await Storage.uploadBuffer({
    buffer: image.buffer,
    objectName: objectName(jobId, image.buffer),
    contentType: imageContentType(image.buffer),
  });

  const asset = await Assets.create({
    url: path,
    generator: image.generator,
  });

  return {
    assetId: String(asset._id),
    url: path,
    generator: image.generator,
  };
}
