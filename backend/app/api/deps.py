"""Request dependencies: API key, signed-in user, workspace membership and roles."""
from __future__ import annotations

import hmac
from dataclasses import dataclass

from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthError, Principal, authenticate
from app.core.config import get_settings
from app.core.security import RateLimiter
from app.db.session import get_db
from app.models import ROLES, Workspace, WorkspaceMember

_settings = get_settings()
upload_limiter = RateLimiter(_settings.upload_rate_per_minute)

VALID_ROLES = set(ROLES)
# Each role can do everything the roles before it can.
ROLE_RANK = {r: i for i, r in enumerate(ROLES)}
ADMIN = "METHODOLOGY_ADMIN"


def require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    """Shared key between the frontend proxy and this API. When API_KEY is set,
    only callers that know it (the proxy) reach any route."""
    expected = get_settings().api_key
    if expected and not (x_api_key and hmac.compare_digest(x_api_key, expected)):
        raise HTTPException(status_code=401, detail="Missing or invalid API key")


def current_principal(
    authorization: str | None = Header(default=None),
    x_dev_user: str | None = Header(default=None),
) -> Principal:
    try:
        return authenticate(authorization, x_dev_user)
    except AuthError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


@dataclass
class Ctx:
    """The signed-in user acting inside one workspace."""
    principal: Principal
    workspace: Workspace
    member: WorkspaceMember

    @property
    def role(self) -> str:
        return self.member.role

    @property
    def workspace_id(self) -> str:
        return self.workspace.id

    @property
    def actor(self) -> str:
        return self.member.display_name or self.principal.email

    def can(self, role: str) -> bool:
        return ROLE_RANK.get(self.role, -1) >= ROLE_RANK[role]


def current_ctx(
    principal: Principal = Depends(current_principal),
    x_workspace_id: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> Ctx:
    q = select(WorkspaceMember).where(WorkspaceMember.user_id == principal.user_id)
    if x_workspace_id:
        q = q.where(WorkspaceMember.workspace_id == x_workspace_id.strip()[:32])
    member = db.scalars(q.order_by(WorkspaceMember.created_at)).first()
    if not member:
        if x_workspace_id:
            raise HTTPException(status_code=403, detail="You are not a member of this workspace")
        raise HTTPException(status_code=409, detail="Create a workspace to get started")
    ws = db.get(Workspace, member.workspace_id)
    # Keep the member's email in step with their account
    if principal.email and member.email != principal.email:
        member.email = principal.email
        db.commit()
    return Ctx(principal=principal, workspace=ws, member=member)


def require_role(min_role: str):
    """Dependency: the member's role must be at least ``min_role``."""
    if min_role not in ROLE_RANK:
        raise ValueError(min_role)

    def _verifier(ctx: Ctx = Depends(current_ctx)) -> Ctx:
        if not ctx.can(min_role):
            raise HTTPException(status_code=403,
                                detail=f"Your role ({ctx.role}) cannot do this. Required: {min_role} or above")
        return ctx
    return _verifier
