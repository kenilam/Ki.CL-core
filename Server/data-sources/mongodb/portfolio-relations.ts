import {
  Portfolios,
  type IPortfolio,
} from 'server/data-sources/mongodb/portfolios/model.js';
import { Users, type IUser } from 'server/data-sources/mongodb/users/model.js';
import { PortfolioAccess } from 'server/data-sources/mongodb/portfolio-access/model.js';

/*
 * Users and portfolios meet in `portfolio-access`, one row per user and
 * piece. These follow that table both ways.
 */

/** The pieces a user may open. */
export async function portfoliosOf(userGUID: string): Promise<IPortfolio[]> {
  const rows = await PortfolioAccess.find({ userGUID }, 'portfolioGUID');

  return Portfolios.find({
    portfolioGUID: {
      $in: rows.map((row) => {
        return row.portfolioGUID;
      }),
    },
  });
}

/** The users who may open a piece, without their passwords. */
export async function usersOf(portfolioGUID: string): Promise<IUser[]> {
  const rows = await PortfolioAccess.find({ portfolioGUID }, 'userGUID');

  return Users.find(
    {
      userGUID: {
        $in: rows.map((row) => {
          return row.userGUID;
        }),
      },
    },
    '-password'
  );
}

/** Whether a user may open the piece at `path`. */
export async function hasPortfolioAccess(
  userGUID: string,
  path: string
): Promise<boolean> {
  const portfolio = await Portfolios.findOne(
    { path: path.toLowerCase() },
    'portfolioGUID'
  );

  if (!portfolio) {
    return false;
  }

  return Boolean(
    await PortfolioAccess.exists({
      portfolioGUID: portfolio.portfolioGUID,
      userGUID,
    })
  );
}
