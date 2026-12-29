import prisma from '../lib/prisma.js';
import { currentOrganizationId } from '../lib/tenant.js';

/** The platform owner's organization. Public pages without an invite belong to it. */
export const getDefaultOrganizationId = async (): Promise<string> => {
  const org =
    (await prisma.organization.findUnique({ where: { singletonKey: 'primary' }, select: { id: true } })) ??
    (await prisma.organization.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } }));
  if (!org) {
    throw new Error('No organization found in database. Run the setup script.');
  }
  return org.id;
};

// A tenant's university never changes while the server runs, and this is needed on every
// authenticated request, so successful lookups are kept.
const universityByOrganization = new Map<string, string>();

export const getUniversityId = async (organizationId: string): Promise<string | null> => {
  const cached = universityByOrganization.get(organizationId);
  if (cached) return cached;
  const university = await prisma.university.findFirst({ where: { organizationId }, select: { id: true } });
  if (university) universityByOrganization.set(organizationId, university.id);
  return university?.id ?? null;
};

/** Organization and university of the current tenant, or of the platform owner outside a request. */
export const getTenantContext = async (): Promise<{ organizationId: string; universityId: string | null }> => {
  const organizationId = currentOrganizationId() ?? (await getDefaultOrganizationId());
  return { organizationId, universityId: await getUniversityId(organizationId) };
};
