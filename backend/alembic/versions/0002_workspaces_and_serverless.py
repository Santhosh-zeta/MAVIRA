"""workspaces, members, invites; tenant columns; workbook bytes; claim attempts; RLS

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-22

Existing single-tenant data, if any, is moved into a "Default workspace" so
nothing is lost. On PostgreSQL every table gets row level security switched on
with no policies: the tables are reachable only through the MAVIRA API (which
connects as the database owner), never through Supabase's public Data API.
"""
from typing import Sequence, Union
import uuid

from alembic import context, op
import sqlalchemy as sa

revision: str = "0002"
down_revision: Union[str, Sequence[str], None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TENANT_TABLES = ("workbook_imports", "assessment_runs", "methodology_versions")
ALL_TABLES = (
    "workspaces", "workspace_members", "workspace_invites", "methodology_versions", "workbook_imports", "vendors",
    "assessment_runs", "assessments", "search_runs", "sources", "assessment_sources", "source_chunks", "evidence",
    "ai_signals", "ai_providers", "risk_factors", "recommendations", "analyst_reviews", "audit_events",
    "alembic_version",
)


def upgrade() -> None:
    op.create_table(
        "workspaces",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("created_by", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "workspace_members",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("workspace_id", sa.String(32), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.String(64), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("role", sa.String(32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workspace_id", "user_id", name="uq_member_workspace_user"),
    )
    op.create_index("ix_workspace_members_workspace_id", "workspace_members", ["workspace_id"])
    op.create_index("ix_workspace_members_user_id", "workspace_members", ["user_id"])
    op.create_table(
        "workspace_invites",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("workspace_id", sa.String(32), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("role", sa.String(32), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("invited_by", sa.String(120), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("accepted_by", sa.String(64), nullable=True),
    )
    op.create_index("ix_workspace_invites_workspace_id", "workspace_invites", ["workspace_id"])
    op.create_index("ix_workspace_invites_email", "workspace_invites", ["email"])
    op.create_index("ix_workspace_invites_token_hash", "workspace_invites", ["token_hash"], unique=True)

    # Tenant columns, nullable first so existing rows can be backfilled.
    for table in TENANT_TABLES:
        with op.batch_alter_table(table) as b:
            b.add_column(sa.Column("workspace_id", sa.String(32), nullable=True))
    with op.batch_alter_table("audit_events") as b:
        b.add_column(sa.Column("workspace_id", sa.String(32), nullable=True))
    with op.batch_alter_table("workbook_imports") as b:
        b.add_column(sa.Column("file_bytes", sa.LargeBinary(), nullable=True))
        b.add_column(sa.Column("uploaded_by", sa.String(120), nullable=True))
        b.alter_column("stored_path", existing_type=sa.String(500), nullable=True)
    with op.batch_alter_table("assessments") as b:
        b.add_column(sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"))

    conn = op.get_bind()
    # Offline (--sql) generation targets a fresh database: nothing to backfill.
    has_data = (not context.is_offline_mode()
                and any(conn.execute(sa.text(f"SELECT 1 FROM {t} LIMIT 1")).first() for t in TENANT_TABLES))
    if has_data:
        ws_id = uuid.uuid4().hex
        conn.execute(sa.text("INSERT INTO workspaces (id, name, created_by, created_at) "
                             "VALUES (:id, 'Default workspace', 'migration', CURRENT_TIMESTAMP)"), {"id": ws_id})
        for table in (*TENANT_TABLES, "audit_events"):
            conn.execute(sa.text(f"UPDATE {table} SET workspace_id = :id WHERE workspace_id IS NULL"), {"id": ws_id})

    op.drop_index("ix_methodology_versions_content_hash", table_name="methodology_versions")
    op.create_index("ix_methodology_versions_content_hash", "methodology_versions", ["content_hash"])
    for table in TENANT_TABLES:
        with op.batch_alter_table(table) as b:
            b.alter_column("workspace_id", existing_type=sa.String(32), nullable=False)
            b.create_foreign_key(f"fk_{table}_workspace", "workspaces", ["workspace_id"], ["id"], ondelete="CASCADE")
        op.create_index(f"ix_{table}_workspace_id", table, ["workspace_id"])
    with op.batch_alter_table("methodology_versions") as b:
        b.create_unique_constraint("uq_methodology_workspace_hash", ["workspace_id", "content_hash"])
    op.create_index("ix_audit_events_workspace_id", "audit_events", ["workspace_id"])

    if op.get_context().dialect.name == "postgresql":
        for table in ALL_TABLES:
            op.execute(f'ALTER TABLE public."{table}" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    conn = op.get_bind()
    if conn.dialect.name == "postgresql":
        for table in ALL_TABLES:
            op.execute(f'ALTER TABLE IF EXISTS public."{table}" DISABLE ROW LEVEL SECURITY')
    op.drop_index("ix_audit_events_workspace_id", table_name="audit_events")
    with op.batch_alter_table("methodology_versions") as b:
        b.drop_constraint("uq_methodology_workspace_hash", type_="unique")
    for table in TENANT_TABLES:
        op.drop_index(f"ix_{table}_workspace_id", table_name=table)
        with op.batch_alter_table(table) as b:
            b.drop_constraint(f"fk_{table}_workspace", type_="foreignkey")
            b.drop_column("workspace_id")
    op.drop_index("ix_methodology_versions_content_hash", table_name="methodology_versions")
    op.create_index("ix_methodology_versions_content_hash", "methodology_versions", ["content_hash"], unique=True)
    with op.batch_alter_table("assessments") as b:
        b.drop_column("attempts")
    with op.batch_alter_table("workbook_imports") as b:
        b.drop_column("uploaded_by")
        b.drop_column("file_bytes")
    with op.batch_alter_table("audit_events") as b:
        b.drop_column("workspace_id")
    op.drop_table("workspace_invites")
    op.drop_table("workspace_members")
    op.drop_table("workspaces")
