import SectionBanner from './SectionBanner';
import {useEffect,useState} from 'react';
import {API} from '../api';
import {fetchWithTimeout} from './http';
import './regional-land-prices.css';

type Price={slug:string;name:string;period:string|null;value_toman:number|null;growth?:number|null;category?:string};
const units=[['house_new','زیربنا ویلایی'],['apartment','زیربنا آپارتمان'],['mehr_lower','مسکن مهر طبقه پایین'],['mehr_upper','مسکن مهر طبقه بالا']];
const fmt=(n:number)=>n.toLocaleString('fa-IR',{maximumFractionDigits:2});

async function load(signal:AbortSignal){
 const res=await fetchWithTimeout(API+'/api/public/regional-land-prices',{signal,cache:'no-store'});
 if(!res.ok)throw Error();
 const data=await res.json();
 if(!Array.isArray(data.items))throw Error();
 return data.items as Price[];
}
function Table({title,rows,commercial=false,total=false,latest}:{latest?:string;title:string;rows:Price[];commercial?:boolean;total?:boolean}){
 const ranked=[...rows].sort((a,b)=>{
  if(a.growth==null)return b.growth==null?0:1;
  if(b.growth==null)return -1;
  return b.growth-a.growth;
 });
 return <table aria-label={title}><caption>{title}<small>{total?'تومان برای کل واحد':'تومان برای هر متر مربع'}</small></caption>
 <thead><tr><th scope="col">منطقه</th><th scope="col">قیمت</th><th scope="col" aria-sort="descending">رشد سه‌ماهه ↑</th></tr></thead>
 <tbody>{ranked.map(({slug,name,period,value_toman,growth})=><tr key={slug}>
  <th scope="row">{!commercial&&slug.startsWith('R-')&&value_toman?<a href={'/areas/'+encodeURIComponent(slug)}>{name}</a>:name}{commercial&&<span className="ev-trade">تجاری</span>}</th>
  <td title={period||''}>{value_toman?fmt(Number(value_toman)):'ثبت نشده'}{period&&period!==latest&&<small style={{display:'block'}} dir="ltr">{period}</small>}</td>
  <td>{growth==null?'—':<span className={growth>0?'gain':growth<0?'loss':'steady'}>{growth===0?'ثابت':(growth>0?'↑ ':'↓ ')+fmt(Math.abs(growth))+'٪'}</span>}</td>
 </tr>)}</tbody></table>
}
export default function RegionalLandPrices(){
 const [items,set]=useState<Price[]|null>(null),[error,fail]=useState(false),[retry,refresh]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  fail(false);
  load(controller.signal).then(data=>{if(!controller.signal.aborted)set(data)}).catch(()=>{if(!controller.signal.aborted)fail(true)});
  return ()=>controller.abort();
 },[retry]);
 const land=(kind:string)=>(items||[]).filter(r=>r.category===kind).sort((a,b)=>a.slug.localeCompare(b.slug,'en',{numeric:true}));
 const homes=units.map(([slug,name])=>items?.find(r=>r.slug===slug)??{slug,name,period:null,value_toman:null});
 const latest=items?.map(r=>r.period||'').sort().at(-1);
 return <section className="regional-prices" aria-labelledby="regional-prices-title">
  <SectionBanner id="regional-prices-title" label={latest?'آخرین ماه ثبت قیمت • '+latest:'فهرست کامل قیمت‌ها'} title="قیمت فعلی املاک اوز"/>
  {error?<button onClick={()=>refresh(retry+1)}>دریافت دوبارهٔ قیمت‌ها</button>:!items?<p>در حال دریافت قیمت‌ها…</p>:
  <div className="ev-price-list" dir="rtl">
   <Table latest={latest} title="زمین مسکونی" rows={land('زمین مسکونی')}/>
   <div><Table latest={latest} title="زمین تجاری" commercial rows={land('زمین تجاری')}/>
   <Table latest={latest} title="مسکن مهر" total rows={homes.slice(2)}/>
   <Table latest={latest} title="زیربنا" rows={homes.slice(0,2)}/></div>
  </div>}
  <p>رشد سه‌ماهه، تغییر قیمت آخرین ماه هر ردیف نسبت به دو ماه قبل است. خط تیره یعنی دادهٔ کافی وجود ندارد.</p>
 </section>;
}
