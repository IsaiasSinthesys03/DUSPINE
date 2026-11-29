"use client"

import { usePathname } from "next/navigation"
import Link from "next/link"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import React from "react"

/** Etiquetas en español para cada segmento de la URL */
const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Tablero",
  carga: "Carga de datos",
  documentos: "Documentos",
  asistente: "Asistente IA",
  metricas: "Métricas",
  obras: "Obras",
  nueva: "Nueva",
  incidencias: "Incidencias",
  avance: "Avance",
  equipo: "Equipo",
  configuracion: "Configuración",
  perfil: "Mi perfil",
  notificaciones: "Notificaciones",
  editar: "Editar",
}

interface BreadcrumbSegment {
  label: string
  href: string
  isLast: boolean
}

function buildSegments(pathname: string): BreadcrumbSegment[] {
  const parts = pathname.split("/").filter(Boolean)
  return parts.map((part, index) => {
    const href = "/" + parts.slice(0, index + 1).join("/")
    // Si el segmento parece un id (UUID), se muestra "Detalle"
    const isId = /^[0-9a-f-]{8,}$/i.test(part)
    const label = isId ? "Detalle" : (SEGMENT_LABELS[part] ?? ucFirst(part))
    return {
      label,
      href,
      isLast: index === parts.length - 1,
    }
  })
}

function ucFirst(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1).replace(/-/g, " ")
}

/** Ruta de navegación generada a partir de la URL actual. */
export function DynamicBreadcrumb() {
  const pathname = usePathname()
  const segments = buildSegments(pathname)

  if (segments.length === 0) return null

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {segments.map((segment, i) => (
          <React.Fragment key={segment.href}>
            {i > 0 && <BreadcrumbSeparator className="hidden md:block" />}
            <BreadcrumbItem className={i === 0 && segments.length > 1 ? "hidden md:block" : ""}>
              {segment.isLast ? (
                <BreadcrumbPage>{segment.label}</BreadcrumbPage>
              ) : (
                <BreadcrumbLink asChild>
                  <Link href={segment.href}>{segment.label}</Link>
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
          </React.Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
