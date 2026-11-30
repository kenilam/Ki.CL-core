import * as v from 'valibot';

import * as clientKey from '@/Server/client-key.js';
import * as environment from '@/Server/environment.js';

const TIMEOUT_MS = 180_000;

const SheetSchema = v.object({
  lines: v.array(v.pipe(v.number(), v.integer(), v.minValue(1))),
  musicxml: v.pipe(v.string(), v.minLength(1)),
  notes: v.pipe(v.number(), v.integer(), v.minValue(0)),
});

export type Sheet = v.InferOutput<typeof SheetSchema>;

export async function readNotes(
  bytes: Buffer,
  mime: string
): Promise<Sheet | null> {
  const url = environment.KINETIC_LIGHT_OMR_URL;
  const response = await fetch(`${url}/read`, {
    method: 'POST',
    headers: {
      'Content-Type': mime,
      [clientKey.HEADER]: environment.KICL_CLIENT_KEY,
    },
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (response.status === 422) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`The sheet reader answered ${response.status}`);
  }

  return v.parse(SheetSchema, await response.json());
}
