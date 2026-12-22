"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { ArrowLeft, Building2, ExternalLink, Gavel, Globe, ShieldAlert, Sparkles } from "lucide-react";
import {
  Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Select, Skeleton, Tabs, Textarea, useToast,
} from "@/components/ui";
import { ReviewBadge, RiskBadge, ScoreBar, TierBadge, UsageBadge } from "@/components/app/indicators";
import { CollectionBadge, EvidenceCard, SafeLink } from "@/components/app/evidence";
import { useWorkspace } from "@/components/app/workspace";
import { api, type AssessmentDetail } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { can, cn, fmtDate, pct, titleCase } from "@/lib/utils";

const WEAK = ["INDUSTRY_COMMENTARY"];
type Tab = "overview" | "evidence" | "risk" | "sources" | "review";

export default function AssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: a, error, loading, reload } = useApi<AssessmentDetail>(`/assessments/${id}`);
  const [tab, setTab] = useState<Tab>("overview");

  if (loading && !a) return <div className="space-y-4"><Skeleton className="h-8 w-80" /><Skeleton className="h-28" /><Skeleton className="h-96" /></div>;
  if (error || !a) return <Alert title="Assessment not available">{error ?? "Not found"}</Alert>;
  const eff = a.effective ?? {};
  const signals = a.evidence.filter((e) => e.validation_status === "VALID" && !WEAK.includes(e.nature));
  const website = a.vendor.website ? (a.vendor.website.startsWith("http") ? a.vendor.website : `https://${a.vendor.website}`) : null;

  return (
    <>
      <Link href="/app" className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-3 hover:text-ink"><ArrowLeft className="size-4" /> Vendor portfolio</Link>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><Building2 className="size-6" /></span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-ink">{a.vendor.name}</h1>
              <ReviewBadge status={a.review_status} />
            </div>
            <p className="mt-1 text-[14px] text-ink-2">
              {a.vendor.vendor_ref} · {a.vendor.category} · supports <span className="text-ink">{a.vendor.business_process}</span>
            </p>
            {website && (
              <SafeLink href={website} className="mt-1 inline-flex items-center gap-1 text-[13px] text-brand hover:underline">
                <Globe className="size-3.5" />{a.vendor.website}<ExternalLink className="size-3" />
              </SafeLink>
            )}
          </div>
        </div>
        {a.human_review_required && a.review_status === "PENDING_REVIEW" && (
          <Button variant="outline" onClick={() => setTab("review")}><Gavel className="size-4" /> Review this assessment</Button>
        )}
      </div>

      {/* decision chain */}
      <div className="grid overflow-hidden rounded-xl border border-border bg-surface shadow-card sm:grid-cols-2 lg:grid-cols-4">
        <Chain label="Criticality" detail={`Score ${a.criticality_score?.toFixed(2) ?? "—"}`}><TierBadge tier={eff.criticality_tier ?? a.criticality_tier} /></Chain>
        <Chain label="Assessment depth" detail={`${a.negative_evidence?.sources_checked ?? 0} sources · ${a.negative_evidence?.searches_performed ?? 0} searches`}>
          <span className="text-[15px] font-semibold text-ink">{a.depth_plan?.label ?? "—"}</span>
        </Chain>
        <Chain label="AI usage in the service" detail={`Confidence ${pct(a.ai_confidence)}`}><UsageBadge usage={eff.ai_usage ?? a.ai_usage} /></Chain>
        <Chain label="AI security risk" detail={`Score ${Math.round(a.risk_score ?? 0)}/100`} last><RiskBadge risk={eff.risk_class ?? a.risk_class} /></Chain>
      </div>

      {eff.override_reason && (
        <Alert tone="medium" className="mt-4" title={`Reviewer override by ${eff.override_by}`}>
          {eff.override_reason} The generated values are kept in the review history.
        </Alert>
      )}

      <Tabs className="mt-6" value={tab} onChange={setTab} tabs={[
        { value: "overview", label: "Overview" },
        { value: "evidence", label: "Evidence", count: signals.length },
        { value: "risk", label: "Risk" },
        { value: "sources", label: "Sources & scope", count: a.sources.length },
        { value: "review", label: "Review", count: a.reviews.length },
      ]} />

      <div className="mt-6">
        {tab === "overview" && <Overview a={a} />}
        {tab === "evidence" && <EvidenceTab a={a} />}
        {tab === "risk" && <RiskTab a={a} />}
        {tab === "sources" && <SourcesTab a={a} />}
        {tab === "review" && <ReviewTab a={a} onDone={reload} />}
      </div>

      <p className="mt-8 text-[12px] text-ink-3">
        Run {a.run.id.slice(0, 8)} · methodology {a.run.methodology_version} · analyzer {a.run.analyzer}
        {a.run.prompt_version ? ` · prompt ${a.run.prompt_version}` : ""} · completed {fmtDate(a.completed_at)}
      </p>
    </>
  );
}

function Chain({ label, detail, children, last }: { label: string; detail: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div className={cn("px-5 py-4", !last && "border-b border-border lg:border-b-0 lg:border-r")}>
      <p className="text-[12px] font-medium text-ink-3">{label}</p>
      <div className="mt-2">{children}</div>
      <p className="mt-2 text-[12px] text-ink-3">{detail}</p>
    </div>
  );
}

function Overview({ a }: { a: AssessmentDetail }) {
  const factors = Object.values(a.criticality_factors?.factors ?? {}).sort((x, y) => y.contribution - x.contribution);
  const eff = a.effective ?? {};
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Why this criticality" description="Five weighted factors, then escalation floors"
            action={a.criticality_factors?.escalations.length ? <Badge tone="high">Escalated</Badge> : undefined} />
          <ul className="space-y-4 px-5 py-4">
            {factors.map((f) => (
              <li key={f.key}>
                <div className="flex justify-between gap-3 text-[13px]">
                  <span className="font-medium text-ink">{f.label}</span>
                  <span className="text-ink-3 tabular">{f.score.toFixed(2)} × {f.weight.toFixed(2)} = <span className="font-semibold text-ink">{f.contribution.toFixed(3)}</span></span>
                </div>
                <ScoreBar value={f.score} tone="risk" className="mt-1.5" />
                <p className="mt-1.5 text-[12px] text-ink-2">{f.basis}</p>
              </li>
            ))}
            {a.criticality_factors?.escalations.map((e) => (
              <li key={e.rule} className="rounded-lg bg-sev-high-bg px-3 py-2 text-[12.5px] text-sev-high">
                Raised from {titleCase(e.from)} to {titleCase(e.to)}: {e.description}.
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="How AI is used" description={a.provider_status === "not_disclosed" ? "Model provider not publicly disclosed"
            : `Model provider ${titleCase(a.provider_status).toLowerCase()}`} />
          <div className="px-5 py-4">
            <p className="text-[14px] leading-relaxed text-ink">{eff.ai_usage_summary ?? a.ai_usage_summary}</p>
            <p className="mt-3 text-[12.5px] text-ink-2">{a.ai_usage_basis}</p>
            {a.ai_types.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">{a.ai_types.map((t) => <Badge key={t} tone="info"><Sparkles className="size-3" />{t}</Badge>)}</div>
            )}
            <h3 className="mb-2 mt-6 text-[13px] font-semibold text-ink">Named AI providers</h3>
            {a.providers.length === 0 ? (
              <p className="text-[13px] text-ink-2">None named publicly. That does not establish that no provider is used.</p>
            ) : (
              <ul className="space-y-4">
                {a.providers.map((p) => (
                  <li key={p.provider_name} className="text-[13px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{p.provider_name}</span>
                      <Badge>{p.service_linkage === "SERVICE_LINKED" ? "Linked to your service" : "Enterprise level only"}</Badge>
                      <span className="text-ink-3">confidence {pct(p.confidence)}</span>
                    </div>
                    <blockquote className="source-fact mt-2 text-[13.5px]"><mark className="hl">{p.evidence_excerpt}</mark></blockquote>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
      <Card>
        <CardHeader title="Recommended actions" description="Generated from rules; each cites the facts it relies on" />
        {a.recommendations.length === 0 ? <p className="px-5 py-6 text-[13px] text-ink-3">No actions generated.</p> : (
          <ul className="divide-y divide-border">
            {a.recommendations.map((r) => (
              <li key={r.rule_id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:gap-4">
                <Badge tone={r.priority === "P1" ? "critical" : r.priority === "P2" ? "high" : r.priority === "P3" ? "medium" : "neutral"} className="w-fit">{r.priority}</Badge>
                <p className="flex-1 text-[13.5px] text-ink">{r.action}</p>
                <div className="flex shrink-0 gap-3 text-[12px] text-ink-3">
                  <span>{titleCase(r.category)}</span><span className="font-medium text-ink-2">Due in {r.due_in_days} days</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="p-5">
        <h3 className="text-[13px] font-semibold text-ink">Assessment depth applied</h3>
        <p className="mt-2 max-w-[85ch] text-[13px] leading-relaxed text-ink-2">{a.depth_plan?.description}</p>
      </Card>
    </div>
  );
}

function EvidenceTab({ a }: { a: AssessmentDetail }) {
  const [show, setShow] = useState<"signals" | "all" | "rejected">("signals");
  const list = a.evidence.filter((e) => show === "rejected" ? e.validation_status !== "VALID"
    : e.validation_status === "VALID" && (show === "all" || !WEAK.includes(e.nature)));
  const rejected = a.evidence.filter((e) => e.validation_status !== "VALID").length;
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Select aria-label="Which evidence" value={show} onChange={(e) => setShow(e.target.value as typeof show)} className="sm:w-80">
          <option value="signals">AI signals about the vendor</option>
          <option value="all">All validated excerpts, including commentary</option>
          <option value="rejected">Rejected proposals ({rejected})</option>
        </Select>
        <p className="text-[12.5px] text-ink-3">Every excerpt below was matched character for character in the stored source text.</p>
      </div>
      {list.length === 0 ? (
        <Card><EmptyState icon={<ShieldAlert className="size-6" />} title={show === "rejected" ? "No rejected proposals" : "No excerpts in this view"}>
          {show !== "rejected" && a.negative_evidence?.statement ? `${a.negative_evidence.statement}. See Sources & scope for what was checked.` : undefined}
        </EmptyState></Card>
      ) : list.map((e) => <EvidenceCard key={e.id} e={e} />)}
    </div>
  );
}

function RiskTab({ a }: { a: AssessmentDetail }) {
  const presence = a.risk_inputs?.result.ai_presence ?? 0;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Risk rationale" action={<Badge tone="info">AI presence index {presence.toFixed(2)}</Badge>} />
        <p className="max-w-[90ch] px-5 py-4 text-[14px] leading-relaxed text-ink">{a.effective.risk_rationale ?? a.risk_rationale}</p>
        {!!a.risk_inputs?.result.floors?.length && (
          <ul className="space-y-1 px-5 pb-4">{a.risk_inputs.result.floors.map((f) => (
            <li key={f.rule} className="text-[12.5px] text-sev-high">Floor applied: {f.description} ({titleCase(f.from)} → {titleCase(f.to)})</li>
          ))}</ul>
        )}
      </Card>
      <Card>
        <CardHeader title="Risk categories" description="Category score = base × AI presence; points = score × weight × 100" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="text-[12px] text-ink-3"><tr className="border-b border-border">
              <th className="px-5 py-3 font-medium">Category</th><th className="px-3 py-3 font-medium">Score</th>
              <th className="px-3 py-3 font-medium">Weight</th><th className="px-3 py-3 font-medium">Points</th><th className="px-5 py-3 font-medium">Basis</th>
            </tr></thead>
            <tbody>
              {a.risk_factors.map((r) => (
                <tr key={r.category} className="border-b border-border align-top last:border-0">
                  <td className="px-5 py-3.5 font-medium text-ink">{titleCase(r.category)}</td>
                  <td className="px-3 py-3.5"><div className="flex items-center gap-2"><ScoreBar value={r.score} tone="risk" className="w-24" /><span className="tabular text-ink-2">{r.score.toFixed(2)}</span></div></td>
                  <td className="px-3 py-3.5 text-ink-2 tabular">{r.weight}</td>
                  <td className="px-3 py-3.5 font-semibold text-ink tabular">{r.contribution.toFixed(1)}</td>
                  <td className="px-5 py-3.5 text-[12.5px] text-ink-2">
                    {r.status.startsWith("UNKNOWN") && <Badge tone="medium" className="mr-1.5">Not publicly disclosed</Badge>}{r.rationale}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function SourcesTab({ a }: { a: AssessmentDetail }) {
  const ne = a.negative_evidence;
  return (
    <div className="space-y-6">
      {ne?.statement && (
        <Alert tone="neutral" title={ne.statement}>
          {ne.sources_checked} sources checked across {ne.searches_performed} searches. This is a statement about public evidence, not a finding that the vendor does not use AI.
        </Alert>
      )}
      <Card>
        <CardHeader title="Sources checked" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[13px]">
            <thead className="text-[12px] text-ink-3"><tr className="border-b border-border">
              <th className="px-5 py-3 font-medium">Source</th><th className="px-3 py-3 font-medium">Type</th><th className="px-3 py-3 font-medium">Reliability</th>
              <th className="px-3 py-3 font-medium">Collection</th><th className="px-3 py-3 font-medium">Retrieved</th><th className="px-5 py-3 font-medium">AI passages</th>
            </tr></thead>
            <tbody>
              {a.sources.map((s) => (
                <tr key={s.id} className="border-b border-border last:border-0">
                  <td className="max-w-xs px-5 py-3">
                    <SafeLink href={s.url} className="font-medium text-brand hover:underline">{s.title || s.domain}</SafeLink>
                    <div className="truncate text-[12px] text-ink-3">{s.url}</div>
                  </td>
                  <td className="px-3 text-ink-2">{titleCase(s.source_type)}</td>
                  <td className="px-3 text-ink-2">{titleCase(s.reliability_level)}</td>
                  <td className="px-3"><CollectionBadge method={s.collection_method} /></td>
                  <td className="whitespace-nowrap px-3 text-ink-2">{fmtDate(s.retrieved_at, false)}</td>
                  <td className="px-5 tabular text-ink">{s.ai_relevant_chunks ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card>
        <CardHeader title="Search strategy executed" description={a.depth_plan?.tier ? `${titleCase(a.depth_plan.tier)} tier scope` : undefined} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="text-[12px] text-ink-3"><tr className="border-b border-border">
              <th className="px-5 py-3 font-medium">Category</th><th className="px-3 py-3 font-medium">Query</th>
              <th className="px-3 py-3 font-medium">Provider</th><th className="px-3 py-3 font-medium">Results</th><th className="px-5 py-3 font-medium">Status</th>
            </tr></thead>
            <tbody>
              {a.searches.map((s, i) => (
                <tr key={i} className="border-b border-border last:border-0">
                  <td className="px-5 py-3 text-ink-2">{titleCase(s.category)}</td>
                  <td className="px-3 font-mono text-[12px] text-ink">{s.query}</td>
                  <td className="px-3 text-ink-2">{s.provider}</td>
                  <td className="px-3 tabular">{s.result_count}</td>
                  <td className="px-5">{s.status === "OK" ? <Badge tone="low">OK</Badge> : <span className="text-[12px] text-sev-critical">{s.error}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function ReviewTab({ a, onDone }: { a: AssessmentDetail; onDone: () => void }) {
  const { workspace, me } = useWorkspace();
  const router = useRouter();
  const toast = useToast();
  const isReviewer = can(workspace?.role, "REVIEWER");
  const isAnalyst = can(workspace?.role, "ANALYST");
  const [decision, setDecision] = useState<"APPROVE" | "OVERRIDE" | "REQUEST_REASSESSMENT">(isReviewer ? "APPROVE" : "REQUEST_REASSESSMENT");
  const [reason, setReason] = useState("");
  const [ov, setOv] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const reviewable = a.status === "COMPLETED" || a.status === "PARTIAL";
  const options = ([["APPROVE", "Approve"], ["OVERRIDE", "Override"], ["REQUEST_REASSESSMENT", "Request reassessment"]] as const)
    .filter(([k]) => k === "REQUEST_REASSESSMENT" || isReviewer);

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const overrides = Object.fromEntries(Object.entries(ov).filter(([, v]) => v));
      const r = await api.post<{ review_status: string; reassessment_run_id: string | null }>(`/assessments/${a.id}/reviews`,
        { decision, reason: reason || null, overrides: decision === "OVERRIDE" ? overrides : null });
      if (r.reassessment_run_id) { router.push(`/app/runs/${r.reassessment_run_id}`); return; }
      toast("success", decision === "APPROVE" ? "Assessment approved" : "Override recorded. The generated result is kept in history.");
      setReason("");
      setOv({});
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <Card>
        <CardHeader title="Record a decision" description={`Signed as ${me?.user.name ?? "you"}`}
          action={a.human_review_required ? <Badge tone="high">Sign-off required</Badge> : undefined} />
        <div className="space-y-4 px-5 py-4">
          {!reviewable ? <p className="text-[13px] text-ink-2">Review opens when the assessment completes.</p>
            : !isAnalyst ? <Alert tone="neutral">Viewers can read reviews but not record them.</Alert> : (
              <>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Decision">
                  {options.map(([k, l]) => (
                    <button key={k} type="button" role="radio" aria-checked={decision === k} onClick={() => setDecision(k)}
                      className={cn("rounded-lg border px-3.5 py-2 text-[13px] font-medium transition-colors",
                        decision === k ? "border-brand bg-brand-soft text-brand-strong" : "border-border-strong text-ink-2 hover:bg-surface-2")}>{l}</button>
                  ))}
                </div>
                {!isReviewer && <p className="text-[12px] text-ink-3">Approving and overriding need the Reviewer role.</p>}
                {decision === "OVERRIDE" && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Criticality"><Select value={ov.criticality_tier ?? ""} onChange={(e) => setOv({ ...ov, criticality_tier: e.target.value })}>
                      <option value="">Keep {titleCase(a.criticality_tier)}</option>{["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
                    </Select></Field>
                    <Field label="AI usage"><Select value={ov.ai_usage ?? ""} onChange={(e) => setOv({ ...ov, ai_usage: e.target.value })}>
                      <option value="">Keep {titleCase(a.ai_usage)}</option>{["YES", "NO", "INCONCLUSIVE"].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
                    </Select></Field>
                    <Field label="AI security risk"><Select value={ov.risk_class ?? ""} onChange={(e) => setOv({ ...ov, risk_class: e.target.value })}>
                      <option value="">Keep {titleCase(a.risk_class)}</option>{["CRITICAL", "HIGH", "MEDIUM", "LOW", "NONE_IDENTIFIED"].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
                    </Select></Field>
                  </div>
                )}
                <Field label={decision === "APPROVE" ? "Comment (optional)" : "Reason"}
                  hint={decision === "OVERRIDE" ? "Required, at least 10 characters. Recorded in the audit trail and the exported workbook." : decision === "REQUEST_REASSESSMENT" ? "Required. A new run starts for this vendor." : undefined}>
                  <Textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={4000} />
                </Field>
                {err && <Alert>{err}</Alert>}
                <Button onClick={submit} loading={busy}>
                  {decision === "APPROVE" ? "Approve assessment" : decision === "OVERRIDE" ? "Record override" : "Request reassessment"}
                </Button>
              </>
            )}
        </div>
      </Card>
      <Card>
        <CardHeader title="Review history" />
        <div className="px-5 py-4">
          {a.reviews.length === 0 ? <p className="text-[13px] text-ink-2">No decisions yet. Status: {titleCase(a.review_status)}.</p> : (
            <ol className="space-y-5">
              {[...a.reviews].reverse().map((r) => (
                <li key={r.id} className="relative border-l-2 border-border pl-4 text-[13px]">
                  <span className="absolute -left-[5px] top-1.5 size-2 rounded-full bg-brand" />
                  <p className="font-semibold text-ink">{titleCase(r.decision)} by {r.analyst}</p>
                  <p className="text-[12px] text-ink-3">{fmtDate(r.created_at)}</p>
                  {r.reason && <p className="mt-1.5 text-ink-2">{r.reason}</p>}
                  {r.overrides && <p className="mt-1.5 text-[12.5px] text-ink-2">Changed {Object.entries(r.overrides).map(([k, v]) => `${titleCase(k)} to ${titleCase(v)}`).join("; ")}.</p>}
                  {r.reassessment_run_id && <Link className="mt-1.5 inline-block font-medium text-brand hover:underline" href={`/app/runs/${r.reassessment_run_id}`}>Open reassessment run</Link>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </Card>
    </div>
  );
}
