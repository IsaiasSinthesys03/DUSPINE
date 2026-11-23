"use client"

import { useActionState, useRef } from "react"
import Link from "next/link"
import { AlertCircle, Loader2 } from "lucide-react"
import { login, type LoginState } from "@/app/auth/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"

const DEMO_ACCOUNTS = [
  { email: "gerente@duspine.test", role: "Gerente" },
  { email: "residente@duspine.test", role: "Residente" },
  { email: "cabo@duspine.test", role: "Cabo" },
]
// Contraseña de las cuentas semilla (solo se muestra en desarrollo)
const DEMO_PASSWORD = "Duspine2026!"

export function LoginForm({
  redirectTo,
  initialError,
  showDemoAccounts,
}: {
  redirectTo: string
  initialError: string | null
  showDemoAccounts: boolean
}) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(login, {
    error: initialError,
  })
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  function fillDemoAccount(email: string) {
    if (emailRef.current) emailRef.current.value = email
    if (passwordRef.current) passwordRef.current.value = DEMO_PASSWORD
  }

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="redirect" value={redirectTo} />

      {state.error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {state.error}
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="email">Correo electrónico</Label>
        <Input
          ref={emailRef}
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state.email ?? ""}
          required
        />
      </div>

      <div className="grid gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Contraseña</Label>
          <Link href="/forgot-password" className="text-sm underline-offset-4 hover:underline">
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <PasswordInput
          ref={passwordRef}
          id="password"
          name="password"
          autoComplete="current-password"
          required
        />
      </div>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            Iniciando sesión
          </>
        ) : (
          "Iniciar sesión"
        )}
      </Button>

      {showDemoAccounts && (
        <div className="rounded-md border border-dashed p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Cuentas demo (solo en desarrollo)</p>
          <ul className="flex flex-col gap-1.5">
            {DEMO_ACCOUNTS.map((a) => (
              <li key={a.email} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {a.email} <span className="text-muted-foreground">· {a.role}</span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => fillDemoAccount(a.email)}
                  aria-label={`Usar ${a.email}`}
                >
                  Usar
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  )
}
