import bcrypt from 'bcrypt';
import { validate } from 'server/helpers/validation/validate.js';
import { DeleteMeSchema } from './validation.js';
import { ContactMessages } from 'server/data-sources/mongodb/contact-messages/model.js';
import { forget } from 'server/data-sources/notifications/notify.js';
import { PasswordChanges } from 'server/data-sources/mongodb/password-changes/model.js';
import { PortfolioAccess } from 'server/data-sources/mongodb/portfolio-access/model.js';
import { Registrations } from 'server/data-sources/mongodb/registrations/model.js';
import { Users } from 'server/data-sources/mongodb/users/model.js';
import * as session from 'server/helpers/session.js';
import { forgetOwner } from 'server/data-sources/mongodb/forget-image-agent-owner.js';
import { BadUserInput, Unauthenticated } from 'server/errors/index.js';
import type { Context } from 'server/context/index.js';
import { translate } from 'server/helpers/translate.js';

const resolvers = {
  Mutation: {
    deleteMe: async (
      _: unknown,
      args: { deleteMe: unknown },
      context: Context
    ) => {
      if (!context.user) {
        throw Unauthenticated();
      }

      const input = validate(DeleteMeSchema, args.deleteMe);
      const { email, userGUID } = context.user;

      const user = await Users.findOne({ userGUID }, 'password');

      if (!user) {
        throw Unauthenticated(translate('api', 'error_user_not_found'));
      }

      // The session alone isn't enough to delete an account.
      if (!(await bcrypt.compare(input.currentPassword, user.password))) {
        throw BadUserInput(translate('api', 'error_password_incorrect'));
      }

      /*
       * The tokens go first: if a later step fails, the session has still
       * ended. The user goes last, so they can sign in and try again.
       */
      await session.endAll(userGUID);
      await PasswordChanges.deleteMany({ userGUID });
      await forget(userGUID);
      await PortfolioAccess.deleteMany({ userGUID });
      await Registrations.deleteMany({ userGUID });
      // Messages sent from the contact form, signed in or under this address.
      await ContactMessages.deleteMany({
        $or: [{ userGUID }, { email: email.toLowerCase() }],
      });
      // What they said to the image agent, and the pictures it drew for them.
      await forgetOwner(userGUID);
      await Users.deleteOne({ userGUID });

      context.authorization = session.revoke;

      return true;
    },
  },
};

export { resolvers };
