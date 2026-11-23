import { Skeleton } from "@/components/ui/skeleton"

// Esqueleto mientras cargan los datos de cualquier ruta de /dashboard
export default function DashboardLoading() {
  return (
    <div className="flex flex-col h-full gap-4 p-4">
      <div className="grid gap-4 md:grid-cols-3 shrink-0">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-xl border bg-card p-6 space-y-3">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-3 w-40" />
          </div>
        ))}
      </div>
      <Skeleton className="flex-1 min-h-[300px] rounded-xl" />
    </div>
  )
}
