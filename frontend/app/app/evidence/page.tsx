"use client";
import { useMemo, useState } from "react";
import { FileSearch, Search } from "lucide-react";
import { Card, EmptyState, Input, PageHeader, Select, Skeleton } from "@/components/ui";
import { EvidenceCard } from "@/components/app/evidence";
import type { EvidenceItem } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { titleCase } from "@/lib/utils";

const NATURES = ["SERVICE_INTEGRATED", "PRODUCT_FEATURE", "PARTNER_DEPENDENCY", "INTERNAL_OPERATIONAL_USE", "HIRING_SIGNAL", "MARKETING_ONLY", "INDUSTRY_COMMENTARY"];

export default function EvidencePage() {
  const [status, setStatus] = useState("VALID");
  const [nature, setNature] = useState("");
  const [q, setQ] = useState("");
  const params = new URLSearchParams({ status, ...(nature ? { nature } : {}) });
  const { data, loading } = useApi<EvidenceItem[]>(`/evidence?${params}`);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data ?? []).filter((e) => !t || `${e.vendor_name} ${e.exact_excerpt} ${e.claim} ${e.source.domain}`.toLowerCase().includes(t));
  }, [data, q]);
  return (
    <>
      <PageHeader title="Evidence library" description="Every excerpt from the latest workbook's assessments. Each one is a verbatim quote, checked against the page it came from." />
      <Card className="mb-5 flex flex-col gap-3 p-3 md:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input aria-label="Search evidence" placeholder="Search vendor, excerpt or domain" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        <Select aria-label="Validation" value={status} onChange={(e) => setStatus(e.target.value)} className="md:w-48">
          <option value="VALID">Validated</option><option value="REJECTED">Rejected</option><option value="ALL">All</option>
        </Select>
        <Select aria-label="Nature" value={nature} onChange={(e) => setNature(e.target.value)} className="md:w-64">
          <option value="">Every kind of evidence</option>
          {NATURES.map((n) => <option key={n} value={n}>{titleCase(n)}</option>)}
        </Select>
      </Card>
      {loading && !data ? <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>
        : list.length === 0 ? <Card><EmptyState icon={<FileSearch className="size-6" />} title="No evidence matches">Run an assessment, or loosen the filters.</EmptyState></Card>
          : <div className="space-y-4"><p className="text-[13px] text-ink-3">{list.length} excerpts</p>{list.map((e) => <EvidenceCard key={e.id} e={e} showVendor />)}</div>}
    </>
  );
}
