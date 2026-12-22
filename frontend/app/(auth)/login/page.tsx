"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Mail } from "lucide-react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { safeNext } from "@/lib/safe-next";

function LoginForm() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"password" | "link" | null>(null);
  const [error, setError] = useState<string | null>(params.get("error"));
  const [sent, setSent] = useState(false);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy("password");
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setError(error.message === "Invalid login credentials" ? "That email and password don't match." : error.message);
      setBusy(null);
      return;
    }
    window.location.assign(next);
  }

  async function magicLink() {
    if (!email.trim()) { setError("Enter your email first."); return; }
    setBusy("link");
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    setBusy(null);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <div className="animate-in">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Welcome back</h1>
      <p className="mt-1.5 text-[14px] text-ink-2">Sign in to your MAVIRA workspace.</p>
      {sent ? (
        <Alert tone="brand" className="mt-6" title="Check your email">
          We sent a sign-in link to {email}. It works once and expires soon.
        </Alert>
      ) : (
        <form onSubmit={signIn} className="mt-7 space-y-4">
          {error && <Alert>{error}</Alert>}
          <Field label="Work email" htmlFor="email">
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
          </Field>
          <Field label="Password" htmlFor="password">
            <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <div className="flex justify-end">
            <Link href="/forgot" className="text-[13px] font-medium text-brand hover:underline">Forgot password?</Link>
          </div>
          <Button type="submit" className="w-full" size="lg" loading={busy === "password"}>Sign in</Button>
          <div className="relative py-1 text-center text-[12px] text-ink-3">
            <span className="relative z-10 bg-bg px-2">or</span>
            <span className="absolute inset-x-0 top-1/2 h-px bg-border" aria-hidden />
          </div>
          <Button type="button" variant="outline" className="w-full" size="lg" onClick={magicLink} loading={busy === "link"}>
            <Mail className="size-4" /> Email me a sign-in link
          </Button>
        </form>
      )}
      <p className="mt-8 text-center text-[13px] text-ink-2">
        New to MAVIRA? <Link href={`/signup${next !== "/app" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-brand hover:underline">Create an account</Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
