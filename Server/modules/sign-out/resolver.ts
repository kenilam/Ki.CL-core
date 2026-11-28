import type { Context } from 'server/context/index.js';
import { parseCookies } from 'server/helpers/cookies.js';
import * as session from 'server/helpers/session.js';

const resolvers = {
  Mutation: {
    signOut: async (_: unknown, __: unknown, context: Context) => {
      await session.end(
        parseCookies(context.headers['cookie'] as string | undefined)
          .refresh_token
      );

      context.authorization = session.revoke;

      return true;
    },
  },
};

export { resolvers };
