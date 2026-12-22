import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function titleCase(s: string | null | undefined): string {
  if (!s) return "—";
  return s.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function fmtDate(iso: string | null | undefined, withTime = true): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString(undefined, withTime
    ? { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: "short", year: "numeric" });
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} d ago` : fmtDate(iso, false);
}

export function pct(v: number | null | undefined, digits = 0): string {
  return v == null ? "—" : `${(v * 100).toFixed(digits)}%`;
}

export const ROLE_LABEL: Record<string, string> = {
  VIEWER: "Viewer", ANALYST: "Analyst", REVIEWER: "Reviewer", METHODOLOGY_ADMIN: "Admin",
};
export const ROLE_RANK: Record<string, number> = { VIEWER: 0, ANALYST: 1, REVIEWER: 2, METHODOLOGY_ADMIN: 3 };
export const can = (role: string | undefined, min: keyof typeof ROLE_RANK) =>
  role != null && (ROLE_RANK[role] ?? -1) >= ROLE_RANK[min];
