import bcrypt from 'bcrypt';
import { validate } from 'server/helpers/validation/validate.js';
import { ActivateSchema } from './validation.js';
import { Users } from 'server/data-sources/mongodb/users/model.js';
import { Registrations } from 'server/data-sources/mongodb/registrations/model.js';
import * as session from 'server/helpers/session.js';
import { BadUserInput, NotFound } from 'server/errors/index.js';
import type { Context } from 'server/context/index.js';
import { translate } from 'server/helpers/translate.js';

const resolvers = {
  Mutation: {
    activate: async (
      _: unknown,
      args: { activate: unknown },
      context: Context
    ) => {
      const input = validate(ActivateSchema, args.activate);

      const registration = await Registrations.findOne({
        registrationGUID: input.registrationGUID,
        userGUID: input.userGUID,
      });

      if (!registration) {
        throw NotFound(translate('api', 'error_registration_not_found'));
      }

      const isValidSecret = await bcrypt.compare(
        input.secret,
        registration.secret
      );
      if (!isValidSecret) {
        throw BadUserInput(translate('api', 'error_activation_secret'));
      }

      const user = await Users.findOne({ userGUID: input.userGUID });
      if (!user) {
        throw NotFound(translate('api', 'error_user_not_found'));
      }

      if (user.active) {
        throw BadUserInput(translate('api', 'error_account_active'));
      }

      await Users.updateOne({ userGUID: input.userGUID }, { active: true });

      await Registrations.deleteOne({
        registrationGUID: input.registrationGUID,
      });

      context.authorization = await session.start(input.userGUID, 'user');

      return true;
    },
  },
};

export { resolvers };
