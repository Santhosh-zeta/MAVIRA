"use client";
import { useState } from "react";
import { Copy, Link2, LogOut, Trash2, UserPlus } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Skeleton, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/app/workspace";
import { api, type Members, type Role } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { can, fmtDate, ROLE_LABEL } from "@/lib/utils";

const ROLES: Role[] = ["VIEWER", "ANALYST", "REVIEWER", "METHODOLOGY_ADMIN"];
const ROLE_HELP: Record<Role, string> = {
  VIEWER: "Reads results, evidence and the audit log",
  ANALYST: "Uploads workbooks, starts runs, asks for reassessment",
  REVIEWER: "Everything an analyst can do, plus approve and override",
  METHODOLOGY_ADMIN: "Full control: methodology, team and data",
};

export default function SettingsPage() {
  const { workspace, refresh } = useWorkspace();
  const toast = useToast();
  const isAdmin = can(workspace?.role, "METHODOLOGY_ADMIN");
  const team = useApi<Members>("/members");
  const [name, setName] = useState(workspace?.name ?? "");
  const [savingName, setSavingName] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("ANALYST");
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [danger, setDanger] = useState<"clear" | "leave" | null>(null);
  const [confirmText, setConfirmText] = useState("");

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast("success", ok); team.reload(); } catch (e) { toast("error", (e as Error).message); }
  };

  async function rename(e: React.FormEvent) {
    e.preventDefault();
    setSavingName(true);
    await act(() => api.patch("/workspace", { name: name.trim() }), "Workspace renamed");
    await refresh();
    setSavingName(false);
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setInviting(true);
    try {
      const r = await api.post<{ email: string; token: string }>("/invites", { email: inviteEmail.trim(), role: inviteRole });
      setLink({ email: r.email, url: `${window.location.origin}/invite#${r.token}` });
      setInviteEmail("");
      team.reload();
    } catch (err) {
      toast("error", (err as Error).message);
    } finally {
      setInviting(false);
    }
  }

  const me = team.data?.members.find((m) => m.id === team.data?.me);

  return (
    <>
      <PageHeader title="Settings" description="Your workspace, your team and what each person can do." />
      <div className="space-y-6">
        <Card>
          <CardHeader title="Workspace" description="The name everyone in the workspace sees" />
          <form onSubmit={rename} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-end">
            <div className="flex-1"><Field label="Workspace name" htmlFor="wsname">
              <Input id="wsname" value={name} onChange={(e) => setName(e.target.value)} disabled={!isAdmin} minLength={2} maxLength={120} />
            </Field></div>
            {isAdmin && <Button type="submit" loading={savingName} disabled={name.trim().length < 2 || name.trim() === workspace?.name}>Save</Button>}
          </form>
        </Card>

        <Card>
          <CardHeader title="Team" description="Roles build on each other: each one can do everything the one before it can" />
          {team.loading && !team.data ? <div className="space-y-2 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : (
            <ul className="divide-y divide-border">
              {team.data?.members.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <span className="grid size-9 place-items-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand">{(m.display_name || m.email).slice(0, 1).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-ink">{m.display_name}{m.id === team.data?.me && <span className="ml-2 text-[12px] font-normal text-ink-3">(you)</span>}</p>
                    <p className="truncate text-[12px] text-ink-3">{m.email} · joined {fmtDate(m.joined_at, false)}</p>
                  </div>
                  {isAdmin ? (
                    <Select aria-label={`Role for ${m.email}`} value={m.role} className="h-9 w-40"
                      onChange={(e) => act(() => api.patch(`/members/${m.id}`, { role: e.target.value }), "Role updated")}>
                      {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </Select>
                  ) : <Badge tone={m.role === "METHODOLOGY_ADMIN" ? "brand" : "neutral"}>{ROLE_LABEL[m.role]}</Badge>}
                  {isAdmin && m.id !== team.data?.me && (
                    <Button size="sm" variant="ghost" aria-label={`Remove ${m.email}`}
                      onClick={() => act(() => api.del(`/members/${m.id}`), `Removed ${m.email}`)}><Trash2 className="size-4" /></Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-2 border-t border-border bg-surface-2/40 px-5 py-4 text-[12px] text-ink-3 sm:grid-cols-4">
            {ROLES.map((r) => <p key={r}><span className="font-semibold text-ink-2">{ROLE_LABEL[r]}</span> · {ROLE_HELP[r]}</p>)}
          </div>
        </Card>

        {isAdmin && (
          <Card>
            <CardHeader title="Invite people" description="We create a private link for you to share. Only the invited email can use it, once, within 7 days." />
            <form onSubmit={invite} className="grid gap-3 px-5 py-4 sm:grid-cols-[1fr_200px_auto] sm:items-end">
              <Field label="Email" htmlFor="invemail"><Input id="invemail" type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="colleague@company.com" /></Field>
              <Field label="Role" htmlFor="invrole">
                <Select id="invrole" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as Role)}>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </Select>
              </Field>
              <Button type="submit" loading={inviting}><UserPlus className="size-4" /> Create invite</Button>
            </form>
            {!!team.data?.invites.length && (
              <ul className="divide-y divide-border border-t border-border">
                {team.data.invites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
                    <Link2 className="size-4 text-ink-3" />
                    <span className="flex-1 text-ink">{i.email}</span>
                    <Badge>{ROLE_LABEL[i.role]}</Badge>
                    {i.expired ? <Badge tone="critical">Expired</Badge> : <span className="text-[12px] text-ink-3">expires {fmtDate(i.expires_at, false)}</span>}
                    <Button size="sm" variant="ghost" onClick={() => act(() => api.del(`/invites/${i.id}`), "Invite revoked")}>Revoke</Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        <Card className="border-sev-critical/30">
          <CardHeader title="Danger zone" />
          <div className="divide-y divide-border">
            {isAdmin && (
              <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                <div className="flex-1"><p className="text-[13px] font-medium text-ink">Clear workspace data</p>
                  <p className="text-[12px] text-ink-3">Deletes every import, run, evidence and review. The audit log and team stay.</p></div>
                <Button variant="outline" className="text-sev-critical" onClick={() => { setConfirmText(""); setDanger("clear"); }}><Trash2 className="size-4" /> Clear data</Button>
              </div>
            )}
            <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <div className="flex-1"><p className="text-[13px] font-medium text-ink">Leave workspace</p>
                <p className="text-[12px] text-ink-3">You lose access until someone invites you again. The last admin cannot leave.</p></div>
              <Button variant="outline" onClick={() => setDanger("leave")} disabled={!me}><LogOut className="size-4" /> Leave</Button>
            </div>
          </div>
        </Card>
      </div>

      <Modal open={!!link} onClose={() => setLink(null)} title="Share this invite link" description={`For ${link?.email}. You will only see this link once.`}
        footer={<Button onClick={() => setLink(null)}>Done</Button>}>
        <div className="flex gap-2">
          <Input readOnly value={link?.url ?? ""} onFocus={(e) => e.currentTarget.select()} className="font-mono text-[12px]" />
          <Button variant="outline" onClick={() => { navigator.clipboard.writeText(link?.url ?? ""); toast("success", "Link copied"); }}><Copy className="size-4" /> Copy</Button>
        </div>
        <p className="mt-3 text-[12px] text-ink-3">Send it over a channel you trust. They sign in (or sign up) with {link?.email} and accept.</p>
      </Modal>

      <Modal open={danger === "clear"} onClose={() => setDanger(null)} title="Clear all workspace data?"
        footer={<>
          <Button variant="ghost" onClick={() => setDanger(null)}>Cancel</Button>
          <Button variant="danger" disabled={confirmText !== workspace?.name}
            onClick={() => act(() => api.post("/workspace/reset"), "Workspace data cleared").then(() => setDanger(null))}>Clear everything</Button>
        </>}>
        <Alert>This permanently deletes every import, run, evidence item and review in {workspace?.name}. It cannot be undone.</Alert>
        <div className="mt-4"><Field label={`Type “${workspace?.name}” to confirm`} htmlFor="confirm">
          <Input id="confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
        </Field></div>
      </Modal>

      <Modal open={danger === "leave"} onClose={() => setDanger(null)} title={`Leave ${workspace?.name}?`}
        footer={<>
          <Button variant="ghost" onClick={() => setDanger(null)}>Cancel</Button>
          <Button variant="danger" onClick={async () => {
            try { await api.del(`/members/${me!.id}`); try { localStorage.removeItem("mavira-workspace"); } catch { /* ignore */ } window.location.assign("/app"); }
            catch (e) { toast("error", (e as Error).message); setDanger(null); }
          }}>Leave workspace</Button>
        </>}>
        <p className="text-[14px] text-ink-2">You will lose access to its vendors, runs and evidence.</p>
      </Modal>
    </>
  );
}
