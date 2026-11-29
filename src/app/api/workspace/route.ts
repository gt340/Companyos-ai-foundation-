import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { getActiveOrganizationId } from "@/lib/active-org";
import { ROLE_PERMISSIONS } from "@/lib/rbac";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const organizationId = await getActiveOrganizationId(user.id);

  if (!organizationId) {
    return NextResponse.json({ organization: null });
  }

  const membership = await prisma.membership.findFirst({
    where: { userId: user.id, organizationId, isActive: true },
    include: {
      organization: { include: { settings: true } },
      role: { include: { permissions: { include: { permission: true } } } },
    },
  });

  if (!membership) {
    return NextResponse.json({ organization: null });
  }

  const [members, invitations] = await Promise.all([
    prisma.membership.findMany({
      where: { organizationId: membership.organizationId, isActive: true },
      include: { user: true, role: true },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.invitation.findMany({
      where: { organizationId: membership.organizationId, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return NextResponse.json({
    organization: {
      id: membership.organization.id,
      name: membership.organization.name,
      slug: membership.organization.slug,
    },
    settings: membership.organization.settings,
    currentRole: membership.role.key,
    permissions: membership.role.isSystem
      ? ROLE_PERMISSIONS[membership.role.key]
      : membership.role.permissions.map((rp) => rp.permission.key),
    members: members.map((m) => ({
      id: m.id,
      userId: m.userId,
      fullName: m.user.fullName,
      email: m.user.email,
      roleKey: m.role.key,
      isCurrentUser: m.userId === user.id,
    })),
    invitations: invitations.map((i) => ({
      id: i.id,
      email: i.email,
      roleKey: i.roleKey,
      expiresAt: i.expiresAt,
    })),
  });
    }
