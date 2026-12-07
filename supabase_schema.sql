-- Script SQL completo e endurecido para o Supabase — MDM Hub Tools
-- Execute no SQL Editor do seu projeto Supabase

-- ============================================================================
-- 1. TABELAS DE AUDITORIA E RELATÓRIOS
-- ============================================================================

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    username TEXT NOT NULL CHECK (char_length(trim(username)) > 0),
    action_type TEXT NOT NULL CHECK (char_length(trim(action_type)) > 0),
    corporation_id TEXT,
    payload JSONB,
    status TEXT NOT NULL DEFAULT 'SUCCESS' CHECK (status IN ('SUCCESS', 'FAILED')),
    device_info JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_corp_created
    ON audit_logs (corporation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reports (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    username TEXT NOT NULL CHECK (char_length(trim(username)) > 0),
    tool_type TEXT NOT NULL CHECK (char_length(trim(tool_type)) > 0),
    corporation_id TEXT,
    filter_applied JSONB,
    total_items INTEGER NOT NULL DEFAULT 0 CHECK (total_items >= 0),
    file_url TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reports_corp_created
    ON reports (corporation_id, created_at DESC);

-- ============================================================================
-- 2. TABELAS DE SUPORTE (BUGS CONHECIDOS, CHAMADOS E FEEDBACK)
-- ============================================================================

CREATE TABLE IF NOT EXISTS known_bugs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    bug_code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    description TEXT NOT NULL,
    symptoms TEXT[] NOT NULL DEFAULT '{}',
    workaround_instructions TEXT,
    affected_components TEXT[] NOT NULL DEFAULT '{}',
    severity TEXT NOT NULL CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
    status TEXT NOT NULL DEFAULT 'INVESTIGATING' CHECK (status IN ('INVESTIGATING', 'WORKAROUND_READY', 'IN_DEVELOPMENT', 'AWAITING_RELEASE', 'RESOLVED', 'CLOSED')),
    target_release_version TEXT,
    dev_assigned_at TIMESTAMP WITH TIME ZONE,
    dev_resolved_at TIMESTAMP WITH TIME ZONE,
    dev_lead_time_hours NUMERIC,
    created_by TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_known_bugs_created
    ON known_bugs (created_at DESC);

CREATE TABLE IF NOT EXISTS bug_incidents (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    bug_id UUID REFERENCES known_bugs(id) ON DELETE SET NULL,
    ticket_number TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    environment TEXT NOT NULL,
    corporation_id TEXT NOT NULL,
    corporation_name TEXT NOT NULL,
    reporter_contact TEXT NOT NULL,
    reported_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now()),
    observed_behavior TEXT NOT NULL,
    expected_behavior TEXT NOT NULL,
    evidence_urls TEXT[] NOT NULL DEFAULT '{}',
    affected_devices_count INTEGER NOT NULL DEFAULT 1 CHECK (affected_devices_count >= 0),
    affected_serials TEXT[] NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_ANALYSIS', 'DEV_TEAM', 'RESOLVED', 'CANCELLED')),
    comments JSONB NOT NULL DEFAULT '[]'::jsonb,
    resolution_notes TEXT,
    is_notified BOOLEAN NOT NULL DEFAULT false,
    created_by TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bug_incidents_corp_created
    ON bug_incidents (corporation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS feedbacks (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    feedback_type TEXT NOT NULL CHECK (feedback_type IN ('bug', 'suggestion')),
    sender TEXT NOT NULL,
    description TEXT NOT NULL CHECK (char_length(trim(description)) > 0),
    page_url TEXT,
    device_info JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ============================================================================
-- 3. ROW LEVEL SECURITY (RLS) — TRILHAS IMUTÁVEIS E ACESSO CONTROLADO
-- ============================================================================
-- Nota de Arquitetura Corporativa:
-- Para isolamento criptográfico total no banco, recomenda-se assinar um JWT customizado
-- via Edge Function validando o token do MDM Gateway. Enquanto a integração operar via
-- Publishable/Anon Key, as políticas abaixo garantem imutabilidade da trilha de auditoria
-- (proibindo UPDATE e DELETE em audit_logs e reports) e validação estrita de schema.

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE known_bugs ENABLE ROW LEVEL SECURITY;
ALTER TABLE bug_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedbacks ENABLE ROW LEVEL SECURITY;

-- audit_logs: append-only (sem políticas de UPDATE ou DELETE)
DROP POLICY IF EXISTS "Allow anonymous inserts to audit_logs" ON audit_logs;
CREATE POLICY "Allow inserts to audit_logs" ON audit_logs
    FOR INSERT WITH CHECK (char_length(trim(username)) > 0 AND char_length(trim(action_type)) > 0);

DROP POLICY IF EXISTS "Allow anonymous select from audit_logs" ON audit_logs;
CREATE POLICY "Allow select from audit_logs" ON audit_logs
    FOR SELECT USING (true);

-- reports: append-only (sem políticas de UPDATE ou DELETE)
DROP POLICY IF EXISTS "Allow anonymous inserts to reports" ON reports;
CREATE POLICY "Allow inserts to reports" ON reports
    FOR INSERT WITH CHECK (char_length(trim(username)) > 0 AND total_items >= 0);

DROP POLICY IF EXISTS "Allow anonymous select from reports" ON reports;
CREATE POLICY "Allow select from reports" ON reports
    FOR SELECT USING (true);

-- known_bugs: leitura, inserção e atualização controlada (sem DELETE anônimo)
DROP POLICY IF EXISTS "Allow select known_bugs" ON known_bugs;
CREATE POLICY "Allow select known_bugs" ON known_bugs FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow insert known_bugs" ON known_bugs;
CREATE POLICY "Allow insert known_bugs" ON known_bugs
    FOR INSERT WITH CHECK (char_length(trim(bug_code)) > 0);

DROP POLICY IF EXISTS "Allow update known_bugs" ON known_bugs;
CREATE POLICY "Allow update known_bugs" ON known_bugs
    FOR UPDATE USING (true) WITH CHECK (char_length(trim(bug_code)) > 0);

-- bug_incidents: leitura, inserção e atualização controlada (sem DELETE anônimo)
DROP POLICY IF EXISTS "Allow select bug_incidents" ON bug_incidents;
CREATE POLICY "Allow select bug_incidents" ON bug_incidents FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow insert bug_incidents" ON bug_incidents;
CREATE POLICY "Allow insert bug_incidents" ON bug_incidents
    FOR INSERT WITH CHECK (char_length(trim(ticket_number)) > 0);

DROP POLICY IF EXISTS "Allow update bug_incidents" ON bug_incidents;
CREATE POLICY "Allow update bug_incidents" ON bug_incidents
    FOR UPDATE USING (true) WITH CHECK (char_length(trim(ticket_number)) > 0);

-- feedbacks: somente inserção pelo cliente (leitura restrita ao painel administrativo Supabase)
DROP POLICY IF EXISTS "Allow insert feedbacks" ON feedbacks;
CREATE POLICY "Allow insert feedbacks" ON feedbacks
    FOR INSERT WITH CHECK (char_length(trim(description)) > 0);

-- ============================================================================
-- 4. STORAGE BUCKETS (RELATÓRIOS EXCEL E EVIDÊNCIAS DE CHAMADOS)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'reports',
    'reports',
    true,
    20971520, -- 20 MB máx
    ARRAY['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream']
)
ON CONFLICT (id) DO UPDATE SET
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'evidences',
    'evidences',
    true,
    10485760, -- 10 MB máx por imagem
    ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Allow public uploads to reports bucket" ON storage.objects;
CREATE POLICY "Allow uploads to reports bucket" ON storage.objects
    FOR INSERT WITH CHECK (bucket_id = 'reports');

DROP POLICY IF EXISTS "Allow public select from reports bucket" ON storage.objects;
CREATE POLICY "Allow select from reports bucket" ON storage.objects
    FOR SELECT USING (bucket_id = 'reports');

DROP POLICY IF EXISTS "Allow uploads to evidences bucket" ON storage.objects;
CREATE POLICY "Allow uploads to evidences bucket" ON storage.objects
    FOR INSERT WITH CHECK (bucket_id = 'evidences');

DROP POLICY IF EXISTS "Allow select from evidences bucket" ON storage.objects;
CREATE POLICY "Allow select from evidences bucket" ON storage.objects
    FOR SELECT USING (bucket_id = 'evidences');
