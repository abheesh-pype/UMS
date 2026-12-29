// @ts-nocheck
import express from 'express';
import {
  getUsers,
  getMyTeam,
  getUser,
  createUser,
  updateUser,
  transferUser,
  deleteUser,
  bulkImportUsers,
} from '../controllers/userController.js';
import { protect, authorize, guardSuperadminRole } from '../middleware/auth.js';

const router = express.Router();

router.use(protect);
router.use(guardSuperadminRole);

router.post('/bulk-import', authorize('superadmin', 'org_admin', 'hr_admin'), bulkImportUsers);
router.put('/:id/role', authorize('superadmin', 'org_admin', 'hr_admin'), transferUser);
router.put('/:id/transfer', authorize('superadmin', 'org_admin', 'hr_admin'), transferUser);
router.get('/my-team', getMyTeam);

router
  .route('/')
  .get(getUsers)
  .post(authorize('superadmin', 'org_admin', 'hr_admin'), createUser);

router
  .route('/:id')
  .get(getUser)
  .put(authorize('superadmin', 'org_admin', 'hr_admin'), updateUser)
  .delete(authorize('superadmin', 'org_admin'), deleteUser);

export default router;
