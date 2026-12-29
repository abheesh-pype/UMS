// @ts-nocheck
// Tenant management for the platform owner. These work across tenants on purpose.
import { Response, NextFunction } from 'express';
import crypto from 'crypto';
import { AuthRequest } from '../middleware/auth.js';
import prisma from '../lib/prisma.js';
import { runUnscoped } from '../lib/tenant.js';
import { parseBrand, readBrand } from '../utils/brand.js';
import { exportUniversity, writeBackup } from '../utils/universityBackup.js';
import { deleteUniversityData } from '../utils/deleteUniversity.js';
import { isValidLogo } from '../utils/logo.js';
import { newSiteKey, readSiteApi, toOrigin } from '../utils/siteApi.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateUserId, hashPassword } from '../utils/authUtils.js';

/** Only a superadmin of the platform owner's organization may manage tenants. */
export const platformOnly = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (req.user?.role === 'superadmin' && req.user.organization?.singletonKey === 'primary') return next();
  res.status(403).json({ success: false, message: 'Access denied' });
};

export const getTenants = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const data = await runUnscoped(async () => {
    const organizations = await prisma.organization.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        universities: { select: { name: true, code: true } },
        users: { where: { role: 'org_admin' }, select: { name: true, email: true }, orderBy: { createdAt: 'asc' }, take: 1 },
        _count: { select: { users: true, students: true, studyCenters: true, programs: true, enrollments: true } },
      },
    });
    // Once the platform has its own organization (no university), it is not listed
    return organizations.filter(organization => organization.singletonKey !== 'primary' || organization.universities.length > 0).map(organization => ({
      id: organization.id,
      name: organization.name,
      logo: organization.logo,
      brand: readBrand(organization.metadata),
      status: organization.status || 'active',
      isPlatform: organization.singletonKey === 'primary',
      university: organization.universities[0] ?? null,
      admin: organization.users[0] ?? null,
      users: organization._count.users,
      students: organization._count.students,
      studyCenters: organization._count.studyCenters,
      programs: organization._count.programs,
      admissions: organization._count.enrollments,
      createdAt: organization.createdAt,
    }));
  });
  res.json({ success: true, data });
});

export const createTenant = asyncHandler(async (req: AuthRequest, res: Response) => {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const name = text(req.body?.name);
  const code = text(req.body?.code).toUpperCase();
  const adminName = text(req.body?.adminName);
  const adminEmail = text(req.body?.adminEmail).toLowerCase();
  const adminPassword = typeof req.body?.adminPassword === 'string' ? req.body.adminPassword : '';

  if (!name || !/^[A-Z0-9-]{2,20}$/.test(code) || !adminName || !/^\S+@\S+\.\S+$/.test(adminEmail) || adminPassword.length < 8) {
    res.status(400).json({ success: false, message: 'Name, a code of 2-20 letters, numbers or hyphens, administrator name, a valid email and a password of at least 8 characters are required' });
    return;
  }

  const { brand, error: brandError } = parseBrand(req.body?.brand);
  if (brandError) {
    res.status(400).json({ success: false, message: brandError });
    return;
  }

  const tenant = await runUnscoped(async () => {
    const taken = await prisma.user.findFirst({ where: { email: { equals: adminEmail, mode: 'insensitive' } }, select: { id: true } });
    if (taken) return 'email';
    // The code identifies the university in its public form links, so it must be unique across all of them
    const codeTaken = await prisma.university.findFirst({ where: { code: { equals: code, mode: 'insensitive' } }, select: { id: true } });
    if (codeTaken) return 'code';

    const id = crypto.randomUUID();
    const userId = await generateUserId(id);
    const password = await hashPassword(adminPassword);

    return prisma.$transaction(async tx => {
      const organization = await tx.organization.create({
        data: { id, singletonKey: id, slug: `${code.toLowerCase()}-${id.slice(0, 8)}`, name, status: 'active', metadata: { brand } },
      });
      const university = await tx.university.create({
        data: { organizationId: id, singletonKey: id, name, code, status: 'active' },
      });
      await tx.user.create({
        data: { userId, organizationId: id, universityId: university.id, email: adminEmail, password, name: adminName, role: 'org_admin', status: 'active' },
      });
      return { ...organization, adminUserId: userId };
    }, { maxWait: 20000, timeout: 30000 });
  });

  if (tenant === 'email' || tenant === 'code') {
    res.status(409).json({ success: false, message: tenant === 'email' ? 'That email address is already in use' : 'That short code is already in use' });
    return;
  }
  res.status(201).json({ success: true, data: { id: tenant.id, name: tenant.name, adminEmail, adminUserId: tenant.adminUserId } });
});

export const setTenantStatus = asyncHandler(async (req: AuthRequest, res: Response) => {
  const status = req.body?.status;
  if (!['active', 'suspended'].includes(status)) {
    res.status(400).json({ success: false, message: 'Status must be active or suspended' });
    return;
  }
  const updated = await runUnscoped(async () => await prisma.organization.updateMany({
    where: { id: req.params.id, singletonKey: { not: 'primary' } },
    data: { status },
  }));
  if (!updated.count) {
    res.status(404).json({ success: false, message: 'Tenant not found' });
    return;
  }
  res.json({ success: true });
});

// Permanent. Only a deactivated university can be deleted, and its name must be typed to confirm.
export const deleteTenant = asyncHandler(async (req: AuthRequest, res: Response) => {
  const organization = await runUnscoped(async () => await prisma.organization.findUnique({
    where: { id: req.params.id },
    select: { id: true, name: true, status: true, singletonKey: true },
  }));
  if (!organization || organization.singletonKey === 'primary') {
    res.status(404).json({ success: false, message: 'University not found' });
    return;
  }
  if (!['suspended', 'inactive'].includes(organization.status)) {
    res.status(409).json({ success: false, message: 'Deactivate the university before deleting it' });
    return;
  }
  if (req.body?.confirmName !== organization.name) {
    res.status(400).json({ success: false, message: 'Type the university name exactly to confirm' });
    return;
  }
  // The backup is written first, from the same snapshot: if it fails, nothing is deleted
  const file = await runUnscoped(async () => await prisma.$transaction(
    async tx => {
      const saved = await writeBackup(organization, await exportUniversity(tx, organization.id));
      await deleteUniversityData(tx, organization.id);
      return saved;
    },
    { maxWait: 20000, timeout: 300000, isolationLevel: 'RepeatableRead' },
  ));
  console.log(`University deleted: ${organization.name} (${organization.id}) by user ${req.user.id}, backup ${file}`);
  res.json({ success: true, data: { backup: file } });
});

export const resetTenantAdminPassword = asyncHandler(async (req: AuthRequest, res: Response) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 8) {
    res.status(400).json({ success: false, message: 'The password must be at least 8 characters' });
    return;
  }
  const admin = await runUnscoped(async () => {
    const found = await prisma.user.findFirst({
      where: { organizationId: req.params.id, role: 'org_admin', organization: { singletonKey: { not: 'primary' } } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, email: true, userId: true },
    });
    if (found) await prisma.user.update({ where: { id: found.id }, data: { password: await hashPassword(password) } });
    return found;
  });
  if (!admin) {
    res.status(404).json({ success: false, message: 'No administrator found for this university' });
    return;
  }
  res.json({ success: true, data: { adminEmail: admin.email, adminUserId: admin.userId } });
});

const PROFILE_FIELDS = { id: true, name: true, email: true, phone: true, contactEmail: true, contactPhone: true, address: true, logo: true, status: true, createdAt: true };

export const getTenant = asyncHandler(async (req: AuthRequest, res: Response) => {
  const found = await runUnscoped(async () => await prisma.organization.findUnique({ where: { id: req.params.id }, select: { ...PROFILE_FIELDS, metadata: true } }));
  if (!found) {
    res.status(404).json({ success: false, message: 'University not found' });
    return;
  }
  const { metadata, ...data } = found;
  res.json({ success: true, data: { ...data, brand: readBrand(metadata) } });
});

export const updateTenant = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { name, email, phone, contactEmail, contactPhone, address, logo } = req.body;
  if (!isValidLogo(logo)) {
    res.status(400).json({ success: false, message: 'The logo must be a small PNG, JPG or WebP image' });
    return;
  }
  if (typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ success: false, message: 'The university name is required' });
    return;
  }
  // Colors are only changed when they are sent
  const { brand, error: brandError } = req.body.brand === undefined ? {} : parseBrand(req.body.brand);
  if (brandError) {
    res.status(400).json({ success: false, message: brandError });
    return;
  }
  try {
    const found = await runUnscoped(async () => {
      const current = await prisma.organization.findUnique({ where: { id: req.params.id }, select: { name: true, metadata: true } });
      if (!current) return false;
      await prisma.$transaction([
        prisma.organization.update({ where: { id: req.params.id }, data: { name: name.trim(), email, phone, contactEmail, contactPhone, address, logo, ...(brand && { metadata: { ...((current.metadata as object) || {}), brand } }) } }),
        // Keep the university record's name in step where the two were the same
        prisma.university.updateMany({ where: { organizationId: req.params.id, name: current.name }, data: { name: name.trim() } }),
      ]);
      return true;
    });
    if (!found) {
      res.status(404).json({ success: false, message: 'University not found' });
      return;
    }
  } catch (error: any) {
    if (error?.code === 'P2002') {
      res.status(409).json({ success: false, message: 'Another university already uses that email' });
      return;
    }
    throw error;
  }
  res.json({ success: true });
});

export const getAllComplaints = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const complaints = await runUnscoped(async () => await prisma.complaint.findMany({
    include: { user: { select: { name: true, email: true } }, organization: { select: { name: true } } },
    orderBy: { submittedAt: 'desc' },
  }));
  res.json({
    success: true,
    data: complaints.map(({ user, organization, ...complaint }) => ({ ...complaint, university: organization.name, raisedBy: user })),
  });
});

const findMetadata = async (id: string) =>
  await runUnscoped(async () => await prisma.organization.findUnique({ where: { id }, select: { metadata: true } }));

export const getSiteApi = asyncHandler(async (req: AuthRequest, res: Response) => {
  const organization = await findMetadata(req.params.id);
  if (!organization) {
    res.status(404).json({ success: false, message: 'University not found' });
    return;
  }
  res.json({ success: true, data: readSiteApi(organization.metadata) });
});

export const saveSiteApi = asyncHandler(async (req: AuthRequest, res: Response) => {
  const organization = await findMetadata(req.params.id);
  if (!organization) {
    res.status(404).json({ success: false, message: 'University not found' });
    return;
  }
  const submitted = Array.isArray(req.body?.origins) ? req.body.origins.filter((item: unknown) => String(item).trim()) : [];
  const origins = submitted.map(toOrigin);
  if (origins.includes(null) || origins.length > 20) {
    res.status(400).json({ success: false, message: 'Enter up to 20 website addresses starting with https:// (http:// only for localhost)' });
    return;
  }
  const current = readSiteApi(organization.metadata);
  const siteApi = {
    key: !current.key || req.body?.newKey === true ? newSiteKey() : current.key,
    enabled: Boolean(req.body?.enabled),
    programs: Boolean(req.body?.programs),
    login: Boolean(req.body?.login),
    origins: [...new Set(origins)],
  };
  await runUnscoped(async () => await prisma.organization.update({
    where: { id: req.params.id },
    data: { metadata: { ...((organization.metadata as object) || {}), siteApi } },
  }));
  res.json({ success: true, data: siteApi });
});
