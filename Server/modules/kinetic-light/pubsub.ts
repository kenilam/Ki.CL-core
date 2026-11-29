import { PubSub } from 'graphql-subscriptions';

import {
  onChange,
  watchingChanges,
} from '@/Server/data-sources/mongodb/changes.js';
import { KineticLightReadings } from '@/Server/data-sources/mongodb/kinetic-light-readings/model.js';
import { toResult, type LeanReading, type ReadingResult } from './result.js';

export const kineticLightPubSub = new PubSub<{
  KINETIC_LIGHT_READING_UPDATED: { kineticLightReadingUpdated: ReadingResult };
}>();

export const KINETIC_LIGHT_READING_UPDATED =
  'KINETIC_LIGHT_READING_UPDATED' as const;

function publish(reading: ReadingResult): void {
  void kineticLightPubSub.publish(KINETIC_LIGHT_READING_UPDATED, {
    kineticLightReadingUpdated: reading,
  });
}

// Every instance hears every reading written, whichever instance read the sheet.
onChange(KineticLightReadings.collection.collectionName, (document) => {
  publish(toResult(document as LeanReading));
});

/** Publishes a write in this process only while the change stream is closed. */
export function publishReadingUpdated(reading: ReadingResult): void {
  if (!watchingChanges()) {
    publish(reading);
  }
}
