// @ts-nocheck
// Backup files for deleted universities: export every row that belongs to one, and put
// them back. The list of tables and links comes from the database itself.
import fs from 'fs/promises';
import path from 'path';

// Not under uploads/, which is served publicly
const folder = () => path.resolve(process.env.BACKUP_PATH || './backups/universities');
const FILE = /^[a-z0-9-]+_[0-9TZ-]+\.json$/;
const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

const readSchema = async (tx: any) => {
  const links = await tx.$queryRawUnsafe(`
    SELECT child.relname AS child, parent.relname AS parent,
      (SELECT json_agg(a.attname ORDER BY k.i) FROM unnest(con.conkey) WITH ORDINALITY k(n, i)
         JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.n) AS columns,
      (SELECT json_agg(a.attname ORDER BY k.i) FROM unnest(con.confkey) WITH ORDINALITY k(n, i)
         JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.n) AS targets,
      (SELECT bool_and(NOT a.attnotnull) FROM pg_attribute a
         WHERE a.attrelid = con.conrelid AND a.attnum = ANY (con.conkey)) AS optional
    FROM pg_constraint con
    JOIN pg_class child ON child.oid = con.conrelid
    JOIN pg_class parent ON parent.oid = con.confrelid
    WHERE con.contype = 'f' AND child.relnamespace = current_schema()::regnamespace`);
  const columns = await tx.$queryRawUnsafe(`
    SELECT table_name::text AS name FROM information_schema.columns
    WHERE table_schema = current_schema() AND column_name = 'organizationId'`);
  return { links, scoped: new Set<string>(columns.map(row => row.name)) };
};

/** Every row of one university, by table. */
export const exportUniversity = async (tx: any, organizationId: string) => {
  const { links, scoped } = await readSchema(tx);
  const tables: Record<string, any[]> = {};
  // Many tables are read in one query, to keep the number of round trips small
  const read = async (parts: { table: string; where: string }[], ...values: string[]) => {
    if (!parts.length) return [];
    const sql = parts.map(({ table, where }) =>
      `SELECT '${table.replace(/'/g, "''")}' AS name, json_agg(row_to_json(t))::text AS rows FROM ${quote(table)} t WHERE ${where}`);
    const result = await tx.$queryRawUnsafe(sql.join(' UNION ALL '), ...values);
    return result.filter(row => row.rows).map(row => ({ name: row.name, rows: JSON.parse(row.rows) }));
  };

  const direct = [{ table: 'Organization', where: 'id = $1' }, ...[...scoped].map(table => ({ table, where: '"organizationId" = $1' }))];
  for (const { name, rows } of await read(direct, organizationId)) tables[name] = rows;

  // Tables without an organizationId (join tables, payments) belong through the row they point to
  const children = [...new Set<string>(links.map(link => link.child))].filter(table => !scoped.has(table) && table !== 'Organization');
  for (let changed = true; changed;) {
    changed = false;
    const ids: Record<string, string[]> = {};
    const parts = [];
    for (const table of children) {
      const conditions = links
        .filter(l => l.child === table && l.parent !== 'Organization' && l.columns.length === 1 && tables[l.parent]?.length)
        .map(link => {
          const key = `${link.parent}.${link.targets[0]}`;
          ids[key] = tables[link.parent].map(row => row[link.targets[0]]);
          return `t.${quote(link.columns[0])}::text IN (SELECT json_array_elements_text($1::json -> '${key.replace(/'/g, "''")}'))`;
        });
      if (conditions.length) parts.push({ table, where: conditions.join(' OR ') });
    }
    for (const { name, rows } of await read(parts, JSON.stringify(ids))) {
      if (rows.length > (tables[name]?.length ?? 0)) { tables[name] = rows; changed = true; }
    }
  }
  return tables;
};

/**
 * A file from outside may only add one ordinary university. Returns what is wrong with it,
 * or null if it is acceptable.
 */
export const checkBackup = async (tx: any, backup: any) => {
  const { organizationId: id, name, createdAt, tables } = backup ?? {};
  if (backup?.version !== 1 || typeof id !== 'string' || typeof name !== 'string' || typeof createdAt !== 'string'
    || !tables || !Object.values(tables).every(rows => Array.isArray(rows) && rows.every(row => row && typeof row === 'object'))) {
    return 'This is not a university backup file';
  }
  const own = tables.Organization;
  if (own?.length !== 1 || own[0].id !== id || own[0].singletonKey === 'primary') return 'The file does not describe an ordinary university';
  const { links, scoped } = await readSchema(tx);
  const allowed = new Set(['Organization', ...scoped, ...links.filter(l => l.parent !== 'Organization').map(l => l.child)]);
  for (const [table, rows] of Object.entries<any[]>(tables)) {
    if (!allowed.has(table)) return `The file contains data that is not part of a university (${table})`;
    if (scoped.has(table) && rows.some(row => row.organizationId !== id)) return 'The file contains records of another university';
  }
  if ((tables.User ?? []).some(user => user.role === 'superadmin')) return 'A university backup cannot contain a super admin';
  return null;
};

/** Inserts the rows of a backup. Run inside a transaction: any clash undoes all of it. */
export const importUniversity = async (tx: any, tables: Record<string, any[]>) => {
  const { links } = await readSchema(tx);
  const names = Object.keys(tables);
  const inside = links.filter(link => names.includes(link.child) && names.includes(link.parent));
  // Optional links are filled in afterwards, which also breaks circular references
  const later = inside.filter(link => link.optional);
  const required = inside.filter(link => !link.optional && link.child !== link.parent);

  const pending = new Set(names);
  while (pending.size) {
    const table = [...pending].find(name => !required.some(link => link.child === name && pending.has(link.parent)));
    if (!table) throw new Error('Cannot work out a safe order to restore in');
    const blank = later.filter(link => link.child === table).flatMap(link => link.columns);
    const rows = tables[table].map(row => ({ ...row, ...Object.fromEntries(blank.map(column => [column, null])) }));
    await tx.$executeRawUnsafe(`INSERT INTO ${quote(table)} SELECT * FROM json_populate_recordset(NULL::${quote(table)}, $1::json)`, JSON.stringify(rows));
    pending.delete(table);
  }

  for (const table of names) {
    const columns = [...new Set<string>(later.filter(link => link.child === table).flatMap(link => link.columns))];
    if (!columns.length) continue;
    const rows = tables[table].filter(row => columns.some(column => row[column] !== null));
    if (!rows.length) continue;
    await tx.$executeRawUnsafe(
      `UPDATE ${quote(table)} t SET ${columns.map(c => `${quote(c)} = s.${quote(c)}`).join(', ')}
       FROM json_populate_recordset(NULL::${quote(table)}, $1::json) s WHERE t.id = s.id`,
      JSON.stringify(rows));
  }
};

export const backupPath = (file: string) => (FILE.test(file) ? path.join(folder(), file) : null);

export const writeBackup = async (organization: { id: string; name: string }, tables: Record<string, any[]>, createdAt = new Date().toISOString()) => {
  const slug = organization.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'university';
  const file = `${slug}_${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const content = JSON.stringify({ version: 1, createdAt, organizationId: organization.id, name: organization.name, tables });
  await fs.mkdir(folder(), { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(folder(), file), content, { mode: 0o600, flag: 'wx' });
  return file;
};

export const readBackup = async (file: string) => {
  const location = backupPath(file);
  if (!location) return null;
  try {
    return JSON.parse(await fs.readFile(location, 'utf8'));
  } catch (error: any) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

export const listBackups = async () => {
  const files = await fs.readdir(folder()).catch(() => []);
  const backups = await Promise.all(files.filter(file => FILE.test(file)).map(async file => {
    const { organizationId, name, createdAt, tables } = await readBackup(file);
    return {
      file, organizationId, name, createdAt,
      users: tables.User?.length ?? 0,
      students: tables.Student?.length ?? 0,
      size: (await fs.stat(backupPath(file))).size,
    };
  }));
  return backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

export const removeBackup = async (file: string) => {
  const location = backupPath(file);
  if (!location) return false;
  return fs.unlink(location).then(() => true, () => false);
};
