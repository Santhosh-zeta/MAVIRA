-- MAVIRA database schema (Alembic revisions 0001 + 0002), generated with:
--   cd backend && DB_SCHEMA=mavira alembic upgrade head --sql
-- Every MAVIRA table lives in its own "mavira" schema, so this database can be
-- shared with other apps without name clashes. Set DB_SCHEMA=mavira on the API.
-- Apply with `supabase db push`, or paste into the Supabase SQL editor once.
-- It records alembic_version, so later `alembic upgrade head` runs continue from here.
-- Every table has row level security on and no policies, and the schema is not
-- exposed through the Data API: only the MAVIRA API (connecting as the database
-- owner) can read or write them.

BEGIN;

CREATE SCHEMA IF NOT EXISTS "mavira";

SET search_path TO "mavira";

CREATE TABLE mavira.alembic_version (
    version_num VARCHAR(32) NOT NULL, 
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);

-- Running upgrade  -> 0001

CREATE TABLE audit_events (
    id VARCHAR(32) NOT NULL, 
    run_id VARCHAR(32), 
    assessment_id VARCHAR(32), 
    actor VARCHAR(120) NOT NULL, 
    event_type VARCHAR(64) NOT NULL, 
    detail JSON NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    PRIMARY KEY (id)
);

CREATE INDEX ix_audit_events_assessment_id ON audit_events (assessment_id);

CREATE INDEX ix_audit_events_created_at ON audit_events (created_at);

CREATE INDEX ix_audit_events_event_type ON audit_events (event_type);

CREATE INDEX ix_audit_events_run_id ON audit_events (run_id);

CREATE TABLE methodology_versions (
    id VARCHAR(32) NOT NULL, 
    version VARCHAR(32) NOT NULL, 
    content_hash VARCHAR(64) NOT NULL, 
    config JSON NOT NULL, 
    yaml_text TEXT NOT NULL, 
    is_active BOOLEAN NOT NULL, 
    created_by VARCHAR(120) NOT NULL, 
    note TEXT, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_methodology_versions_content_hash ON methodology_versions (content_hash);

CREATE INDEX ix_methodology_versions_is_active ON methodology_versions (is_active);

CREATE TABLE sources (
    id VARCHAR(32) NOT NULL, 
    url TEXT NOT NULL, 
    url_hash VARCHAR(64) NOT NULL, 
    domain VARCHAR(255) NOT NULL, 
    title TEXT, 
    source_type VARCHAR(64), 
    reliability_level VARCHAR(16), 
    reliability_score FLOAT, 
    published_date DATE, 
    retrieved_at TIMESTAMP WITH TIME ZONE, 
    content TEXT, 
    content_hash VARCHAR(64), 
    collection_method VARCHAR(16) NOT NULL, 
    cache_origin TEXT, 
    status VARCHAR(24) NOT NULL, 
    http_status INTEGER, 
    etag VARCHAR(255), 
    last_modified VARCHAR(64), 
    error TEXT, 
    PRIMARY KEY (id)
);

CREATE INDEX ix_sources_content_hash ON sources (content_hash);

CREATE INDEX ix_sources_domain ON sources (domain);

CREATE UNIQUE INDEX ix_sources_url_hash ON sources (url_hash);

CREATE TABLE workbook_imports (
    id VARCHAR(32) NOT NULL, 
    filename VARCHAR(255) NOT NULL, 
    file_sha256 VARCHAR(64) NOT NULL, 
    stored_path VARCHAR(500) NOT NULL, 
    sheet_name VARCHAR(120) NOT NULL, 
    header_row INTEGER NOT NULL, 
    column_map JSON NOT NULL, 
    validation JSON NOT NULL, 
    vendor_count INTEGER NOT NULL, 
    status VARCHAR(24) NOT NULL, 
    uploaded_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    PRIMARY KEY (id)
);

CREATE INDEX ix_workbook_imports_file_sha256 ON workbook_imports (file_sha256);

CREATE TABLE assessment_runs (
    id VARCHAR(32) NOT NULL, 
    import_id VARCHAR(32) NOT NULL, 
    parent_run_id VARCHAR(32), 
    status VARCHAR(24) NOT NULL, 
    osint_mode VARCHAR(16) NOT NULL, 
    search_provider VARCHAR(32) NOT NULL, 
    analyzer VARCHAR(80) NOT NULL, 
    model_name VARCHAR(120), 
    prompt_version VARCHAR(40), 
    methodology_version_id VARCHAR(32) NOT NULL, 
    methodology_version VARCHAR(64) NOT NULL, 
    triggered_by VARCHAR(120) NOT NULL, 
    vendor_scope JSON, 
    total_vendors INTEGER NOT NULL, 
    completed_vendors INTEGER NOT NULL, 
    failed_vendors INTEGER NOT NULL, 
    errors JSON NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    started_at TIMESTAMP WITH TIME ZONE, 
    completed_at TIMESTAMP WITH TIME ZONE, 
    PRIMARY KEY (id), 
    FOREIGN KEY(import_id) REFERENCES workbook_imports (id) ON DELETE CASCADE, 
    FOREIGN KEY(methodology_version_id) REFERENCES methodology_versions (id)
);

CREATE INDEX ix_assessment_runs_import_id ON assessment_runs (import_id);

CREATE INDEX ix_assessment_runs_status ON assessment_runs (status);

CREATE TABLE source_chunks (
    id VARCHAR(32) NOT NULL, 
    source_id VARCHAR(32) NOT NULL, 
    idx INTEGER NOT NULL, 
    text TEXT NOT NULL, 
    char_start INTEGER NOT NULL, 
    ai_relevant BOOLEAN NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(source_id) REFERENCES sources (id) ON DELETE CASCADE
);

CREATE INDEX ix_source_chunks_source_id ON source_chunks (source_id);

CREATE TABLE vendors (
    id VARCHAR(32) NOT NULL, 
    import_id VARCHAR(32) NOT NULL, 
    vendor_ref VARCHAR(32) NOT NULL, 
    name VARCHAR(255) NOT NULL, 
    description TEXT, 
    service TEXT, 
    category VARCHAR(120), 
    website VARCHAR(255), 
    business_process TEXT, 
    operational_dependency VARCHAR(40), 
    data_classification TEXT, 
    data_volume TEXT, 
    row_number INTEGER NOT NULL, 
    is_example BOOLEAN NOT NULL, 
    raw JSON NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(import_id) REFERENCES workbook_imports (id) ON DELETE CASCADE, 
    CONSTRAINT uq_vendor_import_ref UNIQUE (import_id, vendor_ref)
);

CREATE INDEX ix_vendors_import_id ON vendors (import_id);

CREATE INDEX ix_vendors_vendor_ref ON vendors (vendor_ref);

CREATE TABLE assessments (
    id VARCHAR(32) NOT NULL, 
    run_id VARCHAR(32) NOT NULL, 
    vendor_id VARCHAR(32) NOT NULL, 
    status VARCHAR(24) NOT NULL, 
    stage VARCHAR(48), 
    stage_log JSON NOT NULL, 
    criticality_score FLOAT, 
    criticality_tier VARCHAR(16), 
    criticality_factors JSON, 
    criticality_rationale TEXT, 
    depth_tier VARCHAR(16), 
    depth_plan JSON, 
    ai_usage VARCHAR(16), 
    ai_confidence FLOAT, 
    ai_types JSON, 
    ai_usage_summary TEXT, 
    ai_usage_basis TEXT, 
    provider_status VARCHAR(32), 
    negative_evidence JSON, 
    evidence_strength_level VARCHAR(16), 
    top_evidence_strength FLOAT, 
    risk_score FLOAT, 
    risk_class VARCHAR(20), 
    risk_rationale TEXT, 
    risk_inputs JSON, 
    human_review_required BOOLEAN NOT NULL, 
    review_status VARCHAR(32) NOT NULL, 
    errors JSON NOT NULL, 
    started_at TIMESTAMP WITH TIME ZONE, 
    completed_at TIMESTAMP WITH TIME ZONE, 
    PRIMARY KEY (id), 
    FOREIGN KEY(run_id) REFERENCES assessment_runs (id) ON DELETE CASCADE, 
    FOREIGN KEY(vendor_id) REFERENCES vendors (id) ON DELETE CASCADE, 
    CONSTRAINT uq_assessment_run_vendor UNIQUE (run_id, vendor_id)
);

CREATE INDEX ix_assessments_ai_usage ON assessments (ai_usage);

CREATE INDEX ix_assessments_criticality_tier ON assessments (criticality_tier);

CREATE INDEX ix_assessments_risk_class ON assessments (risk_class);

CREATE INDEX ix_assessments_run_id ON assessments (run_id);

CREATE INDEX ix_assessments_status ON assessments (status);

CREATE INDEX ix_assessments_vendor_id ON assessments (vendor_id);

CREATE TABLE analyst_reviews (
    id VARCHAR(32) NOT NULL, 
    assessment_id VARCHAR(32) NOT NULL, 
    decision VARCHAR(32) NOT NULL, 
    analyst VARCHAR(120) NOT NULL, 
    reason TEXT, 
    overrides JSON, 
    original_snapshot JSON NOT NULL, 
    reassessment_run_id VARCHAR(32), 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assessment_id) REFERENCES assessments (id) ON DELETE CASCADE
);

CREATE INDEX ix_analyst_reviews_assessment_id ON analyst_reviews (assessment_id);

CREATE TABLE assessment_sources (
    id VARCHAR(32) NOT NULL, 
    assessment_id VARCHAR(32) NOT NULL, 
    source_id VARCHAR(32) NOT NULL, 
    category VARCHAR(48), 
    from_cache BOOLEAN NOT NULL, 
    ai_relevant_chunks INTEGER NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assessment_id) REFERENCES assessments (id) ON DELETE CASCADE, 
    FOREIGN KEY(source_id) REFERENCES sources (id) ON DELETE CASCADE, 
    CONSTRAINT uq_assessment_source UNIQUE (assessment_id, source_id)
);

CREATE INDEX ix_assessment_sources_assessment_id ON assessment_sources (assessment_id);

CREATE INDEX ix_assessment_sources_source_id ON assessment_sources (source_id);

CREATE TABLE evidence (
    id VARCHAR(32) NOT NULL, 
    assessment_id VARCHAR(32) NOT NULL, 
    source_id VARCHAR(32) NOT NULL, 
    claim TEXT NOT NULL, 
    exact_excerpt TEXT NOT NULL, 
    excerpt_start INTEGER, 
    excerpt_end INTEGER, 
    validation_status VARCHAR(16) NOT NULL, 
    rejection_reason TEXT, 
    nature VARCHAR(32), 
    ai_types JSON, 
    interpretation TEXT, 
    directness VARCHAR(32), 
    service_relevance FLOAT, 
    strength_score FLOAT, 
    strength_level VARCHAR(16), 
    strength_breakdown JSON, 
    confidence FLOAT, 
    proposed_by VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assessment_id) REFERENCES assessments (id) ON DELETE CASCADE, 
    FOREIGN KEY(source_id) REFERENCES sources (id)
);

CREATE INDEX ix_evidence_assessment_id ON evidence (assessment_id);

CREATE INDEX ix_evidence_assessment_status ON evidence (assessment_id, validation_status);

CREATE INDEX ix_evidence_source_id ON evidence (source_id);

CREATE TABLE recommendations (
    id VARCHAR(32) NOT NULL, 
    assessment_id VARCHAR(32) NOT NULL, 
    rule_id VARCHAR(64) NOT NULL, 
    priority VARCHAR(4) NOT NULL, 
    category VARCHAR(32) NOT NULL, 
    action TEXT NOT NULL, 
    due_in_days INTEGER NOT NULL, 
    grounded_on JSON NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assessment_id) REFERENCES assessments (id) ON DELETE CASCADE
);

CREATE INDEX ix_recommendations_assessment_id ON recommendations (assessment_id);

CREATE TABLE risk_factors (
    id VARCHAR(32) NOT NULL, 
    assessment_id VARCHAR(32) NOT NULL, 
    category VARCHAR(40) NOT NULL, 
    score FLOAT NOT NULL, 
    weight FLOAT NOT NULL, 
    contribution FLOAT NOT NULL, 
    status VARCHAR(40) NOT NULL, 
    rationale TEXT NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assessment_id) REFERENCES assessments (id) ON DELETE CASCADE
);

CREATE INDEX ix_risk_factors_assessment_id ON risk_factors (assessment_id);

CREATE TABLE search_runs (
    id VARCHAR(32) NOT NULL, 
    assessment_id VARCHAR(32) NOT NULL, 
    category VARCHAR(48) NOT NULL, 
    query TEXT NOT NULL, 
    provider VARCHAR(32) NOT NULL, 
    status VARCHAR(24) NOT NULL, 
    result_count INTEGER NOT NULL, 
    latency_ms INTEGER, 
    error TEXT, 
    executed_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assessment_id) REFERENCES assessments (id) ON DELETE CASCADE
);

CREATE INDEX ix_search_runs_assessment_id ON search_runs (assessment_id);

CREATE TABLE ai_providers (
    id VARCHAR(32) NOT NULL, 
    assessment_id VARCHAR(32) NOT NULL, 
    evidence_id VARCHAR(32) NOT NULL, 
    provider_name VARCHAR(120) NOT NULL, 
    provider_type VARCHAR(48) NOT NULL, 
    confidence FLOAT NOT NULL, 
    service_linkage VARCHAR(32) NOT NULL, 
    evidence_excerpt TEXT NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assessment_id) REFERENCES assessments (id) ON DELETE CASCADE, 
    FOREIGN KEY(evidence_id) REFERENCES evidence (id) ON DELETE CASCADE
);

CREATE INDEX ix_ai_providers_assessment_id ON ai_providers (assessment_id);

CREATE TABLE ai_signals (
    id VARCHAR(32) NOT NULL, 
    assessment_id VARCHAR(32) NOT NULL, 
    evidence_id VARCHAR(32) NOT NULL, 
    nature VARCHAR(32) NOT NULL, 
    ai_type VARCHAR(48) NOT NULL, 
    exposure FLOAT NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assessment_id) REFERENCES assessments (id) ON DELETE CASCADE, 
    FOREIGN KEY(evidence_id) REFERENCES evidence (id) ON DELETE CASCADE
);

CREATE INDEX ix_ai_signals_assessment_id ON ai_signals (assessment_id);

CREATE INDEX ix_ai_signals_evidence_id ON ai_signals (evidence_id);

INSERT INTO mavira.alembic_version (version_num) VALUES ('0001') RETURNING mavira.alembic_version.version_num;

-- Running upgrade 0001 -> 0002

CREATE TABLE workspaces (
    id VARCHAR(32) NOT NULL, 
    name VARCHAR(120) NOT NULL, 
    created_by VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    PRIMARY KEY (id)
);

CREATE TABLE workspace_members (
    id VARCHAR(32) NOT NULL, 
    workspace_id VARCHAR(32) NOT NULL, 
    user_id VARCHAR(64) NOT NULL, 
    email VARCHAR(320) NOT NULL, 
    display_name VARCHAR(120) NOT NULL, 
    role VARCHAR(32) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    CONSTRAINT uq_member_workspace_user UNIQUE (workspace_id, user_id), 
    FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE
);

CREATE INDEX ix_workspace_members_workspace_id ON workspace_members (workspace_id);

CREATE INDEX ix_workspace_members_user_id ON workspace_members (user_id);

CREATE TABLE workspace_invites (
    id VARCHAR(32) NOT NULL, 
    workspace_id VARCHAR(32) NOT NULL, 
    email VARCHAR(320) NOT NULL, 
    role VARCHAR(32) NOT NULL, 
    token_hash VARCHAR(64) NOT NULL, 
    invited_by VARCHAR(120) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    accepted_at TIMESTAMP WITH TIME ZONE, 
    accepted_by VARCHAR(64), 
    PRIMARY KEY (id), 
    FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE
);

CREATE INDEX ix_workspace_invites_workspace_id ON workspace_invites (workspace_id);

CREATE INDEX ix_workspace_invites_email ON workspace_invites (email);

CREATE UNIQUE INDEX ix_workspace_invites_token_hash ON workspace_invites (token_hash);

ALTER TABLE workbook_imports ADD COLUMN workspace_id VARCHAR(32);

ALTER TABLE assessment_runs ADD COLUMN workspace_id VARCHAR(32);

ALTER TABLE methodology_versions ADD COLUMN workspace_id VARCHAR(32);

ALTER TABLE audit_events ADD COLUMN workspace_id VARCHAR(32);

ALTER TABLE workbook_imports ADD COLUMN file_bytes BYTEA;

ALTER TABLE workbook_imports ADD COLUMN uploaded_by VARCHAR(120);

ALTER TABLE workbook_imports ALTER COLUMN stored_path DROP NOT NULL;

ALTER TABLE assessments ADD COLUMN attempts INTEGER DEFAULT '0' NOT NULL;

DROP INDEX ix_methodology_versions_content_hash;

CREATE INDEX ix_methodology_versions_content_hash ON methodology_versions (content_hash);

ALTER TABLE workbook_imports ALTER COLUMN workspace_id SET NOT NULL;

ALTER TABLE workbook_imports ADD CONSTRAINT fk_workbook_imports_workspace FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

CREATE INDEX ix_workbook_imports_workspace_id ON workbook_imports (workspace_id);

ALTER TABLE assessment_runs ALTER COLUMN workspace_id SET NOT NULL;

ALTER TABLE assessment_runs ADD CONSTRAINT fk_assessment_runs_workspace FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

CREATE INDEX ix_assessment_runs_workspace_id ON assessment_runs (workspace_id);

ALTER TABLE methodology_versions ALTER COLUMN workspace_id SET NOT NULL;

ALTER TABLE methodology_versions ADD CONSTRAINT fk_methodology_versions_workspace FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

CREATE INDEX ix_methodology_versions_workspace_id ON methodology_versions (workspace_id);

ALTER TABLE methodology_versions ADD CONSTRAINT uq_methodology_workspace_hash UNIQUE (workspace_id, content_hash);

CREATE INDEX ix_audit_events_workspace_id ON audit_events (workspace_id);

ALTER TABLE "workspaces" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "workspace_members" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "workspace_invites" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "methodology_versions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "workbook_imports" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "vendors" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "assessment_runs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "assessments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "search_runs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "sources" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "assessment_sources" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "source_chunks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "evidence" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "ai_signals" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "ai_providers" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "risk_factors" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "recommendations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "analyst_reviews" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "alembic_version" ENABLE ROW LEVEL SECURITY;

UPDATE mavira.alembic_version SET version_num='0002' WHERE mavira.alembic_version.version_num = '0001';

COMMIT;


RESET search_path;
