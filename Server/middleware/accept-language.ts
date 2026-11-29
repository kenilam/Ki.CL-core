import type { Request, Response, NextFunction } from 'express';

import * as i18n from '@/Server/data-sources/i18n/index.js';
import { withAcceptLanguages } from '@/Server/helpers/accept-language.js';

// Mounted after express.json(): the body parser calls next() from a stream callback, which runs outside this context.
export async function acceptLanguage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const languages = await i18n.accepted(req.headers['accept-language']);

  withAcceptLanguages(languages, next);
}
