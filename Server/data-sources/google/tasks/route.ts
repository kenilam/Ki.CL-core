import express, { type Request, type Response, type Router } from 'express';

import { withAcceptLanguages } from '@/Server/helpers/accept-language.js';
import * as environment from '@/Server/environment.js';

import type { Run, RunPayload } from './queue.js';

export type RunHandlers = Partial<
  Record<Run, (payload: RunPayload) => Promise<void>>
>;

/**
 * The work runs before the response is sent, so the request holds the CPU for
 * all of it. A failed run answers 204 too: the run records its own failure,
 * and the queue doesn't retry, since a retry would pay for its work again.
 */
export function runsRoute(handlers: RunHandlers): Router {
  const router = express.Router();

  router.post(
    '/:run',
    express.json({ limit: '1mb' }),
    async (req: Request, res: Response) => {
      const run = req.params.run as Run;
      const handler = handlers[run];

      if (!handler) {
        res.status(404).end();
        return;
      }

      const { acceptLanguages, ...payload } = req.body as RunPayload & {
        acceptLanguages?: string[];
      };

      try {
        await withAcceptLanguages(acceptLanguages ?? [], () => {
          return handler(payload);
        });
      } catch (error) {
        console.error(`[Runs] ${run} failed: ${(error as Error).message}`);
      }

      res.status(204).end();
    }
  );

  return router;
}
