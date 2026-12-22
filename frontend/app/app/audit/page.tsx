"use client";
import { useState } from "react";
import { History } from "lucide-react";
import { Badge, Card, EmptyState, PageHeader, Select, Skeleton } from "@/components/ui";
import type { AuditEvent } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtDate, titleCase } from "@/lib/utils";

const TONE = (t: string) => t.includes("FAILED") || t.includes("REJECTED") || t.includes("DELETED") || t.includes("CLEARED") ? "critical"
  : t.startsWith("REVIEW") || t.startsWith("METHODOLOGY") ? "info" : t.startsWith("MEMBER") || t.startsWith("INVITE") || t.startsWith("WORKSPACE") ? "brand" : "neutral";

function summary(e: AuditEvent): string {
  const d = e.detail ?? {};
  const pick = ["vendor", "filename", "email", "role", "status", "note", "reason", "risk", "name"]
    .filter((k) => d[k] != null && d[k] !== "").map((k) => `${titleCase(k)}: ${String(d[k])}`);
  return pick.slice(0, 3).join(" · ");
}

export default function AuditPage() {
  const [type, setType] = useState("");
  const { data, loading } = useApi<AuditEvent[]>(`/audit?limit=500${type ? `&event_type=${type}` : ""}`);
  const types = ["IMPORT_ACCEPTED", "IMPORT_REJECTED", "RUN_CREATED", "RUN_COMPLETED", "VENDOR_ASSESSED", "VENDOR_FAILED", "REVIEW_APPROVE",
    "REVIEW_OVERRIDE", "REVIEW_REQUEST_REASSESSMENT", "METHODOLOGY_ACTIVATED", "EXPORT_EXCEL", "EXPORT_JSON", "MEMBER_INVITED", "MEMBER_JOINED",
    "MEMBER_ROLE_CHANGED", "MEMBER_REMOVED", "IMPORT_DELETED", "WORKSPACE_DATA_CLEARED"];
  return (
    <>
      <PageHeader title="Audit log" description="An append-only record of everything that happened in this workspace."
        actions={<Select aria-label="Event type" value={type} onChange={(e) => setType(e.target.value)} className="w-64">
          <option value="">All events</option>{types.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
        </Select>} />
      <Card>
        {loading && !data ? <div className="space-y-2 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : !data?.length ? <EmptyState icon={<History className="size-6" />} title="No events yet" />
            : (
              <ul className="divide-y divide-border">
                {data.map((e) => (
                  <li key={e.id} className="flex flex-col gap-1.5 px-5 py-3 sm:flex-row sm:items-center sm:gap-4">
                    <span className="w-44 shrink-0 text-[12px] text-ink-3 tabular">{fmtDate(e.created_at)}</span>
                    <Badge tone={TONE(e.event_type)} className="w-fit">{titleCase(e.event_type)}</Badge>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-ink-2">{summary(e)}</span>
                    <span className="shrink-0 text-[12px] font-medium text-ink">{e.actor}</span>
                  </li>
                ))}
              </ul>
            )}
      </Card>
    </>
  );
}
