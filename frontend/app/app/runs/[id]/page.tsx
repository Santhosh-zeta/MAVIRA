"use client";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Check, CircleDashed, Loader2 } from "lucide-react";
import { Alert, Card, CardHeader, PageHeader, Skeleton } from "@/components/ui";
import { RiskBadge, StatusBadge, TierBadge, UsageBadge } from "@/components/app/indicators";
import { api, type RunDetail } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { cn, fmtDate } from "@/lib/utils";

const TERMINAL = new Set(["COMPLETED", "PARTIAL", "FAILED"]);

export default function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, setData } = useApi<RunDetail>(`/runs/${id}`, { pollMs: 1500, stopWhen: (d) => TERMINAL.has(d.status) });
  const driving = useRef(false);
  const [stepError, setStepError] = useState<string | null>(null);

  // On serverless deployments nothing runs in the background: while this page is
  // open it asks the API to assess the next vendor, one step at a time.
  useEffect(() => {
    if (!data || data.driver !== "serverless" || TERMINAL.has(data.status) || driving.current) return;
    driving.current = true;
    let alive = true;
    (async () => {
      let failures = 0;
      while (alive) {
        try {
          const d = await api.post<RunDetail>(`/runs/${id}/advance`);
          setData(d);
          setStepError(null);
          failures = 0;
          if (TERMINAL.has(d.status)) break;
        } catch (e) {
          failures += 1;
          setStepError((e as Error).message);
          if (failures >= 5) break;
          await new Promise((r) => setTimeout(r, 2000 * failures));
        }
      }
      driving.current = false;
    })();
    return () => { alive = false; };
  }, [data, id, setData]);

  if (error) return <Alert title="Run not available">{error}</Alert>;
  if (!data) return <div className="space-y-4"><Skeleton className="h-8 w-72" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;

  const pct = Math.round(data.progress * 100);
  const done = TERMINAL.has(data.status);
  return (
    <>
      <Link href="/app/runs" className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-3 hover:text-ink"><ArrowLeft className="size-4" /> All runs</Link>
      <PageHeader title={done ? "Assessment run finished" : "Assessment in progress"}
        description={`Started ${fmtDate(data.created_at)} by ${data.triggered_by} · methodology ${data.methodology_version} · ${data.osint_mode === "LIVE" ? `live OSINT via ${data.search_provider}` : "cached OSINT snapshot"}`}
        actions={<StatusBadge status={data.status} />} />

      <Card className="p-5">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[13px] text-ink-3">Progress</p>
            <p className="mt-1 text-3xl font-semibold text-ink tabular">{pct}%</p>
          </div>
          <p className="text-[13px] text-ink-2 tabular">{data.completed_vendors} of {data.total_vendors} vendors done{data.failed_vendors ? ` · ${data.failed_vendors} failed` : ""}</p>
        </div>
        <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-2">
          <div className={cn("h-full rounded-full transition-[width] duration-700", data.status === "FAILED" ? "bg-sev-critical" : "bg-brand")} style={{ width: `${pct}%` }} />
        </div>
        {!done && data.driver === "serverless" && (
          <p className="mt-3 text-[12px] text-ink-3">Keep this page open to finish faster. If you close it, the scheduled job picks the run up again.</p>
        )}
        {stepError && <Alert tone="medium" className="mt-3">{stepError}</Alert>}
        {data.errors.length > 0 && (
          <div className="mt-3 space-y-1">{data.errors.map((e, i) => <p key={i} className="text-[12px] text-sev-critical">{e.vendor ? `${e.vendor}: ` : ""}{e.error}</p>)}</div>
        )}
      </Card>

      <Card className="mt-6">
        <CardHeader title="Vendors" description="Each vendor moves through twelve pipeline stages" />
        <ul className="divide-y divide-border">
          {data.assessments.map((a) => {
            const finished = a.status === "COMPLETED" || a.status === "PARTIAL";
            const doneStages = a.stages.filter((s) => s.done).length;
            const current = a.stages.find((s) => !s.done);
            return (
              <li key={a.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="w-14 text-[12px] text-ink-3 tabular">{a.vendor_ref}</span>
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">{a.vendor_name}</span>
                  {finished ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <TierBadge tier={a.criticality_tier} /><UsageBadge usage={a.ai_usage} /><RiskBadge risk={a.risk_class} />
                      <Link href={`/app/assessments/${a.id}`} className="inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
                        Open <ArrowUpRight className="size-3.5" />
                      </Link>
                    </div>
                  ) : <StatusBadge status={a.status} />}
                </div>
                <div className="mt-3 flex gap-1" aria-label={`${doneStages} of ${a.stages.length} stages done`}>
                  {a.stages.map((s) => (
                    <span key={s.key} title={s.label}
                      className={cn("h-1.5 flex-1 rounded-full", s.done ? "bg-brand" : s === current && !finished && a.status !== "QUEUED" ? "animate-pulse bg-brand/40" : "bg-surface-2")} />
                  ))}
                </div>
                {!finished && a.status !== "FAILED" && (
                  <p className="mt-2 flex items-center gap-1.5 text-[12px] text-ink-3">
                    {a.status === "QUEUED" ? <CircleDashed className="size-3.5" /> : <Loader2 className="size-3.5 animate-spin" />}
                    {a.status === "QUEUED" ? "Waiting to start" : current?.label ?? "Finishing"}
                  </p>
                )}
                {finished && <p className="mt-2 flex items-center gap-1.5 text-[12px] text-sev-low"><Check className="size-3.5" /> All stages complete</p>}
                {a.errors.length > 0 && <p className="mt-1 text-[12px] text-sev-medium">{a.errors.length} note{a.errors.length > 1 ? "s" : ""}: {a.errors[a.errors.length - 1].error}</p>}
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
