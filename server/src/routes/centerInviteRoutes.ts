// @ts-nocheck
import express from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { getCenterInvite, registerCenter, submitCenterPayment } from '../controllers/centerInviteController.js';

const router = express.Router();

const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const files = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, done) => (ALLOWED.includes(file.mimetype) ? done(null, true) : done(new Error('type'))),
});

const accept = middleware => (req, res, next) => middleware(req, res, error => {
  if (error) return res.status(400).json({ success: false, message: 'Upload up to 5 PDF, JPG, PNG or Word files, each under 5 MB' });
  next();
});

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, message: { success: false, message: 'Too many attempts. Try again later.' } });

router.get('/:token', getCenterInvite);
router.post('/:token/register', limiter, accept(files.array('documents', 5)), registerCenter);
router.post('/:token/payment', limiter, accept(files.single('paymentProof')), submitCenterPayment);

export default router;
