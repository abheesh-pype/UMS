// @ts-nocheck
// Permanently removes one university's data. Deleting the organization cascades to most
// tables, but some links refuse to be deleted that way, so those rows are removed first.
// Table names come from the database itself; run this inside a transaction.

export const deleteUniversityData = async (tx: any, organizationId: string) => {
  const links = await tx.$queryRawUnsafe(`
    SELECT child.relname AS child, parent.relname AS parent, con.confdeltype::text AS rule
    FROM pg_constraint con
    JOIN pg_class child ON child.oid = con.conrelid
    JOIN pg_class parent ON parent.oid = con.confrelid
    WHERE con.contype = 'f' AND child.relnamespace = current_schema()::regnamespace`);
  const scopedRows = await tx.$queryRawUnsafe(`
    SELECT table_name::text AS name FROM information_schema.columns
    WHERE table_schema = current_schema() AND column_name = 'organizationId'`);
  const scoped = new Set(scopedRows.map(row => row.name));

  const blocking = links.filter(link => link.rule === 'r' || link.rule === 'a');
  const linkedToOrganization = new Set(links.filter(link => link.parent === 'Organization').map(link => link.child));
  // Tables that would block the delete, plus any that would be left behind by it
  const pending = new Set<string>([
    ...blocking.map(link => link.child),
    ...[...scoped].filter(table => !linkedToOrganization.has(table)),
  ]);

  // These reach their university through a parent record
  const where: Record<string, string> = {
    EnrollmentPayment: `"enrollmentId" IN (SELECT id FROM "Enrollment" WHERE "organizationId" = $1)`,
  };

  while (pending.size) {
    // Next is a table that no other waiting table still points to
    const table = [...pending].find(name => !blocking.some(link => link.parent === name && link.child !== name && pending.has(link.child)));
    if (!table) throw new Error('Cannot work out a safe order to delete in');
    const condition = where[table] ?? (scoped.has(table) ? '"organizationId" = $1' : null);
    if (!condition) throw new Error(`Do not know which ${table} rows belong to the university`);
    await tx.$executeRawUnsafe(`DELETE FROM "${table.replace(/"/g, '""')}" WHERE ${condition}`, organizationId);
    pending.delete(table);
  }

  await tx.$executeRawUnsafe(`DELETE FROM "Organization" WHERE id = $1 AND "singletonKey" IS DISTINCT FROM 'primary'`, organizationId);
};
