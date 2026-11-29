/**
 * Grants or revokes a person's access to a portfolio piece, or removes a piece
 * and everyone's access to it. Granting creates the piece in `portfolios`
 * first if it isn't there yet. A person is named by their userGUID, which
 * `make user.guid EMAIL=…` in Ki.CL-identity prints, since core doesn't read
 * the accounts.
 *
 * Run (MONGODB_DATABASE picks test or production, as for the server):
 *   npx tsx Server/scripts/portfolio-access.ts grant moonshot <userGUID>
 *   npx tsx Server/scripts/portfolio-access.ts revoke moonshot <userGUID>
 *   npx tsx Server/scripts/portfolio-access.ts list moonshot
 *   npx tsx Server/scripts/portfolio-access.ts remove moonshot
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import {
  connectDatabase,
  mongoose,
} from '@/Server/data-sources/mongodb/index.js';
import { PortfolioAccess } from '@/Server/data-sources/mongodb/portfolio-access/model.js';
import { Portfolios } from '@/Server/data-sources/mongodb/portfolios/model.js';

const USAGE =
  'Usage: portfolio-access.ts grant|revoke <path> <userGUID> | list|remove <path>';

async function list(path: string, database: string): Promise<void> {
  const portfolio = await Portfolios.findOne({ path });
  const rows = portfolio
    ? await PortfolioAccess.find(
        { portfolioGUID: portfolio.portfolioGUID },
        'userGUID'
      )
    : [];
  const people = rows.map((row) => {
    return row.userGUID;
  });

  console.log(`${path} in ${database}: ${people.join(', ') || 'nobody'}`);
}

async function remove(path: string, database: string): Promise<void> {
  const portfolio = await Portfolios.findOne({ path });

  if (!portfolio) {
    console.log(`No ${path} in ${database}.`);
    return;
  }

  const { deletedCount } = await PortfolioAccess.deleteMany({
    portfolioGUID: portfolio.portfolioGUID,
  });
  await Portfolios.deleteOne({ portfolioGUID: portfolio.portfolioGUID });

  console.log(
    `Removed ${path} and ${deletedCount} access row(s) from ${database}.`
  );
}

async function grant(
  path: string,
  userGUID: string,
  database: string
): Promise<void> {
  // The piece is created on its first grant.
  const portfolio = await Portfolios.findOneAndUpdate(
    { path },
    { $setOnInsert: { portfolioGUID: randomUUID(), path } },
    { new: true, upsert: true }
  );
  const row = { portfolioGUID: portfolio.portfolioGUID, userGUID };

  await PortfolioAccess.updateOne(row, { $setOnInsert: row }, { upsert: true });

  console.log(`${userGUID} can open ${path} (${database}).`);
}

async function revoke(
  path: string,
  userGUID: string,
  database: string
): Promise<void> {
  const portfolio = await Portfolios.findOne({ path });
  const { deletedCount } = portfolio
    ? await PortfolioAccess.deleteOne({
        portfolioGUID: portfolio.portfolioGUID,
        userGUID,
      })
    : { deletedCount: 0 };

  console.log(
    deletedCount
      ? `${userGUID} can no longer open ${path} (${database}).`
      : `${userGUID} had no access to ${path} (${database}).`
  );
}

async function run(): Promise<void> {
  const [command, rawPath, rawUserGUID] = process.argv.slice(2);
  const path = rawPath?.trim().toLowerCase();
  const userGUID = rawUserGUID?.trim().toLowerCase();

  if (!path || !['grant', 'revoke', 'list', 'remove'].includes(command ?? '')) {
    throw new Error(USAGE);
  }

  await connectDatabase();
  const database = mongoose.connection.name;

  if (command === 'list' || command === 'remove') {
    await { list, remove }[command](path, database);
    return;
  }

  if (!userGUID) {
    throw new Error(USAGE);
  }

  await { grant, revoke }[command as 'grant' | 'revoke'](
    path,
    userGUID,
    database
  );
}

run()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => {
    return mongoose.disconnect();
  });
