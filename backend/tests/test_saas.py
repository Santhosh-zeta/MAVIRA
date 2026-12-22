"""Multi-tenant SaaS behaviour: sign-in, workspace isolation, roles, invites,
serverless run advancement and Supabase token verification."""
from __future__ import annotations

import json
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.config import get_settings

ADMIN_A = {"X-Dev-User": "Ada Admin <ada@alpha.example>"}
ADMIN_B = {"X-Dev-User": "Ben Admin <ben@beta.example>"}
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@pytest.fixture(scope="module")
def app():
    import app.api.routes.core as core
    from app.workers import queue
    core.dispatch = queue.dispatch                       # undo the synchronous patch other modules apply
    from app.main import app as fastapi_app
    return fastapi_app


@pytest.fixture(scope="module")
def anon(app):
    with TestClient(app) as c:
        yield c


def _workspace(c: TestClient, headers: dict, name: str) -> dict:
    r = c.post("/api/workspaces", json={"name": name}, headers=headers)
    assert r.status_code == 200, r.text
    return {**headers, "X-Workspace-Id": r.json()["id"]}


@pytest.fixture(scope="module")
def tenants(anon, sample_bytes):
    """Two independent workspaces, A with a finished run."""
    a = _workspace(anon, ADMIN_A, "Alpha Bank")
    b = _workspace(anon, ADMIN_B, "Beta Credit Union")
    up = anon.post("/api/imports", headers=a, files={"file": ("Meridian_Vendor_Input.xlsx", sample_bytes, XLSX)}).json()
    from app.services.pipeline import orchestrator
    run = anon.post("/api/runs", headers=a, json={"import_id": up["import_id"], "vendor_refs": ["V-002"]}).json()
    orchestrator.run_assessment(run["run_id"])
    detail = anon.get(f"/api/runs/{run['run_id']}", headers=a).json()
    return {"a": a, "b": b, "import_id": up["import_id"], "run": detail}


def test_requests_without_identity_are_rejected(anon):
    assert anon.get("/api/dashboard").status_code == 401
    assert anon.get("/api/me").status_code == 401
    assert anon.get("/api/health").status_code == 200                 # health stays public


def test_new_user_without_workspace_is_asked_to_create_one(anon):
    h = {"X-Dev-User": "newcomer@example.com"}
    assert anon.get("/api/me", headers=h).json()["workspaces"] == []
    r = anon.get("/api/dashboard", headers=h)
    assert r.status_code == 409 and "workspace" in r.json()["error"].lower()


def test_new_workspace_gets_default_methodology(anon, tenants):
    m = anon.get("/api/methodology", headers=tenants["b"]).json()
    assert m["active"]["version"] and m["can_edit"] is True and len(m["versions"]) == 1


def test_workspaces_are_isolated(anon, tenants):
    a, b = tenants["a"], tenants["b"]
    run = tenants["run"]
    assess = run["assessments"][0]
    detail = anon.get(f"/api/assessments/{assess['id']}", headers=a).json()
    source_id = detail["sources"][0]["id"]
    assert anon.get(f"/api/sources/{source_id}", headers=a).status_code == 200
    # Workspace B sees none of A's data, by id or in lists
    for url in (f"/api/runs/{run['id']}", f"/api/assessments/{assess['id']}", f"/api/imports/{tenants['import_id']}",
                f"/api/sources/{source_id}", f"/api/vendors/{assess['vendor_id']}/history"):
        assert anon.get(url, headers=b).status_code == 404, url
    assert anon.get("/api/runs", headers=b).json() == []
    assert anon.get("/api/imports", headers=b).json() == []
    assert anon.get("/api/dashboard", headers=b).json()["vendors"] == []
    assert anon.get("/api/evidence", headers=b).json() == []
    assert all(e["event_type"] in ("WORKSPACE_CREATED", "METHODOLOGY_ACTIVATED")
               for e in anon.get("/api/audit", headers=b).json())
    assert anon.post(f"/api/runs/{run['id']}/advance", headers=b).status_code == 404
    assert anon.get(f"/api/exports/excel?import_id={tenants['import_id']}", headers=b).status_code == 404
    # B cannot step into A's workspace by naming it
    forged = {**ADMIN_B, "X-Workspace-Id": a["X-Workspace-Id"]}
    assert anon.get("/api/dashboard", headers=forged).status_code == 403


def _invite(anon, admin: dict, email: str, role: str) -> dict:
    inv = anon.post("/api/invites", headers=admin, json={"email": email, "role": role})
    assert inv.status_code == 200, inv.text
    who = {"X-Dev-User": email}
    r = anon.post("/api/invites/accept", headers=who, json={"token": inv.json()["token"]})
    assert r.status_code == 200, r.text
    return {**who, "X-Workspace-Id": r.json()["id"]}


def test_roles_are_enforced(anon, tenants, sample_bytes):
    a = tenants["a"]
    viewer = _invite(anon, a, "vera@alpha.example", "VIEWER")
    analyst = _invite(anon, a, "ana@alpha.example", "ANALYST")
    assess = tenants["run"]["assessments"][0]
    # Viewers read but cannot change anything
    assert anon.get("/api/dashboard", headers=viewer).status_code == 200
    assert anon.post("/api/imports", headers=viewer,
                     files={"file": ("x.xlsx", sample_bytes, XLSX)}).status_code == 403
    assert anon.post("/api/runs", headers=viewer, json={"import_id": tenants["import_id"]}).status_code == 403
    # Analysts cannot approve, override, edit methodology or manage the team
    url = f"/api/assessments/{assess['id']}/reviews"
    assert anon.post(url, headers=analyst, json={"decision": "APPROVE"}).status_code == 403
    assert anon.post(url, headers=analyst, json={"decision": "OVERRIDE", "reason": "x" * 20,
                                                 "overrides": {"risk_class": "LOW"}}).status_code == 403
    assert anon.post("/api/invites", headers=analyst, json={"email": "z@z.example", "role": "ADMIN"}).status_code == 403
    assert anon.post("/api/workspace/reset", headers=analyst).status_code == 403
    m = anon.get("/api/methodology", headers=analyst).json()
    assert m["can_edit"] is False
    assert anon.put("/api/methodology", headers=analyst, json={"yaml": m["active"]["yaml"], "note": "nope"}).status_code == 403
    # Reviewers come from membership; the review records the signed-in member, not the request body
    reviewer = _invite(anon, a, "rex@alpha.example", "REVIEWER")
    ok = anon.post(url, headers=reviewer, json={"decision": "APPROVE", "analyst": "Somebody Else"})
    assert ok.status_code == 200
    d = anon.get(f"/api/assessments/{assess['id']}", headers=a).json()
    assert d["reviews"][-1]["analyst"] == "rex"


def test_invite_rules(anon, tenants):
    a = tenants["a"]
    inv = anon.post("/api/invites", headers=a, json={"email": "Pat@Alpha.example", "role": "ANALYST"}).json()
    assert inv["email"] == "pat@alpha.example"
    # Someone else holding the link cannot use it
    wrong = anon.post("/api/invites/accept", headers={"X-Dev-User": "mallory@evil.example"}, json={"token": inv["token"]})
    assert wrong.status_code == 403
    preview = anon.post("/api/invites/preview", headers={"X-Dev-User": "pat@alpha.example"},
                        json={"token": inv["token"]}).json()
    assert preview["workspace"] == "Alpha Bank" and preview["email_matches"] is True
    ok = anon.post("/api/invites/accept", headers={"X-Dev-User": "pat@alpha.example"}, json={"token": inv["token"]})
    assert ok.status_code == 200
    again = anon.post("/api/invites/accept", headers={"X-Dev-User": "pat@alpha.example"}, json={"token": inv["token"]})
    assert again.status_code == 404                                      # single use
    bogus = anon.post("/api/invites/accept", headers={"X-Dev-User": "pat@alpha.example"}, json={"token": "x" * 40})
    assert bogus.status_code == 404
    # Expired links are refused
    from app.db.session import SessionLocal
    from app.models import WorkspaceInvite
    inv2 = anon.post("/api/invites", headers=a, json={"email": "late@alpha.example", "role": "VIEWER"}).json()
    with SessionLocal() as db:
        row = db.get(WorkspaceInvite, inv2["id"])
        row.expires_at = datetime.now(timezone.utc) - timedelta(days=1)
        db.commit()
    late = anon.post("/api/invites/accept", headers={"X-Dev-User": "late@alpha.example"}, json={"token": inv2["token"]})
    assert late.status_code == 410
    # The token itself is never stored
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(WorkspaceInvite)
                         .where(WorkspaceInvite.token_hash == inv["token"])) == 0


def test_last_admin_is_protected(anon, tenants):
    b = tenants["b"]
    team = anon.get("/api/members", headers=b).json()
    me = next(m for m in team["members"] if m["id"] == team["me"])
    assert anon.patch(f"/api/members/{me['id']}", headers=b, json={"role": "ANALYST"}).status_code == 400
    assert anon.delete(f"/api/members/{me['id']}", headers=b).status_code == 400


def test_serverless_runs_advance_one_vendor_per_call(anon, tenants, monkeypatch):
    monkeypatch.setattr(get_settings(), "worker_mode", "serverless")
    a = tenants["a"]
    created = anon.post("/api/runs", headers=a, json={"import_id": tenants["import_id"],
                                                     "vendor_refs": ["V-001", "V-003", "V-006"]}).json()
    assert created["dispatch"] == "serverless"
    rid = created["run_id"]
    assert anon.get(f"/api/runs/{rid}", headers=a).json()["status"] == "QUEUED"
    first = anon.post(f"/api/runs/{rid}/advance", headers=a).json()
    assert first["status"] == "RUNNING" and first["completed_vendors"] == 1
    # Several callers at once never assess the same vendor twice
    errors: list = []

    def step():
        try:
            anon.post(f"/api/runs/{rid}/advance", headers=a)
        except Exception as exc:  # noqa: BLE001
            errors.append(exc)
    threads = [threading.Thread(target=step) for _ in range(4)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert not errors
    for _ in range(5):
        final = anon.post(f"/api/runs/{rid}/advance", headers=a).json()
        if final["status"] in ("COMPLETED", "PARTIAL", "FAILED"):
            break
    assert final["status"] == "COMPLETED" and final["completed_vendors"] == 3 and final["progress"] == 1.0
    events = anon.get(f"/api/audit?run_id={rid}", headers=a).json()
    kinds = [e["event_type"] for e in events]
    assert kinds.count("VENDOR_ASSESSED") == 3 and kinds.count("RUN_COMPLETED") == 1 and kinds.count("RUN_STARTED") == 1


def test_stale_claims_are_retried_then_failed(db, tenants, monkeypatch):
    monkeypatch.setattr(get_settings(), "worker_mode", "serverless")
    from app.models import Assessment, AssessmentRun, SearchRun
    from app.services.pipeline import orchestrator
    from app.services.runs import start_run
    ws = tenants["a"]["X-Workspace-Id"]
    run = start_run(db, ws, tenants["import_id"], vendor_refs=["V-004"])
    a = db.scalars(select(Assessment).where(Assessment.run_id == run.id)).one()
    # Simulate a function that claimed the vendor, wrote partial rows and died
    a.status, a.attempts = "RUNNING", 1
    a.started_at = datetime.now(timezone.utc) - timedelta(minutes=60)
    a.stage, a.criticality_tier = "sources_collected", "HIGH"
    db.add(SearchRun(assessment_id=a.id, category="x", query="q", provider="p", status="OK"))
    db.commit()
    assert orchestrator.requeue_stale(db) == 1
    db.expire_all()
    a = db.get(Assessment, a.id)
    assert a.status == "QUEUED" and a.criticality_tier is None and not a.search_runs
    # A second timeout fails the vendor instead of looping forever
    a.status, a.attempts = "CLAIMED", 2
    a.started_at = datetime.now(timezone.utc) - timedelta(minutes=60)
    db.commit()
    orchestrator.requeue_stale(db)
    db.expire_all()
    assert db.get(Assessment, a.id).status == "FAILED"
    assert orchestrator.advance_run(run.id) == "FAILED"
    assert db.get(AssessmentRun, run.id).failed_vendors == 1


def test_scheduled_sweep_needs_the_secret(anon, tenants, monkeypatch):
    assert anon.post("/api/internal/sweep").status_code == 401          # no secret configured: closed
    monkeypatch.setattr(get_settings(), "cron_secret", "s" * 32)
    assert anon.post("/api/internal/sweep", headers={"Authorization": "Bearer wrong"}).status_code == 401
    r = anon.post("/api/internal/sweep", headers={"Authorization": "Bearer " + "s" * 32})
    assert r.status_code == 200 and "runs" in r.json()


def test_api_key_guards_every_route(anon, monkeypatch):
    monkeypatch.setattr(get_settings(), "api_key", "k" * 32)
    assert anon.get("/api/me", headers=ADMIN_A).status_code == 401
    assert anon.get("/api/me", headers={**ADMIN_A, "X-API-Key": "k" * 32}).status_code == 200


# ---------------------------------------------------------------- Supabase tokens
SUPA = "https://proj.supabase.co"


def _claims(**over):
    now = int(time.time())
    c = {"sub": "11111111-2222-3333-4444-555555555555", "email": "Lee@Example.com", "aud": "authenticated",
         "role": "authenticated", "iss": f"{SUPA}/auth/v1", "iat": now, "exp": now + 600,
         "user_metadata": {"full_name": "Lee Park"}}
    c.update(over)
    return c


def test_hs256_tokens(monkeypatch):
    from app.core.auth import AuthError, verify_supabase_token
    s = get_settings()
    monkeypatch.setattr(s, "supabase_url", SUPA)
    monkeypatch.setattr(s, "supabase_jwt_secret", "x" * 40)
    p = verify_supabase_token(jwt.encode(_claims(), "x" * 40, algorithm="HS256"))
    assert p.email == "lee@example.com" and p.name == "Lee Park"
    bad = [jwt.encode(_claims(), "y" * 40, algorithm="HS256"),                     # wrong key
           jwt.encode(_claims(aud="other"), "x" * 40, algorithm="HS256"),          # wrong audience
           jwt.encode(_claims(iss="https://evil.example/auth/v1"), "x" * 40, algorithm="HS256"),
           jwt.encode(_claims(exp=int(time.time()) - 3600), "x" * 40, algorithm="HS256"),
           jwt.encode(_claims(role="anon"), "x" * 40, algorithm="HS256"),          # anon key is not a session
           jwt.encode(_claims(), None, algorithm="none")]
    for tok in bad:
        with pytest.raises(AuthError):
            verify_supabase_token(tok)


def test_asymmetric_tokens_via_jwks(monkeypatch):
    from cryptography.hazmat.primitives.asymmetric import ec
    from jwt.algorithms import ECAlgorithm
    from app.core import auth
    key = ec.generate_private_key(ec.SECP256R1())
    jwk = json.loads(ECAlgorithm.to_jwk(key.public_key()))
    jwk.update({"kid": "k1", "alg": "ES256", "use": "sig"})

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            body = json.dumps({"keys": [jwk]}).encode()
            self.send_response(200 if self.path == "/auth/v1/.well-known/jwks.json" else 404)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass
    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_port}"
    s = get_settings()
    monkeypatch.setattr(s, "supabase_url", url)
    monkeypatch.setattr(s, "supabase_jwt_secret", None)
    auth._jwks_clients.clear()
    try:
        good = jwt.encode(_claims(iss=f"{url}/auth/v1"), key, algorithm="ES256", headers={"kid": "k1"})
        assert auth.verify_supabase_token(good).user_id.startswith("1111")
        # An HS256 token cannot sneak in when only asymmetric keys are configured
        forged = jwt.encode(_claims(iss=f"{url}/auth/v1"), "guess", algorithm="HS256")
        with pytest.raises(auth.AuthError):
            auth.verify_supabase_token(forged)
        other = ec.generate_private_key(ec.SECP256R1())
        with pytest.raises(auth.AuthError):
            auth.verify_supabase_token(jwt.encode(_claims(iss=f"{url}/auth/v1"), other, algorithm="ES256",
                                                  headers={"kid": "k1"}))
    finally:
        srv.shutdown()
        auth._jwks_clients.clear()


def test_dev_auth_refused_in_production(monkeypatch):
    from app.core import config
    monkeypatch.setenv("AUTH_MODE", "dev")
    monkeypatch.setenv("ENVIRONMENT", "production")
    config.get_settings.cache_clear()
    try:
        with pytest.raises(RuntimeError):
            config.get_settings()
    finally:
        monkeypatch.setenv("ENVIRONMENT", "test")
        config.get_settings.cache_clear()
        config.get_settings()
