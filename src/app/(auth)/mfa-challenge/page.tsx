"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

interface TotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

function safeInternalRedirect(candidate: string | null): string {
  if (
    !candidate ||
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(candidate)
  ) {
    return "/dashboard";
  }

  try {
    const parsed = new URL(candidate, window.location.origin);
    if (parsed.origin !== window.location.origin) return "/dashboard";
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return "/dashboard";
  }
}

function MfaChallengeForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const [code, setCode] = React.useState("");
  const [verifying, setVerifying] = React.useState(false);
  const [factorId, setFactorId] = React.useState<string | null>(null);
  const [factors, setFactors] = React.useState<TotpFactor[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const redirectTo = safeInternalRedirect(searchParams.get("redirectTo"));

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      const supabase = createClient();
      const { data, error } = await supabase.auth.mfa.listFactors();

      if (cancelled) return;
      if (error || !data) {
        setLoadError("Unable to load your authenticator factors. Refresh and try again.");
        setLoading(false);
        return;
      }

      const verified = data.totp.filter((factor) => factor.status === "verified");
      if (verified.length === 0) {
        router.replace(redirectTo);
        return;
      }

      setFactors(verified);
      setFactorId(verified[0]!.id);
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [router, redirectTo]);

  async function handleVerify(event: React.FormEvent) {
    event.preventDefault();
    if (!factorId || !/^\d{6}$/.test(code)) return;

    setVerifying(true);
    const supabase = createClient();

    const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
    if (challengeError) {
      toast({ variant: "destructive", title: "Couldn't start verification", description: challengeError.message });
      setVerifying(false);
      return;
    }

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challenge.id,
      code,
    });

    setVerifying(false);

    if (verifyError) {
      toast({ variant: "destructive", title: "Incorrect code", description: "Check your authenticator app and try again." });
      setCode("");
      return;
    }

    router.replace(redirectTo);
    router.refresh();
  }

  if (loading) {
    return <Loader2 className="h-5 w-5 animate-spin" />;
  }

  return (
    <div className="text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-signal/10">
        <ShieldCheck className="h-5 w-5 text-signal" />
      </div>
      <h1 className="mt-4 font-display text-xl font-semibold tracking-tight">Two-factor verification</h1>
      <p className="mt-2 text-sm text-muted-foreground">Enter the 6-digit code from one of your registered authenticator apps.</p>

      {loadError ? (
        <p role="alert" className="mt-6 text-sm text-destructive">{loadError}</p>
      ) : (
        <form onSubmit={handleVerify} className="mt-6 space-y-4 text-left">
          {factors.length > 1 && (
            <div className="space-y-2">
              <Label htmlFor="mfa-factor">Authenticator device</Label>
              <select
                id="mfa-factor"
                value={factorId ?? ""}
                onChange={(event) => {
                  setFactorId(event.target.value);
                  setCode("");
                }}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {factors.map((factor, index) => (
                  <option key={factor.id} value={factor.id}>
                    {factor.friendly_name || `Authenticator ${index + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="mfa-code">Verification code</Label>
            <Input
              id="mfa-code"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              maxLength={6}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
            />
          </div>
          <Button type="submit" variant="signal" className="w-full" disabled={verifying || code.length !== 6 || !factorId}>
            {verifying && <Loader2 className="h-4 w-4 animate-spin" />}
            Verify
          </Button>
        </form>
      )}
    </div>
  );
}

export default function MfaChallengePage() {
  return (
    <React.Suspense fallback={null}>
      <MfaChallengeForm />
    </React.Suspense>
  );
}
