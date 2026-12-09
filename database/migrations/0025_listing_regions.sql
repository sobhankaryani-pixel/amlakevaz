WITH requested(name, slug) AS (VALUES
    ('چدور', 'R-f30a4999251255f34d53'),
    ('برزگو', 'R-abb08cd9a9451c7bf147'),
    ('متفرقه', 'R-62228c93b8cc692bd9ac'),
    ('کنار سبز محدود باغ لطافت', 'R-52c62dc5727ecb057039')
)
INSERT INTO app.regions (name, slug, is_public)
SELECT name, slug, true FROM requested
WHERE NOT EXISTS (
    SELECT 1 FROM app.regions r
    WHERE replace(replace(r.name, ' ', ''), '‌', '') = replace(requested.name, ' ', '')
       OR (requested.name = 'چدور' AND r.name = 'چدرو')
)
ON CONFLICT (slug) DO NOTHING;
