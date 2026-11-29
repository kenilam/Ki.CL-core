import { Types } from 'mongoose';

import { ImageAgentJobs } from '@/Server/data-sources/mongodb/image-agent-jobs/model.js';
import { ImageAgentThreads } from '@/Server/data-sources/mongodb/image-agent-threads/model.js';
import {
  ImageAgentMessageKind,
  ImageAgentRole,
  ImageAgentThreadStatus,
} from '@/Server/types/graphql.js';
import { otherFollowUp } from './agent/clarify.js';
import { visible, type LeanImageAgentThread } from './types.js';

/**
 * Goes back to one of the person's messages and asks it again. Everything from
 * that message on is hidden, and the message is added again as a new one, so it
 * counts and waits like any other message.
 *
 * The brief, style and question count go back too, to what they were for the
 * last picture still in view, so the agent answers as it would have at that
 * point.
 *
 * Resolves to the text to answer, or null when that message can't be rewound to
 * or the thread changed in the meantime.
 */
export async function rewindTo(
  thread: LeanImageAgentThread,
  messageId: string
): Promise<string | null> {
  const shown = visible(thread.messages);
  const at = shown.findIndex((entry) => {
    return entry.id === messageId;
  });
  const target = shown[at];
  if (!target || target.role !== ImageAgentRole.User || !target.text) {
    return null;
  }

  const kept = shown.slice(0, at);
  const now = new Date();
  const gone = new Set(
    shown.slice(at).map((entry) => {
      return entry.id;
    })
  );

  const lastPicture = [...kept].reverse().find((entry) => {
    return entry.kind === ImageAgentMessageKind.Image && entry.jobId;
  });
  const job = lastPicture
    ? await ImageAgentJobs.findById(lastPicture.jobId).lean()
    : null;
  const asked = kept
    .slice(lastPicture ? kept.indexOf(lastPicture) + 1 : 0)
    .filter((entry) => {
      return (
        entry.kind === ImageAgentMessageKind.Question &&
        entry.text !== otherFollowUp()
      );
    }).length;

  const messages = [
    ...thread.messages.map((entry) => {
      return gone.has(entry.id) ? { ...entry, removedAt: now } : entry;
    }),
    {
      ...target,
      id: new Types.ObjectId().toString(),
      at: now,
      removedAt: null,
    },
  ];

  // Guarded on the thread being as it was read, so two clicks go back once.
  const updated = await ImageAgentThreads.updateOne(
    {
      _id: String(thread._id),
      status: ImageAgentThreadStatus.Idle,
      updatedAt: thread.updatedAt,
    },
    {
      $set: {
        messages,
        status: ImageAgentThreadStatus.Thinking,
        brief: job?.prompt ?? null,
        style: job?.style ?? null,
        asked,
        activity: null,
      },
    }
  );

  return updated.matchedCount ? target.text : null;
}
