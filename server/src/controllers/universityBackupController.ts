// @ts-nocheck
// Backups of deleted universities. Platform owner only (see tenantRoutes).
import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
import prisma from '../lib/prisma.js';
import { runUnscoped } from '../lib/tenant.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { backupPath, checkBackup, importUniversity, listBackups, readBackup, removeBackup, writeBackup } from '../utils/universityBackup.js';

const notFound = (res: Response) => res.status(404).json({ success: false, message: 'Backup not found' });

export const getBackups = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const backups = await listBackups();
  const existing = await runUnscoped(async () => await prisma.organization.findMany({
    where: { id: { in: backups.map(backup => backup.organizationId) } },
    select: { id: true },
  }));
  const present = new Set(existing.map(organization => organization.id));
  res.json({ success: true, data: backups.map(backup => ({ ...backup, restored: present.has(backup.organizationId) })) });
});

export const downloadBackup = asyncHandler(async (req: AuthRequest, res: Response) => {
  const location = backupPath(req.params.file);
  if (!location) return notFound(res);
  res.download(location, req.params.file, error => { if (error && !res.headersSent) notFound(res); });
});

/** Puts a downloaded file back on the server, so it can be restored. */
export const uploadBackup = asyncHandler(async (req: AuthRequest, res: Response) => {
  let backup: any;
  try {
    backup = JSON.parse(req.file.buffer.toString('utf8'));
  } catch {
    backup = null;
  }
  const problem = await runUnscoped(async () => await checkBackup(prisma, backup));
  if (problem) {
    res.status(400).json({ success: false, message: problem });
    return;
  }
  await writeBackup({ id: backup.organizationId, name: backup.name }, backup.tables, backup.createdAt);
  res.status(201).json({ success: true, data: { name: backup.name } });
});

export const restoreBackup = asyncHandler(async (req: AuthRequest, res: Response) => {
  const backup = await readBackup(req.params.file);
  if (!backup) return notFound(res);
  const problem = await runUnscoped(async () => await checkBackup(prisma, backup));
  if (problem) {
    res.status(400).json({ success: false, message: problem });
    return;
  }
  try {
    await runUnscoped(async () => await prisma.$transaction(
      async tx => { await importUniversity(tx, backup.tables); },
      { maxWait: 20000, timeout: 300000 },
    ));
  } catch (error: any) {
    console.error('Restore failed', error);
    // 23505: a unique value (an email, code or number) is in use again
    const clash = String(error?.message).includes('23505') || error?.meta?.code === '23505';
    res.status(409).json({
      success: false,
      message: clash
        ? 'Nothing was restored: it is already there, or one of its emails or codes is now used elsewhere'
        : 'Nothing was restored. The backup no longer fits the database.',
    });
    return;
  }
  console.log(`University restored from ${req.params.file} by user ${req.user.id}`);
  res.json({ success: true });
});

export const deleteBackup = asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!(await removeBackup(req.params.file))) return notFound(res);
  res.json({ success: true });
});
