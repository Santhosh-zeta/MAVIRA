"use client";
import { useEffect, useState } from "react";
import { Check, History, Pencil } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Skeleton, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtDate, titleCase } from "@/lib/utils";

type Weights = Record<string, number>;
interface Methodology {
  active: { id: string; version: string; label: string; content_hash: string; created_at: string; created_by: string; note: string | null;
    yaml: string; config: { criticality: { weights: Weights; thresholds: Weights }; risk: { weights: Weights; thresholds: Weights };
      evidence_strength: { weights: Weights } } };
  versions: { id: string; label: string; is_active: boolean; created_at: string; created_by: string; note: string | null }[];
  can_edit: boolean;
}

function WeightList({ title, weights }: { title: string; weights: Weights }) {
  return (
    <Card>
      <CardHeader title={title} />
      <ul className="space-y-3 px-5 py-4">
        {Object.entries(weights).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
          <li key={k}>
            <div className="flex justify-between text-[13px]"><span className="text-ink">{titleCase(k)}</span><span className="font-semibold text-ink tabular">{(v * 100).toFixed(0)}%</span></div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand" style={{ width: `${v * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function MethodologyPage() {
  const { data, loading, reload } = useApi<Methodology>("/methodology");
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [yaml, setYaml] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (data) setYaml(data.active.yaml); }, [data]);

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.put<{ label: string }>("/methodology", { yaml, note });
      toast("success", `Methodology ${r.label} is now active for new runs`);
      setEditing(false);
      setNote("");
      reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <div className="space-y-4"><Skeleton className="h-8 w-60" /><Skeleton className="h-72" /></div>;
  if (!data) return null;
  const c = data.active.config;
  return (
    <>
      <PageHeader title="Methodology" description="Every weight, threshold and rule the engines use. Each run records the exact version it used, so past results stay reproducible."
        actions={<>
          <Badge tone="brand">Active {data.active.label}</Badge>
          {data.can_edit && !editing && <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="size-4" /> Edit YAML</Button>}
        </>} />
      {editing ? (
        <Card>
          <CardHeader title="Edit methodology" description="Weights in each section must add up to 1.0 and thresholds must run from highest to lowest. Saving creates a new version." />
          <div className="space-y-4 p-5">
            {err && <Alert title="Not saved">{err}</Alert>}
            <Textarea value={yaml} onChange={(e) => setYaml(e.target.value)} rows={24} spellCheck={false} className="font-mono text-[12.5px]" />
            <Field label="Change note" hint="Why this change? Shown in the version history and audit log.">
              <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setEditing(false); setYaml(data.active.yaml); setErr(null); }}>Cancel</Button>
              <Button onClick={save} loading={busy} disabled={note.trim().length < 3}><Check className="size-4" /> Save and activate</Button>
            </div>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            <WeightList title="Criticality factors" weights={c.criticality.weights} />
            <WeightList title="Evidence strength" weights={c.evidence_strength.weights} />
            <WeightList title="Risk categories" weights={c.risk.weights} />
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            {[["Criticality tiers", c.criticality.thresholds], ["Risk classes", c.risk.thresholds]].map(([t, th]) => (
              <Card key={t as string}>
                <CardHeader title={t as string} description="Score at or above the threshold" />
                <ul className="divide-y divide-border">
                  {Object.entries(th as Weights).map(([k, v]) => (
                    <li key={k} className="flex justify-between px-5 py-2.5 text-[13px]"><span className="text-ink">{titleCase(k)}</span><span className="font-mono text-ink-2">≥ {v}</span></li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </>
      )}
      <Card className="mt-6">
        <CardHeader title="Version history" action={<History className="size-4 text-ink-3" />} />
        <ul className="divide-y divide-border">
          {data.versions.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
              <span className="font-mono text-ink">{v.label}</span>
              {v.is_active && <Badge tone="low" dot>Active</Badge>}
              <span className="flex-1 text-ink-2">{v.note}</span>
              <span className="text-[12px] text-ink-3">{v.created_by} · {fmtDate(v.created_at)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
