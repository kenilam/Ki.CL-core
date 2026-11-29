import type { ExpressContextFunctionArgument } from '@as-integrations/express5';
import type { IncomingMessage } from 'node:http';
import { createAssetLoaders } from '@/Server/data-sources/mongodb/assets/loaders.js';
import { createTreeOfLifeLoaders } from '@/Server/data-sources/mongodb/tree-of-life/loaders.js';
import * as accessTokens from '@/Server/helpers/access-tokens.js';
import { wsAccessToken } from '@/Server/helpers/websocket.js';

export interface Context {
  /** The visitor's userGUID, from the access token the gateway verified. */
  tokenPayload: { userGUID: string } | null;
  loaders: ReturnType<typeof createLoaders>;
}

function createLoaders() {
  return {
    treeOfLife: createTreeOfLifeLoaders(),
    asset: createAssetLoaders(),
  };
}

function visitor(accessToken: string | undefined): Context {
  const userGUID = accessTokens.subject(accessToken);

  return {
    tokenPayload: userGUID ? { userGUID } : null,
    loaders: createLoaders(),
  };
}

export async function createContext({
  req,
}: ExpressContextFunctionArgument): Promise<Context> {
  return visitor(req.cookies?.access_token);
}

export async function createWsContext(args: {
  connectionParams?: Record<string, unknown> | undefined;
  request?: IncomingMessage;
}): Promise<Context> {
  return visitor(wsAccessToken(args));
}
