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
