import { randomUUID } from 'node:crypto';
import { validate } from 'server/helpers/validation/validate.js';
import { SocialSignInSchema } from './validation.js';
import { Users } from 'server/data-sources/mongodb/users/model.js';
import * as session from 'server/helpers/session.js';
import { generatePassword } from 'server/data-sources/mongodb/utilities/generate-password.js';
import { verifyGoogleToken } from './providers/google.js';
import { verifyAppleToken } from './providers/apple.js';
import { BadUserInput } from 'server/errors/index.js';
import type { Context } from 'server/context/index.js';
import { translate } from 'server/helpers/translate.js';

interface SocialUserInfo {
  email: string;
  firstName: string | null;
  lastName: string | null;
  avatar?: string | null;
}

async function getProviderUserInfo(
  provider: string,
  token: string
): Promise<SocialUserInfo> {
  switch (provider) {
    case 'google':
      return verifyGoogleToken(token);
    case 'apple':
      return verifyAppleToken(token);
    default:
      throw BadUserInput(
        translate('api', 'error_provider_unsupported', { provider })
      );
  }
}

const resolvers = {
  Mutation: {
    socialSignIn: async (
      _: unknown,
      args: { socialSignIn: unknown },
      context: Context
    ) => {
      const input = validate(SocialSignInSchema, args.socialSignIn);

      const userInfo = await getProviderUserInfo(input.provider, input.token);

      let user = await Users.findOne({ email: userInfo.email });

      if (!user) {
        const userGUID = randomUUID();
        const { hash: password } = await generatePassword();

        user = await Users.create({
          userGUID,
          email: userInfo.email,
          password,
          firstName: userInfo.firstName,
          lastName: userInfo.lastName,
          avatar: userInfo.avatar || null,
          active: true,
          socialProviders: [
            { provider: input.provider, providerId: userInfo.email },
          ],
        });
      } else {
        const hasProvider = user.socialProviders?.some((sp) => {
          return sp.provider === input.provider;
        });

        if (!hasProvider) {
          await Users.updateOne(
            { _id: user._id },
            {
              $push: {
                socialProviders: {
                  provider: input.provider,
                  providerId: userInfo.email,
                },
              },
              $set: { active: true },
            }
          );
        }
      }

      context.authorization = await session.start(user.userGUID, 'user');

      return true;
    },
  },
};

export { resolvers };
