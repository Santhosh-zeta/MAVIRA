// Same-origin proxy to the MAVIRA API (FastAPI). The browser never sees the
// backend address or the shared API key: this handler reads the Supabase session
// from the cookie, attaches the access token and forwards the call.
import { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // a run step can take a while in LIVE OSINT mode

const BACKEND = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
const API_KEY = process.env.MAVIRA_API_KEY;
const PASS_REQ = ["content-type", "x-workspace-id"];
const PASS_RES = ["content-type", "content-disposition"];
const SAFE = new Set(["GET", "HEAD"]);

function sameOrigin(req: NextRequest): boolean {
  // Cookie-authenticated writes must come from our own pages (CSRF defence).
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = req.headers.get("origin");
  if (!origin) return site === "same-origin";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (path.some((p) => p === ".." || p === "." || p.includes("/") || p.includes("\\"))) {
    return Response.json({ error: "Bad path" }, { status: 400 });
  }
  if (path[0] === "internal") return Response.json({ error: "Not found" }, { status: 404 });
  if (!SAFE.has(req.method) && (!sameOrigin(req) || req.headers.get("x-mavira-client") !== "web")) {
    return Response.json({ error: "Cross-site request refused" }, { status: 403 });
  }

  const headers = new Headers();
  for (const h of PASS_REQ) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (API_KEY) headers.set("x-api-key", API_KEY);
  if (supabaseConfigured) {
    const supabase = await supabaseServer();
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) headers.set("authorization", `Bearer ${data.session.access_token}`);
  }

  const url = `${BACKEND}/api/${path.map(encodeURIComponent).join("/")}${req.nextUrl.search}`;
  const init: RequestInit = { method: req.method, headers, cache: "no-store", redirect: "manual" };
  if (!SAFE.has(req.method)) init.body = await req.arrayBuffer();
  try {
    const res = await fetch(url, init);
    const out = new Headers({ "cache-control": "no-store" });
    for (const h of PASS_RES) {
      const v = res.headers.get(h);
      if (v) out.set(h, v);
    }
    return new Response(res.body, { status: res.status, headers: out });
  } catch {
    return Response.json({ error: "The assessment service is not reachable right now. Try again in a moment." },
      { status: 502 });
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
