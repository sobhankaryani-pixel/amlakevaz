from backend.app import market


class RegionCursor:
    def fetchall(self):
        return [{'slug': f'R-{number:02}', 'name': f'منطقه {number}'} for number in range(1, 30)]


class RegionConnection:
    def execute(self, _query):
        return RegionCursor()


def test_region_partition_and_fixed_chart_categories():
    tables = market.sheets(RegionConnection())
    assert len(tables['land_residential']) == 22
    assert [row['region_key'] for row in tables['land_commercial']] == ['R-26', 'R-27', 'R-28', 'R-29']
    assert [row['name'] for row in tables['building']] == ['زیربنا ویلایی', 'زیربنا آپارتمان']
    assert [row['segment'] for row in tables['mehr']] == ['mehr_lower', 'mehr_upper']
    assert [row['name'] for row in tables['mehr']] == ['مسکن مهر طبقه پایین', 'مسکن مهر طبقه بالا']


def test_commercial_average_uses_all_four_registered_regions():
    rows = [
        {'segment': 'land_commercial', 'period': '1405/09', 'value_toman': value, 'updated_at': '2026-12-01'}
        for value in (50, 60, 70, 80)
    ]
    point = market.averages(rows)['land_commercial'][0]
    assert point['count'] == 4
    assert point['value_toman'] == 65
