// @ts-nocheck
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import dotenv from 'dotenv';
import { tenantExtension } from './tenant.js';

dotenv.config();

const useSSL = process.env.DATABASE_URL && 
               !process.env.DATABASE_URL.includes('localhost') && 
               !process.env.DATABASE_URL.includes('127.0.0.1') &&
               !process.env.DATABASE_URL.includes('::1');

// Neon suspends idle compute: allow time for it to wake. Opening a connection to the remote
// database (TCP + TLS + login) costs about a second, so idle connections are kept for 4 minutes
// and reused between clicks; that is still below Neon's 5 minute auto-suspend, and a connection
// Neon closes anyway is dropped by the error handler below.
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: useSSL ? {
    rejectUnauthorized: false
  } : undefined,
  connectionTimeoutMillis: 30000,
  idleTimeoutMillis: 240000,
  keepAlive: true,
});

// A connection dropped by the server while idle must not crash the process.
pool.on('error', (err) => {
  console.error('Postgres pool error:', err.message);
});

const adapter = new PrismaPg(pool as any);

// "Can't reach database server" (P1001) means the query never reached the
// database, so it is safe to retry when the remote connection briefly drops.
const isUnreachable = (error: any) =>
  error?.code === 'P1001' || /can't reach database server/i.test(error?.message || '');

const RETRY_DELAYS_MS = [500, 1500, 3000];

const prismaClientSingleton = () => {
  return new PrismaClient({
    adapter: adapter as any,
    log: ['error', 'warn'],
    // Each query is a round trip to the remote database, so the 5s default is too tight.
    transactionOptions: { maxWait: 10000, timeout: 20000 },
  }).$extends({
    query: {
      async $allOperations({ args, query }) {
        for (let attempt = 0; ; attempt++) {
          try {
            return await query(args);
          } catch (error) {
            if (!isUnreachable(error) || attempt >= RETRY_DELAYS_MS.length) throw error;
            console.warn(`Database unreachable, retrying (${attempt + 1}/${RETRY_DELAYS_MS.length})...`);
            await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
          }
        }
      },
    },
  }).$extends(tenantExtension);
};

declare global {
  var prismaGlobal: undefined | ReturnType<typeof prismaClientSingleton>;
}

const prisma = globalThis.prismaGlobal ?? prismaClientSingleton();

export default prisma;

if (process.env.NODE_ENV !== 'production') globalThis.prismaGlobal = prisma;
