"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Building2, Check, ChevronsUpDown, Database, FileSearch, FileUp, History, LayoutDashboard, LogOut, Menu, Play,
  Plus, Settings, SlidersHorizontal, X, Zap,
} from "lucide-react";
import { Alert, Button, Field, Input, Spinner } from "@/components/ui";
import { Logo } from "@/components/app/logo";
import { ThemeToggle } from "@/components/app/theme";
import { rememberWorkspace, useWorkspace, WorkspaceProvider } from "@/components/app/workspace";
import { api, type Health } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, ROLE_LABEL } from "@/lib/utils";

const NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/imports", label: "Imports", icon: FileUp },
  { href: "/app/runs", label: "Runs", icon: Play },
  { href: "/app/evidence", label: "Evidence", icon: FileSearch },
  { href: "/app/methodology", label: "Methodology", icon: SlidersHorizontal },
  { href: "/app/audit", label: "Audit log", icon: History },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

function isActive(path: string, href: string) {
  if (href === "/app") return path === "/app" || path.startsWith("/app/assessments");
  return path.startsWith(href);
}

async function signOut() {
  await supabaseBrowser().auth.signOut();
  window.location.assign("/login");
}

function WorkspaceSwitcher() {
  const { me, workspace, switchTo } = useWorkspace();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  if (!workspace) return null;
  return (
    <div ref={ref} className="relative px-3">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-lg border border-white/10 bg-rail-2 px-2.5 py-2 text-left hover:border-white/20">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-brand/20 text-[12px] font-semibold text-brand">
          {workspace.name.slice(0, 2).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-white">{workspace.name}</span>
          <span className="block text-[11px] text-rail-text/70">{ROLE_LABEL[workspace.role]}</span>
        </span>
        <ChevronsUpDown className="size-4 text-rail-text/60" />
      </button>
      {open && (
        <div className="animate-in absolute inset-x-3 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-border bg-surface shadow-pop">
          <p className="px-3 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-3">Workspaces</p>
          {me?.workspaces.map((w) => (
            <button key={w.id} onClick={() => switchTo(w.id)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-ink hover:bg-surface-2">
              <Building2 className="size-4 text-ink-3" />
              <span className="flex-1 truncate">{w.name}</span>
              {w.id === workspace.id && <Check className="size-4 text-brand" />}
            </button>
          ))}
          <Link href="/app/new-workspace" onClick={() => setOpen(false)}
            className="flex items-center gap-2 border-t border-border px-3 py-2.5 text-[13px] font-medium text-brand hover:bg-surface-2">
            <Plus className="size-4" /> New workspace
          </Link>
        </div>
      )}
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const { me } = useWorkspace();
  return (
    <div className="flex h-full flex-col bg-rail text-rail-text">
      <div className="px-5 pb-4 pt-5"><Link href="/app" onClick={onNavigate}><Logo light /></Link></div>
      <WorkspaceSwitcher />
      <nav aria-label="Main" className="mt-5 flex-1 space-y-0.5 px-3">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <Link key={href} href={href} onClick={onNavigate} aria-current={active ? "page" : undefined}
              className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors",
                active ? "bg-white/10 text-white" : "text-rail-text/80 hover:bg-white/5 hover:text-white")}>
              <Icon className={cn("size-4", active && "text-brand")} /> {label}
            </Link>
          );
        })}
      </nav>
      {me && (
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-[12px] font-semibold text-white">
              {(me.user.name || me.user.email).slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-white">{me.user.name}</span>
              <span className="block truncate text-[11px] text-rail-text/70">{me.user.email}</span>
            </span>
            <button onClick={signOut} aria-label="Sign out" title="Sign out"
              className="rounded-md p-1.5 text-rail-text/70 hover:bg-white/10 hover:text-white">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ModeBadge() {
  const { data } = useApi<Health>("/health");
  if (!data) return null;
  const live = data.osint_mode === "LIVE";
  return (
    <span title={data.data_egress.join(" ")}
      className={cn("hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium sm:inline-flex",
        live ? "bg-sev-low-bg text-sev-low" : "bg-sev-medium-bg text-sev-medium")}>
      {live ? <Zap className="size-3.5" /> : <Database className="size-3.5" />}
      {live ? `Live OSINT · ${data.search_provider}` : "Demo data · cached OSINT"}
    </span>
  );
}

export function Onboarding() {
  const { me, refresh } = useWorkspace();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const ws = await api.post<{ id: string }>("/workspaces", { name: name.trim() });
      rememberWorkspace(ws.id);
      await refresh();
      window.location.assign("/app/imports");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="grid min-h-screen place-items-center bg-bg px-6">
      <div className="bg-grid pointer-events-none fixed inset-0 opacity-60" aria-hidden />
      <div className="animate-in relative w-full max-w-md rounded-2xl border border-border bg-surface p-8 shadow-pop">
        <Logo />
        <h1 className="mt-6 text-xl font-semibold tracking-tight text-ink">
          {me?.workspaces.length ? "Create another workspace" : `Welcome${me?.user.name ? `, ${me.user.name.split(" ")[0]}` : ""}`}
        </h1>
        <p className="mt-1.5 text-[14px] text-ink-2">
          A workspace holds your vendor imports, runs, methodology and team. You can invite colleagues next.
        </p>
        <form onSubmit={create} className="mt-6 space-y-4">
          {error && <Alert>{error}</Alert>}
          <Field label="Workspace name" htmlFor="ws" hint="Usually your organisation or team, for example “Meridian Third-Party Risk”.">
            <Input id="ws" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>Create workspace</Button>
        </form>
        <div className="mt-6 flex items-center justify-between text-[13px] text-ink-3">
          <span>Got an invite? Open the link you were sent.</span>
          <button onClick={signOut} className="font-medium text-ink-2 hover:text-ink">Sign out</button>
        </div>
      </div>
    </div>
  );
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const { workspace, loading, error } = useWorkspace();
  const path = usePathname();
  const [mobile, setMobile] = useState(false);
  useEffect(() => setMobile(false), [path]);

  if (loading) return <div className="grid min-h-screen place-items-center"><Spinner className="size-6" /></div>;
  if (error) {
    return (
      <div className="grid min-h-screen place-items-center px-6">
        <Alert title="We couldn't load your account" className="max-w-md">{error}</Alert>
      </div>
    );
  }
  if (!workspace || path === "/app/new-workspace") return <Onboarding />;

  return (
    <div className="min-h-screen md:grid md:grid-cols-[248px_1fr]">
      <aside className="hidden bg-rail md:block"><div className="sticky top-0 h-screen"><Sidebar /></div></aside>
      {mobile && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobile(false)} />
          <div className="animate-in absolute inset-y-0 left-0 w-72"><Sidebar onNavigate={() => setMobile(false)} /></div>
          <button onClick={() => setMobile(false)} aria-label="Close menu" className="absolute right-4 top-4 rounded-lg bg-surface p-2 text-ink"><X className="size-5" /></button>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-bg/85 px-4 backdrop-blur md:px-8">
          <button onClick={() => setMobile(true)} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 md:hidden" aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <span className="truncate text-[13px] font-medium text-ink-2 md:hidden">{workspace.name}</span>
          <div className="ml-auto flex items-center gap-2">
            <ModeBadge />
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-7 md:px-8">{children}</main>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return <WorkspaceProvider><ShellInner>{children}</ShellInner></WorkspaceProvider>;
}
