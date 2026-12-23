BEGIN;
LOCK TABLE app.regions IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE app.monthly_price_estimates IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS app.applied_data_migrations (
    migration_key text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE
    canonical app.regions%ROWTYPE;
    duplicate app.regions%ROWTYPE;
    match_count integer;
    duplicate_code integer;
    old_slug text;
    temp_slug text;
    new_slug text;
BEGIN
    IF EXISTS (SELECT 1 FROM app.applied_data_migrations
               WHERE migration_key='0031_merge_duplicate_region_22_23') THEN
        RAISE NOTICE 'Migration 0031 already applied; skipping.';
        RETURN;
    END IF;

    SELECT * INTO canonical FROM app.regions WHERE slug='R-22' FOR UPDATE;

    IF canonical.id IS NULL THEN
        -- Empty isolated test database: no production region rows to migrate.
        IF NOT EXISTS (SELECT 1 FROM app.regions WHERE slug ~ '^R-[0-9]+$') THEN
            RAISE NOTICE 'No numbered regions seeded; skipping region migration.';
            INSERT INTO app.applied_data_migrations(migration_key)
            VALUES ('0031_merge_duplicate_region_22_23');
            RETURN;
        END IF;
        RAISE EXCEPTION 'Canonical region R-22 is missing; refusing region migration';
    END IF;

    -- Find the duplicate by its normalized name, not by assuming its slug is R-23.
    -- R-23 may be a valid independent region (e.g. پایین استخر).
    SELECT count(*) INTO match_count
    FROM app.regions r
    WHERE r.id <> canonical.id
      AND regexp_replace(lower(trim(r.name)), '[[:space:][:punct:]]+', '', 'g')
          = regexp_replace(lower(trim(canonical.name)), '[[:space:][:punct:]]+', '', 'g')
      AND r.slug ~ '^R-[0-9]+$';

    IF match_count = 0 THEN
        RAISE EXCEPTION
          'No duplicate of canonical region R-22 (%) was found; no region codes changed',
          canonical.name;
    ELSIF match_count > 1 THEN
        RAISE EXCEPTION
          'More than one duplicate of R-22 (%) was found; manual review required',
          canonical.name;
    END IF;

    SELECT * INTO duplicate
    FROM app.regions r
    WHERE r.id <> canonical.id
      AND regexp_replace(lower(trim(r.name)), '[[:space:][:punct:]]+', '', 'g')
          = regexp_replace(lower(trim(canonical.name)), '[[:space:][:punct:]]+', '', 'g')
      AND r.slug ~ '^R-[0-9]+$'
    FOR UPDATE;

    duplicate_code := substring(duplicate.slug FROM 3)::integer;
    IF duplicate_code < 24 THEN
        RAISE EXCEPTION
          'Duplicate region is %, expected a removable code 24 or higher; refusing to alter independent low-numbered regions',
          duplicate.slug;
    END IF;

    -- Preserve monthly prices from duplicate. If a month/segment collides,
    -- keep whichever row has the later updated_at; ties keep canonical.
    INSERT INTO app.monthly_price_estimates
        (period,segment,region_key,value_toman,updated_at)
    SELECT period,segment,'R-22',value_toman,updated_at
    FROM app.monthly_price_estimates
    WHERE region_key=duplicate.slug
    ON CONFLICT(period,segment,region_key) DO UPDATE
    SET value_toman=EXCLUDED.value_toman,
        updated_at=EXCLUDED.updated_at
    WHERE EXCLUDED.updated_at > app.monthly_price_estimates.updated_at;
    DELETE FROM app.monthly_price_estimates WHERE region_key=duplicate.slug;

    -- Repoint all known region foreign keys to the canonical R-22 row.
    UPDATE app.properties SET region_id=canonical.id WHERE region_id=duplicate.id;
    UPDATE app.market_records SET region_id=canonical.id WHERE region_id=duplicate.id;
    UPDATE app.price_indices SET region_id=canonical.id WHERE region_id=duplicate.id;
    UPDATE app.liquidity_indices SET region_id=canonical.id WHERE region_id=duplicate.id;
    UPDATE app.monthly_stats SET region_id=canonical.id WHERE region_id=duplicate.id;
    UPDATE app.region_rankings SET region_id=canonical.id WHERE region_id=duplicate.id;
    UPDATE app.region_ranking_entries SET region_id=canonical.id WHERE region_id=duplicate.id;
    UPDATE app.manual_price_ranges SET region_id=canonical.id WHERE region_id=duplicate.id;

    -- Preserve neighborhood links, collapsing exact duplicate names only.
    UPDATE app.properties p SET neighborhood_id=keep.id
    FROM app.neighborhoods dup
    JOIN app.neighborhoods keep
      ON keep.region_id=canonical.id AND keep.name=dup.name
    WHERE dup.region_id=duplicate.id AND p.neighborhood_id=dup.id;
    UPDATE app.market_records m SET neighborhood_id=keep.id
    FROM app.neighborhoods dup
    JOIN app.neighborhoods keep
      ON keep.region_id=canonical.id AND keep.name=dup.name
    WHERE dup.region_id=duplicate.id AND m.neighborhood_id=dup.id;
    DELETE FROM app.neighborhoods dup
    USING app.neighborhoods keep
    WHERE dup.region_id=duplicate.id
      AND keep.region_id=canonical.id
      AND keep.name=dup.name;
    UPDATE app.neighborhoods SET region_id=canonical.id WHERE region_id=duplicate.id;

    UPDATE app.property_submissions
    SET details=jsonb_set(details,'{region_key}',to_jsonb('R-22'::text))
    WHERE details->>'region_key'=duplicate.slug;
    UPDATE app.agency_files
    SET details=jsonb_set(details,'{region_key}',to_jsonb('R-22'::text))
    WHERE details->>'region_key'=duplicate.slug;
    UPDATE app.agency_requests
    SET details=jsonb_set(details,'{region_key}',to_jsonb('R-22'::text))
    WHERE details->>'region_key'=duplicate.slug;

    DELETE FROM app.regions WHERE id=duplicate.id;

    -- Compact only the numeric codes above the row actually removed.
    -- R-23 (including پایین استخر) remains untouched when it is independent.
    CREATE TEMP TABLE region_code_shift ON COMMIT DROP AS
    SELECT id, slug AS old_slug,
           'TMP-' || substring(slug FROM 3) AS temp_slug,
           'R-' || lpad((substring(slug FROM 3)::integer - 1)::text,2,'0') AS new_slug
    FROM app.regions
    WHERE slug ~ '^R-[0-9]+$'
      AND substring(slug FROM 3)::integer > duplicate_code;

    UPDATE app.regions r SET slug=s.temp_slug
    FROM region_code_shift s WHERE r.id=s.id;

    UPDATE app.monthly_price_estimates p SET region_key=s.temp_slug
    FROM region_code_shift s WHERE p.region_key=s.old_slug;
    UPDATE app.property_submissions p
    SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.temp_slug))
    FROM region_code_shift s WHERE p.details->>'region_key'=s.old_slug;
    UPDATE app.agency_files p
    SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.temp_slug))
    FROM region_code_shift s WHERE p.details->>'region_key'=s.old_slug;
    UPDATE app.agency_requests p
    SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.temp_slug))
    FROM region_code_shift s WHERE p.details->>'region_key'=s.old_slug;

    UPDATE app.regions r SET slug=s.new_slug
    FROM region_code_shift s WHERE r.id=s.id;

    UPDATE app.monthly_price_estimates p SET region_key=s.new_slug
    FROM region_code_shift s WHERE p.region_key=s.temp_slug;
    UPDATE app.property_submissions p
    SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.new_slug))
    FROM region_code_shift s WHERE p.details->>'region_key'=s.temp_slug;
    UPDATE app.agency_files p
    SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.new_slug))
    FROM region_code_shift s WHERE p.details->>'region_key'=s.temp_slug;
    UPDATE app.agency_requests p
    SET details=jsonb_set(p.details,'{region_key}',to_jsonb(s.new_slug))
    FROM region_code_shift s WHERE p.details->>'region_key'=s.temp_slug;

    INSERT INTO app.applied_data_migrations(migration_key)
    VALUES ('0031_merge_duplicate_region_22_23');
END $$;

COMMIT;
