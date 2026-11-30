import type { Request, RequestHandler } from 'express';
import { OAuth2Client } from 'google-auth-library';

import * as clientKey from '@/Server/client-key.js';
import * as environment from '@/Server/environment.js';

const verifier = new OAuth2Client();

// Pub/Sub can't send the client key, so a push proves itself with a token it signs for this service's own address.
async function fromPubSub(request: Request): Promise<boolean> {
  const email = environment.PUSH_SERVICE_ACCOUNT;
  const token = request.headers.authorization?.replace(/^Bearer /, '');

  if (!email || !token) {
    return false;
  }

  try {
    const ticket = await verifier.verifyIdToken({
      idToken: token,
      audience: `https://${request.get('host')}`,
    });
    const payload = ticket.getPayload();

    return payload?.email === email && payload.email_verified === true;
  } catch {
    return false;
  }
}

export const check: RequestHandler = async (request, response, next) => {
  if (await fromPubSub(request)) {
    next();

    return;
  }

  clientKey.check(request, response, next);
};
