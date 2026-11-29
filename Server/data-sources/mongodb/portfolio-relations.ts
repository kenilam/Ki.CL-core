import {
  Portfolios,
  type IPortfolio,
} from '@/Server/data-sources/mongodb/portfolios/model.js';
import { PortfolioAccess } from '@/Server/data-sources/mongodb/portfolio-access/model.js';

/** The pieces a person may open, through their rows in `portfolio_access`. */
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
