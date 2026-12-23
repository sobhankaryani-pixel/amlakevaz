import {useEffect,useState} from 'react';
import {API} from '../api';
import {fetchWithTimeout} from './http';
import SectionBanner from './SectionBanner';

type Report={period:string;title:string;body:string};
export default function Reports(){
 const [reports,set]=useState<Report[]>([]), [error,fail]=useState(false),[retry,refresh]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  fail(false);
  fetchWithTimeout(API+'/api/public/market-reports',{signal:controller.signal})
   .then(r=>{if(!r.ok)throw Error();return r.json()})
   .then(d=>set(d.items||[])).catch(()=>{if(!controller.signal.aborted)fail(true)});
  return ()=>controller.abort();
 },[retry]);
 if(error)return <button onClick={()=>refresh(retry+1)}>دریافت دوبارهٔ گزارش‌ها</button>;
 return <section aria-label="گزارش‌های تحلیلی">{reports.map(({period,title,body},i)=>{
  const content=<div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:2.2,maxWidth:800,margin:'20px auto',textAlign:'right'}}>
   {body.split(/(\*\*[^*]+\*\*)/g).map((part,k)=>k%2?<strong key={k}>{part.slice(2,-2)}</strong>:part)}
  </div>;
  return i?<details key={period} className="market-method-details"><summary>{title} · {period}</summary>{content}</details>:
   <article key={period}><SectionBanner label={'آخرین گزارش • '+period} title={title}/>{content}</article>
 })}</section>
}
