import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Defense in depth: middleware enforces MFA on known dashboard paths.
  // Keep this route-group guard so newly added dashboard pages cannot omit
  // the AAL2 check simply because their path was not added to middleware.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    redirect("/mfa-challenge?redirectTo=/dashboard");
  }

  return <DashboardShell>{children}</DashboardShell>;
}
