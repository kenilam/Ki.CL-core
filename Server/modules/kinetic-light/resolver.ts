import { withFilter } from 'graphql-subscriptions';
import { mongo, Types } from 'mongoose';

import type { Context } from '@/Server/context/index.js';
import { KineticLightReadings } from '@/Server/data-sources/mongodb/kinetic-light-readings/model.js';
import {
  BadUserInput,
  NotFound,
  TooManyRequests,
  Unauthenticated,
  Unavailable,
} from '@/Server/errors/index.js';
import { translate } from '@/Server/helpers/translate.js';
import { startingWith } from '@/Server/helpers/starting-with.js';
import { validate } from '@/Server/helpers/validation/validate.js';
import {
  KineticLightSource,
  KineticLightStage,
  KineticLightStatus,
} from '@/Server/types/graphql.js';
import { arrange } from './arrange.js';
import { notifyReading } from './notify.js';
import { KINETIC_LIGHT_READING_UPDATED, kineticLightPubSub } from './pubsub.js';
import {
  allowanceFor,
  assertWithinQuota,
  assertWithinSaveQuota,
} from './quota.js';
import { recoverStalled } from './recover.js';
import { toResult, toSong, type ReadingResult } from './result.js';
import { startReading } from './task.js';
import {
  ArrangeSchema,
  MAX_FILE_BYTES,
  MAX_FILE_SIZE,
  ReadSchema,
  SaveSchema,
} from './validation.js';

const DUPLICATE_KEY = 11000;
const EXTENSION = /\.[a-z0-9]+$/i;
const SIGNATURES: [string, string][] = [
  ['25504446', 'application/pdf'],
  ['89504e47', 'image/png'],
  ['ffd8ff', 'image/jpeg'],
  ['47494638', 'image/gif'],
];

function requireOwner(context: Context): string {
  const owner = context.tokenPayload?.userGUID;
  if (!owner) {
    throw Unauthenticated();
  }
  return owner;
}

function mimeOf(bytes: Buffer): string | null {
  const isWebp =
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP';

  if (isWebp) {
    return 'image/webp';
  }

  const hex = bytes.subarray(0, 4).toString('hex');

  return (
    SIGNATURES.find(([signature]) => {
      return hex.startsWith(signature);
    })?.[1] ?? null
  );
}

async function start(ownerGUID: string, name: string) {
  try {
    return await KineticLightReadings.create({
      ownerGUID,
      title: name.replace(EXTENSION, '') || name,
      source: KineticLightSource.Sheet,
      status: KineticLightStatus.Reading,
      stage: KineticLightStage.Notes,
    });
  } catch (error) {
    if (
      error instanceof mongo.MongoServerError &&
      error.code === DUPLICATE_KEY
    ) {
      throw TooManyRequests(translate('api', 'kinetic_light_error_busy'));
    }
    throw error;
  }
}

// How far back a reconnecting subscriber is caught up on readings that finished.
const CAUGHT_UP_MS = 30 * 60 * 1000;

const resolvers = {
  KineticLightReading: {
    failure: (reading: ReadingResult) => {
      return reading.failure
        ? translate('api', 'kinetic_light_error', { context: reading.failure })
        : null;
    },
    mine: (reading: ReadingResult, _: unknown, context: Context) => {
      return reading.ownerGUID === context.tokenPayload?.userGUID;
    },
  },
  Query: {
    kineticLightReadings: async (_: unknown, __: unknown, context: Context) => {
      const owner = requireOwner(context);

      await recoverStalled(owner);

      const readings = await KineticLightReadings.find({
        ownerGUID: owner,
        status: KineticLightStatus.Reading,
      })
        .sort({ createdAt: -1 })
        .lean();

      return readings.map(toResult);
    },
    kineticLightSongs: async (_: unknown, __: unknown, context: Context) => {
      const owner = requireOwner(context);

      const songs = await KineticLightReadings.find({
        ownerGUID: owner,
        status: KineticLightStatus.Ready,
      })
        .sort({ createdAt: -1 })
        .select('title source createdAt')
        .lean();

      return songs.map(toSong);
    },
    kineticLightExamples: async (_: unknown, __: unknown, context: Context) => {
      requireOwner(context);

      const examples = await KineticLightReadings.find({
        example: true,
        status: KineticLightStatus.Ready,
      })
        .sort({ createdAt: 1 })
        .select('title source createdAt')
        .lean();

      return examples.map(toSong);
    },
    kineticLightAllowance: async (
      _: unknown,
      __: unknown,
      context: Context
    ) => {
      const owner = requireOwner(context);

      await recoverStalled(owner);

      return allowanceFor(owner);
    },
    kineticLightReading: async (
      _: unknown,
      args: { id: string },
      context: Context
    ) => {
      requireOwner(context);

      if (!Types.ObjectId.isValid(args.id)) {
        return null;
      }

      const reading = await KineticLightReadings.findById(args.id).lean();

      return reading ? toResult(reading) : null;
    },
  },
  Mutation: {
    kineticLightRead: async (
      _: unknown,
      args: { file: { name: string; data: string } },
      context: Context
    ) => {
      const owner = requireOwner(context);
      const { file } = validate(ReadSchema, args);
      const bytes = Buffer.from(file.data, 'base64');

      if (bytes.length === 0) {
        throw BadUserInput(translate('api', 'kinetic_light_error_empty'));
      }

      if (bytes.length > MAX_FILE_BYTES) {
        throw BadUserInput(
          translate('api', 'kinetic_light_error_too_large', {
            size: MAX_FILE_SIZE,
          })
        );
      }

      const mime = mimeOf(bytes);

      if (!mime) {
        throw BadUserInput(translate('api', 'kinetic_light_error_type'));
      }

      await recoverStalled(owner);
      await assertWithinQuota(owner);

      const reading = await start(owner, file.name);

      await notifyReading(toResult(reading));

      await startReading(reading._id, file.name, bytes, mime);

      return toResult(reading);
    },
    kineticLightSave: async (
      _: unknown,
      args: {
        song: { title: string; midi?: string | null; musicxml?: string | null };
      },
      context: Context
    ) => {
      const owner = requireOwner(context);
      const { song } = validate(SaveSchema, args);
      const midi = song.midi ? Buffer.from(song.midi, 'base64') : null;
      const isMusicXml = song.musicxml
        ? /<score-(?:partwise|timewise)\b/.test(song.musicxml)
        : false;

      if (
        midi ? midi.subarray(0, 4).toString('latin1') !== 'MThd' : !isMusicXml
      ) {
        throw BadUserInput(translate('api', 'kinetic_light_error_song'));
      }

      await assertWithinSaveQuota(owner);

      const reading = await KineticLightReadings.create({
        ownerGUID: owner,
        title: song.title,
        source: KineticLightSource.File,
        status: KineticLightStatus.Ready,
        midi: song.midi ?? null,
        musicxml: song.musicxml ?? null,
      });

      return toResult(reading);
    },
    kineticLightArrange: async (
      _: unknown,
      args: unknown,
      context: Context
    ) => {
      const owner = requireOwner(context);
      const { id, outline } = validate(ArrangeSchema, args);

      if (!Types.ObjectId.isValid(id)) {
        throw NotFound();
      }

      const song = await KineticLightReadings.findOne({
        _id: id,
        ownerGUID: owner,
        status: KineticLightStatus.Ready,
      }).lean();

      if (!song) {
        throw NotFound();
      }

      if (song.arrangement) {
        return toResult(song);
      }

      const arrangement = await arrange(outline, song.chords).catch(
        (error: Error) => {
          console.error(
            `[KineticLight] "${song.title}" could not be arranged: ${error.message}`
          );
          throw Unavailable(translate('api', 'kinetic_light_error_arrange'));
        }
      );
      const arranged = await KineticLightReadings.findOneAndUpdate(
        { _id: song._id, arrangement: null },
        { arrangement },
        { new: true }
      ).lean();

      return toResult(
        arranged ??
          (await KineticLightReadings.findById(song._id).lean()) ??
          song
      );
    },
  },
  Subscription: {
    kineticLightReadingUpdated: {
      subscribe: (
        _parent: unknown,
        args: Record<string, never>,
        context?: Context
      ) => {
        return startingWith(
          withFilter(
            (_parent, _args, context?: Context) => {
              if (!context) {
                throw Unauthenticated();
              }
              requireOwner(context);
              return kineticLightPubSub.asyncIterableIterator(
                KINETIC_LIGHT_READING_UPDATED
              );
            },
            (
              payload:
                { kineticLightReadingUpdated?: ReadingResult } | undefined,
              _variables: unknown,
              context?: Context
            ) => {
              return Boolean(
                payload?.kineticLightReadingUpdated &&
                payload.kineticLightReadingUpdated.ownerGUID ===
                  context?.tokenPayload?.userGUID
              );
            }
          )(undefined, args, context),
          async () => {
            const owner = context?.tokenPayload?.userGUID;

            if (!owner) {
              return [];
            }

            // What's still being read, and what finished while the caller was away.
            const readings = await KineticLightReadings.find({
              ownerGUID: owner,
              $or: [
                { status: KineticLightStatus.Reading },
                { updatedAt: { $gte: new Date(Date.now() - CAUGHT_UP_MS) } },
              ],
            }).lean();

            return readings.map((reading) => {
              return { kineticLightReadingUpdated: toResult(reading) };
            });
          }
        );
      },
    },
  },
};

export { resolvers };
