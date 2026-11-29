import * as i18n from '@/Server/data-sources/i18n/index.js';
import { SOURCE } from '@/Server/helpers/language.js';
import api from '@/Server/locales/en-US/api.json' with { type: 'json' };
import email from '@/Server/locales/en-US/email.json' with { type: 'json' };

const TTL_MS = 60_000;
const ENGLISH = { api, email };

let store = new Map<string, string>();
let loadedAt = 0;
let loading: Promise<void> | null = null;

function keyOf(acceptLanguage: string, namespace: string, field: string) {
  return `${acceptLanguage}:${namespace}:${field}`;
}

async function fetchWords(): Promise<void> {
  const languages = (await i18n.locales()).filter((tag) => {
    return tag !== SOURCE;
  });
  const asked = languages.flatMap((acceptLanguage) => {
    return Object.entries(ENGLISH).flatMap(([namespace, strings]) => {
      return Object.entries(strings).map(([field, source]) => {
        return { acceptLanguage, namespace, field, source };
      });
    });
  });

  if (asked.length === 0) {
    return;
  }

  const rows = await i18n.translations(asked);

  if (!rows) {
    return;
  }

  store = new Map(
    rows.map(({ acceptLanguage, namespace, field, value }) => {
      return [keyOf(acceptLanguage, namespace, field), value];
    })
  );
  loadedAt = Date.now();
}

export function load(): Promise<void> {
  loading ??= fetchWords().finally(() => {
    loading = null;
  });

  return loading;
}

export function stored(
  acceptLanguage: string,
  namespace: string,
  field: string
): string | undefined {
  if (Date.now() - loadedAt > TTL_MS) {
    void load();
  }

  return store.get(keyOf(acceptLanguage, namespace, field));
}
