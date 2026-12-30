// @ts-nocheck
import prisma from '../lib/prisma.js';

/** A centre that registered from an invite link can sign in once it is approved. */
export const activateInvitedCenterAccount = async (center: { id: string; inviteToken?: string | null }, client: any = prisma) => {
  if (!center.inviteToken) return;
  await client.user.updateMany({
    where: { studyCenterId: center.id, role: 'center_admin', status: 'inactive' },
    data: { status: 'active' },
  });
};
