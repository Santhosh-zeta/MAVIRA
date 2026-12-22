"use client";
import Link from "next/link";
import { Play } from "lucide-react";
import { Card, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { StatusBadge } from "@/components/app/indicators";
import type { RunInfo } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtDate } from "@/lib/utils";

export default function RunsPage() {
  const live = (rs: RunInfo[]) => !rs.some((r) => r.status === "RUNNING" || r.status === "QUEUED");
  const { data, loading } = useApi<RunInfo[]>("/runs", { pollMs: 4000, stopWhen: live });
  return (
    <>
      <PageHeader title="Runs" description="Every assessment run in this workspace, newest first. Runs are append-only: a reassessment is a new run." />
      <Card>
        {loading && !data ? <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          : !data?.length ? (
            <EmptyState icon={<Play className="size-6" />} title="No runs yet">Upload a workbook on the Imports page and start an assessment.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-[13px]">
                <thead className="text-[12px] text-ink-3">
                  <tr className="border-b border-border">
                    <th className="px-5 py-3 font-medium">Started</th><th className="px-3 py-3 font-medium">Vendors</th>
                    <th className="px-3 py-3 font-medium">OSINT</th><th className="px-3 py-3 font-medium">Methodology</th>
                    <th className="px-3 py-3 font-medium">By</th><th className="px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((r) => (
                    <tr key={r.id} className="border-b border-border last:border-0 hover:bg-surface-2/60">
                      <td className="px-5 py-3.5">
                        <Link href={`/app/runs/${r.id}`} className="font-medium text-ink hover:text-brand">{fmtDate(r.created_at)}</Link>
                        {r.parent_run_id && <span className="ml-2 text-[12px] text-ink-3">reassessment</span>}
                      </td>
                      <td className="px-3 tabular text-ink-2">{r.completed_vendors}/{r.total_vendors}{r.failed_vendors ? ` · ${r.failed_vendors} failed` : ""}</td>
                      <td className="px-3 text-ink-2">{r.osint_mode === "LIVE" ? `Live · ${r.search_provider}` : "Cached snapshot"}</td>
                      <td className="px-3 font-mono text-[12px] text-ink-3">{r.methodology_version}</td>
                      <td className="px-3 text-ink-2">{r.triggered_by}</td>
                      <td className="px-5"><StatusBadge status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
    </>
  );
}
