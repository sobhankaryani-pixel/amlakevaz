from backend.tests.test_agency_integration import must, system


def test_region_counts_include_empty_and_all_search_pages(system):
    client, db, _, _ = system
    with db.connection() as conn:
        conn.execute("INSERT INTO app.regions(name,slug) VALUES ('بدون آگهی','R-EMPTY')")
        conn.execute("""
            WITH props AS (
              INSERT INTO app.properties(public_code, property_type_id, region_id, area_m2, status)
              SELECT 'COUNT-'||n,t.id,r.id,200,'آگهی فروش'
              FROM app.property_types t CROSS JOIN app.regions r CROSS JOIN generate_series(1,28) n
              WHERE t.code='raw_land' AND r.slug='R-QA'
              RETURNING id,property_type_id,region_id,public_code
            ), records AS (
              INSERT INTO app.market_records(property_id,record_month,property_type_id,region_id,region_name_snapshot,status)
              SELECT id,'2026-11-01',property_type_id,region_id,'منطقه آزمایشی','published' FROM props
              RETURNING id
            )
            INSERT INTO app.listings(market_record_id, asking_price_toman, status, is_public, published_at)
            SELECT id,5000000000,'published',true,now() FROM records
        """)
        conn.commit()
    rows = must(client.get('/api/public/region-counts'))['items']
    counts = {row['slug']:row['total'] for row in rows}
    assert counts['R-EMPTY'] == 0
    assert counts['R-QA'] == must(client.get('/api/public/search?regions=R-QA'))['total'] == 28
