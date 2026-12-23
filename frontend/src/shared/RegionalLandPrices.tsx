import SectionBanner from './SectionBanner';
import {useEffect,useState} from 'react';
import {API} from '../api';
import {fetchWithTimeout} from './http';
import './regional-land-prices.css';

type Estimate={name:string;slug:string;category:string;period:string|null;value_toman:number|null;growth:number|null;unit:'متر مربع'|'واحد'};
const format=(value:number)=>value.toLocaleString('fa-IR',{maximumFractionDigits:0});

export default function RegionalLandPrices(){
 const [items,setItems]=useState<Estimate[]|null>(null);
 const [error,setError]=useState(false);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  setItems(null);setError(false);
  fetchWithTimeout(`${API}/api/public/regional-land-prices`,{signal:controller.signal})
   .then(response=>{if(!response.ok)throw Error();return response.json() as Promise<{items:Estimate[]}>})
   .then(result=>{if(!controller.signal.aborted)setItems(result.items)})
   .catch(()=>{if(!controller.signal.aborted)setError(true)});
  return ()=>controller.abort();
 },[attempt]);
 const lastUpdated=items?.map(item=>item.period).filter((value):value is string=>Boolean(value)).sort().at(-1);
 return <section className="regional-prices" aria-labelledby="regional-prices-title">
  <SectionBanner id="regional-prices-title" label="فهرست کامل قیمت‌ها" title="قیمت فعلی در مناطق اوز"/>
  <p className="regional-price-note">این فهرست مستقل از انتخاب نمودارهاست و همهٔ گروه‌های قیمت را هم‌زمان نمایش می‌دهد.</p>
  {error?<p role="alert">دریافت قیمت‌ها انجام نشد. <button type="button" onClick={()=>setAttempt(value=>value+1)}>تلاش مجدد</button></p>
   :!items?<p role="status">در حال دریافت قیمت‌ها…</p>
   :<div className="regional-price-tables"><table aria-label="فهرست کامل قیمت املاک اوز">
    <thead><tr><th scope="col">نوع</th><th scope="col">منطقه / عنوان</th><th scope="col">آخرین قیمت</th><th scope="col">رشد سه‌ماهه</th></tr></thead>
    <tbody>{items.map(item=><tr key={item.slug}>
     <td><span className={`regional-kind ${item.category==='زمین تجاری'?'commercial':item.category==='زمین مسکونی'?'residential':'building'}`}>{item.category}</span></td>
     <th scope="row">{item.category==='زمین تجاری'?<>{item.name} <span className="regional-commercial-badge">تجاری</span></>:item.name}</th>
     <td>{item.value_toman!==null?<><strong>{format(item.value_toman)}</strong> <small>تومان / {item.unit}</small><time dir="ltr">{item.period}</time></>:<small>ثبت نشده</small>}</td>
     <td><span className={`regional-growth ${item.growth===null?'none':item.growth>0?'up':item.growth<0?'down':'flat'}`}>{item.growth===null?'دادهٔ ناکافی':item.growth===0?'۰٪ · ثابت':<>{item.growth>0?'↗':'↘'} {format(Math.abs(item.growth))}٪</>}</span></td>
    </tr>)}</tbody>
   </table></div>}
  {lastUpdated&&<p className="regional-price-note">آخرین ماه ثبت‌شده: <time>{lastUpdated}</time></p>}
  <p className="regional-price-note">مبالغ زمین و زیربنا به تومان برای هر متر مربع و مسکن مهر به تومان برای کل واحد است.</p>
 </section>;
}
