import type { CodegenConfig } from '@graphql-codegen/cli';

const SCALAR_MAP_SERVER = {
  DateTime: '@/Codegen/scalars.js#DateTime',
  EmailAddress: '@/Codegen/scalars.js#EmailAddress',
  JWT: '@/Codegen/scalars.js#JWT',
  UUID: '@/Codegen/scalars.js#UUID',
  URL: '@/Codegen/scalars.js#URL',
  NonEmptyString: '@/Codegen/scalars.js#NonEmptyString',
  AcceptLanguage: 'string',
  JSONObject: 'Record<string, string | number>',
};

const config: CodegenConfig = {
  schema: '../Server/modules/**/*.graphql',
  generates: {
    // Server-side resolver types
    '../Server/types/graphql.ts': {
      plugins: ['typescript', 'typescript-resolvers'],
      config: {
        useIndexSignature: true,
        contextType: '@/Server/context/index.js#Context',
        scalars: SCALAR_MAP_SERVER,
      },
    },
  },
};

export default config;
