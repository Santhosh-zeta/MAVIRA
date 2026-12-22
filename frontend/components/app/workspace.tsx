"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { api, setWorkspace, type Me, type Role } from "@/lib/api";

type WorkspaceRef = { id: string; name: string; role: Role };

interface Ctx {
  me: Me | null;
  workspace: WorkspaceRef | null;
  loading: boolean;
  error: string | null;
  switchTo: (id: string) => void;
  refresh: () => Promise<Me | undefined>;
}

const WorkspaceCtx = createContext<Ctx | null>(null);
const KEY = "mavira-workspace";

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await api.get<Me>("/me");
      setMe(data);
      setError(null);
      let saved: string | null = null;
      try { saved = localStorage.getItem(KEY); } catch { /* private mode */ }
      const pick = data.workspaces.find((w) => w.id === saved) ?? data.workspaces[0] ?? null;
      setWorkspace(pick?.id ?? null);
      setCurrent(pick?.id ?? null);
      return data;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const switchTo = useCallback((id: string) => {
    try { localStorage.setItem(KEY, id); } catch { /* private mode */ }
    setWorkspace(id);
    setCurrent(id);
    window.location.assign("/app");
  }, []);

  const workspace = useMemo(() => me?.workspaces.find((w) => w.id === current) ?? null, [me, current]);
  const value = useMemo(() => ({ me, workspace, loading, error, switchTo, refresh }),
    [me, workspace, loading, error, switchTo, refresh]);
  return <WorkspaceCtx.Provider value={value}>{children}</WorkspaceCtx.Provider>;
}

export function useWorkspace(): Ctx {
  const ctx = useContext(WorkspaceCtx);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}

export function rememberWorkspace(id: string) {
  try { localStorage.setItem(KEY, id); } catch { /* private mode */ }
}
