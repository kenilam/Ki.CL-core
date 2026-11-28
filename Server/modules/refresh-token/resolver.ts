import { Unauthenticated } from 'server/errors/index.js';
import type { Context } from 'server/context/index.js';
import { translate } from 'server/helpers/translate.js';
import { parseCookies } from 'server/helpers/cookies.js';
import * as session from 'server/helpers/session.js';

const resolvers = {
  Mutation: {
    refreshToken: async (_: unknown, __: unknown, context: Context) => {
      const token = parseCookies(
        context.headers['cookie'] as string | undefined
      ).refresh_token;

      if (!token) {
        throw Unauthenticated(translate('api', 'error_refresh_token_missing'));
      }

      const authorization = await session.renew(token);

      if (!authorization) {
        throw Unauthenticated(translate('api', 'error_refresh_token_invalid'));
      }

      context.authorization = authorization;

      return true;
    },
  },
};

export { resolvers };
