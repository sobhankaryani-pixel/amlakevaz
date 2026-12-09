import {fetchWithTimeout as fetch} from './http';
import {useEffect,useRef,useState,type SyntheticEvent} from 'react';
import './compact-listings.css';
import {API,ListingCard,contact,type Property} from './propertyUI';
import SavedProperties from './SavedProperties';
import {track} from './analytics';
import {normalizeDigits} from './sellerFlow';
const bounds = [
 ['minPrice','min_price',1_000_000_000,1_000_000],
 ['maxPrice','max_price',1_000_000_000,1_000_000],
 ['minArea','min_area',1,1_000_000_000],
 ['maxArea','max_area',1,1_000_000_000],
] as const;
const defaults={kind:'all',regions:[] as string[],minPrice:'',maxPrice:'',minArea:'',maxArea:'',sort:'newest'};
function initial(){
 const p=new URLSearchParams(location.search);
 const filters={...defaults,kind:p.get('kind')||'all',regions:p.getAll('region'),sort:p.get('sort')||'newest'};
 for(const [field,key] of bounds) filters[field]=p.get(key)||'';
 return filters;
}
const fmt=(n:number)=>n.toLocaleString('fa-IR');
const numericFilter=(value:string)=>normalizeDigits(value).replace(/[٫,]/g,'.').trim();
function filterLabel(value:string){
 const number=Number(numericFilter(value));
 return Number.isFinite(number)?fmt(number):value;
}
function rangeLabel(min:string,max:string,fallback:string){
 if(min&&max)return filterLabel(min)+' تا '+filterLabel(max);
 if(min)return 'از '+filterLabel(min);
 if(max)return 'تا '+filterLabel(max);
 return fallback;
}
export default function SearchPage({onOpen}:{onOpen:(p:Property)=>void}){
 const [filters,setFilters]=useState(initial),[regions,setRegions]=useState<{slug:string;name:string}[]>([]),[items,setItems]=useState<Property[]>([]),[total,setTotal]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0),[offset,setOffset]=useState(0);
 useEffect(()=>{let live=true;fetch(API+'/api/public/submission-regions').then(r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{if(live)setRegions(d.items||[])}).catch(()=>{if(live)setError('دریافت منطقه‌ها انجام نشد؛ دوباره تلاش کنید.')});return()=>{live=false}},[retry]);
 useEffect(()=>{const controller=new AbortController();const timer=setTimeout(()=>{
  const params=new URLSearchParams({kind:filters.kind,regions:filters.regions.join(','),sort:filters.sort,offset:String(offset)});
  const url=new URL(location.pathname,location.origin);
  if(filters.kind!=='all')url.searchParams.set('kind',filters.kind);
  if(filters.sort!=='newest')url.searchParams.set('sort',filters.sort);
  filters.regions.forEach(region=>url.searchParams.append('region',region));
  const applied:Record<string,number>={};
  for(const [field,key,multiplier,limit] of bounds){
   const value=numericFilter(filters[field]);
   if(!value)continue;
   const amount=Number(value);
   if(!/^\d+(?:\.\d*)?$/.test(value)||!Number.isFinite(amount)||amount<0||amount>limit||(multiplier===1&&!Number.isInteger(amount))){
    setError('بودجه و متراژ باید عدد معتبر باشند.');setLoading(false);return;
   }
   applied[key]=Math.round(amount*multiplier);
   params.set(key,String(applied[key]));
   url.searchParams.set(key,value);
  }
  if(applied.min_price>applied.max_price||applied.min_area>applied.max_area){
   setError('حداقل نمی‌تواند بیشتر از حداکثر باشد.');setLoading(false);return;
  }
  setLoading(true);setError('');history.replaceState(history.state,'',url.pathname+url.search);
  fetch(API+'/api/public/search?'+params,{signal:controller.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(typeof d.detail==='string'?d.detail:'دریافت نتیجه‌ها انجام نشد');return d}).then(d=>{if(controller.signal.aborted)return;setItems(d.items||[]);setTotal(d.total||0);track(d.total?'search_filter':'search_empty',{kind:filters.kind,regions:filters.regions,...applied,sort:filters.sort,results:d.total||0})}).catch(e=>{if(e.name!=='AbortError')setError(e.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
 },350);return()=>{clearTimeout(timer);controller.abort()}},[filters,retry,offset]);
 useEffect(()=>{const sync=()=>{if(location.pathname==='/search'){setOffset(0);setFilters(initial())}};window.addEventListener('popstate',sync);window.addEventListener('evaz:navigate',sync);return()=>{window.removeEventListener('popstate',sync);window.removeEventListener('evaz:navigate',sync)}},[]);
 const update=(values:Partial<typeof defaults>)=>{setOffset(0);setFilters(v=>({...v,...values}))};
 const filterBar=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const close=(event:PointerEvent)=>{if(event.target instanceof Node&&!filterBar.current?.contains(event.target))filterBar.current?.querySelectorAll('details[open]').forEach(el=>el.removeAttribute('open'))};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')filterBar.current?.querySelectorAll('details[open]').forEach(el=>{el.removeAttribute('open');el.querySelector('summary')?.focus()})};
  document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape)};
 },[]);
 const openFilter=(event:SyntheticEvent<HTMLDetailsElement>)=>{const current=event.currentTarget;if(current.open)filterBar.current?.querySelectorAll('details[open]').forEach(el=>{if(el!==current)el.removeAttribute('open')})};

 return <section className="content-section listing-page compact-listings"><div className="page-heading"><span className="section-kicker">ملک مناسب شما در اوز</span><h1>جستجوی ملک</h1><p>نوع ملک، بودجه، متراژ و منطقهٔ دلخواه را انتخاب کنید.</p></div>
 <SavedProperties/>
 <div className="search-controls compact-search-controls" ref={filterBar} aria-label="فیلتر آگهی‌ها">
 <label className="compact-filter compact-kind"><span>نوع ملک</span><select aria-label="نوع ملک" value={filters.kind} onChange={e=>update({kind:e.target.value})}>{[['all','همه'],['land','زمین'],['house','خانه و آپارتمان'],['garden','باغ شهری'],['mehr','مسکن مهر'],['national','مسکن ملی'],['shop','مغازه']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
 <details className="compact-filter compact-region" onToggle={openFilter}><summary><span>منطقه‌ها</span><b>{filters.regions.length?`${fmt(filters.regions.length)} منطقه`:'همهٔ مناطق'}</b></summary><div className="compact-filter-popover compact-region-options"><p>انتخاب چند منطقه مجاز است. بدون انتخاب، همهٔ مناطق بررسی می‌شوند.</p>{regions.map(r=><label key={r.slug}><input type="checkbox" checked={filters.regions.includes(r.slug)} onChange={e=>update({regions:e.target.checked?[...filters.regions,r.slug]:filters.regions.filter(x=>x!==r.slug)})}/>{r.name}</label>)}{!regions.length&&<p>در حال دریافت منطقه‌ها…</p>}<button type="button" className="compact-filter-done" onClick={e=>e.currentTarget.closest('details')?.removeAttribute('open')}>انجام شد</button></div></details>
 {([
  ['budget','بودجه · میلیارد تومان','همهٔ بودجه‌ها','حداقل بودجه','حداکثر بودجه','minPrice','maxPrice'],
  ['area','متراژ · مترمربع','همهٔ متراژها','حداقل متراژ','حداکثر متراژ','minArea','maxArea'],
 ] as const).map(([name,label,fallback,minLabel,maxLabel,minKey,maxKey])=>
  <details key={name} className={`compact-filter compact-${name}`} onToggle={openFilter}>
   <summary><span>{label}</span><b>{rangeLabel(filters[minKey],filters[maxKey],fallback)}</b></summary>
   <div className="compact-filter-popover">
    <fieldset className="range-group"><legend>{label}</legend>
     <label>{minLabel}<input type="text" inputMode={name==='budget'?'decimal':'numeric'} maxLength={14} placeholder="بدون محدودیت" value={filters[minKey]} onChange={e=>update({[minKey]:e.target.value})}/></label>
     <label>{maxLabel}<input type="text" inputMode={name==='budget'?'decimal':'numeric'} maxLength={14} placeholder="بدون محدودیت" value={filters[maxKey]} onChange={e=>update({[maxKey]:e.target.value})}/></label>
     {name==='budget'?<small>مثلاً برای ۵۰۰ میلیون تومان، ۰٫۵ وارد کنید.</small>:<small>زمین و باغ: مساحت زمین. خانه: زیربنا. مغازه: متراژ تجاری.</small>}
    </fieldset>
    <button type="button" className="compact-filter-done" onClick={e=>e.currentTarget.closest('details')?.removeAttribute('open')}>انجام شد</button>
   </div>
  </details>)}
 <label className="compact-filter compact-sort"><span>مرتب‌سازی</span><select aria-label="مرتب‌سازی" value={filters.sort} onChange={e=>update({sort:e.target.value})}><option value="newest">جدیدترین</option><option value="price_asc">ارزان‌ترین</option><option value="price_desc">گران‌ترین</option></select></label>
 <button type="button" className="compact-reset" onClick={()=>{setOffset(0);setFilters({...defaults,regions:[]});filterBar.current?.querySelectorAll('details[open]').forEach(el=>el.removeAttribute('open'))}}>پاک‌کردن فیلترها</button>
 </div>
 {loading?<p role="status" className="state-message">در حال دریافت ملک‌های متناسب با انتخاب شما…</p>:error?<div role="alert" className="state-message"><p>{error}</p><button onClick={()=>setRetry(x=>x+1)}>تلاش مجدد</button></div>:<><p className="result-count">{fmt(total)} ملک پیدا شد</p>{items.length?<><div className="listing-grid">{items.map(p=><ListingCard key={p.public_code} item={p} onOpen={onOpen}/>)}</div><div className="search-pagination"><button disabled={offset===0} onClick={()=>setOffset(v=>Math.max(0,v-24))}>صفحهٔ قبل</button><span>صفحهٔ {fmt(offset/24+1)}</span><button disabled={offset+24>=total} onClick={()=>setOffset(v=>v+24)}>صفحهٔ بعد</button></div></>:<div className="search-no-results"><h2>ملکی با این مشخصات پیدا نشد</h2><p>فیلترها را پاک کنید تا همهٔ آگهی‌ها را ببینید.</p><button type="button" className="compact-reset" onClick={()=>update(defaults)}>نمایش همهٔ آگهی‌ها</button><a href="tel:09212745755">تماس با املاک خودمونی</a><a href={contact} target="_blank" rel="noopener noreferrer">مشاوره در واتساپ</a></div>}</>}
 </section>
}
