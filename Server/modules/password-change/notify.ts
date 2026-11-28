import { notify, text } from 'server/data-sources/notifications/notify.js';
import { PasswordChanges } from 'server/data-sources/mongodb/password-changes/model.js';

const CHANGES = PasswordChanges.collection.collectionName;

export async function notifyChange(
  userGUID: string,
  id: string,
  context: 'done' | 'failed' | 'waiting'
): Promise<void> {
  await notify(userGUID, CHANGES, id, {
    title: text('change_password'),
    message: text('password_change', { context }),
  });
}
