// @ts-nocheck
import { parseBrand } from '../utils/brand.js';
import { isValidLogo } from '../utils/logo.js';
import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
import prisma from '../lib/prisma.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getOrganizations = asyncHandler(async (req: AuthRequest, res: Response) => {
  const organizations = await prisma.organization.findMany({
    where: { id: req.user.organizationId },
  });
  res.status(200).json({ success: true, count: organizations.length, data: organizations });
});

export const getOrganization = asyncHandler(async (req: AuthRequest, res: Response) => {
  const organization = await prisma.organization.findFirst({
    where: { id: req.params.id },
  });
  if (!organization) {
    res.status(404).json({ success: false, message: 'Organization not found' });
    return;
  }
  res.status(200).json({ success: true, data: organization });
});

export const createOrganization = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.status(409).json({ success: false, message: 'Organizations are created from the Tenants page.' });
});

export const updateOrganization = asyncHandler(async (req: AuthRequest, res: Response) => {
  const organization = await prisma.organization.findFirst({
    where: { id: req.params.id },
  });
  if (!organization) {
    res.status(404).json({ success: false, message: 'Organization not found' });
    return;
  }

  const { name, email, phone, address, contactEmail, contactPhone, plan, logo, status, licenseId, licenseExpiry, metadata } = req.body;
  if (!isValidLogo(logo)) {
    res.status(400).json({ success: false, message: 'The logo must be a small PNG, JPG or WebP image' });
    return;
  }
  const { brand, error: brandError } = req.body.brand === undefined ? {} : parseBrand(req.body.brand);
  if (brandError) {
    res.status(400).json({ success: false, message: brandError });
    return;
  }
  const current = (organization.metadata as any) || {};
  const updatedOrganization = await prisma.organization.update({
    where: { id: organization.id },
    data: {
      name, email, phone, address, contactEmail, contactPhone, plan, logo, status, licenseId, licenseExpiry,
      // The website API settings are managed by the platform owner only
      metadata: (metadata || brand) ? { ...(metadata || current), siteApi: current.siteApi, brand: brand ?? current.brand } : undefined,
    }
  });
  res.status(200).json({ success: true, data: updatedOrganization });
});

export const deleteOrganization = asyncHandler(async (req: AuthRequest, res: Response) => {
  const organization = await prisma.organization.findFirst({
    where: { id: req.params.id },
    select: { id: true },
  });
  if (!organization) {
    res.status(404).json({ success: false, message: 'Organization not found' });
    return;
  }
  res.status(409).json({
    success: false,
    message: 'An organization cannot be deleted. Suspend it from the Tenants page instead.',
  });
});

export const assignLicense = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { licenseId, durationMonths } = req.body;
  const organization = await prisma.organization.findFirst({
    where: { id: req.params.id },
    select: { id: true },
  });
  if (!organization) {
    res.status(404).json({ success: false, message: 'Organization not found' });
    return;
  }
  const expiryDate = new Date();
  expiryDate.setMonth(expiryDate.getMonth() + durationMonths);

  const updatedOrg = await prisma.organization.update({
    where: { id: organization.id },
    data: {
      licenseId,
      licenseExpiry: expiryDate,
    }
  });
  res.status(200).json({ success: true, data: updatedOrg });
});
