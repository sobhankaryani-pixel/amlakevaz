ALTER TABLE app.properties
    ADD COLUMN IF NOT EXISTS land_frontage_type text
    CHECK (land_frontage_type IN ('تک بر', 'دو بر', 'دو کله'));
