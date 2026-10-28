import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../generated/prisma/client";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is missing");
}

const db = new URL(databaseUrl);
const adapter = new PrismaMariaDb({
  host: db.hostname,
  port: Number(db.port || 3306),
  user: decodeURIComponent(db.username),
  password: decodeURIComponent(db.password),
  database: decodeURIComponent(db.pathname.slice(1)),
  connectionLimit: 5,
});

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}