import { useCallback, useState } from "react"
import { BackupSheet } from "../components/BackupSheet"
import { ConnectionsSheet } from "../components/ConnectionsSheet"
import { MaintenanceSheet } from "../components/MaintenanceSheet"
import { QueriesSheet } from "../components/QueriesSheet"
import { ResourcesHero } from "../components/ResourcesHero"
import { StorageSheet } from "../components/StorageSheet"
import { TopBar } from "../components/TopBar"
import { useAuth } from "../hooks/useAuth"
import type { DiskUsage, ResourceMetrics } from "../lib/types"

export default function DashboardPage() {
  const { session, logout } = useAuth()
  const [disks, setDisks] = useState<DiskUsage[] | null>(null)
  const [statsRun, setStatsRun] = useState(0)

  const onMetrics = useCallback((m: ResourceMetrics) => setDisks(m.disk_usage), [])
  const onStatsUpdated = useCallback(() => setStatsRun((n) => n + 1), [])

  if (!session) return null

  return (
    <div className="min-h-screen">
      <TopBar session={session} onDisconnect={logout} />
      <main className="max-w-[1280px] mx-auto px-4 sm:px-5 py-8 space-y-8 [&>*]:min-w-0">
        <ResourcesHero session={session} onMetrics={onMetrics} />

        <div className="grid gap-6 lg:grid-cols-[3fr_2fr] items-start [&>*]:min-w-0">
          <StorageSheet disks={disks} session={session} />
          <BackupSheet session={session} />
        </div>

        <QueriesSheet session={session} refreshKey={statsRun} />

        <div className="grid gap-6 lg:grid-cols-[2fr_3fr] items-start [&>*]:min-w-0">
          <MaintenanceSheet session={session} onStatsUpdated={onStatsUpdated} />
          <ConnectionsSheet session={session} />
        </div>
      </main>
    </div>
  )
}
