"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"
import { clientActionError } from "@/lib/network-errors"
import { useUser } from "@/hooks/use-user"
import { changePassword, updateOrganization, updateProfile } from "../actions"

// Organización, perfil y contraseña (M11 §3.3).

function Err({ msg }: { msg?: string }) {
  return msg ? (
    <p role="alert" className="text-sm text-destructive">
      {msg}
    </p>
  ) : null
}

async function run<T extends { ok: boolean }>(fn: () => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    return await fn()
  } catch (err) {
    return { ok: false, error: clientActionError(err) }
  }
}

export function OrganizationForm({ name }: { name: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [value, setValue] = useState(name)
  const [error, setError] = useState<string>()
  return (
    <form
      className="grid max-w-md gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await run(() => updateOrganization({ name: value }))
          if (!r.ok) return setError("fieldErrors" in r ? (r.fieldErrors?.name ?? r.error) : r.error)
          setError(undefined)
          toast.success("Organización guardada")
          router.refresh()
        })
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="org-name">Nombre de la organización*</Label>
        <Input id="org-name" value={value} onChange={(e) => setValue(e.target.value)} className="h-11" maxLength={120} />
        <Err msg={error} />
      </div>
      <Button type="submit" className="h-11 justify-self-start" disabled={pending}>
        {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
        Guardar
      </Button>
    </form>
  )
}

export function ProfileForm({ fullName, phone, email, role }: { fullName: string; phone: string; email: string; role: string }) {
  const router = useRouter()
  const { refreshProfile } = useUser()
  const [pending, start] = useTransition()
  const [form, setForm] = useState({ fullName, phone })
  const [errors, setErrors] = useState<Record<string, string>>({})
  return (
    <form
      className="grid max-w-md gap-3"
      data-testid="profile-form"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await run(() => updateProfile(form))
          if (!r.ok) return setErrors("fieldErrors" in r && r.fieldErrors ? r.fieldErrors : { form: r.error })
          setErrors({})
          toast.success("Perfil guardado")
          void refreshProfile()
          router.refresh()
        })
      }}
    >
      <p className="text-sm text-muted-foreground">
        {email} · {role}
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="p-name">Nombre completo*</Label>
        <Input id="p-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="h-11" maxLength={120} />
        <Err msg={errors.fullName} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="p-phone">Teléfono</Label>
        <Input id="p-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="h-11" inputMode="tel" />
        <Err msg={errors.phone} />
      </div>
      <Err msg={errors.form} />
      <Button type="submit" className="h-11 justify-self-start" disabled={pending}>
        Guardar perfil
      </Button>
    </form>
  )
}

export function PasswordForm({ mustChange }: { mustChange: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [form, setForm] = useState({ current: "", next: "", confirm: "" })
  const [errors, setErrors] = useState<Record<string, string>>({})
  return (
    <form
      className="grid max-w-md gap-3"
      data-testid="password-form"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await run(() => changePassword(form))
          if (!r.ok) return setErrors("fieldErrors" in r && r.fieldErrors ? r.fieldErrors : { form: r.error })
          setErrors({})
          setForm({ current: "", next: "", confirm: "" })
          toast.success("Contraseña cambiada")
          if (mustChange) router.push("/dashboard")
          router.refresh()
        })
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="pw-current">{mustChange ? "Contraseña temporal*" : "Contraseña actual*"}</Label>
        <PasswordInput id="pw-current" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} autoComplete="current-password" />
        <Err msg={errors.current} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="pw-next">Contraseña nueva*</Label>
        <PasswordInput id="pw-next" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} autoComplete="new-password" />
        <p className="text-xs text-muted-foreground">Al menos 10 caracteres, con mayúscula, minúscula y número.</p>
        <Err msg={errors.next} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="pw-confirm">Confirma la contraseña nueva*</Label>
        <PasswordInput id="pw-confirm" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" />
        <Err msg={errors.confirm} />
      </div>
      <Err msg={errors.form} />
      <Button type="submit" className="h-11 justify-self-start" disabled={pending}>
        {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
        Cambiar contraseña
      </Button>
    </form>
  )
}
