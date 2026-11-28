import { randomUUID } from 'node:crypto';
import { validate } from 'server/helpers/validation/validate.js';
import { RegisterSchema } from './validation.js';
import { Users } from 'server/data-sources/mongodb/users/model.js';
import { Registrations } from 'server/data-sources/mongodb/registrations/model.js';
import { generatePassword } from 'server/data-sources/mongodb/utilities/generate-password.js';
import * as session from 'server/helpers/session.js';
import { ExistingRecord } from 'server/errors/index.js';
import type { Context } from 'server/context/index.js';
import { translate } from 'server/helpers/translate.js';

const resolvers = {
  Mutation: {
    register: async (
      _: unknown,
      args: { register: unknown },
      context: Context
    ) => {
      const input = validate(RegisterSchema, args.register);

      const existingUser = await Users.findOne({ email: input.email });
      if (existingUser) {
        throw ExistingRecord(translate('api', 'error_account_exists'));
      }

      const userGUID = randomUUID();
      const registrationGUID = randomUUID();
      const { password: secret } = await generatePassword();

      await Users.create({
        userGUID,
        email: input.email,
        password: input.password,
        firstName: input.firstName || null,
        lastName: input.lastName || null,
        active: false,
      });

      await Registrations.create({
        registrationGUID,
        secret,
        userGUID,
      });

      // TODO: Send activation email with Secret link
      // const link = `${process.env.MAILER_REGISTRATION_ACTIVATION_URL}?registrationGUID=${registrationGUID}&secret=${secret}&userGUID=${userGUID}`;

      // Issue user JWT (account not yet active, but cookie is set)
      context.authorization = await session.start(userGUID, 'user');

      return true;
    },
  },
};

export { resolvers };
