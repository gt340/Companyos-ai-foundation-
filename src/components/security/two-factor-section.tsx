'use client'

import * as React from 'react'
import { Loader2, ShieldCheck, ShieldOff, Copy } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'

interface Factor {
  id: string
  friendly_name?: string
  factor_type: string
  status: string
}

export function TwoFactorSection() {
  const { toast } = useToast()
  const [factors, setFactors] = React.useState<Factor[]>([])
  const [loading, setLoading] = React.useState(true)
  const [enrolling, setEnrolling] = React.useState(false)
  const [qrCode, setQrCode] = React.useState<string | null>(null)
  const [secret, setSecret] = React.useState<string | null>(null)
  const [factorId, setFactorId] = React.useState<string | null>(null)
  const [verifyCode, setVerifyCode] = React.useState('')
  const [verifying, setVerifying] = React.useState(false)

  const supabase = createClient()

  const loadFactors = React.useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.auth.mfa.listFactors()
    if (!error && data) {
      setFactors(data.totp.filter((factor) => factor.status === 'verified'))
    }
    setLoading(false)
    return data
  }, [supabase])

  React.useEffect(() => {
    void loadFactors()
  }, [loadFactors])

  async function startEnrollment() {
    setEnrolling(true)
    setQrCode(null)
    setSecret(null)
    setVerifyCode('')

    // Remove stale unverified enrollments so they do not block a new factor.
    const { data: existing } = await supabase.auth.mfa.listFactors()
    const staleFactors = existing?.all.filter((factor) => factor.status === 'unverified') ?? []
    for (const staleFactor of staleFactors) {
      await supabase.auth.mfa.unenroll({ factorId: staleFactor.id })
    }

    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `Authenticator app ${Date.now()}`,
    })

    if (error) {
      toast({ variant: 'destructive', title: "Couldn't start 2FA setup", description: error.message })
      setEnrolling(false)
      return
    }

    setFactorId(data.id)
    setQrCode(data.totp.qr_code)
    setSecret(data.totp.secret)
  }

  async function confirmEnrollment() {
    if (!factorId || !/^\d{6}$/.test(verifyCode)) return
    setVerifying(true)

    const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId })
    if (challengeError) {
      toast({ variant: 'destructive', title: 'Verification failed', description: challengeError.message })
      setVerifying(false)
      return
    }

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challenge.id,
      code: verifyCode,
    })

    if (verifyError) {
      toast({ variant: 'destructive', title: 'Incorrect code', description: 'Check your authenticator app and try again.' })
      setVerifying(false)
      return
    }

    setVerifying(false)
    setQrCode(null)
    setSecret(null)
    setFactorId(null)
    setVerifyCode('')
    setEnrolling(false)
    toast({ variant: 'success', title: 'Authenticator factor enabled' })
    await loadFactors()
  }

  async function removeFactor(id: string) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id })
    if (error) {
      toast({ variant: 'destructive', title: "Couldn't remove", description: error.message })
      return
    }
    toast({ title: 'Authenticator factor removed' })
    await loadFactors()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Two-factor authentication</CardTitle>
        <CardDescription>Add an extra layer of security using authenticator apps.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : enrolling && qrCode ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Scan this QR code with the authenticator app you want to register. For recovery, register a second factor on a separate device or store its secret securely away from your primary device.
            </p>
            <img src={qrCode} alt="Scan with your authenticator app" className="h-40 w-40" />

            <div className="space-y-2 rounded-md border border-border bg-muted p-3">
              <p className="text-xs font-medium text-muted-foreground">Can't scan? Enter this code manually</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate font-mono text-sm">{secret}</code>
                <Button
                  size="icon"
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    if (secret) {
                      navigator.clipboard.writeText(secret)
                      toast({ title: 'Copied' })
                    }
                  }}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="totp-code">Enter the 6-digit code from your app</Label>
              <Input
                id="totp-code"
                value={verifyCode}
                onChange={(event) => setVerifyCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </div>
          </div>
        ) : enrolling ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : factors.length > 0 ? (
          <div className="space-y-3">
            <p className="text-sm font-medium">Authenticator protection is enabled ({factors.length} factor{factors.length === 1 ? '' : 's'}).</p>
            {factors.map((factor) => (
              <div key={factor.id} className="flex items-center justify-between rounded-md border border-border p-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-signal" />
                  <span className="text-sm font-medium">{factor.friendly_name || 'Authenticator app'}</span>
                </div>
                <Button size="sm" variant="ghost" onClick={() => removeFactor(factor.id)}>
                  <ShieldOff className="h-4 w-4" /> Remove
                </Button>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              Supabase Auth does not issue recovery codes. Register a second authenticator factor on a separate device if you need a recovery option.
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Two-factor authentication is not enabled yet.</p>
        )}
      </CardContent>
      {!loading && (
        <CardFooter className="justify-end border-t border-border pt-6">
          {!enrolling ? (
            <Button variant="signal" onClick={startEnrollment}>
              {factors.length > 0 ? 'Add backup authenticator' : 'Enable 2FA'}
            </Button>
          ) : qrCode ? (
            <Button variant="signal" disabled={verifying || verifyCode.length !== 6} onClick={confirmEnrollment}>
              {verifying && <Loader2 className="h-4 w-4 animate-spin" />}
              Verify and enable
            </Button>
          ) : (
            <Button variant="outline" onClick={() => setEnrolling(false)}>Cancel</Button>
          )}
        </CardFooter>
      )}
    </Card>
  )
}
