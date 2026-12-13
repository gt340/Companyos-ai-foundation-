import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  if (process.env.VERCEL_ENV !== "preview") {
    return new NextResponse(null, { status: 404 });
  }

  if (!process.env.STAGING_DATABASE_URL) {
    return NextResponse.json(
      { error: "Staging Prisma database configuration is missing" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  // Require a valid Supabase session before exposing database-role metadata.
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const identity = await prisma.$queryRaw<Array<{
      database: string;
      currentUser: string;
      sessionUser: string;
      isSuperuser: boolean;
      bypassRls: boolean;
      canCreateRole: boolean;
      canCreateDb: boolean;
      ownedPublicTableCount: number;
      publicTableCount: number;
    }>>`
      SELECT
        current_database() AS "database",
        current_user AS "currentUser",
        session_user AS "sessionUser",
        role.rolsuper AS "isSuperuser",
        role.rolbypassrls AS "bypassRls",
        role.rolcreaterole AS "canCreateRole",
        role.rolcreatedb AS "canCreateDb",
        (
          SELECT count(*)::int
          FROM pg_class AS relation
          JOIN pg_namespace AS schema
            ON schema.oid = relation.relnamespace
          WHERE schema.nspname = 'public'
            AND relation.relkind IN ('r', 'p')
            AND relation.relowner = role.oid
        ) AS "ownedPublicTableCount",
        (
          SELECT count(*)::int
          FROM pg_class AS relation
          JOIN pg_namespace AS schema
            ON schema.oid = relation.relnamespace
          WHERE schema.nspname = 'public'
            AND relation.relkind IN ('r', 'p')
        ) AS "publicTableCount"
      FROM pg_roles AS role
      WHERE role.rolname = current_user
    `;

    const result = identity[0];
    if (!result) {
      return NextResponse.json(
        { error: "Prisma database role metadata was unavailable" },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      {
        source: "prisma",
        environment: "preview",
        identity: result,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error: unknown) {
    const value = error && typeof error === "object"
      ? error as { name?: unknown; code?: unknown }
      : {};
    console.error("[db-identity] Prisma identity query failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : undefined,
    });
    return NextResponse.json(
      { error: "Prisma database identity query failed" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
