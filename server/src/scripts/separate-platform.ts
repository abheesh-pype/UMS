// One-time move: gives the super admin its own "Platform" organization, so the original
// university becomes an ordinary one that can be deactivated or deleted.
//   npx tsx src/scripts/separate-platform.ts           shows what would change
//   npx tsx src/scripts/separate-platform.ts --apply   makes the change
import 'dotenv/config';
import crypto from 'crypto';
import prisma from '../lib/prisma.js';

const apply = process.argv.includes('--apply');

const main = async () => {
  const current = await prisma.organization.findUnique({
    where: { singletonKey: 'primary' },
    include: { universities: { select: { id: true, name: true, code: true, singletonKey: true } } },
  });
  if (!current || current.universities.length === 0) {
    console.log('Nothing to do: the platform is already separate from any university.');
    return;
  }
  const users = await prisma.user.findMany({ where: { organizationId: current.id }, select: { id: true, role: true } });
  const superadmins = users.filter(user => user.role === 'superadmin');
  if (!superadmins.length) throw new Error('No superadmin found to move');

  console.log(`University: ${current.universities[0].name} (${current.universities[0].code}) stays with all its data.`);
  console.log(`Super admin accounts moving to "Platform": ${superadmins.length}`);
  console.log(`Accounts staying with the university: ${users.length - superadmins.length}`);
  console.log(`University administrators among them: ${users.filter(user => user.role === 'org_admin').length}`);
  if (!apply) {
    console.log('\nNothing was changed. Run again with --apply to make the change.');
    return;
  }

  const platformId = crypto.randomUUID();
  await prisma.$transaction(async tx => {
    await tx.organization.update({ where: { id: current.id }, data: { singletonKey: current.id } });
    await tx.university.updateMany({ where: { organizationId: current.id, singletonKey: 'primary' }, data: { singletonKey: current.id } });
    await tx.organization.create({ data: { id: platformId, singletonKey: 'primary', slug: `platform-${platformId.slice(0, 8)}`, name: 'Platform', status: 'active' } });
    await tx.user.updateMany({
      where: { id: { in: superadmins.map(user => user.id) } },
      data: { organizationId: platformId, universityId: null, departmentId: null, subDepartmentId: null },
    });
  }, { maxWait: 20000, timeout: 60000 });
  console.log('\nDone. Restart the server and sign in again.');
};

main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => process.exit());
