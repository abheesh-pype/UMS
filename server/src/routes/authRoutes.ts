// @ts-nocheck
import express from 'express';
import {
  register,
  login,
  handoff,
  getMe,
  updateDetails,
  updatePassword,
  logout,
} from '../controllers/authController.js';
import { protect, authorize, guardSuperadminRole } from '../middleware/auth.js';

const router = express.Router();

// Creating accounts needs a signed-in administrator
router.post('/register', protect, authorize('superadmin', 'org_admin'), guardSuperadminRole, register);
router.post('/login', login);
router.post('/handoff', handoff);
router.post('/logout', protect, logout);
router.get('/me', protect, getMe);
router.put('/updatedetails', protect, updateDetails);
router.put('/updatepassword', protect, updatePassword);

export default router;
