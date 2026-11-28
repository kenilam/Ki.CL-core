import bcrypt from 'bcrypt';
import { validate } from 'server/helpers/validation/validate.js';
import { SignInSchema } from './validation.js';
import { Users } from 'server/data-sources/mongodb/users/model.js';
import * as session from 'server/helpers/session.js';
import { BadUserInput, Forbidden } from 'server/errors/index.js';
import type { Context } from 'server/context/index.js';
import { translate } from 'server/helpers/translate.js';

const resolvers = {
  Mutation: {
    signIn: async (_: unknown, args: { signIn: unknown }, context: Context) => {
      const input = validate(SignInSchema, args.signIn);

      const user = await Users.findOne(
        { email: input.email },
        'email password userGUID active'
      );

      if (!user) {
        throw BadUserInput(translate('api', 'error_credentials'));
      }

      if (!user.active) {
        throw Forbidden(translate('api', 'error_account_inactive'));
      }

      const isValidPassword = await bcrypt.compare(
        input.password,
        user.password
      );
      if (!isValidPassword) {
        throw BadUserInput(translate('api', 'error_credentials'));
      }

      context.authorization = await session.start(user.userGUID, 'user');

      return true;
    },
  },
};

export { resolvers };
