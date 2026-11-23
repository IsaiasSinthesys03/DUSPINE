import { Card, CardContent } from "@/components/ui/card"
import { safeRedirect } from "@/lib/auth/login-schema"
import { LoginForm } from "./login-form"

// Solo se muestran mensajes conocidos que llegan por ?error= (no texto arbitrario de la URL)
const KNOWN_ERRORS = ["Tu cuenta no está activa", "Correo o contraseña incorrectos"]

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string; error?: string }>
}) {
  const params = await searchParams

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted p-6 md:p-10">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-6 p-6 md:p-8">
          <div className="flex flex-col items-center gap-1 text-center">
            <h1 className="text-2xl font-bold tracking-tight">Duspine</h1>
            <p className="text-sm text-muted-foreground">Panel de control de obra</p>
          </div>
          <LoginForm
            redirectTo={safeRedirect(params.redirect)}
            initialError={KNOWN_ERRORS.includes(params.error ?? "") ? params.error! : null}
            showDemoAccounts={process.env.NODE_ENV !== "production"}
          />
        </CardContent>
      </Card>
    </div>
  )
}
