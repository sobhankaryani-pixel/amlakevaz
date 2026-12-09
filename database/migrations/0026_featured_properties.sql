ALTER TABLE app.properties ADD COLUMN IF NOT EXISTS featured_at timestamptz;
CREATE INDEX IF NOT EXISTS properties_featured_at_idx
    ON app.properties (featured_at DESC, id DESC) WHERE featured_at IS NOT NULL;
