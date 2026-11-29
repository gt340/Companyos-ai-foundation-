import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { getMembership, hasPermission } from "@/lib/rbac";
import { getActiveOrganizationId } from "@/lib/active-org";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const requestedOrganizationId = searchParams.get("organizationId");
  const organizationId =
    requestedOrganizationId ?? (await getActiveOrganizationId(user.id));

  if (!organizationId) {
    return NextResponse.json({ logs: [] });
  }

  const membership = await getMembership(user.id, organizationId);

  if (!membership) {
    return NextResponse.json({ error: "You are not a member of that organization" }, { status: 403 });
  }

  if (!(await hasPermission(membership.id, "activity.view"))) {
    return NextResponse.json({ error: "You do not have permission to view activity logs" }, { status: 403 });
  }

  const logs = await prisma.activityLog.findMany({
    where: { organizationId },
    include: { actor: { select: { fullName: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json({ logs });
}
