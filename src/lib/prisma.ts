import { PrismaClient } from "../generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { getCloudflareContext } from "@opennextjs/cloudflare";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is missing");
}

const isCloudflareWorkers =
  typeof (globalThis as Record<string, unknown>).WebSocketPair !== "undefined";

function resolveDatabaseUrl() {
  if (isCloudflareWorkers) {
    try {
      const { env } = getCloudflareContext();
      const hyperdriveUrl = (
        env as { HYPERDRIVE?: { connectionString?: string } }
      ).HYPERDRIVE?.connectionString;
      if (hyperdriveUrl) {
        return { url: hyperdriveUrl, usingHyperdrive: true };
      }
    } catch {
      // Fall back to DATABASE_URL outside an active request context
    }
  }
  return { url: databaseUrl!, usingHyperdrive: false };
}

function createPrismaClient(connectionLimit: number) {
  const { url, usingHyperdrive } = resolveDatabaseUrl();
  const db = new URL(url);
  const requiresTls =
    !usingHyperdrive &&
    (db.hostname.endsWith(".tidbcloud.com") ||
      db.searchParams.get("sslaccept") === "strict" ||
      db.searchParams.get("sslmode") === "require");

  const adapter = new PrismaMariaDb(
    {
      host: db.hostname,
      port: Number(db.port || 3306),
      user: decodeURIComponent(db.username),
      password: decodeURIComponent(db.password),
      database: decodeURIComponent(db.pathname.slice(1)),
      connectionLimit,
      ...(requiresTls ? { ssl: { minVersion: "TLSv1.2" } } : {}),
    },
    usingHyperdrive ? { useTextProtocol: true } : undefined,
  );
  return new PrismaClient({ adapter });
}

function createWorkersPrismaProxy(): PrismaClient {
  return new Proxy({} as PrismaClient, {
    get(_target, prop) {
      if (prop === "then" || prop === Symbol.toStringTag) return undefined;
      if (prop === "$connect" || prop === "$disconnect") {
        return async () => {};
      }
      if (typeof prop === "string" && prop.startsWith("$")) {
        return async (...args: unknown[]) => {
          const client = createPrismaClient(1);
          try {
            const fn = (
              client as unknown as Record<string, (...a: unknown[]) => unknown>
            )[prop];
            return await fn.apply(client, args);
          } finally {
            await client.$disconnect().catch(() => {});
          }
        };
      }
      return new Proxy({} as Record<string | symbol, unknown>, {
        get(_modelTarget, method) {
          return async (...args: unknown[]) => {
            const client = createPrismaClient(1);
            try {
              const delegate = (
                client as unknown as Record<
                  string,
                  Record<string, (...a: unknown[]) => unknown>
                >
              )[prop as string];
              return await delegate[method as string].apply(delegate, args);
            } finally {
              await client.$disconnect().catch(() => {});
            }
          };
        },
      });
    },
  });
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma = isCloudflareWorkers
  ? createWorkersPrismaProxy()
  : (globalForPrisma.prisma ?? createPrismaClient(5));

if (!isCloudflareWorkers) {
  globalForPrisma.prisma = prisma;
}