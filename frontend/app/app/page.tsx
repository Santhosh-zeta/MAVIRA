"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, Bot, ClipboardCheck, Download, FileUp, Play, Search, Users } from "lucide-react";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, Button, Card, CardHeader, EmptyState, Input, PageHeader, Select, Skeleton, Stat, useToast } from "@/components/ui";
import { ReviewBadge, RiskBadge, StatusBadge, TierBadge, UsageBadge } from "@/components/app/indicators";
import { useWorkspace } from "@/components/app/workspace";
import { api, type Dashboard } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { can, timeAgo, titleCase } from "@/lib/utils";

const RISK_ORDER = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "NONE_IDENTIFIED"];
const RISK_COLOR: Record<string, string> = {
  CRITICAL: "var(--sev-critical)", HIGH: "var(--sev-high)", MEDIUM: "var(--sev-medium)", LOW: "var(--sev-low)",
  NONE_IDENTIFIED: "var(--sev-none)",
};
const USAGE_COLOR: Record<string, string> = { YES: "var(--accent)", INCONCLUSIVE: "var(--sev-medium)", NO: "var(--sev-low)" };
const USAGE_LABEL: Record<string, string> = { YES: "AI in use", INCONCLUSIVE: "Inconclusive", NO: "No AI" };

function ChartTip({ active, payload }: { active?: boolean; payload?: { name: string; value: number }[] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-[12px] shadow-pop">
      <span className="text-ink-2">{payload[0].name}: </span><span className="font-semibold text-ink">{payload[0].value}</span>
    </div>
  );
}

export default function DashboardPage() {
  const { workspace } = useWorkspace();
  const toast = useToast();
  const running = (d: Dashboard) => d.recent_runs.some((r) => r.status === "RUNNING" || r.status === "QUEUED");
  const { data, loading, error } = useApi<Dashboard>("/dashboard", { pollMs: 5000, stopWhen: (d) => !running(d) });
  const [q, setQ] = useState("");
  const [risk, setRisk] = useState("");
  const [usage, setUsage] = useState("");
  const [review, setReview] = useState("");

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data?.vendors ?? []).filter((v) => {
      const e = v.effective ?? {};
      if (term && !`${v.vendor_name} ${v.vendor_ref} ${v.category}`.toLowerCase().includes(term)) return false;
      if (risk && (e.risk_class ?? v.risk_class) !== risk) return false;
      if (usage && (e.ai_usage ?? v.ai_usage) !== usage) return false;
      if (review && v.review_status !== review) return false;
      return true;
    });
  }, [data, q, risk, usage, review]);

  const riskData = RISK_ORDER.map((k) => ({ name: k === "NONE_IDENTIFIED" ? "None" : k[0] + k.slice(1).toLowerCase(), key: k,
    value: data?.risk_distribution[k] ?? 0 }));
  const usageData = Object.entries(data?.ai_usage_distribution ?? {}).filter(([k]) => k && k !== "null")
    .map(([k, v]) => ({ name: USAGE_LABEL[k] ?? k, key: k, value: v }));

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
        <Skeleton className="h-80" />
      </div>
    );
  }
  if (error) return <Card className="p-6 text-sev-critical">{error}</Card>;
  if (!data?.import) {
    return (
      <>
        <PageHeader title={`Welcome to ${workspace?.name ?? "MAVIRA"}`} description="Upload your vendor inventory to run the first assessment." />
        <Card>
          <EmptyState icon={<FileUp className="size-6" />} title="No vendor workbook yet"
            action={can(workspace?.role, "ANALYST") && <Link href="/app/imports"><Button><FileUp className="size-4" /> Upload workbook</Button></Link>}>
            MAVIRA reads the vendor inventory spreadsheet you already keep. It checks the columns, then you start a run and
            watch each vendor being assessed.
          </EmptyState>
        </Card>
      </>
    );
  }

  const t = data.totals;
  const exportExcel = async () => {
    try { await api.download(`/exports/excel?import_id=${data.import!.id}`, "MAVIRA_export.xlsx"); }
    catch (e) { toast("error", (e as Error).message); }
  };

  return (
    <>
      <PageHeader
        eyebrow={<>Workbook <span className="font-semibold text-ink-2">{data.import.filename}</span> · uploaded {timeAgo(data.import.uploaded_at)}</>}
        title="Vendor portfolio"
        description="The latest assessment for every vendor in the current workbook, with reviewer changes applied."
        actions={<>
          <Button variant="outline" onClick={exportExcel} disabled={!t.assessed}><Download className="size-4" /> Export Excel</Button>
          {can(workspace?.role, "ANALYST") && <Link href="/app/imports"><Button><FileUp className="size-4" /> New import</Button></Link>}
        </>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Vendors assessed" value={`${t.assessed}/${t.vendors}`} icon={<Users className="size-4" />}
          hint={t.assessed < t.vendors ? `${t.vendors - t.assessed} not assessed yet` : "Every vendor has a result"} />
        <Stat label="AI confirmed" value={t.ai_confirmed} icon={<Bot className="size-4" />} hint={`${t.ai_inconclusive} inconclusive`} />
        <Stat label="High or critical risk" value={t.high_critical_risk} icon={<AlertTriangle className="size-4" />} tone="critical"
          hint="Need a closer look first" />
        <Stat label="Awaiting review" value={t.pending_review} icon={<ClipboardCheck className="size-4" />} tone="medium"
          hint="Approve or override each result" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader title="Risk distribution" description="Effective risk class per vendor" />
          <div className="h-64 px-3 py-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={riskData} barCategoryGap="28%">
                <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "var(--text-3)", fontSize: 12 }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} tick={{ fill: "var(--text-3)", fontSize: 12 }} />
                <Tooltip cursor={{ fill: "var(--surface-2)" }} content={<ChartTip />} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {riskData.map((d) => <Cell key={d.key} fill={RISK_COLOR[d.key]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardHeader title="AI usage" description="Verdicts across assessed vendors" />
          <div className="flex h-64 items-center gap-4 px-5">
            <div className="h-44 w-44 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={usageData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={3} stroke="none" isAnimationActive={false}>
                    {usageData.map((d) => <Cell key={d.key} fill={USAGE_COLOR[d.key] ?? "var(--sev-none)"} />)}
                  </Pie>
                  <Tooltip content={<ChartTip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="space-y-2.5 text-[13px]">
              {usageData.map((d) => (
                <li key={d.key} className="flex items-center gap-2.5">
                  <span className="size-2.5 rounded-full" style={{ background: USAGE_COLOR[d.key] }} />
                  <span className="text-ink-2">{d.name}</span>
                  <span className="font-semibold text-ink tabular">{d.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Vendors" description={`${rows.length} of ${data.vendors.length} shown`} />
        <div className="flex flex-col gap-3 border-b border-border px-5 py-3 lg:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <Input aria-label="Search vendors" placeholder="Search by name, id or category" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
          <div className="grid grid-cols-3 gap-2 lg:w-[480px]">
            <Select aria-label="Filter by risk" value={risk} onChange={(e) => setRisk(e.target.value)}>
              <option value="">All risk</option>
              {RISK_ORDER.map((r) => <option key={r} value={r}>{r === "NONE_IDENTIFIED" ? "None identified" : r[0] + r.slice(1).toLowerCase()}</option>)}
            </Select>
            <Select aria-label="Filter by AI usage" value={usage} onChange={(e) => setUsage(e.target.value)}>
              <option value="">All AI usage</option><option value="YES">AI in use</option><option value="INCONCLUSIVE">Inconclusive</option><option value="NO">No AI</option>
            </Select>
            <Select aria-label="Filter by review" value={review} onChange={(e) => setReview(e.target.value)}>
              <option value="">All reviews</option><option value="PENDING_REVIEW">Pending</option><option value="APPROVED">Approved</option>
              <option value="OVERRIDDEN">Overridden</option><option value="REASSESSMENT_REQUESTED">Reassessing</option>
            </Select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-[13px]">
            <thead className="text-[12px] text-ink-3">
              <tr className="border-b border-border">
                <th className="px-5 py-3 font-medium">Vendor</th><th className="px-3 py-3 font-medium">Criticality</th>
                <th className="px-3 py-3 font-medium">AI usage</th><th className="px-3 py-3 font-medium">Risk</th>
                <th className="px-3 py-3 font-medium">Evidence</th><th className="px-3 py-3 font-medium">Review</th><th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => {
                const e = v.effective ?? {};
                const done = v.status === "COMPLETED" || v.status === "PARTIAL";
                return (
                  <tr key={v.id} className="group border-b border-border last:border-0 hover:bg-surface-2/60">
                    <td className="px-5 py-3.5">
                      <Link href={`/app/assessments/${v.id}`} className="block">
                        <span className="font-medium text-ink group-hover:text-brand">{v.vendor_name}</span>
                        <span className="mt-0.5 block text-[12px] text-ink-3">{v.vendor_ref} · {v.category ?? "Uncategorised"}</span>
                      </Link>
                    </td>
                    {done ? <>
                      <td className="px-3"><TierBadge tier={e.criticality_tier ?? v.criticality_tier} /></td>
                      <td className="px-3"><UsageBadge usage={e.ai_usage ?? v.ai_usage} /></td>
                      <td className="px-3"><RiskBadge risk={e.risk_class ?? v.risk_class} /></td>
                      <td className="px-3 text-ink-2">{v.evidence_strength_level ? <Badge>{titleCase(v.evidence_strength_level)}</Badge> : "—"}</td>
                      <td className="px-3"><ReviewBadge status={v.review_status} /></td>
                    </> : <td className="px-3" colSpan={5}><StatusBadge status={v.status} /></td>}
                    <td className="px-5 text-right">
                      <Link href={`/app/assessments/${v.id}`} aria-label={`Open ${v.vendor_name}`} className="inline-flex rounded-md p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink">
                        <ArrowUpRight className="size-4" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={7} className="px-5 py-10 text-center text-ink-3">No vendors match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Recent runs" action={<Link href="/app/runs" className="text-[13px] font-medium text-brand hover:underline">View all</Link>} />
        <ul className="divide-y divide-border">
          {data.recent_runs.map((r) => (
            <li key={r.id}>
              <Link href={`/app/runs/${r.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-surface-2/60">
                <Play className="size-4 text-ink-3" />
                <span className="flex-1 text-[13px] text-ink">
                  {r.completed_vendors}/{r.total_vendors} vendors · started by {r.triggered_by}
                  {r.parent_run_id && <span className="ml-2 text-ink-3">(reassessment)</span>}
                </span>
                <span className="hidden text-[12px] text-ink-3 sm:block">{timeAgo(r.created_at)}</span>
                <StatusBadge status={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
