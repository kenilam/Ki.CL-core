import type { IncomingMessage } from 'node:http';
import {
  NoSchemaIntrospectionCustomRule,
  specifiedRules,
  validate as graphqlValidate,
} from 'graphql';

import * as environment from '@/Server/environment.js';
import { parseCookies } from './cookies.js';

/**
 * A browser sends its cookies on the upgrade request; a client that can't sets
 * them in connectionParams instead.
 */
export function wsAccessToken(args: {
  connectionParams?: Readonly<Record<string, unknown>> | undefined;
  request?: IncomingMessage | undefined;
}): string | undefined {
  const { connectionParams, request } = args;

  const headerCookie =
    typeof request?.headers.cookie === 'string'
      ? request.headers.cookie
      : undefined;
  const paramCookie =
    typeof connectionParams?.cookie === 'string'
      ? connectionParams.cookie
      : typeof connectionParams?.Cookie === 'string'
        ? connectionParams.Cookie
        : undefined;
  return parseCookies(headerCookie || paramCookie).access_token;
}

/**
 * graphql-ws runs operations against the schema directly, so it ignores Apollo
 * Server's introspection setting. This applies it on the socket too.
 */
export const wsValidate: typeof graphqlValidate = (
  schema,
  documentAST,
  rules,
  options
) => {
  return graphqlValidate(
    schema,
    documentAST,
    rules ??
      (environment.GRAPHQL_INTROSPECTION
        ? specifiedRules
        : [...specifiedRules, NoSchemaIntrospectionCustomRule]),
    options
  );
};
