BEGIN;
LOCK TABLE app.regions IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE app.monthly_price_estimates IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
    r22 app.regions%ROWTYPE;
    r23 app.regions%ROWTYPE;
BEGIN
    SELECT * INTO r22 FROM app.regions WHERE slug='R-22' FOR UPDATE;
    SELECT * INTO r23 FROM app.regions WHERE slug='R-23' FOR UPDATE;
    IF r22.id IS NULL OR r23.id IS NULL THEN
        RAISE EXCEPTION 'Expected both R-22 and R-23 to exist; no region codes were changed';
    END IF;
    IF regexp_replace(lower(trim(r22.name)), '[[:space:]]+', '', 'g') <>
       regexp_replace(lower(trim(r23.name)), '[[:space:]]+', '', 'g') THEN
        RAISE EXCEPTION 'R-22 and R-23 names differ (%, %); refusing an unsafe merge', r22.name, r23.name;
    END IF;
END $$;

-- Keep both records' history: when both codes have a price for the same month,
-- retain the most recently updated value, then remove the duplicate key.
INSERT INTO app.monthly_price_estimates(period,segment,region_key,value_toman,updated_at)
SELECT period,segment,'R-22',value_toman,updated_at
FROM app.monthly_price_estimates WHERE region_key='R-23'
ON CONFLICT(period,segment,region_key) DO UPDATE
SET value_toman=EXCLUDED.value_toman, updated_at=EXCLUDED.updated_at
WHERE EXCLUDED.updated_at > app.monthly_price_estimates.updated_at;
DELETE FROM app.monthly_price_estimates WHERE region_key='R-23';

-- Repoint region foreign keys to the canonical R-22 row. Any conflicting
-- uniqueness constraint aborts the transaction instead of discarding records.
DO $$
DECLARE
    canonical_id uuid;
    duplicate_id uuid;
BEGIN
    SELECT id INTO canonical_id FROM app.regions WHERE slug='R-22';
    SELECT id INTO duplicate_id FROM app.regions WHERE slug='R-23';
    UPDATE app.properties SET region_id=canonical_id WHERE region_id=duplicate_id;
    UPDATE app.market_records SET region_id=canonical_id WHERE region_id=duplicate_id;
    UPDATE app.price_indices SET region_id=canonical_id WHERE region_id=duplicate_id;
    UPDATE app.liquidity_indices SET region_id=canonical_id WHERE region_id=duplicate_id;
    UPDATE app.monthly_stats SET region_id=canonical_id WHERE region_id=duplicate_id;
    UPDATE app.region_rankings SET region_id=canonical_id WHERE region_id=duplicate_id;
    UPDATE app.region_ranking_entries SET region_id=canonical_id WHERE region_id=duplicate_id;
    UPDATE app.manual_price_ranges SET region_id=canonical_id WHERE region_id=duplicate_id;

    -- Preserve neighborhood links while collapsing duplicate neighborhood names.
    UPDATE app.properties p SET neighborhood_id=keep.id
    FROM app.neighborhoods dup
    JOIN app.neighborhoods keep ON keep.region_id=canonical_id AND keep.name=dup.name
    WHERE dup.region_id=duplicate_id AND p.neighborhood_id=dup.id;
    UPDATE app.market_records m SET neighborhood_id=keep.id
    FROM app.neighborhoods dup
    JOIN app.neighborhoods keep ON keep.region_id=canonical_id AND keep.name=dup.name
    WHERE dup.region_id=duplicate_id AND m.neighborhood_id=dup.id;
    DELETE FROM app.neighborhoods dup USING app.neighborhoods keep
      WHERE dup.region_id=duplicate_id AND keep.region_id=canonical_id AND keep.name=dup.name;
    UPDATE app.neighborhoods SET region_id=canonical_id WHERE region_id=duplicate_id;
END $$;

UPDATE app.property_submissions SET details=jsonb_set(details,'{region_key}','"R-22"'::jsonb)
 WHERE details->>'region_key'='R-23';
UPDATE app.agency_files SET details=jsonb_set(details,'{region_key}','"R-22"'::jsonb)
 WHERE details->>'region_key'='R-23';
UPDATE app.agency_requests SET details=jsonb_set(details,'{region_key}','"R-22"'::jsonb)
 WHERE details->>'region_key'='R-23';
DELETE FROM app.regions WHERE slug='R-23';

-- Shift every region numbered 24+ down by one using temporary unique slugs.
CREATE TEMP TABLE region_code_shift ON COMMIT DROP AS
SELECT id, slug AS old_slug,
       'TMP-' || substring(slug FROM 3) AS temp_slug,
       'R-' || lpad((substring(slug FROM 3)::integer - 1)::text,2,'0') AS new_slug
FROM app.regions WHERE slug ~ '^R-[0-9]+$' AND substring(slug FROM 3)::integer >= 24;
UPDATE app.regions r SET slug=s.temp_slug FROM region_code_shift s WHERE r.id=s.id;
UPDATE app.monthly_price_estimates p SET region_key=s.temp_slug FROM region_code_shift s WHERE p.region_key=s.old_slug;
UPDATE app.property_submissions p SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.temp_slug))
 FROM region_code_shift s WHERE p.details->>'region_key'=s.old_slug;
UPDATE app.agency_files p SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.temp_slug))
 FROM region_code_shift s WHERE p.details->>'region_key'=s.old_slug;
UPDATE app.agency_requests p SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.temp_slug))
 FROM region_code_shift s WHERE p.details->>'region_key'=s.old_slug;
UPDATE app.regions r SET slug=s.new_slug FROM region_code_shift s WHERE r.id=s.id;
UPDATE app.monthly_price_estimates p SET region_key=s.new_slug FROM region_code_shift s WHERE p.region_key=s.temp_slug;
UPDATE app.property_submissions p SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.new_slug))
 FROM region_code_shift s WHERE p.details->>'region_key'=s.temp_slug;
UPDATE app.agency_files p SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.new_slug))
 FROM region_code_shift s WHERE p.details->>'region_key'=s.temp_slug;
UPDATE app.agency_requests p SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.new_slug))
 FROM region_code_shift s WHERE p.details->>'region_key'=s.temp_slug;

COMMIT;
