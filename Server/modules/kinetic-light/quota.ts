import { KineticLightReadings } from '@/Server/data-sources/mongodb/kinetic-light-readings/model.js';
import { TooManyRequests } from '@/Server/errors/index.js';
import { translate } from '@/Server/helpers/translate.js';
import {
  KineticLightSource,
  KineticLightStatus,
} from '@/Server/types/graphql.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const QUOTA = {
  perUserDailyLimit: 10,
  globalDailyLimit: 200,
  hourlyUsers: 10,
  minIntervalSeconds: 30,
  perUserDailySaves: 50,
};

export async function allowanceFor(ownerGUID: string) {
  const now = Date.now();
  const dayAgo = new Date(now - DAY_MS);
  const hourAgo = new Date(now - HOUR_MS);
  const limit = QUOTA.perUserDailyLimit;

  const sheets = { source: KineticLightSource.Sheet };

  const [busy, last, runs, everyone, recent] = await Promise.all([
    KineticLightReadings.exists({
      ownerGUID,
      status: KineticLightStatus.Reading,
    }),
    KineticLightReadings.findOne({ ownerGUID, ...sheets })
      .sort({ createdAt: -1 })
      .select('createdAt')
      .lean(),
    KineticLightReadings.countDocuments({
      ownerGUID,
      ...sheets,
      createdAt: { $gte: dayAgo },
    }),
    KineticLightReadings.countDocuments({
      ...sheets,
      createdAt: { $gte: dayAgo },
    }),
    KineticLightReadings.distinct<string>('ownerGUID', {
      ...sheets,
      createdAt: { $gte: hourAgo },
    }),
  ]);

  const pauseEnds =
    (last?.createdAt.getTime() ?? 0) + QUOTA.minIntervalSeconds * 1000;

  const closed =
    everyone >= QUOTA.globalDailyLimit ||
    (!recent.includes(ownerGUID) && recent.length >= QUOTA.hourlyUsers);

  return {
    remaining: closed ? 0 : Math.max(0, limit - runs),
    limit,
    nextAllowedAt: pauseEnds > now ? new Date(pauseEnds) : null,
    busy: Boolean(busy),
  };
}

export async function assertWithinQuota(ownerGUID: string): Promise<void> {
  const allowance = await allowanceFor(ownerGUID);

  if (allowance.busy) {
    throw TooManyRequests(translate('api', 'kinetic_light_error_busy'));
  }

  if (allowance.nextAllowedAt) {
    throw TooManyRequests(translate('api', 'kinetic_light_error_too_soon'));
  }

  if (allowance.remaining <= 0) {
    throw TooManyRequests(translate('api', 'kinetic_light_error_limit'));
  }
}

export async function assertWithinSaveQuota(ownerGUID: string): Promise<void> {
  const saved = await KineticLightReadings.countDocuments({
    ownerGUID,
    source: KineticLightSource.File,
    createdAt: { $gte: new Date(Date.now() - DAY_MS) },
  });

  if (saved >= QUOTA.perUserDailySaves) {
    throw TooManyRequests(translate('api', 'kinetic_light_error_limit'));
  }
}
