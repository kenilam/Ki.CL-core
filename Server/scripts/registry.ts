/**
 * Keeps this service's record in the schema registry, the bucket the api
 * builds the supergraph from. Each service owns one record,
 * `services/<name>.json`: its name, its URL and its schema.
 *
 * Run:
 *   npx tsx Server/scripts/registry.ts record
 *   npx tsx Server/scripts/registry.ts check <bucket>
 *   npx tsx Server/scripts/registry.ts publish <bucket> <url>
 *
 * record: writes the record for this service at SERVICE_URL to the local
 * registry folder in REGISTRY, for an api on this machine.
 *
 * check: composes this schema with every other published record, and fails
 * on a composition error or a root field without the service's prefix. Cloud
 * Build runs it before deploying.
 *
 * publish: writes this service's record. Cloud Build runs it after the deploy
 * succeeds, and the api picks it up on its next poll.
 */
import 'dotenv/config';

import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { Storage } from '@google-cloud/storage';
import { composeServices } from '@theguild/federation-composition';
import {
  parse,
  print,
  type ObjectTypeDefinitionNode,
  type ObjectTypeExtensionNode,
} from 'graphql';
import { typeDefs } from '@/Server/type-defs.js';

const NAME = 'core';
const PREFIX = '';

const USAGE =
  'Usage: registry.ts record | check <bucket> | publish <bucket> <url>';
const FOLDER = 'services/';
const ROOT_TYPES = ['Query', 'Mutation', 'Subscription'];

interface ServiceRecord {
  name: string;
  url: string;
  sdl: string;
}

const LINKS = `extend schema
  @link(url: "https://specs.apollo.dev/federation/v2.7", import: ["@composeDirective"])
  @link(url: "https://ki-cl.com/auth/v1.0", import: ["@public"])
  @composeDirective(name: "@public")`;

const sdl = `${LINKS}\n\n${print(typeDefs)}`;

function record(url: string): ServiceRecord {
  return {
    name: NAME,
    url,
    sdl,
  };
}

function unprefixedRootFields(): string[] {
  if (!PREFIX) {
    return [];
  }

  return typeDefs.definitions
    .filter(
      (
        definition
      ): definition is ObjectTypeDefinitionNode | ObjectTypeExtensionNode => {
        return (
          (definition.kind === 'ObjectTypeDefinition' ||
            definition.kind === 'ObjectTypeExtension') &&
          ROOT_TYPES.includes(definition.name.value)
        );
      }
    )
    .flatMap((definition) => {
      return (definition.fields ?? [])
        .map((field) => {
          return field.name.value;
        })
        .filter((field) => {
          return !field.startsWith(PREFIX);
        })
        .map((field) => {
          return `${definition.name.value}.${field}`;
        });
    });
}

async function publishedRecords(bucket: string): Promise<ServiceRecord[]> {
  const [files] = await new Storage()
    .bucket(bucket)
    .getFiles({ prefix: FOLDER });
  const records = await Promise.all(
    files
      .filter((file) => {
        return file.name.endsWith('.json');
      })
      .map(async (file) => {
        return JSON.parse(
          (await file.download())[0].toString('utf8')
        ) as ServiceRecord;
      })
  );

  return records.filter((record) => {
    return record.name !== NAME;
  });
}

async function check(bucket: string): Promise<void> {
  const unprefixed = unprefixedRootFields();

  if (unprefixed.length) {
    throw new Error(
      `Root fields without the "${PREFIX}" prefix: ${unprefixed.join(', ')}`
    );
  }

  const others = await publishedRecords(bucket);
  const result = composeServices(
    [
      ...others,
      { name: NAME, url: `https://${NAME}.invalid/graphql`, sdl },
    ].map((record) => {
      return {
        name: record.name,
        url: record.url,
        typeDefs: parse(record.sdl),
      };
    })
  );

  if (result.errors?.length) {
    throw new Error(
      `Composition failed:\n${result.errors
        .map((error) => {
          return `- ${error.message}`;
        })
        .join('\n')}`
    );
  }

  console.log(
    `${NAME} composes with ${
      others
        .map((record) => {
          return record.name;
        })
        .join(', ') || 'no other service'
    }.`
  );
}

async function publish(bucket: string, url: string): Promise<void> {
  await new Storage()
    .bucket(bucket)
    .file(`${FOLDER}${NAME}.json`)
    .save(JSON.stringify(record(url), null, 2), {
      contentType: 'application/json',
    });

  console.log(
    `Published ${NAME} at ${url} to gs://${bucket}/${FOLDER}${NAME}.json.`
  );
}

function required(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`${name} is not set in .env`);
  }

  return value;
}

async function writeRecord(): Promise<void> {
  const folder = path.join(
    required('REGISTRY').replace(/^~(?=\/)/, os.homedir()),
    FOLDER
  );
  const file = path.join(folder, `${NAME}.json`);
  const url = new URL('/api', required('SERVICE_URL')).href;

  await mkdir(folder, { recursive: true });
  await writeFile(file, `${JSON.stringify(record(url), null, 2)}\n`);
  console.log(`Wrote ${NAME} at ${url} to ${file}.`);
}

async function run(): Promise<void> {
  const [command, bucket, url] = process.argv.slice(2);

  if (command === 'record') {
    await writeRecord();
    return;
  }

  if (command === 'check' && bucket) {
    await check(bucket);
    return;
  }

  if (command === 'publish' && bucket && url) {
    await publish(bucket, url);
    return;
  }

  throw new Error(USAGE);
}

await run();
