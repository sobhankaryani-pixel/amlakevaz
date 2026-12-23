import {useEffect,useState} from 'react';
import {API} from '../api';
import {fetchWithTimeout} from './http';
import {navigateSearchRegions} from './navigation';
import './region-buttons.css';

type Region = {slug:string; name:string; total:number};

export default function RegionButtons(){
 const [items,setItems]=useState<Region[]|null>(null);
 const [failed,setFailed]=useState(false);
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  fetchWithTimeout(API+'/api/public/region-counts',{signal:controller.signal})
   .then(r=>{if(!r.ok)throw Error();return r.json()})
   .then(data=>{
    if(!Array.isArray(data.items))throw Error();
    if(!controller.signal.aborted)setItems(data.items);
   }).catch(()=>{if(!controller.signal.aborted)setFailed(true)});
  return ()=>controller.abort();
 },[retry]);
 if(failed)return <div role="alert">دریافت مناطق انجام نشد. <button onClick={()=>{setFailed(false);setRetry(v=>v+1)}}>تلاش دوباره</button></div>;
 if(!items)return <p role="status">در حال دریافت مناطق…</p>;
 if(!items.length)return <p>هنوز منطقه‌ای ثبت نشده است.</p>;
 return <div className="areas-grid ev-areas">{items.map(r=>
  <button key={r.slug} type="button" onClick={()=>navigateSearchRegions([r.slug])}>
   <strong>{r.name}</strong>
   <small data-empty={r.total===0}>{r.total.toLocaleString('fa-IR')} آگهی</small>
  </button>
 )}</div>;
}
