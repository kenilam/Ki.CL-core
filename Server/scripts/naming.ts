/**
 * Moves the database to one naming: snake_case plural collection names and
 * camelCase fields. Safe to run again: a collection already renamed is
 * skipped, and a field is only renamed where the old name is still there.
 *
 * Run (MONGODB_DATABASE picks the database, as for the server):
 *   npx tsx Server/scripts/naming.ts
 */
import 'dotenv/config';
import { connectDatabase, mongoose } from 'server/data-sources/mongodb/index.js';
import { Assets } from 'server/data-sources/mongodb/assets/model.js';
import { ContactMessages } from 'server/data-sources/mongodb/contact-messages/model.js';
import { ImageAgentJobs } from 'server/data-sources/mongodb/image-agent-jobs/model.js';
import { ImageAgentThreads } from 'server/data-sources/mongodb/image-agent-threads/model.js';
import { KineticLightReadings } from 'server/data-sources/mongodb/kinetic-light-readings/model.js';
import { Locales } from 'server/data-sources/mongodb/locales/model.js';
import { PasswordChanges } from 'server/data-sources/mongodb/password-changes/model.js';
import { PortfolioAccess } from 'server/data-sources/mongodb/portfolio-access/model.js';
import { Portfolios } from 'server/data-sources/mongodb/portfolios/model.js';
import { Registrations } from 'server/data-sources/mongodb/registrations/model.js';
import { Secrets } from 'server/data-sources/mongodb/secrets/model.js';
import { TranslationRuns } from 'server/data-sources/mongodb/translation-runs/model.js';
import { Translations } from 'server/data-sources/mongodb/translations/model.js';
import { TreeOfLifeNodes } from 'server/data-sources/mongodb/tree-of-life/model.js';
import { UserTokens } from 'server/data-sources/mongodb/user-tokens/model.js';
import { Users } from 'server/data-sources/mongodb/users/model.js';

const COLLECTIONS: [string, string][] = [
  ['contactmessages', 'contact_messages'],
  ['moonshot-reviews', 'moonshot_reviews'],
  ['passwordchanges', 'password_changes'],
  ['portfolio-access', 'portfolio_access'],
  ['portfolio', 'portfolios'],
  ['translation-runs', 'translation_runs'],
  ['tree-of-life', 'tree_of_life'],
  ['usertokens', 'user_tokens'],
];

const FIELDS: Record<string, string[]> = {
  users: [
    'UserGUID',
    'UserName',
    'Email',
    'Password',
    'FirstName',
    'LastName',
    'Active',
    'Avatar',
  ],
  user_tokens: [
    'UserGUID',
    'Token',
    'CreatedAt',
    'LastSignedInAt',
    'LastSignedOutAt',
  ],
  registrations: ['RegistrationGUID', 'Secret', 'UserGUID'],
  password_changes: [
    'PasswordChangeGUID',
    'UserGUID',
    'Secret',
    'Password',
    'Confirmed',
    'ExpiresAt',
  ],
  contact_messages: [
    'ContactMessageGUID',
    'UserGUID',
    'Email',
    'Message',
    'ExpiresAt',
  ],
  portfolios: ['PortfolioGUID', 'Path'],
  portfolio_access: ['PortfolioGUID', 'UserGUID'],
};

const MODELS = [
  Assets,
  ContactMessages,
  ImageAgentJobs,
  ImageAgentThreads,
  KineticLightReadings,
  Locales,
  PasswordChanges,
  PortfolioAccess,
  Portfolios,
  Registrations,
  Secrets,
  TranslationRuns,
  Translations,
  TreeOfLifeNodes,
  UserTokens,
  Users,
];

const camel = (name: string) => {
  return name.charAt(0).toLowerCase() + name.slice(1);
};

async function renameCollections(db: mongoose.mongo.Db): Promise<void> {
  const names = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      ({ name }) => {
        return name;
      }
    )
  );

  for (const [from, to] of COLLECTIONS) {
    if (!names.has(from)) {
      continue;
    }

    if (names.has(to)) {
      if (await db.collection(to).estimatedDocumentCount()) {
        throw new Error(
          `Both ${from} and ${to} hold documents in ${db.databaseName}.`
        );
      }

      await db.collection(to).drop();
    }

    await db.collection(from).rename(to);
    console.log(`Renamed ${from} to ${to}.`);
  }
}

async function dropOldIndexes(
  db: mongoose.mongo.Db,
  collection: string,
  fields: string[]
): Promise<void> {
  const old = [
    ...fields,
    'SocialProviders.Provider',
    'SocialProviders.ProviderId',
  ];

  for (const { key, name } of await db.collection(collection).indexes()) {
    if (
      name &&
      Object.keys(key).some((field) => {
        return old.includes(field);
      })
    ) {
      await db.collection(collection).dropIndex(name);
      console.log(`${collection}: dropped ${name}.`);
    }
  }
}

async function renameFields(db: mongoose.mongo.Db): Promise<void> {
  for (const [collection, fields] of Object.entries(FIELDS)) {
    await dropOldIndexes(db, collection, fields);

    for (const field of fields) {
      const { modifiedCount } = await db
        .collection(collection)
        .updateMany(
          { [field]: { $exists: true } },
          { $rename: { [field]: camel(field) } }
        );

      if (modifiedCount) {
        console.log(
          `${collection}: ${field} to ${camel(field)} on ${modifiedCount} document(s).`
        );
      }
    }
  }

  const { modifiedCount } = await db
    .collection('users')
    .updateMany({ SocialProviders: { $exists: true } }, [
      {
        $set: {
          socialProviders: {
            $map: {
              input: '$SocialProviders',
              as: 'entry',
              in: {
                provider: '$$entry.Provider',
                providerId: '$$entry.ProviderId',
                _id: '$$entry._id',
              },
            },
          },
        },
      },
      { $unset: 'SocialProviders' },
    ]);

  if (modifiedCount) {
    console.log(
      `users: SocialProviders to socialProviders on ${modifiedCount} document(s).`
    );
  }
}

async function run(): Promise<void> {
  mongoose.set('autoCreate', false);
  mongoose.set('autoIndex', false);
  await connectDatabase();
  const db = mongoose.connection.db!;

  await renameCollections(db);
  await renameFields(db);

  for (const model of MODELS) {
    const dropped = await model.syncIndexes();

    if (dropped.length) {
      console.log(
        `${model.collection.collectionName}: dropped ${dropped.join(', ')}.`
      );
    }
  }

  console.log(`Done (${db.databaseName}).`);
}

run()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => {
    return mongoose.disconnect();
  });
