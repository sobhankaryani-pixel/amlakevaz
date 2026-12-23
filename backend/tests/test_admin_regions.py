from backend.tests.test_agency_integration import must, system


def test_admin_can_add_a_region_to_the_existing_lists(system):
    client, _, owner, _ = system
    path = "/api/admin/regions"
    assert client.post(path, json={"name": "محله نو"}).status_code == 401
    assert client.post(path, headers=owner, json={"name": "   "}).status_code == 400

    existing = must(client.get("/api/admin/reference", headers=owner))["regions"]
    last = max((int(row["slug"][2:]) for row in existing if row["slug"][2:].isdigit()), default=0)
    region = must(client.post(path, headers=owner, json={"name": "  شهرک   نو  "}), 201)
    assert region["name"] == "شهرک نو"
    assert region["slug"] == f"R-{last+1:02d}"
    assert {**region, "land_price_eligible": True} in must(client.get("/api/admin/reference", headers=owner))["regions"]
    assert {"name": region["name"], "slug": region["slug"]} in must(
        client.get("/api/public/submission-regions")
    )["items"]
    assert client.post(path, headers=owner, json={"name": "شهرك‌نو"}).status_code == 409

    garden_region = must(client.post(path, headers=owner, json={"name": "چدرو"}), 201)
    assert garden_region["slug"] == f"R-{last+2:02d}"
    prices = must(client.get("/api/public/regional-land-prices"))["items"]
    assert any(row["slug"] == region["slug"] and row["value_toman"] is None for row in prices)
    assert {row["slug"] for row in prices if row["category"]=="زمین مسکونی"} == {r["slug"] for r in existing + [region, garden_region] if r["slug"][2:].isdigit() and 1 <= int(r["slug"][2:]) <= 25 and int(r["slug"][2:]) not in (18, 19, 20)}
    assert client.post("/api/admin/index-prices", headers=owner, json={
        "period": "1405/09", "segment": "land_residential",
        "region_key": garden_region["slug"], "value_toman": 10000000,
    }).status_code == 422


def test_sample_rotation_is_persisted_and_does_not_replace_an_uploaded_photo(system):
    client, db, owner, _ = system
    with db.connection() as conn:
        conn.execute("""
            INSERT INTO app.properties (public_code, property_type_id, region_id, area_m2, status, public_notes)
            SELECT 'SAMPLE-QA', t.id, r.id, 200, 'آگهی فروش', 'زمین دو‌بر'
            FROM app.property_types t CROSS JOIN app.regions r WHERE t.code='raw_land' AND r.slug='R-QA'
        """)
        conn.execute("""
            WITH record AS (
                INSERT INTO app.market_records (property_id, record_month, property_type_id, region_id, region_name_snapshot, status)
                SELECT id, '2026-11-01', property_type_id, region_id, 'منطقه آزمایشی', 'published'
                FROM app.properties WHERE public_code='SAMPLE-QA' RETURNING id
            )
            INSERT INTO app.listings (market_record_id, asking_price_toman, status, is_public, published_at)
            SELECT id, 5000000000, 'published', true, now() FROM record
        """)
        conn.commit()

    path = "/api/admin/properties/SAMPLE-QA/sample-photo"
    assert client.post(path).status_code == 401
    assert must(client.post(path, headers=owner))["sample_photo_index"] == 1
    admin_item = must(client.get("/api/admin/properties/direct", headers=owner))["items"][0]
    public_item = must(client.get("/api/public/property-cards"))["items"][0]
    for item in (admin_item, public_item):
        assert item["sample_photo_index"] == 1
        assert item["sample_land_fronts"] == 2
    assert must(client.get("/api/public/properties/SAMPLE-QA"))["item"]["sample_photo_index"] == 1

    with db.connection() as conn:
        conn.execute("""
            UPDATE app.properties SET media='[{"kind":"image","url":"https://example.invalid/listing.webp"}]'
            WHERE public_code='SAMPLE-QA'
        """)
        conn.commit()
    assert client.post(path, headers=owner).status_code == 409

    delete_path = "/api/admin/properties/SAMPLE-QA"
    assert client.delete(delete_path).status_code == 401
    assert must(client.delete(delete_path, headers=owner))["ok"]
    assert must(client.delete(delete_path, headers=owner))["ok"]
    assert must(client.get("/api/admin/properties/direct", headers=owner))["items"] == []
    assert must(client.get("/api/public/property-cards"))["items"] == []
    assert client.get("/api/public/properties/SAMPLE-QA").status_code == 404
    with db.connection() as conn:
        assert conn.execute("SELECT deleted_at FROM app.properties WHERE public_code='SAMPLE-QA'").fetchone()["deleted_at"]


def test_featured_order_matches_admin_and_public_after_moves(system):
    client, db, owner, _ = system
    with db.connection() as conn:
        conn.execute("""
            WITH properties AS (
                INSERT INTO app.properties(public_code, property_type_id, region_id, area_m2, status)
                SELECT codes.code,t.id,r.id,200,'آگهی فروش'
                FROM (VALUES ('FEATURE-A'),('FEATURE-B'),('FEATURE-C')) codes(code)
                CROSS JOIN app.property_types t CROSS JOIN app.regions r
                WHERE t.code='raw_land' AND r.slug='R-QA'
                RETURNING id,property_type_id,region_id
            ), records AS (
                INSERT INTO app.market_records(property_id,record_month,property_type_id,region_id,region_name_snapshot,status)
                SELECT id,CURRENT_DATE,property_type_id,region_id,'منطقه آزمایشی','published' FROM properties
                RETURNING id
            )
            INSERT INTO app.listings(market_record_id,asking_price_toman,status,is_public,published_at)
            SELECT id,5000000000,'published',true,now() FROM records
        """)
        conn.commit()

    def feature(code, enabled=True, **extra):
        return must(client.put(f'/api/admin/properties/{code}/featured', headers=owner,
                               json={'enabled': enabled, **extra}))

    def assert_order(*codes):
        public = must(client.get('/api/public/property-cards?featured=true'))['items']
        assert [row['public_code'] for row in public] == list(codes)
        admin = must(client.get('/api/admin/properties/direct?sort=featured&direction=asc',
                                headers=owner))['items']
        assert [(row['public_code'],row['featured_rank']) for row in admin
                if row['featured_rank'] is not None] == list(zip(codes,range(1,len(codes)+1)))

    feature('FEATURE-A')
    feature('FEATURE-B')
    assert_order('FEATURE-B','FEATURE-A')
    assert feature('FEATURE-A', position=1)['position'] == 1
    assert_order('FEATURE-A','FEATURE-B')
    feature('FEATURE-C')
    assert_order('FEATURE-C','FEATURE-A','FEATURE-B')
    feature('FEATURE-A', enabled=False)
    assert_order('FEATURE-C','FEATURE-B')
