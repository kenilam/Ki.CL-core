import type { protos } from '@google-cloud/pubsub';
import type { Request, Response } from 'express';

import { forgetAccount } from '@/Server/data-sources/mongodb/forget-account.js';

/** Sent by Ki.CL-identity once an account is deleted. */
interface Deleted {
  userGUID: string;
  email: string;
  at: string;
}

interface Push {
  message?: protos.google.pubsub.v1.IPubsubMessage;
}

const EVENT = 'account-deleted';

// Pub/Sub sends the event base64-encoded in `message`; locally identity posts the event itself.
function read({ body }: Request): unknown {
  const { message } = (body ?? {}) as Push;

  if (!message) {
    return body;
  }

  if (message.attributes?.event !== EVENT) {
    return undefined;
  }

  try {
    return JSON.parse(Buffer.from(String(message.data), 'base64').toString());
  } catch {
    return undefined;
  }
}

// A userGUID or email that isn't a string would let a delete match rows of other people.
const isDeleted = (value: unknown): value is Deleted => {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Deleted).userGUID === 'string' &&
    (value as Deleted).userGUID !== '' &&
    typeof (value as Deleted).email === 'string' &&
    (value as Deleted).email !== ''
  );
};

// An event that can't be read is acknowledged, or Pub/Sub would retry it forever. A failed delete answers 500, so it retries.
export async function deleted(
  request: Request,
  response: Response
): Promise<void> {
  const event = read(request);

  if (!isDeleted(event)) {
    console.warn('[Accounts] dropped an event it could not read');
    response.status(204).end();
    return;
  }

  await forgetAccount(event);
  response.status(204).end();
}
