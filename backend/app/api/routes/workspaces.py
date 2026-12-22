"""Account and team routes: who am I, workspaces, members and invite links."""
from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import ADMIN, VALID_ROLES, Ctx, current_principal, require_api_key, require_role
from app.core.auth import Principal
from app.db.session import get_db
from app.models import Workspace, WorkspaceInvite, WorkspaceMember
from app.services import audit
from app.services.export.serializers import iso
from app.services.methodology.loader import sync_file_version

router = APIRouter(prefix="/api", dependencies=[Depends(require_api_key)])

INVITE_DAYS = 7
MAX_WORKSPACES_PER_USER = 10


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _member_dict(m: WorkspaceMember) -> dict:
    return {"id": m.id, "user_id": m.user_id, "email": m.email, "display_name": m.display_name, "role": m.role,
            "joined_at": iso(m.created_at)}


def _ws_dict(ws: Workspace, m: WorkspaceMember) -> dict:
    return {"id": ws.id, "name": ws.name, "role": m.role, "created_at": iso(ws.created_at)}


@router.get("/me")
def me(principal: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    rows = db.execute(select(Workspace, WorkspaceMember).join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
                      .where(WorkspaceMember.user_id == principal.user_id).order_by(WorkspaceMember.created_at)).all()
    return {"user": {"id": principal.user_id, "email": principal.email, "name": principal.name},
            "workspaces": [_ws_dict(ws, m) for ws, m in rows]}


class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)


@router.post("/workspaces")
def create_workspace(req: WorkspaceCreate, principal: Principal = Depends(current_principal),
                     db: Session = Depends(get_db)):
    owned = db.scalar(select(func.count(Workspace.id)).where(Workspace.created_by == principal.user_id)) or 0
    if owned >= MAX_WORKSPACES_PER_USER:
        raise HTTPException(400, f"You can create up to {MAX_WORKSPACES_PER_USER} workspaces")
    ws = Workspace(name=req.name.strip(), created_by=principal.user_id)
    db.add(ws)
    db.flush()
    m = WorkspaceMember(workspace_id=ws.id, user_id=principal.user_id, email=principal.email,
                        display_name=principal.name, role=ADMIN)
    db.add(m)
    sync_file_version(db, ws.id)
    audit.record(db, "WORKSPACE_CREATED", actor=principal.name, workspace_id=ws.id, name=ws.name)
    db.commit()
    return _ws_dict(ws, m)


class WorkspaceRename(BaseModel):
    name: str = Field(min_length=2, max_length=120)


@router.patch("/workspace")
def rename_workspace(req: WorkspaceRename, db: Session = Depends(get_db), ctx: Ctx = Depends(require_role(ADMIN))):
    ws = db.get(Workspace, ctx.workspace_id)
    old, ws.name = ws.name, req.name.strip()
    audit.record(db, "WORKSPACE_RENAMED", actor=ctx.actor, workspace_id=ws.id, old=old, new=ws.name)
    db.commit()
    return _ws_dict(ws, ctx.member)


# ---------------------------------------------------------------- members
@router.get("/members")
def list_members(db: Session = Depends(get_db), ctx: Ctx = Depends(require_role("VIEWER"))):
    members = db.scalars(select(WorkspaceMember).where(WorkspaceMember.workspace_id == ctx.workspace_id)
                         .order_by(WorkspaceMember.created_at)).all()
    invites = []
    if ctx.can(ADMIN):
        now = datetime.now(timezone.utc)
        for i in db.scalars(select(WorkspaceInvite).where(WorkspaceInvite.workspace_id == ctx.workspace_id,
                                                         WorkspaceInvite.accepted_at.is_(None))
                            .order_by(WorkspaceInvite.created_at.desc())):
            exp = i.expires_at if i.expires_at.tzinfo else i.expires_at.replace(tzinfo=timezone.utc)
            invites.append({"id": i.id, "email": i.email, "role": i.role, "invited_by": i.invited_by,
                            "created_at": iso(i.created_at), "expires_at": iso(exp), "expired": exp < now})
    return {"members": [_member_dict(m) for m in members], "invites": invites, "me": ctx.member.id,
            "can_manage": ctx.can(ADMIN)}


def _admins(db: Session, workspace_id: str) -> int:
    return db.scalar(select(func.count(WorkspaceMember.id)).where(WorkspaceMember.workspace_id == workspace_id,
                                                                  WorkspaceMember.role == ADMIN)) or 0


class RoleChange(BaseModel):
    role: str


@router.patch("/members/{member_id}")
def change_role(member_id: str, req: RoleChange, db: Session = Depends(get_db), ctx: Ctx = Depends(require_role(ADMIN))):
    role = req.role.upper()
    if role not in VALID_ROLES:
        raise HTTPException(400, f"role must be one of {sorted(VALID_ROLES)}")
    m = db.get(WorkspaceMember, member_id)
    if not m or m.workspace_id != ctx.workspace_id:
        raise HTTPException(404, "Member not found")
    if m.role == ADMIN and role != ADMIN and _admins(db, ctx.workspace_id) <= 1:
        raise HTTPException(400, "A workspace needs at least one admin")
    old, m.role = m.role, role
    audit.record(db, "MEMBER_ROLE_CHANGED", actor=ctx.actor, workspace_id=ctx.workspace_id, member=m.email,
                 old=old, new=role)
    db.commit()
    return _member_dict(m)


@router.delete("/members/{member_id}")
def remove_member(member_id: str, db: Session = Depends(get_db), ctx: Ctx = Depends(require_role("VIEWER"))):
    m = db.get(WorkspaceMember, member_id)
    if not m or m.workspace_id != ctx.workspace_id:
        raise HTTPException(404, "Member not found")
    leaving = m.id == ctx.member.id
    if not leaving and not ctx.can(ADMIN):
        raise HTTPException(403, "Only admins can remove other members")
    if m.role == ADMIN and _admins(db, ctx.workspace_id) <= 1:
        raise HTTPException(400, "A workspace needs at least one admin")
    audit.record(db, "MEMBER_LEFT" if leaving else "MEMBER_REMOVED", actor=ctx.actor, workspace_id=ctx.workspace_id,
                 member=m.email)
    db.delete(m)
    db.commit()
    return {"status": "removed"}


# ---------------------------------------------------------------- invites
class InviteCreate(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    role: str = "ANALYST"


@router.post("/invites")
def create_invite(req: InviteCreate, db: Session = Depends(get_db), ctx: Ctx = Depends(require_role(ADMIN))):
    email = req.email.strip().lower()
    role = req.role.upper()
    if "@" not in email or " " in email:
        raise HTTPException(400, "Enter a valid email address")
    if role not in VALID_ROLES:
        raise HTTPException(400, f"role must be one of {sorted(VALID_ROLES)}")
    if db.scalar(select(WorkspaceMember.id).where(WorkspaceMember.workspace_id == ctx.workspace_id,
                                                  func.lower(WorkspaceMember.email) == email)):
        raise HTTPException(400, "That person is already a member")
    for old in db.scalars(select(WorkspaceInvite).where(WorkspaceInvite.workspace_id == ctx.workspace_id,
                                                       WorkspaceInvite.email == email,
                                                       WorkspaceInvite.accepted_at.is_(None))):
        db.delete(old)                     # re-inviting replaces the previous link
    token = secrets.token_urlsafe(32)
    inv = WorkspaceInvite(workspace_id=ctx.workspace_id, email=email, role=role, token_hash=_hash(token),
                          invited_by=ctx.actor, expires_at=datetime.now(timezone.utc) + timedelta(days=INVITE_DAYS))
    db.add(inv)
    audit.record(db, "MEMBER_INVITED", actor=ctx.actor, workspace_id=ctx.workspace_id, email=email, role=role)
    db.commit()
    # The token is returned once. Only its hash is stored.
    return {"id": inv.id, "email": email, "role": role, "token": token, "expires_at": iso(inv.expires_at)}


@router.delete("/invites/{invite_id}")
def revoke_invite(invite_id: str, db: Session = Depends(get_db), ctx: Ctx = Depends(require_role(ADMIN))):
    inv = db.get(WorkspaceInvite, invite_id)
    if not inv or inv.workspace_id != ctx.workspace_id:
        raise HTTPException(404, "Invite not found")
    audit.record(db, "INVITE_REVOKED", actor=ctx.actor, workspace_id=ctx.workspace_id, email=inv.email)
    db.delete(inv)
    db.commit()
    return {"status": "revoked"}


def _open_invite(db: Session, token: str) -> WorkspaceInvite:
    inv = db.scalar(select(WorkspaceInvite).where(WorkspaceInvite.token_hash == _hash(token)))
    if not inv or inv.accepted_at is not None:
        raise HTTPException(404, "This invite link is not valid or has already been used")
    exp = inv.expires_at if inv.expires_at.tzinfo else inv.expires_at.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(410, "This invite link has expired. Ask an admin for a new one")
    return inv


class InviteToken(BaseModel):
    token: str = Field(min_length=20, max_length=200)


@router.post("/invites/preview")
def preview_invite(req: InviteToken, principal: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    inv = _open_invite(db, req.token)
    ws = db.get(Workspace, inv.workspace_id)
    return {"workspace": ws.name, "role": inv.role, "invited_by": inv.invited_by,
            "email_matches": inv.email == principal.email, "invited_email": inv.email}


@router.post("/invites/accept")
def accept_invite(req: InviteToken, principal: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    inv = _open_invite(db, req.token)
    if inv.email != principal.email:
        raise HTTPException(403, f"This invite was sent to {inv.email}. Sign in with that email to accept it")
    ws = db.get(Workspace, inv.workspace_id)
    m = db.scalar(select(WorkspaceMember).where(WorkspaceMember.workspace_id == ws.id,
                                                WorkspaceMember.user_id == principal.user_id))
    if not m:
        m = WorkspaceMember(workspace_id=ws.id, user_id=principal.user_id, email=principal.email,
                            display_name=principal.name, role=inv.role)
        db.add(m)
    inv.accepted_at, inv.accepted_by = datetime.now(timezone.utc), principal.user_id
    audit.record(db, "MEMBER_JOINED", actor=principal.name, workspace_id=ws.id, email=principal.email, role=m.role)
    db.commit()
    return _ws_dict(ws, m)
