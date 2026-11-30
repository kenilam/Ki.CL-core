import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`${name} is not set in .env`);
  }

  return value;
}

function optional(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

export const PORT = Number(required('PORT'));
export const MONGODB_ATLAS_URI = required('MONGODB_ATLAS_URI');
export const MONGODB_DATABASE = required('MONGODB_DATABASE');
export const CORS_ORIGINS = required('CORS_ORIGINS');
export const GOOGLE_STORAGE_BUCKET_ID = required('GOOGLE_STORAGE_BUCKET_ID');
export const GOOGLE_STORAGE_STATIC_BUCKET_ID = required(
  'GOOGLE_STORAGE_STATIC_BUCKET_ID'
);
export const GOOGLE_STORAGE_PROXY = required('GOOGLE_STORAGE_PROXY');
export const KINETIC_LIGHT_OMR_URL = required('KINETIC_LIGHT_OMR_URL');
export const MAILER_CONTACT = required('MAILER_CONTACT');
export const KICL_CLIENT_KEY = required('KICL_CLIENT_KEY');
export const GRAPHQL_INTROSPECTION =
  optional('GRAPHQL_INTROSPECTION') === 'true';
export const APOLLO_PLAYGROUND = optional('APOLLO_PLAYGROUND') === 'true';
export const GOOGLE_STORAGE_SERVICE_ACCOUNT = optional(
  'GOOGLE_STORAGE_SERVICE_ACCOUNT'
);
export const API_RUNS_QUEUE = optional('API_RUNS_QUEUE');
export const API_RUNS_URL = optional('API_RUNS_URL');
export const API_RUNS_SERVICE_ACCOUNT = optional('API_RUNS_SERVICE_ACCOUNT');
export const ADPLIST_MENTOR_SLUG = optional('ADPLIST_MENTOR_SLUG');
export const MAILER_SERVICE = optional('MAILER_SERVICE');
export const MAILER_USER = optional('MAILER_USER');
export const MAILER_PASSWORD = optional('MAILER_PASSWORD');
export const MAILER_FROM = optional('MAILER_FROM');
export const OPENAI_API_KEY = optional('OPENAI_API_KEY');
export const CLOUDFLARE_ACCOUNT_ID = optional('CLOUDFLARE_ACCOUNT_ID');
export const CLOUDFLARE_API_TOKEN = optional('CLOUDFLARE_API_TOKEN');
export const POLLINATIONS_API_KEY = optional('POLLINATIONS_API_KEY');
export const GROQ_API_KEY = optional('GROQ_API_KEY');
export const GROQ_TEXT_MODEL = optional('GROQ_TEXT_MODEL');
export const GEMINI_API_KEY = optional('GEMINI_API_KEY');
export const NOTIFICATIONS_TOPIC = optional('NOTIFICATIONS_TOPIC');
export const NOTIFICATIONS_URL = optional('NOTIFICATIONS_URL');
export const I18N_URL = optional('I18N_URL');
export const PUSH_SERVICE_ACCOUNT = optional('PUSH_SERVICE_ACCOUNT');
