BEGIN;

ALTER TABLE app.properties
    DROP CONSTRAINT IF EXISTS properties_land_frontage_type_check,
    ADD CONSTRAINT properties_land_frontage_type_check
        CHECK (land_frontage_type IN ('تک بر', 'دو بر', 'دو کله', 'سه بر'));

COMMIT;
