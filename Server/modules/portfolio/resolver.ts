import { portfoliosOf } from '@/Server/data-sources/mongodb/portfolio-relations.js';
import type { Context } from '@/Server/context/index.js';

const resolvers = {
  Query: {
    // Access rows exist only for signed-in people, so an anonymous session's userGUID finds none.
    portfolios: async (_: unknown, __: unknown, context: Context) => {
      if (!context.tokenPayload) {
        return [];
      }

      const portfolios = await portfoliosOf(context.tokenPayload.userGUID);

      return portfolios.map(({ portfolioGUID, path }) => {
        return { portfolioGUID, path };
      });
    },
  },
};

export { resolvers };
