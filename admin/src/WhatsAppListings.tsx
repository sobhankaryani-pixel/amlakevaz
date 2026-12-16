import {useRef,useState,type FormEvent} from 'react';
import {propertyPath} from '../../frontend/src/shared/navigation';
import {API} from './api';
import {fetchWithTimeout} from './http';
import './whatsapp-listings.css';

type PublicProperty = {
 public_code:string;
 property_type:string;
 property_code:string;
 region?:string|null;
 neighborhood?:string|null;
 area_m2?:number|null;
 building_area_m2?:number|null;
 commercial_area_m2?:number|null;
 national_phase?:string|null;
 mehr_level?:string|null;
};

const site = 'https://evazmelk.ir';
const heading = 'لیست ملک‌های فعال (برای مشاهدهٔ جزئیات روی لینک زیر هر آگهی کلیک کنید)';
const numberFormat = new Intl.NumberFormat('fa-IR',{useGrouping:false});

function readCodes(input:string) {
 const normalized=input
  .replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
 return [...new Set(normalized.split(/[\s,،;؛]+/).filter(Boolean).map(code=>
  /^\d$/.test(code)?code.padStart(2,'0'):code))];
}

function listingLine(item:PublicProperty) {
 const land=['raw_land','land','commercial_land','urban_garden'].includes(item.property_code);
 const area=land?item.area_m2:item.building_area_m2||item.commercial_area_m2||item.area_m2;
 const title=item.property_type.trim().replace(/^فروش\s+/,'');
 const location=item.neighborhood?.trim()||item.region?.trim()||'اوز';
 const phase=Number(item.national_phase);
 const detail=item.property_code==='national_housing'
  ? (phase>=1&&phase<=5&&Number.isInteger(phase)?'فاز '+numberFormat.format(phase):'')
  : item.property_code==='mehr_housing'
   ? (item.mehr_level?.trim()?`طبقهٔ ${item.mehr_level.trim()}`:'')
   : (Number(area)>0?numberFormat.format(Number(area))+' متری':'');
 return [title,detail,title.endsWith(location)?'':location].filter(Boolean).join(' ');
}

function messageText(items:PublicProperty[]) {
 return items.length?[heading,...items.map((item,index)=>
  `${index+1}- فروش ${listingLine(item)}\n${site}${propertyPath(item.public_code)}`
 )].join('\n\n'):'';
}

async function latestFeatured(count:number) {
 const items = new Map<string,PublicProperty>();
 let offset=0;
 while(items.size<count) {
  const params=new URLSearchParams({featured:'true',offset:String(offset),limit:String(Math.min(100,count-items.size))});
  const response=await fetchWithTimeout(API+'/api/public/property-cards?'+params);
  if(!response.ok)throw new Error();
  const page=await response.json() as {items:PublicProperty[];has_more:boolean};
  for(const item of page.items)if(!items.has(item.public_code))items.set(item.public_code,item);
  if(!page.has_more||!page.items.length)break;
  offset+=page.items.length;
 }
 return [...items.values()];
}

async function lookup(code:string) {
 try {
  const response=await fetchWithTimeout(API+'/api/public/property-detail?'+new URLSearchParams({code}));
  if(response.status===404)return {code,status:'inactive'} as const;
  if(!response.ok)return {code,status:'error'} as const;
  const {item}=await response.json() as {item?:PublicProperty};
  if(!item?.public_code||!item.property_type)return {code,status:'error'} as const;
  return {item,status:'active'} as const;
 } catch {
  return {code,status:'error'} as const;
 }
}

export default function WhatsAppListings(){
 const [input,setInput]=useState(''),[output,setOutput]=useState('');
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[copyNotice,setCopyNotice]=useState('');
 const [showFeatured,setShowFeatured]=useState(false),[count,setCount]=useState('10');
 const result=useRef<HTMLTextAreaElement>(null);

 async function generate(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(busy)return;
  const codes=readCodes(input);
  if(!codes.length)return;
  setOutput('');setNotice('');setCopyNotice('');setBusy(true);
  const rows:Awaited<ReturnType<typeof lookup>>[]=[];
  for(let i=0;i<codes.length;i+=5)rows.push(...await Promise.all(codes.slice(i,i+5).map(lookup)));
  const active=rows.flatMap(row=>row.status==='active'?[row.item]:[]);
  const inactive=rows.flatMap(row=>row.status==='inactive'?[row.code]:[]);
  const errors=rows.flatMap(row=>row.status==='error'?[row.code]:[]);
  setOutput(messageText(active));
  setNotice([
   inactive.length?'پیدا نشد یا آگهی فعال ندارد: '+inactive.join('، '):'',
   errors.length?'بررسی این کدها انجام نشد. دوباره تلاش کنید: '+errors.join('، '):'',
  ].filter(Boolean).join('\n'));
  setBusy(false);
 }

 async function generateFeatured(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const requested=Number(count);
  if(busy||!Number.isSafeInteger(requested)||requested<1)return;
  setOutput('');setNotice('');setCopyNotice('');setBusy(true);
  try {
   const items=await latestFeatured(requested);
   setOutput(messageText(items));
   if(!items.length)setNotice('فعلاً آگهی ویژهٔ فعالی وجود ندارد.');
   else if(items.length<requested)setNotice(`فقط ${numberFormat.format(items.length)} آگهی ویژهٔ فعال پیدا شد.`);
  } catch {
   setNotice('دریافت آگهی‌های ویژه انجام نشد. دوباره تلاش کنید.');
  } finally {
   setBusy(false);
  }
 }

 async function copy(){
  try {
   await navigator.clipboard.writeText(output);
   setCopyNotice('متن کپی شد.');
  } catch {
   result.current?.focus();
   result.current?.select();
   setCopyNotice('متن انتخاب شد. آن را دستی کپی کنید.');
  }
 }

 return <details className="whatsapp-listings">
  <summary>ساخت متن واتساپ</summary>
  <form onSubmit={generate}>
   <label htmlFor="whatsapp-listing-codes">کد آگهی‌ها</label>
   <textarea id="whatsapp-listing-codes" dir="ltr" rows={2} placeholder="42, 46, 51"
    aria-describedby="whatsapp-listing-help" value={input} disabled={busy}
    onChange={event=>{setInput(event.target.value);setOutput('');setNotice('');setCopyNotice('')}}/>
   <p id="whatsapp-listing-help" className="hint">کدها را با فاصله، ویرگول یا در سطرهای جدا وارد کنید.</p>
   <div className="whatsapp-listings-actions">
    <button disabled={busy||!input.trim()}>ساخت متن</button>
    <button type="button" className="secondary" disabled={busy} aria-expanded={showFeatured}
     aria-controls="whatsapp-featured" onClick={()=>setShowFeatured(value=>!value)}>آگهی‌های ویژه</button>
   </div>
  </form>
  <form id="whatsapp-featured" hidden={!showFeatured} onSubmit={generateFeatured}>
   <label htmlFor="whatsapp-featured-count">تعداد آخرین آگهی‌های ویژه</label>
   <input id="whatsapp-featured-count" type="number" dir="ltr" min={1} step={1} required
    value={count} disabled={busy} onChange={event=>setCount(event.target.value)}/>
   <button disabled={busy}>ساخت متن آگهی‌های ویژه</button>
  </form>
  {busy&&<p role="status">در حال دریافت آگهی‌ها…</p>}
  {notice&&<p className="whatsapp-listings-notice" role="status">{notice}</p>}
  {output&&<div className="whatsapp-listings-output">
   <label htmlFor="whatsapp-listing-text">متن آمادهٔ واتساپ</label>
   <textarea id="whatsapp-listing-text" ref={result} dir="rtl" rows={9} value={output} readOnly/>
   <button type="button" onClick={copy}>کپی متن</button>
   {copyNotice&&<p role="status">{copyNotice}</p>}
  </div>}
 </details>;
}
