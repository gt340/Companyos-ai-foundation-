import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Temporary preview-only diagnostic. It returns only whether Prisma's
// database identity matches the known production Supabase fingerprint.
// It performs a read-only query and exposes no database identifiers,
// credentials, host address, user data, or raw fingerprint.
const KNOWN_SUPABASE_PRODUCTION_FINGERPRINT =
  "af207d86361eef3f6497963a9277895c";

export async function GET() {
  if (process.env.VERCEL_ENV !== "preview") {
    return new NextResponse(null, { status: 404 });
  }

  if (!process.env.DATABASE_URL) {
    console.error("[db-identity] DATABASE_URL is not configured for this deployment");
    return NextResponse.json(
      { error: "Prisma database configuration is missing" },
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

    return NextResponse.json(
      {
        source: "prisma",
        comparison:
          prismaFingerprint === KNOWN_SUPABASE_PRODUCTION_FINGERPRINT
            ? "MATCHES_KNOWN_PRODUCTION_SUPABASE"
            : "DOES_NOT_MATCH_KNOWN_PRODUCTION_SUPABASE",
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error: unknown) {
    const diagnostic = error && typeof error === "object"
      ? error as { name?: unknown; code?: unknown }
      : {};
    console.error("[db-identity] Prisma identity query failed", {
      name: typeof diagnostic.name === "string" ? diagnostic.name : "UnknownError",
      code: typeof diagnostic.code === "string" ? diagnostic.code : undefined,
    });
    return NextResponse.json(
      { error: "Prisma database identity query failed" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
