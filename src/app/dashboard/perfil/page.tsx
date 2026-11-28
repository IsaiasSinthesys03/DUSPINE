import { redirect } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/ui/page-header"
import { NoConnection } from "@/components/layout/no-connection"
import { DbConnectionError, getCurrentUserContext } from "@/lib/auth/permissions"
import { createClient } from "@/lib/supabase/server"
import { PasswordForm, ProfileForm } from "@/features/configuracion/components/forms"

export const metadata = { title: "Mi perfil" }
export const dynamic = "force-dynamic"

// Mi perfil (M11 §3.3). No usa requirePagePermission: es la página a la que se redirige cuando la
// cuenta tiene contraseña temporal, y debe abrir para cualquier usuario con sesión.
export default async function PerfilPage() {
  let ctx
  try {
    ctx = await getCurrentUserContext()
  } catch (err) {
    if (err instanceof DbConnectionError) return <NoConnection />
    throw err
  }
  if (!ctx) redirect("/login?redirect=%2Fdashboard%2Fperfil")
  const supabase = await createClient()
  const { data } = await supabase.from("users").select("phone").eq("id", ctx.userId).maybeSingle()

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Mi perfil" subtitle={ctx.organizationName} />
      {ctx.mustChangePassword && (
        <p role="alert" data-testid="must-change-password" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
          Tu cuenta tiene una contraseña temporal. Cámbiala para continuar.
        </p>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{ctx.mustChangePassword ? "Cambiar contraseña temporal" : "Contraseña"}</CardTitle>
        </CardHeader>
        <CardContent>
          <PasswordForm mustChange={ctx.mustChangePassword} />
        </CardContent>
      </Card>
      {!ctx.mustChangePassword && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Datos personales</CardTitle>
          </CardHeader>
          <CardContent>
            <ProfileForm fullName={ctx.fullName} phone={data?.phone ?? ""} email={ctx.email} role={ctx.role.displayName} />
          </CardContent>
        </Card>
      )}
    </div>
  )
}
