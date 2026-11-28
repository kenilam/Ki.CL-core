import DataLoader from 'dataloader';
import { Types } from 'mongoose';

import { Assets, type IAsset } from './model.js';

export type LeanAsset = Pick<IAsset, '_id' | 'url' | 'generator'>;

async function batchAssetsById(
  ids: readonly string[]
): Promise<Array<LeanAsset | null>> {
  const objectIds = ids
    .filter((id) => {
      return Types.ObjectId.isValid(id);
    })
    .map((id) => {
      return new Types.ObjectId(id);
    });

  const docs = objectIds.length
    ? await Assets.find({ _id: { $in: objectIds } }).lean<LeanAsset[]>()
    : [];

  const byId = new Map(
    docs.map((doc) => {
      return [String(doc._id), doc];
    })
  );
  return ids.map((id) => {
    return byId.get(id) ?? null;
  });
}

export type AssetLoaders = {
  byId: DataLoader<string, LeanAsset | null>;
};

export function createAssetLoaders(): AssetLoaders {
  return {
    byId: new DataLoader(batchAssetsById, { cache: true }),
  };
}
