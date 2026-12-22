import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/app/logo";
import { ThemeToggle } from "@/components/app/theme";
import { supabaseConfigured } from "@/lib/supabase/config";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_minmax(0,560px)]">
      <aside className="relative hidden overflow-hidden bg-rail p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -left-24 top-1/3 size-96 rounded-full bg-brand/25 blur-3xl" aria-hidden />
        <Link href="/" className="relative"><Logo light /></Link>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-white">
            Evidence-grounded AI risk for every vendor you depend on.
          </h2>
          <ul className="mt-8 space-y-3 text-[14px] text-rail-text">
            {["Verbatim excerpts, validated against their source", "Deterministic, explainable scoring",
              "Reviewer sign-off with a full audit trail"].map((t) => (
              <li key={t} className="flex items-center gap-2.5"><CheckCircle2 className="size-4 text-brand" />{t}</li>
            ))}
          </ul>
        </div>
        <p className="relative text-[12px] text-rail-text/70">MAVIRA · AI vendor intelligence and risk assessment</p>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center justify-between px-6 py-5">
          <Link href="/" className="lg:invisible"><Logo /></Link>
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-6 pb-16">
          <div className="w-full max-w-sm">
            {!supabaseConfigured && (
              <div className="mb-6 rounded-lg border border-sev-medium/30 bg-sev-medium-bg px-4 py-3 text-[13px] text-sev-medium">
                Sign-in is not set up yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or the anon key) to the environment.
              </div>
            )}
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
