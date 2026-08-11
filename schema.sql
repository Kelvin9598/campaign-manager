CREATE TABLE IF NOT EXISTS tenants (
    tenant_id VARCHAR(64) PRIMARY KEY,
    shared_secret VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS campaigns (
    campaign_id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    source VARCHAR(32) NOT NULL, -- e.g. 'whatsapp', 'email'
    day_0_template TEXT,
    day_3_template TEXT,
    day_7_template TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS campaign_leads (
    id SERIAL PRIMARY KEY,
    campaign_id VARCHAR(64) REFERENCES campaigns(campaign_id) ON DELETE CASCADE,
    lead_id VARCHAR(64) NOT NULL, -- UUID only (No PII)
    status VARCHAR(32) DEFAULT 'active', -- 'active', 'completed'
    start_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_sent_sequence_day INT DEFAULT -1, -- -1: none, 0, 3, 7
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_campaign_lead UNIQUE (campaign_id, lead_id)
);

CREATE TABLE IF NOT EXISTS lead_reports (
    id SERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    campaign_id VARCHAR(64) REFERENCES campaigns(campaign_id) ON DELETE CASCADE,
    lead_id VARCHAR(64) NOT NULL,
    report_data JSONB NOT NULL,
    received_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS idempotency_logs (
    idempotency_key VARCHAR(64) PRIMARY KEY,
    processed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_campaign_leads_lookup ON campaign_leads(campaign_id, lead_id);
CREATE INDEX IF NOT EXISTS idx_campaign_leads_scheduler ON campaign_leads(status, start_date);
