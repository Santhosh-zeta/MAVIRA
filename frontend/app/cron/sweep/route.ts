// Scheduled job (see vercel.json "schedules"): retries vendors whose function
// timed out and moves unfinished runs forward when nobody has the run page open.
// Protected by CRON_SECRET, which Vercel sends as a bearer token.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const BACKEND = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const headers: Record<string, string> = { authorization: `Bearer ${secret}` };
  if (process.env.MAVIRA_API_KEY) headers["x-api-key"] = process.env.MAVIRA_API_KEY;
  const res = await fetch(`${BACKEND}/api/internal/sweep`, { method: "POST", headers, cache: "no-store" });
  return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
}
