import {
  ContactMessages,
  type IContactMessage,
} from '@/Server/data-sources/mongodb/contact-messages/model.js';
import { forgetOwner } from '@/Server/data-sources/mongodb/forget-image-agent-owner.js';
import { KineticLightReadings } from '@/Server/data-sources/mongodb/kinetic-light-readings/model.js';
import { PortfolioAccess } from '@/Server/data-sources/mongodb/portfolio-access/model.js';

/**
 * Removes what core keeps for a person whose account was deleted. Every step
 * can run again with nothing left to remove, since Pub/Sub may deliver the
 * same event more than once.
 */
export async function forgetAccount({
  userGUID,
  email,
}: Pick<IContactMessage, 'userGUID' | 'email'>): Promise<void> {
  await PortfolioAccess.deleteMany({ userGUID });
  // Messages sent from the contact form, signed in or under this address.
  await ContactMessages.deleteMany({
    $or: [{ userGUID }, { email: email.toLowerCase() }],
  });
  // What they said to the image agent, and the pictures it drew for them.
  await forgetOwner(userGUID);
  await KineticLightReadings.deleteMany({ ownerGUID: userGUID });
}
