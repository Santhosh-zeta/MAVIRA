"use client";
import { useEffect, useState } from "react";
import { ExternalLink, FileText } from "lucide-react";
import { Badge, Modal, Spinner } from "@/components/ui";
import { ScoreBar } from "@/components/app/indicators";
import { api, type EvidenceItem, type SourceRef } from "@/lib/api";
import { cn, fmtDate, pct, titleCase } from "@/lib/utils";

const NATURE_TONE: Record<string, "info" | "brand" | "medium" | "neutral"> = {
  SERVICE_INTEGRATED: "info", PRODUCT_FEATURE: "info", PARTNER_DEPENDENCY: "brand", INTERNAL_OPERATIONAL_USE: "brand",
  HIRING_SIGNAL: "medium", MARKETING_ONLY: "neutral", INDUSTRY_COMMENTARY: "neutral",
};

export function NatureBadge({ nature }: { nature: string }) {
  return <Badge tone={NATURE_TONE[nature] ?? "neutral"}>{titleCase(nature)}</Badge>;
}

export function CollectionBadge({ method }: { method: string }) {
  const label = method === "LIVE" ? "Live fetch" : method === "CACHED" ? "Cached snapshot" : "Fictional fixture";
  return <Badge tone={method === "LIVE" ? "low" : method === "CACHED" ? "neutral" : "medium"}>{label}</Badge>;
}

export function SafeLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  // Only http(s) links leave the app; anything else is shown as text.
  const ok = /^https?:\/\//i.test(href);
  if (!ok) return <span className={className}>{children}</span>;
  return <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={className}>{children}</a>;
}

function SourceViewer({ sourceId, start, end }: { sourceId: string; start: number | null; end: number | null }) {
  const [src, setSrc] = useState<SourceRef | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.get<SourceRef>(`/sources/${sourceId}`).then(setSrc).catch((e) => setErr(e.message)); }, [sourceId]);
  useEffect(() => { if (src) document.getElementById("hl")?.scrollIntoView({ block: "center" }); }, [src]);
  if (err) return <p className="text-sev-critical">{err}</p>;
  if (!src) return <div className="flex justify-center py-10"><Spinner className="size-6" /></div>;
  const text = src.content ?? "";
  const span = start != null && end != null && end > start;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-2">
        <SafeLink href={src.url} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
          {src.title || src.url}<ExternalLink className="size-3" />
        </SafeLink>
        <CollectionBadge method={src.collection_method} />
        <span>Reliability {titleCase(src.reliability_level)}</span>
        <span>Retrieved {fmtDate(src.retrieved_at)}</span>
      </div>
      <div className="source-fact max-h-[52vh] overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-bg p-4">
        {span ? <>{text.slice(0, start!)}<mark id="hl">{text.slice(start!, end!)}</mark>{text.slice(end!)}</> : text}
      </div>
      <p className="text-[12px] text-ink-3">Stored text used for validation · content hash {src.content_hash?.slice(0, 16)}…{src.cache_origin ? ` · ${src.cache_origin}` : ""}</p>
    </div>
  );
}

export function EvidenceCard({ e, showVendor }: { e: EvidenceItem; showVendor?: boolean }) {
  const [open, setOpen] = useState(false);
  const rejected = e.validation_status !== "VALID";
  return (
    <article className="grid overflow-hidden rounded-xl border border-border bg-surface shadow-card lg:grid-cols-[3fr_2fr]">
      <div className="p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
          {showVendor && <span className="font-medium text-ink">{e.vendor_name}</span>}
          <CollectionBadge method={e.source.collection_method} />
          {rejected && <Badge tone="critical">Rejected · {e.rejection_reason}</Badge>}
        </div>
        <blockquote className={cn("source-fact border-l-2 border-brand/50 pl-4", rejected && "text-ink-3 line-through")}>
          <mark className="hl">{e.exact_excerpt}</mark>
        </blockquote>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-3">
          <span className="break-all font-medium text-ink-2">{e.source.domain}</span>
          <span>{titleCase(e.source.source_type)}</span>
          <span>Retrieved {fmtDate(e.source.retrieved_at, false)}</span>
          <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
            <FileText className="size-3.5" /> View in source
          </button>
        </div>
      </div>
      <div className="border-t border-border bg-surface-2/50 p-5 lg:border-l lg:border-t-0">
        <div className="flex flex-wrap items-center gap-2"><NatureBadge nature={e.nature} /></div>
        <p className="mt-3 text-[13.5px] font-semibold text-ink">{e.claim}</p>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-2">{e.interpretation}</p>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[12px]">
          <div className="col-span-2">
            <dt className="flex justify-between text-ink-3"><span>Evidence strength</span>
              <span className="font-semibold text-ink tabular">{e.strength_score != null ? Math.round(e.strength_score) : "—"}/100 · {titleCase(e.strength_level)}</span></dt>
            <dd className="mt-1.5"><ScoreBar value={(e.strength_score ?? 0) / 100} /></dd>
          </div>
          <div><dt className="text-ink-3">Confidence</dt><dd className="font-medium text-ink">{pct(e.confidence)}</dd></div>
          <div><dt className="text-ink-3">Service relevance</dt><dd className="font-medium text-ink">{pct(e.service_relevance)}</dd></div>
          <div className="col-span-2"><dt className="text-ink-3">AI types</dt><dd className="font-medium text-ink">{e.ai_types.join(", ") || "—"}</dd></div>
        </dl>
        {e.strength_breakdown && (
          <details className="mt-4 text-[12px]">
            <summary className="cursor-pointer font-medium text-ink-2 hover:text-ink">How strength was scored</summary>
            <table className="mt-2 w-full">
              <tbody>
                {Object.entries(e.strength_breakdown).map(([k, b]) => (
                  <tr key={k} className="border-b border-border last:border-0">
                    <td className="py-1.5 text-ink-2">{titleCase(k)}</td>
                    <td className="py-1.5 text-right text-ink-3 tabular">{b.value.toFixed(2)} × {b.weight}</td>
                    <td className="py-1.5 text-right font-semibold text-ink tabular">{b.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-ink-3">Proposed by {e.proposed_by}; matched word for word in the stored source.</p>
          </details>
        )}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Source document" description="The highlighted passage is the excerpt" wide>
        {open && <SourceViewer sourceId={e.source.id} start={e.excerpt_start} end={e.excerpt_end} />}
      </Modal>
    </article>
  );
}
