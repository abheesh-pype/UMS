// @ts-nocheck
// Public API for each university's own website. The key in the path identifies the university;
// it is not a secret, so only public information and sign-in are offered here.
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import prisma from '../lib/prisma.js';
import { runInTenant } from '../lib/tenant.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { comparePassword } from '../utils/authUtils.js';
import { createHandoffCode } from '../utils/handoff.js';
import { readBrand } from '../utils/brand.js';
import { readSiteApi } from '../utils/siteApi.js';

const router = express.Router();

const limiter = (max: number) => rateLimit({
  windowMs: 15 * 60 * 1000,
  max,
  message: { success: false, message: 'Too many requests. Try again later.' },
});

const loadSite = asyncHandler(async (req, res, next) => {
  const organization = await prisma.organization.findFirst({
    where: { metadata: { path: ['siteApi', 'key'], equals: req.params.key } },
  });
  const site = organization && readSiteApi(organization.metadata);
  if (!site?.enabled || ['inactive', 'suspended'].includes(organization.status)) {
    res.status(404).json({ success: false, message: 'Not found' });
    return;
  }
  req.organization = organization;
  req.site = site;
  next();
});

const originCheck = (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !req.site.origins.includes(origin)) {
    res.status(403).json({ success: false, message: 'This website is not allowed to use this key' });
    return;
  }
  cors({ origin: origin || false })(req, res, next);
};

const feature = (name: 'programs' | 'login') => (req, res, next) => {
  if (req.site[name]) return next();
  res.status(404).json({ success: false, message: 'Not enabled' });
};

router.use('/:key', limiter(300), loadSite, originCheck, express.json({ limit: '10kb' }));

const appUrl = () => (process.env.APP_URL || process.env.CLIENT_URL || process.env.CORS_ORIGIN?.split(',')[0] || 'http://localhost:5578').trim().replace(/\/$/, '');

router.get('/:key/university', asyncHandler(async (req, res) => {
  const { name, logo, email, phone, address } = req.organization;
  const university = await runInTenant(req.organization.id, async () => await prisma.university.findFirst({ select: { code: true } }));
  // Links the website can put behind its "Enroll now" and "Application status" buttons
  const query = university && `?u=${encodeURIComponent(university.code)}`;
  res.json({
    success: true,
    data: {
      name, logo, email, phone, address,
      colors: readBrand(req.organization.metadata),
      applyUrl: query && `${appUrl()}/apply${query}`,
      statusUrl: query && `${appUrl()}/application-status${query}`,
    },
  });
}));

router.get('/:key/programs', feature('programs'), asyncHandler(async (req, res) => {
  const programs = await runInTenant(req.organization.id, async () => await prisma.program.findMany({
    where: { status: 'active', isDeleted: false },
    select: { id: true, name: true, courseName: true, code: true, description: true, courseType: true, duration: true, specialisations: true },
    orderBy: { name: 'asc' },
  }));
  res.json({ success: true, count: programs.length, data: programs });
}));

router.post('/:key/login', limiter(20), feature('login'), asyncHandler(async (req, res) => {
  const identifier = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const refuse = () => res.status(401).json({ success: false, message: 'Invalid credentials' });
  if (!identifier || !password) return refuse();

  const user = await runInTenant(req.organization.id, async () => {
    const found = await prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: identifier, mode: 'insensitive' } },
          { userId: { equals: identifier, mode: 'insensitive' } },
        ],
      },
    });
    if (!found || found.role === 'superadmin' || !(await comparePassword(password, found.password))) return null;
    if (found.role === 'student') {
      const student = await prisma.student.findFirst({
        where: { email: { equals: found.email, mode: 'insensitive' }, status: 'active' },
        select: { id: true },
      });
      if (!student) return null;
    }
    return found.status === 'active' ? found : null;
  });
  if (!user) return refuse();

  // In the fragment, so the code is not sent to servers or written to their logs
  res.json({ success: true, data: { redirectUrl: `${appUrl()}/#handoff=${createHandoffCode(user.id)}` } });
}));

export default router;
