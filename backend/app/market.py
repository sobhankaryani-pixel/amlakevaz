"""One authoritative set of rows for the editor, public charts and analysis."""
from collections import defaultdict
from .price_series import SEGMENTS

ORDER = " ORDER BY CASE WHEN slug ~ '^R-[0-9]+$' THEN substring(slug from 3)::numeric END, slug"
LAND = ('land_residential','land_commercial')


def sheets(conn):
    rows = conn.execute("SELECT slug,name FROM app.regions WHERE is_public AND slug ~ '^R-[0-9]+$'" + ORDER).fetchall()
    result = {key: [] for key in LAND}
    for r in rows:
        number = int(r['slug'][2:])
        if not (1 <= number <= 29) or number in (18, 19, 20):
            continue
        key = LAND[number >= 26]
        result[key].append(dict(segment=key, region_key=r['slug'], name=r['name']))
    for group, pairs in {
        'building': [('house_new','زیربنا ویلایی'), ('apartment','زیربنا آپارتمان')],
        'mehr': [('mehr_lower','مسکن مهر طبقه پایین'), ('mehr_upper','مسکن مهر طبقه بالا')]
    }.items():
        result[group] = [dict(segment=k,region_key='all',name=n) for k,n in pairs]
    return result


def prices(conn, tables):
    keys = {(r['segment'],r['region_key']) for rows in tables.values() for r in rows}
    keys.add(('mehr','all'))
    rows = conn.execute("""SELECT period,segment,region_key,value_toman,updated_at
        FROM app.monthly_price_estimates WHERE period >= '1405/06' ORDER BY period""").fetchall()
    return [dict(r) for r in rows if (r['segment'],r['region_key']) in keys]


def averages(rows):
    groups = defaultdict(list)
    for r in rows:
        groups[r['segment'],r['period']].append(r)
        if r['segment'] in ('house_new','apartment'):
            groups['building',r['period']].append(r)
        elif r['segment'] in ('mehr_upper','mehr_lower'):
            groups['mehr_average',r['period']].append(r)
    result = {k: [] for k in (*SEGMENTS,'building','mehr_average')}
    for (segment, period), items in sorted(groups.items()):
        n = len(items)
        result[segment].append(dict(period=period,count=n,
            value_toman=(sum(r['value_toman'] for r in items)+n//2)//n,
            updated_at=max(r['updated_at'] for r in items)))
    return result
