import * as environment from '@/Server/environment.js';
import express from 'express';
import { createServer } from 'node:http';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@as-integrations/express5';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import cookieParser from 'cookie-parser';
import { WebSocketServer } from 'ws';
import { useServer, type Extra } from 'graphql-ws/use/ws';
import type { ConnectionInitMessage, ServerOptions } from 'graphql-ws';

import { schema } from './schema.js';
import {
  createContext,
  createWsContext,
  type Context,
} from './context/index.js';
import { corsMiddleware } from './middleware/cors.js';
import { securityHeaders } from './middleware/security-headers.js';
import { acceptLanguage } from './middleware/accept-language.js';
import {
  connectDatabase,
  mongoose,
  pingPrimary,
} from './data-sources/mongodb/index.js';
import {
  stopWatchingChanges,
  watchChanges,
} from './data-sources/mongodb/changes.js';
import { runsRoute } from './data-sources/google/tasks/index.js';
import { runImageAgentTask } from './modules/image-agent/task.js';
import { runKineticLightTask } from './modules/kinetic-light/task.js';
import { runTaxonVisualTask } from './modules/taxon-visual/task.js';
import * as words from '@/Server/data-sources/i18n/words.js';
import { createGoogleStorageAssetHandler } from './data-sources/google/storage/asset-handler.js';
import * as accounts from './data-sources/accounts/deleted.js';
import { wsValidate } from './helpers/websocket.js';
import * as clientKey from './client-key.js';
import * as push from './data-sources/google/push.js';

const GRAPHQL_BODY_LIMIT = '12mb';

const app = express();
const httpServer = createServer(app);

/**
 * Two paths share one HTTP server. Attaching two WebSocketServers with
 * `server` + `path` is broken in `ws`: a path miss aborts with 400 before
 * the other listener can handle the upgrade. Route upgrades manually.
 */
const graphqlWss = new WebSocketServer({ noServer: true });
const apiWss = new WebSocketServer({ noServer: true });

const wsServerOptions: ServerOptions<ConnectionInitMessage['payload'], Extra> =
  {
    schema,
    context: (ctx) => {
      return createWsContext({
        connectionParams: ctx.connectionParams,
        request: ctx.extra.request,
      });
    },
    validate: wsValidate,
  };

const graphqlWsCleanup = useServer(wsServerOptions, graphqlWss);
const apiWsCleanup = useServer(wsServerOptions, apiWss);

httpServer.on('upgrade', (request, socket, head) => {
  if (!clientKey.matches(request)) {
    socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
    return;
  }

  const { pathname } = new URL(request.url ?? '/', 'http://localhost');

  if (pathname === '/graphql') {
    graphqlWss.handleUpgrade(request, socket, head, (ws) => {
      graphqlWss.emit('connection', ws, request);
    });
    return;
  }

  if (pathname === '/api') {
    apiWss.handleUpgrade(request, socket, head, (ws) => {
      apiWss.emit('connection', ws, request);
    });
    return;
  }

  socket.destroy();
});

const server = new ApolloServer<Partial<Context>>({
  schema,
  introspection: environment.GRAPHQL_INTROSPECTION,
  includeStacktraceInErrorResponses: process.env.NODE_ENV === 'development',
  plugins: [
    ApolloServerPluginDrainHttpServer({ httpServer }),
    {
      async serverWillStart() {
        return {
          async drainServer() {
            await Promise.all([
              graphqlWsCleanup.dispose(),
              apiWsCleanup.dispose(),
            ]);
          },
        };
      },
    },
    environment.APOLLO_PLAYGROUND
      ? ApolloServerPluginLandingPageLocalDefault({ footer: true })
      : ApolloServerPluginLandingPageDisabled(),
  ],
});

async function start() {
  await connectDatabase();
  // The server's own messages are read from memory, so the strings are loaded before it answers.
  await words.load();
  await server.start();
  // The modules have registered how their records become events by now.
  watchChanges();

  // Ki.CL-identity's account-deleted event, pushed by Pub/Sub, or posted by identity itself locally.
  app.post(
    '/internal/accounts/deleted',
    push.check,
    express.json(),
    accounts.deleted
  );

  app.get('/health', async (req, res) => {
    if (await pingPrimary()) {
      res.status(200).json({ status: 'ok' });
      return;
    }

    res.status(503).json({ status: 'unavailable' });
  });

  app.use(clientKey.check);

  // GCS assets - stream via service account (bucket is private; anonymous proxy 403s)
  app.use(
    environment.GOOGLE_STORAGE_PROXY,
    corsMiddleware,
    createGoogleStorageAssetHandler()
  );

  // Block GET on GraphQL paths when playground is disabled (production)
  if (!environment.APOLLO_PLAYGROUND) {
    app.get('/graphql', (req, res) => {
      res.status(404).end();
    });
    app.get('/api', (req, res) => {
      res.status(404).end();
    });
    app.get('/', (req, res) => {
      res.status(404).end();
    });
  }

  const graphqlRoute = [
    securityHeaders,
    cookieParser(),
    corsMiddleware,
    express.json({ limit: GRAPHQL_BODY_LIMIT }),
    acceptLanguage,
    expressMiddleware(server, {
      context: createContext,
    }),
  ] as const;

  // Work that carries on after a request, called by Cloud Tasks (see data-sources/google/tasks).
  app.use(
    '/internal/runs',
    runsRoute({
      'image-agent': runImageAgentTask,
      'kinetic-light': runKineticLightTask,
      'taxon-visual': runTaxonVisualTask,
    })
  );

  app.use('/api', ...graphqlRoute);
  app.use('/graphql', ...graphqlRoute);
  app.use('/', ...graphqlRoute);

  // Catch-all: 404 for any unmatched route
  app.use((req, res) => {
    res.status(404).end();
  });

  httpServer.listen(environment.PORT, () => {
    console.log(`🚀 Server ready on port ${environment.PORT}, at /api`);
    console.log('🔌 WebSocket ready at /api');
    console.log(
      `🎮 Playground: ${environment.APOLLO_PLAYGROUND ? 'at /graphql' : 'disabled'}`
    );
    console.log(
      `📊 Introspection: ${environment.GRAPHQL_INTROSPECTION ? 'enabled' : 'disabled'}`
    );
  });

  // The open sockets and the database connection would keep the process alive past a stop signal, so
  // tsx watch had to force-kill it on every restart. Close them and go.
  const shutdown = (signal: NodeJS.Signals) => {
    console.log(`${signal}: shutting down`);
    for (const wss of [graphqlWss, apiWss]) {
      wss.clients.forEach((client) => {
        return client.terminate();
      });
      wss.close();
    }
    httpServer.close();
    httpServer.closeAllConnections();
    stopWatchingChanges()
      .then(() => {
        return mongoose.disconnect();
      })
      .finally(() => {
        return process.exit(0);
      });
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
