from backend.tests.test_agency_integration import must, system


def test_monthly_tables_and_publication(system):
    client, db, owner, _ = system
    with db.connection() as conn:
        for i in range(1,31):
            conn.execute("INSERT INTO app.regions(name,slug,is_public) VALUES (%s,%s,true) ON CONFLICT(slug) DO UPDATE SET is_public=true",(f"محله {i}",f"R-{i:02}"))
        for slug,seg in [('R-18','land_residential'),('R-01','land_commercial')]:
            conn.execute("INSERT INTO app.monthly_price_estimates(period,segment,region_key,value_toman) VALUES ('1405/06',%s,%s,999)",(seg,slug))
    path='/api/admin/index-prices'
    def read():
        return must(client.get(path,headers=owner))
    d=read()
    assert len(d['tables']['land_residential'])==22
    assert len(d['tables']['land_commercial'])==4
    assert d['legacy'][0]['value_toman']==999
    assert not d['items']
    payload=dict(sheet='land_residential',period='1405/06',values={'R-01':10,'R-02':20},previous={})
    def submit(status=200):
        return must(client.post(path,headers=owner,json=payload),status)
    submit()
    submit(409)
    payload.update(period='1405/07')
    submit(422)
    assert len(read()['items'])==2
    payload.update(values={r['region_key']:30 for r in d['tables']['land_residential']})
    submit()
    payload.update(sheet='land_commercial',values={'R-01':1})
    submit(422)
    payload.update(values={'R-26':50,'R-27':60,'R-28':70,'R-29':80})
    submit()
    payload.update(sheet='building',values={'house_new':5,'apartment':10})
    submit()
    series=must(client.get('/api/public/price-series'))['series']
    assert [r['value_toman'] for r in series['land_residential']]==[15,30]
    assert [r['value_toman'] for r in series['land_commercial']]==[65]
    assert series['land_commercial'][0]['count']==4
    assert series['building'][0]['value_toman']==8
    price_list=must(client.get('/api/public/regional-land-prices'))['items']
    assert len(price_list)==30
    assert sum(1 for row in price_list if row['category']=='زمین تجاری')==4
    assert {row['slug'] for row in price_list[-4:]}=={'house_new','apartment','mehr_lower','mehr_upper'}
    report={'period':'1405/09','title':'آذر','body':'**متن** 📊'}
    route='/api/admin/market-reports'
    assert client.post(route,json=report).status_code==401
    must(client.post(route,headers=owner,json=report))
    must(client.post(route,headers=owner,json=dict(report,period='1405/10')))
    must(client.post(route,headers=owner,json=dict(report,title='ویرایش')))
    reports=must(client.get('/api/public/market-reports'))['items']
    assert len(reports)==2 and reports[0]['period']=='1405/10' and reports[1]['title']=='ویرایش'


def test_full_price_cycle_and_cross_year_growth(system):
    client, db, owner, _ = system
    with db.connection() as conn:
        for i in range(1,30):
            conn.execute("INSERT INTO app.regions(name,slug,is_public) VALUES (%s,%s,true) ON CONFLICT(slug) DO UPDATE SET is_public=true",(f"منطقه {i}",f"R-{i:02}"))
    path='/api/admin/index-prices'
    data=must(client.get(path,headers=owner))
    tables=data['tables']
    assert [r['region_key'] for r in tables['land_residential']]==[f'R-{i:02}' for i in range(1,26) if i not in (18,19,20)]
    assert [r['region_key'] for r in tables['land_commercial']]==['R-26','R-27','R-28','R-29']
    def write(sheet,month,values,previous=None,status=200):
        payload=dict(sheet=sheet,period=month,values=values,previous=previous or {})
        must(client.post(path,headers=owner,json=payload),status)
    for period,m in [('1405/11',100),('1405/12',110),('1406/01',120)]:
        for group,rows in tables.items():
            prices={(row['region_key'] if row['region_key']!='all' else row['segment']):m*(i+1)*100000 for i,row in enumerate(rows)}
            if period=='1406/01':
                write(group,period,dict(list(prices.items())[1:]),status=422)
            write(group,period,prices)
    items=must(client.get('/api/public/regional-land-prices'))['items']
    assert len(items)==30 and all(row['growth']==20 and row['period']=='1406/01' for row in items)
    series=must(client.get('/api/public/price-series'))['series']
    assert series['land_commercial'][-1]['value_toman']==30000000
    assert series['land_residential'][-1]['value_toman']==138000000
    assert series['mehr_upper'][-1]['value_toman']==24000000
    before={'R-26':12000000,'R-27':24000000,'R-28':36000000,'R-29':48000000}
    after={**before,'R-26':9000000}
    write('land_commercial','1406/01',after,before)
    write('land_commercial','1406/01',before,before,409)
    rows=must(client.get('/api/public/regional-land-prices'))['items']
    assert next(r for r in rows if r['slug']=='R-26')['growth']==-10
    assert len(must(client.get(path,headers=owner))['items'])==90
