// @ts-nocheck
// Study centre registration from a sales invite link. Signed out: the link's token identifies
// the university, and everything runs inside that university.
import { Request, Response } from 'express';
import prisma from '../lib/prisma.js';
import { runInTenant, runUnscoped } from '../lib/tenant.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateStudyCenterUserId, hashPassword } from '../utils/authUtils.js';
import { readBrand } from '../utils/brand.js';
import { savePaymentProofFile, saveEnrollmentUpload } from '../services/fileStorage.js';
import { getOnboardingStatusByCode } from '../services/onboardingStatusService.js';

const PAYMENT_REJECTED = ['finance_rejected', 'rejected_from_finance'];

const fail = (res: Response, status: number, message: string) => res.status(status).json({ success: false, message });

const findInvite = async (token: string) => {
  const invite = await prisma.studyCenterInvite.findUnique({ where: { token }, include: { organization: true } });
  return invite && !['inactive', 'suspended'].includes(invite.organization.status) ? invite : null;
};

const isOpen = (invite: any) => invite.status === 'pending' && invite.expiresAt > new Date();

const historyEntry = async (code: string, name: string, stage: string, state: string, remarks: string) => {
  const status = await getOnboardingStatusByCode(code);
  return {
    id: status?.id ?? null,
    entry: {
      status: code, statusName: status?.name || name, stage: status?.stage || stage, state: status?.state || state,
      actorName: 'Centre applicant', remarks, timestamp: new Date().toISOString(),
    },
  };
};

/** What the page shows once a centre has registered with the link. */
const registeredView = async (center: any) => {
  const [universities, fees, organization, account] = await Promise.all([
    prisma.university.findMany({ where: { id: { in: center.universityIds } }, select: { id: true, name: true, code: true } }),
    prisma.universityAuthFee.findMany({ where: { universityId: { in: center.universityIds } }, select: { universityId: true, feeDetails: true } }),
    prisma.organization.findUnique({ where: { id: center.organizationId }, select: { bankDetails: true } }),
    prisma.user.findFirst({ where: { studyCenterId: center.id, role: 'center_admin' }, select: { userId: true, email: true } }),
  ]);
  const feeOf = new Map(fees.map(fee => [fee.universityId, Number((fee.feeDetails as any)?.amount) || 0]));
  const bank = (organization?.bankDetails as any) || {};
  const rejectedPayment = PAYMENT_REJECTED.includes(center.status);
  return {
    registered: true,
    centerName: center.name,
    status: center.status,
    remarks: (rejectedPayment ? center.paymentRemarks : center.status.endsWith('rejected') ? center.opsRemarks : null) || null,
    paymentProofSubmitted: Boolean(center.paymentProof) && !rejectedPayment,
    canSubmitPayment: rejectedPayment || (center.status === 'pending_payment' && !center.paymentProof),
    universities: universities.map(university => ({ ...university, fee: feeOf.get(university.id) ?? null })),
    totalFee: universities.reduce((total, university) => total + (feeOf.get(university.id) || 0), 0),
    bankDetails: bank.accountNumber
      ? { bankName: bank.bankName, accountHolder: bank.accountHolder, accountNumber: bank.accountNumber, ifscCode: bank.ifscCode, branch: bank.branch, upiId: bank.upiId, instructions: bank.instructions }
      : null,
    login: account ? { userId: account.userId, email: account.email } : null,
  };
};

export const getCenterInvite = asyncHandler(async (req: Request, res: Response) => {
  const invite = await findInvite(req.params.token);
  if (!invite) return fail(res, 404, 'This invite link is not valid');
  if (invite.inviteType === 'student') {
    res.json({ success: true, data: { inviteType: 'student' } });
    return;
  }
  const brand = readBrand(invite.organization.metadata);
  await runInTenant(invite.organizationId, async () => {
    const center = await prisma.studyCenter.findFirst({ where: { inviteToken: invite.token } });
    if (center) {
      res.json({ success: true, data: { ...(await registeredView(center)), brand } });
      return;
    }
    if (!isOpen(invite)) return fail(res, 410, 'This invite link has expired or was already used');
    const [universities, programs] = await Promise.all([
      prisma.university.findMany({ where: { id: { in: invite.universityIds } }, select: { id: true, name: true, code: true } }),
      prisma.program.findMany({ where: { id: { in: invite.programIds } }, select: { id: true, name: true, code: true, courseType: true } }),
    ]);
    res.json({ success: true, data: { registered: false, universities, programs, brand } });
  });
});

export const registerCenter = asyncHandler(async (req: Request, res: Response) => {
  const invite = await findInvite(req.params.token);
  if (!invite || invite.inviteType === 'student') return fail(res, 404, 'This invite link is not valid');
  if (!isOpen(invite)) return fail(res, 410, 'This invite link has expired or was already used');

  const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 300) : '');
  const name = text(req.body.name);
  const code = text(req.body.code).toUpperCase();
  const address = text(req.body.address);
  const contact = text(req.body.contact);
  const email = text(req.body.email).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  // The invite belongs to one university, so there is nothing for the centre to choose
  const { universityIds } = invite;
  const files = (req.files as any[]) || [];

  if (!name || !code || !address || !contact || !/^\S+@\S+\.\S+$/.test(email)) return fail(res, 400, 'Fill in every centre detail with a valid email address');
  if (password.length < 8 || password.length > 100) return fail(res, 400, 'The password must be 8 to 100 characters');
  if (!files.length) return fail(res, 400, 'Upload at least one document');

  // Emails are unique across every university
  const taken = await runUnscoped(async () => await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } }));
  if (taken) return fail(res, 409, 'That email address already has an account. Use another one.');

  await runInTenant(invite.organizationId, async () => {
    if (await prisma.studyCenter.findFirst({ where: { code }, select: { id: true } })) return fail(res, 409, 'That centre code is already taken');

    const userId = await generateStudyCenterUserId(invite.organizationId);
    const hashed = await hashPassword(password);
    const { id: onboardingStatusId, entry } = await historyEntry('pending_verification', 'Pending Operations Verification', 'operations', 'pending', 'Registered from an invite link');

    const claimed = await prisma.$transaction(async tx => {
      // Claimed first, so two submissions cannot both use the link
      const claim = await tx.studyCenterInvite.updateMany({ where: { id: invite.id, status: 'pending', expiresAt: { gt: new Date() } }, data: { status: 'used', usedAt: new Date() } });
      if (!claim.count) return false;
      const documents = [];
      for (const file of files) documents.push({ name: file.originalname, url: await saveEnrollmentUpload(file, invite.organizationId) });
      const center = await tx.studyCenter.create({
        data: {
          organizationId: invite.organizationId, name, code, address, contact, email,
          universityIds, programIds: invite.programIds, referredBy: invite.referredBy, inviteToken: invite.token,
          status: 'pending_verification', onboardingStatusId, statusHistory: [entry], pendingDocuments: documents,
        },
      });
      // Cannot sign in until Finance approves the centre
      await tx.user.create({
        data: {
          userId, organizationId: invite.organizationId, universityId: universityIds[0], studyCenterId: center.id,
          email, password: hashed, name: `${name} Admin`, role: 'center_admin', phone: contact, status: 'inactive',
        },
      });
      return true;
    }, { maxWait: 20000, timeout: 60000 });

    if (!claimed) return fail(res, 410, 'This invite link has already been used');
    res.status(201).json({ success: true, data: { userId, email } });
  });
});

export const submitCenterPayment = asyncHandler(async (req: Request, res: Response) => {
  const invite = await findInvite(req.params.token);
  if (!invite) return fail(res, 404, 'This invite link is not valid');
  if (!req.file) return fail(res, 400, 'Choose your payment receipt');

  await runInTenant(invite.organizationId, async () => {
    const center = await prisma.studyCenter.findFirst({ where: { inviteToken: invite.token } });
    if (!center) return fail(res, 404, 'Register your centre first');
    if (!(PAYMENT_REJECTED.includes(center.status) || (center.status === 'pending_payment' && !center.paymentProof))) {
      return fail(res, 409, 'A payment receipt cannot be submitted at this stage');
    }
    const remarks = typeof req.body.remarks === 'string' ? req.body.remarks.trim().slice(0, 500) : '';
    const { id, entry } = await historyEntry('pending_payment', 'Pending Finance Verification', 'finance', 'pending', remarks || 'Payment receipt submitted');
    await prisma.studyCenter.update({
      where: { id: center.id },
      data: {
        status: 'pending_payment',
        onboardingStatusId: id ?? center.onboardingStatusId,
        paymentProof: { ...(await savePaymentProofFile(req.file, invite.organizationId)), uploadedAt: new Date().toISOString(), remarks },
        statusHistory: [...((center.statusHistory as any[]) || []), entry],
      },
    });
    res.json({ success: true });
  });
});
