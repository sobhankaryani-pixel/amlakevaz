BEGIN;
LOCK TABLE app.regions IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE app.monthly_price_estimates IN SHARE ROW EXCLUSIVE MODE;

-- The migration is deliberately idempotent: a manual re-run must never
-- decrement region codes a second time or merge the new R-23 into R-22.
CREATE TABLE IF NOT EXISTS app.applied_data_migrations (
    migration_key text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE
    r22 app.regions%ROWTYPE;
    r23 app.regions%ROWTYPE;
    normalized22 text;
    normalized23 text;
    merge_ready boolean := false;
BEGIN
    IF EXISTS (
        SELECT 1 FROM app.applied_data_migrations
        WHERE migration_key = '0031_merge_duplicate_region_22_23'
    ) THEN
        RAISE NOTICE 'Migration 0031 already applied; skipping.';
        RETURN;
    END IF;

    SELECT * INTO r22 FROM app.regions WHERE slug='R-22' FOR UPDATE;
    SELECT * INTO r23 FROM app.regions WHERE slug='R-23' FOR UPDATE;

    IF r22.id IS NULL AND r23.id IS NULL THEN
        -- Isolated QA databases intentionally have no production region seed.
        -- Do not fail their migration bootstrap and do not shift unrelated codes.
        RAISE NOTICE 'R-22 and R-23 are absent in this database; skipping region-code migration.';
    ELSIF r22.id IS NULL OR r23.id IS NULL THEN
        RAISE EXCEPTION
            'Only one of R-22/R-23 exists; refusing an unsafe region migration';
    ELSE
        normalized22 := regexp_replace(lower(trim(r22.name)), '[[:space:][:punct:]]+', '', 'g');
        normalized23 := regexp_replace(lower(trim(r23.name)), '[[:space:][:punct:]]+', '', 'g');
        IF normalized22 <> normalized23 THEN
            RAISE EXCEPTION
                'R-22 and R-23 names differ (%, %); refusing an unsafe merge',
                r22.name, r23.name;
        END IF;
        merge_ready := true;
    END IF;

    IF merge_ready THEN
        -- Preserve all monthly prices. On a duplicate month/segment, keep the
        -- newest value; if timestamps tie, keep the canonical R-22 value.
        INSERT INTO app.monthly_price_estimates
            (period,segment,region_key,value_toman,updated_at)
        SELECT period,segment,'R-22',value_toman,updated_at
        FROM app.monthly_price_estimates
        WHERE region_key='R-23'
        ON CONFLICT(period,segment,region_key) DO UPDATE
        SET value_toman=EXCLUDED.value_toman,
            updated_at=EXCLUDED.updated_at
        WHERE EXCLUDED.updated_at > app.monthly_price_estimates.updated_at;

        DELETE FROM app.monthly_price_estimates WHERE region_key='R-23';

        -- Repoint region foreign keys before deleting the duplicate.
        UPDATE app.properties SET region_id=r22.id WHERE region_id=r23.id;
        UPDATE app.market_records SET region_id=r22.id WHERE region_id=r23.id;
        UPDATE app.price_indices SET region_id=r22.id WHERE region_id=r23.id;
        UPDATE app.liquidity_indices SET region_id=r22.id WHERE region_id=r23.id;
        UPDATE app.monthly_stats SET region_id=r22.id WHERE region_id=r23.id;
        UPDATE app.region_rankings SET region_id=r22.id WHERE region_id=r23.id;
        UPDATE app.region_ranking_entries SET region_id=r22.id WHERE region_id=r23.id;
        UPDATE app.manual_price_ranges SET region_id=r22.id WHERE region_id=r23.id;

        -- Preserve neighborhood links, collapsing only exact duplicate names.
        UPDATE app.properties p SET neighborhood_id=keep.id
        FROM app.neighborhoods dup
        JOIN app.neighborhoods keep
          ON keep.region_id=r22.id AND keep.name=dup.name
        WHERE dup.region_id=r23.id AND p.neighborhood_id=dup.id;
        UPDATE app.market_records m SET neighborhood_id=keep.id
        FROM app.neighborhoods dup
        JOIN app.neighborhoods keep
          ON keep.region_id=r22.id AND keep.name=dup.name
        WHERE dup.region_id=r23.id AND m.neighborhood_id=dup.id;
        DELETE FROM app.neighborhoods dup
        USING app.neighborhoods keep
        WHERE dup.region_id=r23.id
          AND keep.region_id=r22.id
          AND keep.name=dup.name;
        UPDATE app.neighborhoods SET region_id=r22.id WHERE region_id=r23.id;

        UPDATE app.property_submissions
        SET details=jsonb_set(details,'{region_key}','"R-22"'::jsonb)
        WHERE details->>'region_key'='R-23';
        UPDATE app.agency_files
        SET details=jsonb_set(details,'{region_key}','"R-22"'::jsonb)
        WHERE details->>'region_key'='R-23';
        UPDATE app.agency_requests
        SET details=jsonb_set(details,'{region_key}','"R-22"'::jsonb)
        WHERE details->>'region_key'='R-23';

        DELETE FROM app.regions WHERE slug='R-23';

        -- Shift R-24+ down one with temporary unique slugs to avoid collisions.
        CREATE TEMP TABLE region_code_shift ON COMMIT DROP AS
        SELECT id, slug AS old_slug,
               'TMP-' || substring(slug FROM 3) AS temp_slug,
               'R-' || lpad((substring(slug FROM 3)::integer - 1)::text,2,'0') AS new_slug
        FROM app.regions
        WHERE slug ~ '^R-[0-9]+$'
          AND substring(slug FROM 3)::integer >= 24;

        UPDATE app.regions r
        SET slug=s.temp_slug
        FROM region_code_shift s
        WHERE r.id=s.id;

        UPDATE app.monthly_price_estimates p
        SET region_key=s.temp_slug
        FROM region_code_shift s
        WHERE p.region_key=s.old_slug;
        UPDATE app.property_submissions p
        SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.temp_slug))
        FROM region_code_shift s
        WHERE p.details->>'region_key'=s.old_slug;
        UPDATE app.agency_files p
        SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.temp_slug))
        FROM region_code_shift s
        WHERE p.details->>'region_key'=s.old_slug;
        UPDATE app.agency_requests p
        SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.temp_slug))
        FROM region_code_shift s
        WHERE p.details->>'region_key'=s.old_slug;

        UPDATE app.regions r
        SET slug=s.new_slug
        FROM region_code_shift s
        WHERE r.id=s.id;

        UPDATE app.monthly_price_estimates p
        SET region_key=s.new_slug
        FROM region_code_shift s
        WHERE p.region_key=s.temp_slug;
        UPDATE app.property_submissions p
        SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.new_slug))
        FROM region_code_shift s
        WHERE p.details->>'region_key'=s.temp_slug;
        UPDATE app.agency_files p
        SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.new_slug))
        FROM region_code_shift s
        WHERE p.details->>'region_key'=s.temp_slug;
        UPDATE app.agency_requests p
        SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.new_slug))
        FROM region_code_shift s
        WHERE p.details->>'region_key'=s.temp_slug;
    END IF;

    INSERT INTO app.applied_data_migrations(migration_key)
    VALUES ('0031_merge_duplicate_region_22_23')
    ON CONFLICT(migration_key) DO NOTHING;
END $$;

COMMIT;
