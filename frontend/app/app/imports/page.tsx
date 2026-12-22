"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Play, Trash2, UploadCloud } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Modal, PageHeader, Skeleton, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/app/workspace";
import { api, type ImportInfo, type ValidationReport } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { can, cn, timeAgo } from "@/lib/utils";

type UploadResult = { import_id: string | null; accepted: boolean; validation: ValidationReport };

export default function ImportsPage() {
  const { workspace } = useWorkspace();
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const imports = useApi<ImportInfo[]>("/imports");
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [starting, setStarting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ImportInfo | null>(null);
  const canRun = can(workspace?.role, "ANALYST");
  const isAdmin = can(workspace?.role, "METHODOLOGY_ADMIN");

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await api.upload<UploadResult>(file);
      setResult(r);
      setSelected(new Set(r.validation.vendors.filter((v) => !v.is_example).map((v) => v.vendor_ref)));
      imports.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function start(importId: string, refs?: string[]) {
    setStarting(true);
    try {
      const r = await api.post<{ run_id: string }>("/runs", { import_id: importId, vendor_refs: refs?.length ? refs : null });
      router.push(`/app/runs/${r.run_id}`);
    } catch (e) {
      toast("error", (e as Error).message);
      setStarting(false);
    }
  }

  async function remove(imp: ImportInfo) {
    try {
      await api.del(`/imports/${imp.id}`);
      toast("success", `Deleted ${imp.filename}`);
      setConfirmDelete(null);
      if (result?.import_id === imp.id) setResult(null);
      imports.reload();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  const vendors = result?.validation.vendors.filter((v) => !v.is_example) ?? [];
  const toggle = (ref: string) => setSelected((s) => { const n = new Set(s); n.has(ref) ? n.delete(ref) : n.add(ref); return n; });

  return (
    <>
      <PageHeader title="Imports" description="Upload a vendor inventory workbook (.xlsx). MAVIRA checks the columns before anything runs."
        actions={<a href="/samples/Meridian_Vendor_Input.xlsx" download><Button variant="outline"><Download className="size-4" /> Sample workbook</Button></a>} />

      {canRun ? (
        <Card className="p-2">
          <label
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files[0]); }}
            className={cn("flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors",
              drag ? "border-brand bg-brand-soft" : "border-border-strong hover:border-brand/60 hover:bg-surface-2/60")}>
            <input ref={input} type="file" accept=".xlsx,.xlsm" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
            <span className="grid size-12 place-items-center rounded-xl bg-brand-soft text-brand"><UploadCloud className="size-6" /></span>
            <span className="mt-4 text-[15px] font-semibold text-ink">{busy ? "Checking workbook…" : "Drop your workbook here, or click to choose"}</span>
            <span className="mt-1 text-[13px] text-ink-3">Excel .xlsx up to 4 MB. Needs a vendor id, name, service and website column.</span>
          </label>
        </Card>
      ) : (
        <Alert tone="neutral">Your role can view imports but not upload them. Ask an admin for Analyst access.</Alert>
      )}

      {error && <Alert className="mt-4" title="The workbook was not accepted">{error}</Alert>}

      {result && (
        <Card className="animate-in mt-6">
          <CardHeader
            title={result.accepted ? "Workbook accepted" : "Workbook needs fixing"}
            description={`Sheet “${result.validation.sheet_name}” · header on row ${result.validation.header_row} · ${result.validation.vendor_count} assessable vendors`}
            action={result.accepted ? <Badge tone="low" dot>Valid</Badge> : <Badge tone="critical" dot>Invalid</Badge>} />
          <div className="space-y-3 px-5 py-4">
            {result.validation.errors.map((e) => <Alert key={e}>{e}</Alert>)}
            {result.validation.warnings.map((w) => (
              <div key={w} className="flex items-start gap-2 text-[13px] text-sev-medium"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{w}</div>
            ))}
            {!!result.validation.example_rows.length && (
              <p className="text-[13px] text-ink-3">Example rows skipped: {result.validation.example_rows.join(", ")}</p>
            )}
          </div>
          {result.accepted && result.import_id && (
            <>
              <div className="border-t border-border">
                <div className="flex items-center justify-between px-5 py-2.5 text-[12px] text-ink-3">
                  <span>Choose vendors to assess</span>
                  <button className="font-medium text-brand hover:underline" onClick={() =>
                    setSelected(selected.size === vendors.length ? new Set() : new Set(vendors.map((v) => v.vendor_ref)))}>
                    {selected.size === vendors.length ? "Clear all" : "Select all"}
                  </button>
                </div>
                <ul className="max-h-80 divide-y divide-border overflow-y-auto border-t border-border">
                  {vendors.map((v) => (
                    <li key={v.vendor_ref}>
                      <label className="flex cursor-pointer items-center gap-3 px-5 py-2.5 hover:bg-surface-2/60">
                        <input type="checkbox" checked={selected.has(v.vendor_ref)} onChange={() => toggle(v.vendor_ref)}
                          className="size-4 rounded accent-[var(--brand)]" />
                        <span className="w-16 text-[12px] text-ink-3 tabular">{v.vendor_ref}</span>
                        <span className="flex-1 text-[13px] font-medium text-ink">{v.name}</span>
                        {v.missing_fields.length > 0
                          ? <Badge tone="medium">Missing {v.missing_fields.join(", ")}</Badge>
                          : <CheckCircle2 className="size-4 text-sev-low" />}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex items-center justify-end gap-3 border-t border-border px-5 py-3">
                <span className="text-[13px] text-ink-3">{selected.size} selected</span>
                <Button onClick={() => start(result.import_id!, [...selected])} loading={starting} disabled={!selected.size}>
                  <Play className="size-4" /> Start assessment
                </Button>
              </div>
            </>
          )}
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader title="Previous imports" description="Each upload is kept with its checksum so findings can be traced back." />
        {imports.loading ? <div className="space-y-2 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
          : !imports.data?.length ? (
            <EmptyState icon={<FileSpreadsheet className="size-6" />} title="Nothing imported yet">
              Try the sample workbook to see a full assessment end to end.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {imports.data.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-4 px-5 py-3.5">
                  <FileSpreadsheet className="size-5 text-brand" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink">{i.filename}</p>
                    <p className="text-[12px] text-ink-3">
                      {i.vendor_count} vendors · {timeAgo(i.uploaded_at)}{i.uploaded_by ? ` · ${i.uploaded_by}` : ""} · <span className="font-mono">{i.sha256.slice(0, 10)}</span>
                    </p>
                  </div>
                  {canRun && <Button size="sm" variant="outline" onClick={() => start(i.id)} disabled={starting}><Play className="size-3.5" /> Run all</Button>}
                  {isAdmin && (
                    <Button size="sm" variant="ghost" aria-label={`Delete ${i.filename}`} onClick={() => setConfirmDelete(i)}>
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
      </Card>

      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Delete this import?"
        description={confirmDelete?.filename}
        footer={<>
          <Button variant="ghost" onClick={() => setConfirmDelete(null)}>Cancel</Button>
          <Button variant="danger" onClick={() => confirmDelete && remove(confirmDelete)}><Trash2 className="size-4" /> Delete import</Button>
        </>}>
        <p className="text-[14px] text-ink-2">This removes the workbook, its vendors, runs, evidence and reviews from the workspace. The audit log keeps a record that it was deleted. This cannot be undone.</p>
      </Modal>
    </>
  );
}
