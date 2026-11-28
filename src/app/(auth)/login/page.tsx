"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { safeRedirectPath } from "@/lib/security/redirect-path";
import { loginSchema, type LoginInput } from "@/lib/validations/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { GoogleSignInButton } from "@/components/auth/google-signin-button";
import { MicrosoftSignInButton } from "@/components/auth/microsoft-signin-button";
import { GitHubSignInButton } from "@/components/auth/github-signin-button";
import { MagicLinkForm } from "@/components/auth/magic-link-form";
import { PasskeySignInButton } from "@/components/auth/passkey-signin-button";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const redirectTo = safeRedirectPath(searchParams.get("redirectTo"), "/dashboard");

  React.useEffect(() => {
    const error = searchParams.get("error");
    if (error) {
      toast({ variant: "destructive", title: "Sign-in failed", description: error });
    }
  }, [searchParams, toast]);

  const [mode, setMode] = React.useState<"password" | "magic">("password");
  const [values, setValues] = React.useState<LoginInput>({ email: "", password: "" });
  const [errors, setErrors] = React.useState<Partial<Record<keyof LoginInput, string>>>({});
  const [loading, setLoading] = React.useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    const result = loginSchema.safeParse(values);
    if (!result.success) {
      const fieldErrors: typeof errors = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof LoginInput;
        fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setLoading(true);

    const supabase = createClient();
    const { data: signInData, error } = await supabase.auth.signInWithPassword(result.data);

    setLoading(false);

    if (error) {
      toast({ variant: "destructive", title: "Couldn't sign you in", description: error.message });
      return;
    }

    if (signInData.session && signInData.user) {
      await supabase.from("user_sessions").insert({
        userId: signInData.user.id,
        authSessionId: signInData.session.access_token.slice(0, 16),
        loginMethod: "password",
        userAgent: navigator.userAgent,
      });
    }

    router.push(redirectTo);
    router.refresh();
  }

  return (
    <div>
      <h1 className="font-display text-xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-1 text-sm text-muted-foreground">Welcome back. Enter your details to continue.</p>

      <div className="mt-8">
        <GoogleSignInButton redirectTo={redirectTo} />
      </div>
      <div className="mt-3">
        <MicrosoftSignInButton redirectTo={searchParams.get("redirectTo") ?? undefined} />
      </div>
      <div className="mt-3">
        <GitHubSignInButton redirectTo={searchParams.get("redirectTo") ?? undefined} />
      </div>
      <div className="mt-3">
        <PasskeySignInButton redirectTo={searchParams.get("redirectTo") ?? undefined} />
      </div>

      <div className="my-6 flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted-foreground">OR</span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <div className="mb-5 flex gap-1 rounded-lg bg-muted p-1 text-sm">
        <button
          type="button"
          onClick={() => setMode("password")}
          className={`flex-1 rounded-md py-1.5 font-medium transition ${
            mode === "password" ? "bg-background shadow-sm" : "text-muted-foreground"
          }`}
        >
          Password
        </button>
        <button
          type="button"
          onClick={() => setMode("magic")}
          className={`flex-1 rounded-md py-1.5 font-medium transition ${
            mode === "magic" ? "bg-background shadow-sm" : "text-muted-foreground"
          }`}
        >
          Magic Link
        </button>
      </div>

      {mode === "password" ? (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={values.email}
              onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
              aria-invalid={Boolean(errors.email)}
            />
            {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">
                Forgot password?
              </Link>
            </div>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={values.password}
              onChange={(e) => setValues((v) => ({ ...v, password: e.target.value }))}
              aria-invalid={Boolean(errors.password)}
            />
            {errors.password && <p className="text-sm text-destructive">{errors.password}</p>}
          </div>

          <Button type="submit" variant="signal" className="w-full" disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign in
          </Button>
        </form>
      ) : (
        <MagicLinkForm redirectTo={searchParams.get("redirectTo") ?? undefined} />
      )}

      <p className="mt-8 text-center text-sm text-muted-foreground">
        Don't have an account?{" "}
        <Link href="/register" className="font-medium text-foreground hover:text-signal">
          Create one
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={null}>
      <LoginForm />
    </React.Suspense>
  );
         }
