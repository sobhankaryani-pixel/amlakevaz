BEGIN;

ALTER TABLE app.properties ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
LOCK TABLE app.regions IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE region_code_changes ON COMMIT DROP AS
WITH current_max AS (
    SELECT COALESCE(max(substring(slug FROM 3)::numeric), 0) AS last_code
    FROM app.regions
    WHERE slug ~ '^R-[0-9]+$'
), numbered AS (
    SELECT id, slug AS old_code,
           (last_code + row_number() OVER (ORDER BY created_at, id))::text AS next_code
    FROM app.regions CROSS JOIN current_max
    WHERE slug ~ '^R-[0-9a-f]{20}$' AND slug !~ '^R-[0-9]+$'
)
SELECT id, old_code, 'R-' || lpad(next_code, greatest(2, length(next_code)), '0') AS new_code
FROM numbered;

UPDATE app.regions r SET slug=changes.new_code
FROM region_code_changes changes WHERE r.id=changes.id;

UPDATE app.monthly_price_estimates p SET region_key=changes.new_code
FROM region_code_changes changes WHERE p.region_key=changes.old_code;

UPDATE app.property_submissions p SET details=jsonb_set(p.details,'{region_key}',to_jsonb(changes.new_code))
FROM region_code_changes changes WHERE p.details->>'region_key'=changes.old_code;

UPDATE app.agency_files p SET details=jsonb_set(p.details,'{region_key}',to_jsonb(changes.new_code))
FROM region_code_changes changes WHERE p.details->>'region_key'=changes.old_code;

UPDATE app.agency_requests p SET details=jsonb_set(p.details,'{region_key}',to_jsonb(changes.new_code))
FROM region_code_changes changes WHERE p.details->>'region_key'=changes.old_code;

COMMIT;
