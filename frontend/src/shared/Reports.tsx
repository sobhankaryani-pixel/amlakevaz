import {formatReport} from './reportFormat';
import './reportFormat.css';
import {useEffect,useState,useRef} from 'react';
import {API} from '../api';
import {fetchWithTimeout} from './http';
import SectionBanner from './SectionBanner';

type Report={period:string;title:string;body:string};
function ReportBody({body,title}:{body:string;title:string}){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const content=formatReport(body);
  const heading=content.firstElementChild;
  if(heading?.tagName==='H1'&&heading.textContent?.trim()===title.trim())heading.remove();
  for(const node of content.querySelectorAll('h1,h2')){
   const h=document.createElement('h3');
   h.append(...Array.from(node.childNodes));node.replaceWith(h);
  }
  ref.current?.replaceChildren(...Array.from(content.childNodes));
 },[body,title]);
 return <div className="ev-report" ref={ref} dir="rtl"/>;
}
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
 return <section className="ev-analysis" aria-label="گزارش‌های تحلیلی">{reports.map(({period,title,body},i)=>{
  const content=<ReportBody body={body} title={title}/>;
  return i?<details key={period} className="market-method-details"><summary>{title} · {period}</summary>{content}</details>:
   <article key={period}><SectionBanner label={'گزارش تحلیلی • '+period} title={title}/>{content}</article>
 })}</section>
}
