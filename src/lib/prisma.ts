import { PrismaClient } from "@prisma/client";

// Preview deployments must use an explicitly configured staging database.
// Never fall back to DATABASE_URL in Preview: that variable is currently
// shared with Production and could point a Preview deployment at Production.
const isVercelPreview = process.env.VERCEL_ENV === "preview";
const databaseUrl = isVercelPreview
  ? process.env.STAGING_DATABASE_URL
  : process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    isVercelPreview
      ? "STAGING_DATABASE_URL is required for Vercel Preview deployments"
      : "DATABASE_URL is required",
  );
}

// Prevent exhausting the DB connection pool from hot-reloaded
// module instances in development.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: { db: { url: databaseUrl } },
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
