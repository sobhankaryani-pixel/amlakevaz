import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,previous} from '../src/marketAnalysis.ts';

test('Monthly and inclusive three-month comparisons cross Nowruz without zero-filling',()=>{
 assert.equal(previous('1406/01',2),'1405/11');
 const row={segment:'land_residential',region_key:'R-01',name:'مرکز شهر'};
 const data={tables:{land_residential:[row,{...row,region_key:'R-02',name:'محله دوم'}],land_commercial:[],building:[],mehr:[]},
 items:['1405/11','1405/12','1406/01'].map((period,i)=>({...row,period,value_toman:[100,125,150][i]}))};
 const text=analyze(data,'1406/01');
 assert.match(text,/۲۰٪ رشد، سه‌ماهه ۵۰٪ رشد/);
 assert.match(text,/۱ از ۲ ردیف/);
 assert.match(text,/فاقد قیمت.*محله دوم/);
 data.items.shift();
 assert.match(analyze(data,'1406/01'),/سه‌ماهه دادهٔ ناکافی/);
});
