import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Preview-only diagnostic. Compare Prisma's connected database with the
// independently measured CompanyOS staging database fingerprint.
// The endpoint returns only the comparison result, never the fingerprint,
// credentials, host address, user data, or raw database error.
const EXPECTED_STAGING_SUPABASE_FINGERPRINT =
  "7b53cdb92eb93cbd46a69b068012c5e7";

function classifyPrismaFailure(error: unknown): string {
  const value = error && typeof error === "object"
    ? error as { name?: unknown; code?: unknown; message?: unknown }
    : {};
  const code = typeof value.code === "string" ? value.code : "";
  const message = typeof value.message === "string" ? value.message.toLowerCase() : "";

  if (code === "P1000" || /authentication failed|invalid .*credentials/.test(message)) {
    return "DATABASE_AUTHENTICATION_FAILED";
  }
  if (code === "P1001" || /can't reach database server|cannot reach database server/.test(message)) {
    return "DATABASE_UNREACHABLE";
  }
  if (/invalid .*connection string|invalid datasource url|the datasource property is invalid/.test(message)) {
    return "DATABASE_URL_INVALID";
  }
  if (/query engine|engine library|could not locate the query engine|unable to require.*engine|dlopen/.test(message)) {
    return "PRISMA_ENGINE_LOAD_FAILURE";
  }
  if (/timed out|timeout|connection.*closed|server closed the connection/.test(message)) {
    return "DATABASE_CONNECTION_FAILURE";
  }
  if (value.name === "PrismaClientInitializationError") {
    return "PRISMA_INITIALIZATION_FAILURE_UNCLASSIFIED";
  }
  return "DATABASE_QUERY_FAILURE";
}

export async function GET() {
  if (process.env.VERCEL_ENV !== "preview") {
    return new NextResponse(null, { status: 404 });
  }

  if (!process.env.STAGING_DATABASE_URL) {
    console.error("[db-identity] STAGING_DATABASE_URL is not configured for this Preview deployment");
    return NextResponse.json(
      { error: "Preview staging database configuration is missing" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const identity = await prisma.$queryRaw<
      Array<{ serverFingerprint: string }>
    >`
      SELECT md5(
        concat_ws(
          '|',
          current_database(),
          coalesce(inet_server_addr()::text, ''),
          coalesce(inet_server_port()::text, '')
        )
      ) AS "serverFingerprint"
    `;

    const prismaFingerprint = identity[0]?.serverFingerprint;
    if (!prismaFingerprint) {
      throw new Error("Unexpected database identity result");
    }

    const matchesStaging =
      prismaFingerprint === EXPECTED_STAGING_SUPABASE_FINGERPRINT;

    return NextResponse.json(
      {
        source: "prisma",
        comparison: matchesStaging
          ? "MATCHES_EXPECTED_STAGING_SUPABASE"
          : "DOES_NOT_MATCH_EXPECTED_STAGING_SUPABASE",
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error: unknown) {
    const diagnostic = classifyPrismaFailure(error);
    const value = error && typeof error === "object"
      ? error as { name?: unknown; code?: unknown }
      : {};
    console.error("[db-identity] Prisma identity query failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : undefined,
      diagnostic,
    });
    return NextResponse.json(
      { error: "Prisma database identity query failed", diagnostic },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
