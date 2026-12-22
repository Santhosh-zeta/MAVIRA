import { Badge, type Tone } from "@/components/ui";
import { cn, titleCase } from "@/lib/utils";

const SEV: Record<string, Tone> = {
  CRITICAL: "critical", HIGH: "high", MEDIUM: "medium", LOW: "low", NONE_IDENTIFIED: "neutral",
};

export function TierBadge({ tier }: { tier: string | null | undefined }) {
  if (!tier) return <span className="text-ink-3">—</span>;
  return <Badge tone={SEV[tier] ?? "neutral"} dot>{titleCase(tier)}</Badge>;
}

export function RiskBadge({ risk }: { risk: string | null | undefined }) {
  if (!risk) return <span className="text-ink-3">—</span>;
  return <Badge tone={SEV[risk] ?? "neutral"} dot>{risk === "NONE_IDENTIFIED" ? "None identified" : titleCase(risk)}</Badge>;
}

export function UsageBadge({ usage }: { usage: string | null | undefined }) {
  if (!usage) return <span className="text-ink-3">—</span>;
  const tone: Tone = usage === "YES" ? "info" : usage === "NO" ? "low" : "medium";
  return <Badge tone={tone}>{usage === "YES" ? "AI in use" : usage === "NO" ? "No AI" : "Inconclusive"}</Badge>;
}

const REVIEW: Record<string, [Tone, string]> = {
  PENDING_REVIEW: ["medium", "Pending review"], APPROVED: ["low", "Approved"], OVERRIDDEN: ["info", "Overridden"],
  REASSESSMENT_REQUESTED: ["neutral", "Reassessing"],
};
export function ReviewBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <span className="text-ink-3">—</span>;
  const [tone, label] = REVIEW[status] ?? ["neutral", titleCase(status)];
  return <Badge tone={tone}>{label}</Badge>;
}

const RUN: Record<string, Tone> = { COMPLETED: "low", PARTIAL: "medium", FAILED: "critical", RUNNING: "brand", QUEUED: "neutral", CLAIMED: "brand" };
export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={RUN[status] ?? "neutral"} dot>{titleCase(status === "CLAIMED" ? "RUNNING" : status)}</Badge>;
}

export function ScoreBar({ value, className, tone = "brand" }: { value: number | null | undefined; className?: string; tone?: string }) {
  const v = Math.max(0, Math.min(1, value ?? 0));
  const color = tone === "risk"
    ? v >= 0.75 ? "bg-sev-critical" : v >= 0.55 ? "bg-sev-high" : v >= 0.35 ? "bg-sev-medium" : "bg-sev-low"
    : "bg-brand";
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-2", className)} aria-hidden>
      <div className={cn("h-full rounded-full transition-[width] duration-500", color)} style={{ width: `${v * 100}%` }} />
    </div>
  );
}
