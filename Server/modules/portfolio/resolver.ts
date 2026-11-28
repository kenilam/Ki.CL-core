import { portfoliosOf } from 'server/data-sources/mongodb/portfolio-relations.js';
import type { Context } from 'server/context/index.js';
import type { MePayload } from 'server/types/graphql.js';

const resolvers = {
  MePayload: {
    /*
     * Only the caller's own pieces: Me has already refused a revoked session,
     * and `context.user` is the signed-in user it resolved.
     */
    portfolios: async (
      { aud }: Pick<MePayload, 'aud'>,
      _: unknown,
      context: Context
    ) => {
      if (aud !== 'user' || !context.user) {
        return [];
      }

      const portfolios = await portfoliosOf(context.user.userGUID);

      return portfolios.map(({ portfolioGUID, path }) => {
        return { portfolioGUID, path };
      });
    },
  },
};

export { resolvers };
