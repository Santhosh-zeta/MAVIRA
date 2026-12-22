import Link from "next/link";
import {
  ArrowRight, BadgeCheck, FileSpreadsheet, Fingerprint, Gauge, History, Layers, Lock, Quote, Scale, SearchCheck,
  ShieldCheck, Sparkles, Users,
} from "lucide-react";
import { Logo } from "@/components/app/logo";
import { ThemeToggle } from "@/components/app/theme";

const FEATURES = [
  { icon: Gauge, title: "Criticality that explains itself",
    body: "Five weighted factors and escalation floors decide how deep each vendor is investigated. Every score shows its working." },
  { icon: SearchCheck, title: "Evidence, not opinions",
    body: "Each finding quotes the exact words from a public source. Quotes that are not in the source are rejected automatically." },
  { icon: Scale, title: "Deterministic risk engine",
    body: "Nine risk categories, unknowns labelled as unknowns, and the same input always gives the same answer." },
  { icon: BadgeCheck, title: "Human review built in",
    body: "Reviewers approve, override with a reason, or send a vendor back for reassessment. Originals are never overwritten." },
  { icon: FileSpreadsheet, title: "Works with your workbook",
    body: "Upload the vendor inventory you already keep. Export it back with findings, evidence log and methodology sheet." },
  { icon: History, title: "Audit trail by default",
    body: "Imports, runs, reviews, methodology changes and exports are all recorded, per workspace, for your regulators." },
];

const PILL: Record<string, string> = {
  critical: "bg-sev-critical-bg text-sev-critical", high: "bg-sev-high-bg text-sev-high",
  medium: "bg-sev-medium-bg text-sev-medium", low: "bg-sev-low-bg text-sev-low", none: "bg-sev-none-bg text-sev-none",
};

const STAGES = ["Profile", "Criticality", "Depth tier", "Search plan", "OSINT collection", "Evidence check", "AI verdict", "Risk & actions"];

export default function Landing() {
  return (
    <div className="min-h-screen bg-bg">
      {/* nav */}
      <header className="sticky top-0 z-30 border-b border-border/70 bg-bg/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Link href="/" aria-label="MAVIRA home"><Logo /></Link>
          <nav className="hidden items-center gap-7 text-[14px] text-ink-2 md:flex">
            <a href="#features" className="hover:text-ink">Features</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#security" className="hover:text-ink">Security</a>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link href="/login" className="hidden rounded-lg px-3 py-2 text-[14px] font-medium text-ink-2 hover:text-ink sm:block">Sign in</Link>
            <Link href="/signup" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-4 text-[14px] font-medium text-brand-ink shadow-card hover:bg-brand-strong">
              Get started <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="relative overflow-hidden">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-5 pb-16 pt-16 md:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-[12px] font-medium text-ink-2 shadow-card">
              <Sparkles className="size-3.5 text-brand" /> Third-party AI risk, answered with evidence
            </span>
            <h1 className="mt-6 text-4xl font-semibold leading-[1.08] tracking-tight text-ink md:text-6xl">
              Know which of your vendors use AI, <span className="text-brand">and what it means for you</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-[17px] leading-relaxed text-ink-2">
              MAVIRA reads your vendor inventory, collects public evidence, and gives every vendor an AI-usage verdict,
              a risk score and prioritised actions. Every claim links to the exact sentence it came from.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/signup" className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-6 text-[15px] font-medium text-brand-ink shadow-card hover:bg-brand-strong">
                Start a free workspace <ArrowRight className="size-4" />
              </Link>
              <Link href="/login" className="inline-flex h-11 items-center rounded-lg border border-border-strong bg-surface px-6 text-[15px] font-medium text-ink hover:bg-surface-2">
                Sign in
              </Link>
            </div>
          </div>

          {/* product preview */}
          <div className="animate-in mx-auto mt-14 max-w-5xl rounded-2xl border border-border bg-surface p-2 shadow-pop">
            <div className="rounded-xl border border-border bg-bg">
              <div className="flex items-center gap-1.5 border-b border-border px-4 py-2.5">
                <span className="size-2.5 rounded-full bg-sev-critical/60" /><span className="size-2.5 rounded-full bg-sev-medium/60" /><span className="size-2.5 rounded-full bg-sev-low/60" />
                <span className="ml-3 text-[12px] text-ink-3">mavira · Vendor portfolio</span>
              </div>
              <div className="grid gap-3 p-4 md:grid-cols-4">
                {[["Vendors assessed", "48"], ["AI confirmed", "17"], ["High or critical risk", "6"], ["Awaiting review", "9"]].map(([l, v]) => (
                  <div key={l} className="rounded-lg border border-border bg-surface p-4">
                    <p className="text-[12px] text-ink-3">{l}</p>
                    <p className="mt-2 text-2xl font-semibold text-ink tabular">{v}</p>
                  </div>
                ))}
              </div>
              <div className="mx-4 mb-4 overflow-hidden rounded-lg border border-border bg-surface">
                {[
                  ["Core banking platform", "Critical", "AI in use", "High", "critical", "high"],
                  ["Real-time payments", "High", "AI in use", "Medium", "high", "medium"],
                  ["Statement printing", "Medium", "Inconclusive", "Low", "medium", "low"],
                  ["Clearing network", "Critical", "Inconclusive", "None identified", "critical", "none"],
                ].map(([n, c, u, r, ct, rt]) => (
                  <div key={n} className="grid grid-cols-[1.6fr_1fr_1fr_1fr] items-center gap-3 border-b border-border px-4 py-3 text-[13px] last:border-0">
                    <span className="font-medium text-ink">{n}</span>
                    <span className={`w-fit rounded-full px-2 py-0.5 text-[12px] ${PILL[ct]}`}>{c}</span>
                    <span className="text-ink-2">{u}</span>
                    <span className={`w-fit rounded-full px-2 py-0.5 text-[12px] ${PILL[rt]}`}>{r}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* features */}
      <section id="features" className="border-t border-border bg-surface py-20">
        <div className="mx-auto max-w-6xl px-5">
          <div className="max-w-2xl">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-brand">Built for third-party risk teams</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-ink">Everything an AI vendor assessment needs, in one place</h2>
          </div>
          <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="bg-surface p-7">
                <span className="grid size-10 place-items-center rounded-lg bg-brand-soft text-brand"><Icon className="size-5" /></span>
                <h3 className="mt-5 text-[16px] font-semibold text-ink">{title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-ink-2">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* how */}
      <section id="how" className="py-20">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 md:grid-cols-2 md:items-center">
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-wider text-brand">How it works</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-ink">Eight stages from spreadsheet to signed-off finding</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-ink-2">
              Upload the inventory and start a run. MAVIRA scores criticality, picks how deep to look, searches public
              sources, validates every quote against the page it came from, and turns the result into risk and actions.
              You watch each vendor move through the stages live.
            </p>
            <ol className="mt-8 grid grid-cols-2 gap-3">
              {STAGES.map((s, i) => (
                <li key={s} className="flex items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2.5 text-[13px] text-ink">
                  <span className="grid size-6 place-items-center rounded-md bg-brand text-[12px] font-semibold text-brand-ink tabular">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-card">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink-3"><Quote className="size-4 text-brand" /> Evidence excerpt · Investor filing · Direct source</div>
            <p className="source-fact mt-4">
              “The factors that could cause actual results to differ materially include our ability to successfully
              <mark>deploy and embed artificial intelligence solutions into its platforms and operations</mark>…”
            </p>
            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
              {[["Strength", "78 / 100"], ["Nature", "Service integrated"], ["Validated", "Exact match"]].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-surface-2 px-3 py-2.5">
                  <p className="text-[11px] text-ink-3">{k}</p>
                  <p className="mt-0.5 text-[13px] font-semibold text-ink">{v}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* security */}
      <section id="security" className="border-y border-border bg-surface py-20">
        <div className="mx-auto max-w-6xl px-5">
          <div className="max-w-2xl">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-brand">Security</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-ink">Your vendor list stays yours</h2>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-4">
            {[
              [Lock, "Isolated workspaces", "Every record belongs to one workspace. Other teams cannot see it, even by guessing an id."],
              [Users, "Roles that mean something", "Viewers read, analysts run, reviewers sign off, admins set the methodology."],
              [Fingerprint, "Verified sign-in", "Supabase Auth sessions, checked on every request by the API."],
              [ShieldCheck, "Safe collection", "SSRF-guarded fetching that respects robots.txt. No LLM needed, so no data leaves by default."],
            ].map(([Icon, t, b]) => {
              const I = Icon as typeof Lock;
              return (
                <div key={t as string} className="rounded-xl border border-border p-5">
                  <I className="size-5 text-brand" />
                  <h3 className="mt-4 text-[15px] font-semibold text-ink">{t as string}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{b as string}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* cta */}
      <section className="py-20">
        <div className="mx-auto max-w-4xl px-5">
          <div className="relative overflow-hidden rounded-3xl bg-rail px-8 py-14 text-center">
            <div className="absolute -left-20 -top-20 size-72 rounded-full bg-brand/30 blur-3xl" aria-hidden />
            <div className="absolute -bottom-24 -right-16 size-72 rounded-full bg-accent/30 blur-3xl" aria-hidden />
            <Layers className="relative mx-auto size-8 text-brand" />
            <h2 className="relative mt-4 text-3xl font-semibold tracking-tight text-white">Run your first assessment in minutes</h2>
            <p className="relative mx-auto mt-3 max-w-xl text-[15px] text-rail-text">
              Create a workspace, upload your vendor workbook, and see evidence-grounded verdicts for every vendor.
            </p>
            <Link href="/signup" className="relative mt-8 inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-6 text-[15px] font-medium text-brand-ink hover:bg-brand-strong">
              Create your workspace <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 text-[13px] text-ink-3 sm:flex-row">
          <Logo />
          <p>© {new Date().getFullYear()} MAVIRA · AI vendor intelligence and risk assessment</p>
        </div>
      </footer>
    </div>
  );
}
