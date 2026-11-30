import { Storage } from '@/Server/data-sources/google/index.js';
import { Assets } from '@/Server/data-sources/mongodb/assets/model.js';
import { ImageAgentJobs } from '@/Server/data-sources/mongodb/image-agent-jobs/model.js';
import { ImageAgentThreads } from '@/Server/data-sources/mongodb/image-agent-threads/model.js';

/** The agent's objects in the bucket, as `persistImage` names them. */
const OBJECT = /\/taxon-visual\/(agent\/[^/?#]+)/;

/**
 * Removes everything the agent kept for one owner: the conversations, the
 * drawings behind them and the pictures themselves.
 *
 * The quotas are counted from these rows, so the service's daily counts drop
 * by what this owner used. A deleted account's own allowance no longer
 * matters, because its UserGUID is never used again.
 */
export async function forgetOwner(ownerGUID: string): Promise<void> {
  const [fromThreads, fromJobs] = await Promise.all([
    ImageAgentThreads.distinct('messages.assetId', { ownerGUID }),
    ImageAgentJobs.distinct('assetId', { ownerGUID }),
  ]);

  const assetIds = [...fromThreads, ...fromJobs].filter(Boolean);
  const assets = await Assets.find({ _id: { $in: assetIds } }, 'url');

  // The files go first, so a delete that fails keeps the rows that point at them, and the event's retry finds them again.
  await Promise.all(
    assets.map(async ({ url }) => {
      const name = OBJECT.exec(url)?.[1];

      if (name) {
        await Storage.deleteObject(name);
      }
    })
  );

  await Assets.deleteMany({ _id: { $in: assetIds } });
  await ImageAgentJobs.deleteMany({ ownerGUID });
  await ImageAgentThreads.deleteMany({ ownerGUID });
}
