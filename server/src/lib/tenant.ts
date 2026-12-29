// @ts-nocheck
// Multi-tenancy: one tenant = one Organization (with its one University). While a request
// runs inside a tenant context, every Prisma query is limited to that organization.
// Code with no context (login, public pages, cron jobs, scripts) is not filtered.
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { Prisma } from '@prisma/client';

export const tenantStore = new AsyncLocalStorage<{ organizationId: string } | undefined>();

export const currentOrganizationId = () => tenantStore.getStore()?.organizationId;

export const runInTenant = <T>(organizationId: string, fn: () => T): T => tenantStore.run({ organizationId }, fn);

// For work that must see all tenants, e.g. checking that a globally unique number is free.
// Prisma queries start only when awaited, so `fn` must be async and await them itself.
export const runUnscoped = <T>(fn: () => Promise<T>): Promise<T> => tenantStore.run(undefined, fn);

const models = new Map<string, { hasColumn: boolean; relation?: string }>(
  Prisma.dmmf.datamodel.models.map(model => [model.name, {
    hasColumn: model.fields.some(field => field.name === 'organizationId'),
    relation: model.fields.find(field => field.kind === 'object' && field.type === 'Organization' && !field.isList)?.name,
  }]),
);

// Models that belong to a tenant only through a parent record
const VIA_PARENT: Record<string, (id: string) => object> = {
  EnrollmentPayment: id => ({ enrollment: { organizationId: id } }),
  ScheduledClassStudent: id => ({ scheduledClass: { organizationId: id } }),
};

const filterFor = (model: string, id: string): object | null => {
  if (model === 'Organization') return { id };
  if (models.get(model)?.hasColumn) return { organizationId: id };
  return VIA_PARENT[model]?.(id) ?? null;
};

const denied = () => Object.assign(new Error('This record belongs to another organization'), { statusCode: 403 });

const assertOwn = (data: any, relation: string | undefined, id: string) => {
  const given = data?.organizationId ?? (relation ? data?.[relation]?.connect?.id : undefined);
  if (given && given !== id) throw denied();
};

// Adds the tenant to a new record, using whichever input style the caller already used
const stamp = (model: string, data: any, id: string) => {
  const info = models.get(model);
  if (!info?.hasColumn) return data;
  assertOwn(data, info.relation, id);
  if (data.organizationId || (info.relation && data[info.relation])) return data;
  const usesRelations = Object.values(data).some((value: any) => value?.connect || value?.connectOrCreate);
  return usesRelations && info.relation
    ? { ...data, [info.relation]: { connect: { id } } }
    : { ...data, organizationId: id };
};

const narrow = (where: any, filter: object) => ({
  ...where,
  AND: [...[where?.AND ?? []].flat(), filter],
});

// A new or changed record must not point at another tenant's data, e.g. a student being
// created with another university's programme ID.
// Prisma's runtime metadata omits which column backs each relation, so it is read from the
// schema file (deployed alongside the build, at ../../prisma from both src/lib and dist/lib).
const schema = readFileSync(new URL('../../prisma/schema.prisma', import.meta.url), 'utf8');

const references = new Map<string, { relation: string; column?: string; target: string }[]>(
  Prisma.dmmf.datamodel.models.map(model => {
    const block = schema.match(new RegExp(`^model ${model.name} \\{([\\s\\S]*?)^\\}`, 'm'))?.[1] ?? '';
    return [model.name, model.fields
      .filter(field => field.kind === 'object' && field.type !== 'Organization' && models.get(field.type)?.hasColumn)
      .map(field => ({
        relation: field.name,
        column: block.match(new RegExp(`^\\s*${field.name}\\s[^\\n]*fields:\\s*\\[(\\w+)\\]`, 'm'))?.[1],
        target: field.type,
      }))];
  }),
);
// ID lists that the schema does not declare as relations
const ID_LISTS: Record<string, string> = { universityIds: 'University', programIds: 'Program' };

// A record never moves between tenants, so its owner can be remembered
const owners = new Map<string, string>();

const assertSameTenant = async (client: any, model: string, rows: any[], id: string) => {
  const wanted = new Map<string, Set<string>>();
  const want = (target: string, value: unknown) => {
    if (typeof value !== 'string' || !value) return;
    const known = owners.get(value);
    if (known === id) return;
    if (known) throw denied();
    if (!wanted.has(target)) wanted.set(target, new Set());
    wanted.get(target)!.add(value);
  };

  for (const data of rows) {
    if (!data) continue;
    for (const { relation, column, target } of references.get(model) ?? []) {
      if (column) want(target, data[column]?.set ?? data[column]);
      const linked = [data[relation]?.connect, data[relation]?.set].flat();
      for (const item of linked) want(target, item?.id);
    }
    for (const [field, target] of Object.entries(ID_LISTS)) {
      const list = data[field]?.set ?? data[field];
      if (Array.isArray(list)) list.forEach(value => want(target, value));
    }
  }

  // Looked up without the tenant filter. Records not found (such as ones created earlier in
  // the same transaction) are left to the database's own foreign key checks.
  await runUnscoped(async () => {
    for (const [target, ids] of wanted) {
      const found = await client[target[0].toLowerCase() + target.slice(1)].findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, organizationId: true },
      });
      for (const record of found) {
        if (!record.organizationId) continue;
        owners.set(record.id, record.organizationId);
        if (record.organizationId !== id) throw denied();
      }
    }
  });
};

export const tenantExtension = Prisma.defineExtension(client => client.$extends({
  name: 'tenant-scope',
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const id = currentOrganizationId();
        const filter = id ? filterFor(model, id) : null;
        if (!filter) return query(args);

        const next: any = { ...args };
        if (operation === 'create') {
          next.data = stamp(model, next.data, id);
        } else if (operation === 'createMany' || operation === 'createManyAndReturn') {
          next.data = [next.data].flat().map(row => stamp(model, row, id));
        } else {
          next.where = narrow(next.where, filter);
          if (operation === 'upsert') {
            next.create = stamp(model, next.create, id);
            assertOwn(next.update, models.get(model)?.relation, id);
          } else if (operation.startsWith('update')) {
            assertOwn(next.data, models.get(model)?.relation, id);
          }
        }
        const written = operation === 'upsert' ? [next.create, next.update]
          : operation.startsWith('create') || operation.startsWith('update') ? [next.data].flat()
          : [];
        if (written.length) await assertSameTenant(client, model, written, id);
        return query(next);
      },
    },
  },
}));
