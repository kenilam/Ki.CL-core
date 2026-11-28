import { AsyncLocalStorage } from 'node:async_hooks';
import { SOURCE } from 'server/helpers/language.js';

const storage = new AsyncLocalStorage<string[]>();

export function currentAcceptLanguages(): string[] {
  return storage.getStore() ?? [SOURCE];
}

export function withAcceptLanguages<T>(languages: string[], run: () => T): T {
  return storage.run(languages, run);
}
