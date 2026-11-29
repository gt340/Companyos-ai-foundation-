import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Temporary, read-only database identity diagnostic.
 *
 * Preview-only and requires a valid Supabase session. It returns no
 * connection strings, credentials, raw host address, or user data.
 * Remove this route after the Prisma/Supabase target comparison.
 */
export async function GET() {
  if (process.env.VERCEL_ENV !== "preview") {
    return new NextResponse(null, { status: 404 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const identity = await prisma.$queryRaw<
      Array<{
        databaseName: string;
        databaseRole: string;
        postgresVersion: string;
        serverFingerprint: string;
      }>
    >`
      SELECT
        current_database() AS "databaseName",
        current_user AS "databaseRole",
        version() AS "postgresVersion",
        md5(
          concat_ws(
            '|',
            current_database(),
            coalesce(inet_server_addr()::text, ''),
            coalesce(inet_server_port()::text, '')
          )
        ) AS "serverFingerprint"
    `;

    if (identity.length !== 1) {
      throw new Error("Unexpected database identity result");
    }

    return NextResponse.json(
      { source: "prisma", identity: identity[0] },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Prisma database identity query failed" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
