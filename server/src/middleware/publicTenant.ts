// @ts-nocheck
// Public (signed-out) requests choose a university by its code (each landing page sends it)
// or by an invite link. Without either, the request is refused.
import prisma from '../lib/prisma.js';
import { runInTenant } from '../lib/tenant.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const findUniversityByCode = async (code: string) => {
  const university = await prisma.university.findFirst({
    where: { code: { equals: code, mode: 'insensitive' }, status: 'active' },
    include: { organization: true },
  });
  return university && !['inactive', 'suspended'].includes(university.organization.status) ? university : null;
};

export const publicTenant = asyncHandler(async (req, res, next) => {
  const code = req.get('x-university-code')?.trim();
  const token = req.params.token || req.query.invite || req.body?.inviteToken || req.get('x-invite-token');
  let organizationId: string | undefined;

  if (typeof token === 'string' && token) {
    const invite = await prisma.studyCenterInvite.findFirst({ where: { token }, select: { organizationId: true } });
    organizationId = invite?.organizationId;
  }
  if (!organizationId && code) {
    const university = await findUniversityByCode(code);
    if (!university) {
      // Never fall back to another university when a specific one was asked for
      res.status(404).json({ success: false, message: 'University not found' });
      return;
    }
    organizationId = university.organizationId;
  }

  if (!organizationId) {
    res.status(404).json({ success: false, message: 'Open this form from your university page or invite link' });
    return;
  }

  runInTenant(organizationId, () => next());
});
