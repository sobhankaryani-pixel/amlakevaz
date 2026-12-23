BEGIN;
CREATE TABLE IF NOT EXISTS app.price_sheet_state (
 sheet text PRIMARY KEY, first_saved_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS app.market_reports (
 period text PRIMARY KEY CHECK(period ~ '^[0-9]{4}/(0[1-9]|1[0-2])$'),
 title text NOT NULL, body text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON app.price_sheet_state,app.market_reports FROM PUBLIC;
COMMIT;
