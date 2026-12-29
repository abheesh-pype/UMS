// @ts-nocheck
import express from 'express';
import { createTenant, getTenants, platformOnly, resetTenantAdminPassword, setTenantStatus, getTenant, updateTenant, getAllComplaints, getSiteApi, saveSiteApi, deleteTenant } from '../controllers/tenantController.js';
import multer from 'multer';
import { deleteBackup, downloadBackup, getBackups, restoreBackup, uploadBackup } from '../controllers/universityBackupController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.use(protect, platformOnly);

router.route('/').get(getTenants).post(createTenant);
router.get('/complaints', getAllComplaints); // must stay above '/:id'
// Read into memory and checked before anything is written
const backupFile = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } }).single('file');
router.get('/backups', getBackups);
router.post('/backups', (req, res, next) => backupFile(req, res, error => {
  if (error || !req.file) return res.status(400).json({ success: false, message: 'Choose a backup file under 100 MB' });
  next();
}), uploadBackup);
router.route('/backups/:file').get(downloadBackup).delete(deleteBackup);
router.post('/backups/:file/restore', restoreBackup);
router.route('/:id').get(getTenant).put(updateTenant).delete(deleteTenant);
router.put('/:id/status', setTenantStatus);
router.route('/:id/site-api').get(getSiteApi).put(saveSiteApi);
router.put('/:id/admin-password', resetTenantAdminPassword);

export default router;
