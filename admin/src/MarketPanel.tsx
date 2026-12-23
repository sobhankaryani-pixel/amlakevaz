import {formatReport,readText,pastedText} from '../../frontend/src/shared/reportFormat';
import '../../frontend/src/shared/reportFormat.css';
import {useEffect,useRef,useState} from 'react';
import {analyze,column,fa,key,months,period,titles,type Data} from './marketAnalysis';
import MoneyInput from './MoneyInput';
import './marketPanel.css';

type RequestFn=(path:string,opts?:RequestInit)=>Promise<any>;
type Report={period:string;title:string;body:string};
const post=(body:unknown)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const prices='/api/admin/index-prices';
const date=new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'numeric',timeZone:'Asia/Tehran'}).formatToParts(new Date());
const yearNow=Math.max(1405,Number(date.find(d=>d.type==='year')?.value));
const yearList=Array.from({length:yearNow-1405+3},(_,i)=>1405+i);
const monthList=(y:number)=>months.map((_,i)=>i+1).filter(m=>y>1405||m>=6);
const heading=(p:string)=>'گزارش تحلیلی '+months[Number(p.slice(5))-1]+(p.endsWith('/09')?'ماه ':' ماه ')+fa(Number(p.slice(0,4))).replace('٬','');
const latest=(d:Data)=>d.items.map(r=>r.period).sort().reverse()[0]||'1405/09';

export default function MarketPanel({reports,request}:{reports:boolean;request:RequestFn}){
 const [data,setData]=useState<Data>(),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{
  let active=true;
  request(prices).then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(e.message)});
  return ()=>{active=false};
 },[retry]);
 if(error)return <div role="alert">{error} <button onClick={()=>{setError('');setRetry(retry+1)}}>دریافت دوباره</button></div>;
 if(!data)return <p>در حال دریافت قیمت‌ها…</p>;
 return <div className="panel ev-market">{reports?<Editor data={data} request={request}/>:<Sheet data={data} request={request} update={setData}/>}</div>
}

function Sheet({data,request,update}:{data:Data;request:RequestFn;update:(d:Data)=>void}){
 const [sheet,choose]=useState('land_residential'),[year,setYear]=useState(Number(latest(data).slice(0,4)));
 const [draft,setDraft]=useState<Record<string,string>>({}),[busy,lock]=useState(false),[message,notify]=useState('');
 const rows=data.tables[sheet],strict=data.saved.includes(sheet);
 const columns=monthList(year).map(m=>{
  const p=period(year,m),previous=column(data,sheet,p);
  const values:Record<string,number>={};
  let invalid=false,changed=false;
  for(const r of rows){
   const id=key(r),v=Number(draft[sheet+p+id]??previous[id]??0);
   if(v)values[id]=v;
   if(v!==(previous[id]||0))changed=true;
   if(v>9e15||(!v&&(strict||previous[id])))invalid=true;
  }
  return {m,p,previous,values,changed,invalid};
 });
 async function save(c:typeof columns[number]){
  if(busy||c.invalid||!c.changed)return;
  lock(true);notify('');
  try{
   await request(prices,post({sheet,period:c.p,values:c.values,previous:c.previous}));
   const items=data.items.filter(x=>x.period!==c.p||!rows.some(r=>r.segment===x.segment&&r.region_key===x.region_key));
   for(const r of rows)if(c.values[key(r)])items.push({...r,period:c.p,value_toman:c.values[key(r)]});
   update({...data,items,saved:[...new Set([...data.saved,sheet])]});
   setDraft(Object.fromEntries(Object.entries(draft).filter(([id])=>!id.startsWith(sheet+c.p))));
   notify('قیمت‌های '+months[c.m-1]+' ذخیره شد.');
  }catch(e){notify((e as Error).message)}finally{lock(false)}
 }
 return <>
  <div className="ev-toolbar">{Object.entries(titles).map(([k,t])=><button key={k} disabled={busy} aria-pressed={sheet===k} onClick={()=>{choose(k);notify('')}}>{t}</button>)}
   <select aria-label="سال جدول" value={year} onChange={e=>setYear(+e.target.value)}>{yearList.map(y=><option key={y}>{y}</option>)}</select></div>
  <p>{sheet==='mehr'?'قیمت کل واحد':'قیمت هر متر مربع'} به تومان • {strict?'برای ثبت، تمام خانه‌های همان ماه را تکمیل کنید.':'فقط اولین ثبت این جدول می‌تواند ناقص باشد. قیمت‌های قبلی حفظ می‌شوند.'}</p>
  {sheet==='land_commercial'&&data.legacy.length>0&&<details><summary>سوابق تجاری مرکز شهر • خارج از میانگین</summary>{data.legacy.map(r=><p key={r.period}>{r.period} — {fa(r.value_toman)} تومان</p>)}</details>}
  <div role="status">{message}</div>
  <div className="ev-scroll"><table><thead><tr><th>{sheet.startsWith('land')?'کد و منطقه':'نوع واحد'}</th>{columns.map(c=><th key={c.p}>{months[c.m-1]} · {fa(c.m)}
   <small>{fa(Object.keys(c.values).length)} از {fa(rows.length)}</small>
   <button className="ev-save" disabled={busy||c.invalid||!c.changed} onClick={()=>save(c)}>ثبت قیمت</button></th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={key(r)}><th scope="row">{r.region_key!=='all'&&<b>{r.region_key.slice(2)} </b>}{r.name}</th>
   {columns.map(c=>{
    const id=key(r),cell=sheet+c.p+id,v=draft[cell]??String(c.previous[id]??'');
    const invalid=Number(v)>9e15||(!Number(v)&&(!!c.previous[id]||strict&&(c.changed||Object.keys(c.previous).length>0)));
    return <td key={cell}><MoneyInput disabled={busy} value={v} placeholder="—" aria-label={r.name+' '+months[c.m-1]} aria-invalid={invalid} onValue={value=>{setDraft({...draft,[cell]:value});notify('')}}/></td>
   })}</tr>)}</tbody></table></div>
  {!rows.length&&<p>کدهای این گروه هنوز در فهرست مناطق موجود نیستند.</p>}
  {Object.keys(draft).length>0&&<small>پیش از خروج، ستون‌های تغییرکرده را جداگانه ثبت کنید.</small>}
 </>
}

function Editor({data,request}:{data:Data;request:RequestFn}){
 const [p,setP]=useState(latest(data)<'1405/09'?'1405/09':latest(data)),[title,setTitle]=useState(heading(p)),[output,generate]=useState('');
 const [reports,setReports]=useState<Report[]>([]),[busy,lock]=useState(true),[msg,notify]=useState(''),[ready,setReady]=useState(false);
 const editor=useRef<HTMLDivElement>(null),source=useRef<HTMLTextAreaElement>(null);
 const [year,m]=p.split('/').map(Number);
 function load(next:string,items:Report[]){
  const report=items.find(r=>r.period===next);
  setP(next);setTitle(report?.title||heading(next));generate('');notify('');
  const el=editor.current!;
  el.replaceChildren(...Array.from(formatReport(report?.body||'').childNodes));
 }
 useEffect(()=>{
  let live=true;
  request('/api/public/market-reports').then(r=>{if(live){setReports(r.items);load(p,r.items);setReady(true)}})
   .catch(e=>{if(live)notify(e.message)}).finally(()=>{if(live)lock(false)});
  return ()=>{live=false};
 },[]);
 function change(next:string){
  const current=reports.find(r=>r.period===p);
  if((title!==(current?.title||heading(p))||readText(editor.current!)!==readText(formatReport(current?.body||'')))&&!confirm('تغییرات منتشرنشده کنار گذاشته شود؟'))return;
  load(next,reports);
 }
 function insert(value:string){
  editor.current?.focus();
  document.execCommand('insertText',false,value);
 }
 function paste(e:React.ClipboardEvent<HTMLDivElement>){
  e.preventDefault();
  const text=pastedText(e.clipboardData.getData('text/plain'),e.clipboardData.getData('text/html'));
  if(!text)return;
  const fragment=formatReport(text);
  const el=e.currentTarget;
  const selection=window.getSelection();
  if(!el.textContent?.trim()||(selection&&!selection.isCollapsed&&selection.toString().replace(/\s/g,'')===el.textContent.replace(/\s/g,''))){
   el.replaceChildren(...Array.from(fragment.childNodes));
   selection?.selectAllChildren(el);
   selection?.collapseToEnd();
   return;
  }
  const first=fragment.firstElementChild;
  const single=fragment.childElementCount===1&&first?.tagName==='P';
  // Only formatter-created tags and escaped text ever reach the editable surface.
  if(document.queryCommandState('bold'))document.execCommand('bold');
  document.execCommand('insertHTML',false,single?first!.innerHTML:fragment.innerHTML);
 }
 async function publish(){
  const body=readText(editor.current!);
  if(!title.trim()||!body||body.length>30000){notify('عنوان و متن را وارد کنید. حداکثر طول متن ۳۰ هزار نویسه است.');return}
  const report={period:p,title,body};
  lock(true);
  try{
   await request('/api/admin/market-reports',post(report));
   setReports([...reports.filter(r=>r.period!==p),report]);
   notify('گزارش در صفحهٔ شاخص قیمت منتشر شد.');
  }catch(e){notify((e as Error).message)}finally{lock(false)}
 }
 async function collect(){
  lock(true);notify('');generate('');
  try{generate(analyze(await request(prices),p))}
  catch(e){notify((e as Error).message)}finally{lock(false)}
 }
 return <>
  <div className="ev-toolbar">
   <select aria-label="سال گزارش" disabled={busy} value={year} onChange={e=>change(period(+e.target.value,+e.target.value===1405?Math.max(m,6):m))}>{yearList.map(y=><option key={y}>{y}</option>)}</select>
   <select aria-label="ماه گزارش" disabled={busy} value={m} onChange={e=>change(period(year,+e.target.value))}>{monthList(year).map(n=><option key={n} value={n}>{months[n-1]}</option>)}</select>
   <button disabled={busy} onClick={collect}>گزارش‌گیری تحلیلی</button>
  </div>
  <p>خروجی آماری فقط برای شماست. متن نهایی را در ویرایشگر پایین وارد کنید.</p>
  {output&&<><textarea aria-label="خروجی آماری" ref={source} value={output} readOnly/>
   <button onClick={async()=>{try{await navigator.clipboard.writeText(output);notify('گزارش کپی شد.')}catch{source.current?.select();notify('متن انتخاب شد. گزینهٔ کپی را بزنید.')}}}>کپی گزارش</button></>}
  <p role="status">{msg}</p>
  <h2>گزارش عمومی</h2>
  <input aria-label="عنوان گزارش" maxLength={160} value={title} disabled={!ready||busy} onChange={e=>setTitle(e.target.value)}/>
  <div className="ev-toolbar">
   <button disabled={!ready||busy} onMouseDown={e=>e.preventDefault()} onClick={()=>{editor.current?.focus();document.execCommand('bold')}}><strong>ضخیم B</strong></button>
   {['📈','📉','📊','🔹','✅','⚠️','🏡','📌'].map(x=><button disabled={!ready||busy} key={x} onMouseDown={e=>e.preventDefault()} onClick={()=>insert(x)}>{x}</button>)}
  </div>
  <div ref={editor} className="ev-text ev-report" dir="rtl" role="textbox" aria-label="متن گزارش" aria-multiline contentEditable={ready&&!busy}
   onPaste={paste} onDrop={e=>e.preventDefault()}/>
  <button className="ev-save" disabled={busy||!ready} onClick={publish}>{reports.some(r=>r.period===p)?'به‌روزرسانی گزارش منتشرشده':'انتشار در صفحهٔ شاخص قیمت'}</button>
 </>
}
