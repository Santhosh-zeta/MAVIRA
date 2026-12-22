"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { Alert, Button, Spinner } from "@/components/ui";
import { Logo } from "@/components/app/logo";
import { rememberWorkspace } from "@/components/app/workspace";
import { api } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ROLE_LABEL } from "@/lib/utils";

type Preview = { workspace: string; role: string; invited_by: string; email_matches: boolean; invited_email: string };
const KEY = "mavira-invite";

// The token travels in the URL fragment (#...), which browsers never send to a server.
export default function InvitePage() {
  const [token, setToken] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    const fromHash = window.location.hash.slice(1);
    let t = fromHash || null;
    try {
      if (fromHash) localStorage.setItem(KEY, fromHash);
      t = t ?? localStorage.getItem(KEY);
    } catch { /* private mode */ }
    if (fromHash) history.replaceState(null, "", "/invite");
    setToken(t);
    (async () => {
      const { data } = await supabaseBrowser().auth.getUser();
      if (!data.user) { window.location.assign("/login?next=/invite"); return; }
      setEmail(data.user.email ?? null);
      if (!t) { setError("This page needs the full invite link. Open the link from your invitation again."); return; }
      try { setPreview(await api.post<Preview>("/invites/preview", { token: t })); }
      catch (e) { setError((e as Error).message); }
    })();
  }, []);

  async function accept() {
    if (!token) return;
    setBusy(true);
    try {
      const ws = await api.post<{ id: string }>("/invites/accept", { token });
      try { localStorage.removeItem(KEY); } catch { /* ignore */ }
      rememberWorkspace(ws.id);
      window.location.assign("/app");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-bg px-6">
      <div className="animate-in w-full max-w-md rounded-2xl border border-border bg-surface p-8 shadow-pop">
        <Logo />
        {error ? (
          <>
            <Alert className="mt-6" title="We couldn't open this invite">{error}</Alert>
            <Link href="/app" className="mt-6 inline-block text-[13px] font-medium text-brand hover:underline">Go to your workspaces</Link>
          </>
        ) : !preview ? (
          <div className="mt-8 flex justify-center"><Spinner className="size-6" /></div>
        ) : (
          <>
            <div className="mt-6 grid size-12 place-items-center rounded-xl bg-brand-soft text-brand"><Users className="size-6" /></div>
            <h1 className="mt-4 text-xl font-semibold tracking-tight text-ink">Join {preview.workspace}</h1>
            <p className="mt-1.5 text-[14px] text-ink-2">
              {preview.invited_by} invited you as {ROLE_LABEL[preview.role] ?? preview.role}.
            </p>
            {preview.email_matches ? (
              <Button className="mt-6 w-full" size="lg" onClick={accept} loading={busy}>Accept invite</Button>
            ) : (
              <Alert tone="medium" className="mt-6" title="This invite is for another email">
                It was sent to {preview.invited_email}, but you are signed in as {email}. Sign in with that email to accept it.
              </Alert>
            )}
          </>
        )}
      </div>
    </div>
  );
}
