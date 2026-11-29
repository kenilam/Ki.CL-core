import { ContactMessages } from '@/Server/data-sources/mongodb/contact-messages/model.js';
import { TooManyRequests } from '@/Server/errors/index.js';
import { translate } from '@/Server/helpers/translate.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long a message is kept before Mongo removes it. */
export const RETENTION_MS = 90 * DAY_MS;

const DAILY_LIMIT = { perUser: 3, perEmail: 3, global: 50 };

/**
 * Throws TOO_MANY_REQUESTS when no more messages may be sent today.
 *
 * Counted per session, per address and overall. The address has its own
 * limit because each message sends it an acknowledgement, and a new session
 * must not be a way to send someone more of those. One message for every
 * limit, so it does not say which one was reached.
 */
export async function assertWithinQuota(input: {
  userGUID: string;
  email: string;
}): Promise<void> {
  const createdAt = { $gte: new Date(Date.now() - DAY_MS) };

  const [fromSession, toAddress, overall] = await Promise.all([
    ContactMessages.countDocuments({ userGUID: input.userGUID, createdAt }),
    ContactMessages.countDocuments({ email: input.email, createdAt }),
    ContactMessages.countDocuments({ createdAt }),
  ]);

  if (
    fromSession >= DAILY_LIMIT.perUser ||
    toAddress >= DAILY_LIMIT.perEmail ||
    overall >= DAILY_LIMIT.global
  ) {
    throw TooManyRequests(translate('api', 'error_contact_limit'));
  }
}
