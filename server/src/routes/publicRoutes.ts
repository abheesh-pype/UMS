// @ts-nocheck
import express from 'express';
import {
  getPublicStudentInvite,
  getPublicStudentEnrollmentPrograms,
  getPublicStudentEnrollmentSessions,
  checkPublicStudentEnrollmentEmail,
  uploadPublicEnrollmentFile,
  createPublicStudentEnrollment,
  resubmitPublicStudentApplicationByCredentials,
  resubmitPublicStudentApplicationByToken,
  getPublicStudentApplicationStatusByCredentials,
  getPublicStudentApplicationStatus,
  submitPublicStudentPaymentProofByCredentials,
  submitPublicStudentPaymentProof,
} from '../controllers/publicController.js';
import { uploadDocument, uploadPaymentProof } from '../middleware/upload.js';
import centerInviteRoutes from './centerInviteRoutes.js';
import { publicTenant } from '../middleware/publicTenant.js';
import prisma from '../lib/prisma.js';
import { currentOrganizationId } from '../lib/tenant.js';
import { readBrand } from '../utils/brand.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

// No auth required on these routes
router.use('/center-invite', centerInviteRoutes);
// Colors for a university's application and status forms
router.get('/brand', publicTenant, asyncHandler(async (_req, res) => {
  const organization = await prisma.organization.findUnique({ where: { id: currentOrganizationId() }, select: { metadata: true } });
  res.json({ success: true, data: readBrand(organization?.metadata) });
}));
router.get('/student-invite/:token', publicTenant, getPublicStudentInvite);
router.get('/student-enrollment/programs', publicTenant, getPublicStudentEnrollmentPrograms);
router.get('/student-enrollment/sessions', publicTenant, getPublicStudentEnrollmentSessions);
router.post('/student-enrollment/check-email', publicTenant, checkPublicStudentEnrollmentEmail);
router.post('/student-enrollment/upload', publicTenant, uploadDocument.single('file'), uploadPublicEnrollmentFile);
router.post('/student-enrollment', publicTenant, createPublicStudentEnrollment);
router.post('/student-applications/resubmit', resubmitPublicStudentApplicationByCredentials);
router.post('/student-applications/status', getPublicStudentApplicationStatusByCredentials);
router.post('/student-applications/payment-proof', uploadPaymentProof.single('paymentProof'), submitPublicStudentPaymentProofByCredentials);
router.post('/student-applications/:token/resubmit', resubmitPublicStudentApplicationByToken);
router.get('/student-applications/:token', getPublicStudentApplicationStatus);
router.post('/student-applications/:token/payment-proof', uploadPaymentProof.single('paymentProof'), submitPublicStudentPaymentProof);

export default router;
