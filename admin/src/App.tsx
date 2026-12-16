import {usesPropertyMap} from '../../frontend/src/shared/mapPresentation';
import {gardenUtilityOptions,gardenDeedOptions,readGardenDetails,writeGardenDetails} from '../../frontend/src/shared/gardenDetails';
import './registered-properties.css';
import {propertySamplePhoto, type SampleProperty} from '../../frontend/src/shared/propertySamplePhotos';
import ManagerNotifications,{ManagerNoticeBanner} from './ManagerNotifications';
import './request-notifications.css';
import WhatsAppListings from './WhatsAppListings';
import MoneyInput from './MoneyInput';
import {priceText} from './money';
import './submission-review.css';
import {clearPrivateMediaSession} from './PrivateMedia';
import {API} from './api';
import AgencyAdmin from './AgencyAdmin';
import {fetchWithTimeout as fetch} from './http';
function SharedLoginRedirect(){useEffect(()=>{window.location.replace('/agency')},[]);return <p dir="rtl" role="status">در حال باز کردن صفحهٔ ورود…</p>}
import AdminAccounts from './AdminAccounts';
import MediaUploader,{type MediaItem} from './MediaUploader';
import LaunchAdmin from './LaunchAdmin';
import { FormEvent, useEffect, useRef, useState } from 'react';
import './styles.css';
import './admin-login.css';
import LocationPicker from './LocationPicker';
import CRM from './CRM';

function loadAdminToken(){try{const token=sessionStorage.getItem('evazmelk_admin_token')||localStorage.getItem('evazmelk_admin_token');if(token)sessionStorage.setItem('evazmelk_admin_token',token);localStorage.removeItem('evazmelk_admin_token');return token}catch{return null}}
function newCodeRequestId(){const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')}
type Ref = {id:string;name:string;code?:string;slug?:string;land_price_eligible?:boolean};
const propertyListColumns=[
 ['code','کد'],['property','نوع و محدوده'],['status','وضعیت'],
 ['area','متراژ'],['price','قیمت کل'],['location','موقعیت'],['featured','املاک ویژه'],
] as const;
type PropertyListSort='newest'|typeof propertyListColumns[number][0];
const initial={public_code:'',property_type_id:'',region_id:'',neighborhood:'',address:'',area_m2:'',building_area_m2:'',commercial_area_m2:'',usage_type:'',status:'آگهی فروش',asking_price_toman:'',registration_year:'',registration_month_name:'',notes:'',street_width:'',street_frontage_m:'',mehr_block:'',mehr_floor:'',mehr_unit:'',national_phase:'',national_block:'',national_level:'',national_stage:'',national_notes:'',build_year:'',bedrooms:'',sale_date:'',sale_price_toman:'',sale_notes:'',latitude:'',longitude:'',land_length_m:'',land_width_m:'',garden_water:'',garden_power:'',garden_deed:'',land_frontage_type:'',mehr_section:'',mehr_level:'',house_condition:'',floor_count:'',cover_photo_url:''};
type Form = typeof initial;
type Kind = 'land'|'villa'|'apartment'|'mehr'|'national'|'shop'|'garden';
const kinds:{value:Kind;label:string;codes:string[]}[]=[
 {value:'land',label:'زمین',codes:['raw_land','commercial_land','land']},
 {value:'villa',label:'خانهٔ ویلایی',codes:['villa_house','villa']},
 {value:'apartment',label:'آپارتمان',codes:['apartment']},
 {value:'mehr',label:'مسکن مهر',codes:['mehr_housing']},
 {value:'national',label:'مسکن ملی',codes:['national_housing']},
 {value:'shop',label:'مغازه',codes:['shop','commercial']},
 {value:'garden',label:'باغ شهری',codes:['urban_garden']},
];
const numeric=['area_m2','building_area_m2','commercial_area_m2','asking_price_toman','street_width','street_frontage_m','mehr_floor','build_year','bedrooms','sale_price_toman','latitude','longitude','land_length_m','land_width_m','floor_count'];
export default function App(){
 const [token,setToken]=useState(loadAdminToken);
 const [pendingNotice,setPendingNotice]=useState(0),[noticeOpen,setNoticeOpen]=useState(false),[notificationError,setNotificationError]=useState('');
 const [username,setUsername]=useState(''),[password,setPassword]=useState('');
 const [adminIdentity,setAdminIdentity]=useState<{sub:string;role:string}|null>(null);
 async function logoutEverywhere(){if(busy)return;setBusy(true);setError('');try{await request('/api/admin/logout',{method:'POST'});clearAdminSession()}catch(e){setError(e instanceof Error?e.message:'خروج کامل انجام نشد؛ دوباره تلاش کنید.')}finally{setBusy(false)}}
 function clearAdminSession(message=''){void clearPrivateMediaSession().finally(()=>window.location.replace('/agency'));try{localStorage.removeItem('evazmelk_admin_token');sessionStorage.removeItem('evazmelk_admin_token');localStorage.setItem('evaz:admin-session-reset:v1',crypto.randomUUID())}catch{}setToken(null);setAdminIdentity(null);setPassword('');setSection('ثبت ملک');setForm(initial);setKind(null);setEditCode(null);resetCode();setError(message)}
 const [loginPending,setLoginPending]=useState(false);
 const [section,setSection]=useState('ثبت ملک'),[error,setError]=useState(''),[saved,setSaved]=useState(''),[busy,setBusy]=useState(false);
 const [types,setTypes]=useState<Ref[]>([]),[regions,setRegions]=useState<Ref[]>([]),[items,setItems]=useState<any[]>([]);
 const listLimit=10;
 const [listOrder,setListOrder]=useState<{sort:PropertyListSort;direction:'asc'|'desc'}>({sort:'newest',direction:'desc'});
 function sortProperties(sort:PropertyListSort){
  setListOffset(0);
  setListOrder(previous=>({sort,direction:previous.sort===sort&&previous.direction==='asc'?'desc':'asc'}));
 }

 const [listOffset,setListOffset]=useState(0),[listCode,setListCode]=useState(''),[listQuery,setListQuery]=useState(''),[listTotal,setListTotal]=useState(0),[listLoading,setListLoading]=useState(false),[listRetry,setListRetry]=useState(0);
 useEffect(()=>{
  if(section!=='املاک ثبت‌شده')return;
  const timer=window.setTimeout(()=>{setListOffset(0);setListCode(listQuery.trim())},250);
  return()=>window.clearTimeout(timer);
 },[section,listQuery]);
 const [editingLocation,setEditingLocation]=useState<{code:string;lat:string;lng:string}|null>(null);
 const locationHeading=useRef<HTMLHeadingElement>(null);
 const locationCode=editingLocation?.code;
 const [locationOpenCount,setLocationOpenCount]=useState(0);
 useEffect(()=>{
  const heading=locationHeading.current;
  if(section!=='املاک ثبت‌شده'||!locationCode||!heading)return;
  heading.focus({preventScroll:true});
  heading.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 },[section,locationCode,locationOpenCount]);
 const [regionName,setRegionName]=useState('');
 const canManageRegions=adminIdentity?.role==='owner'||adminIdentity?.role==='admin';
 async function saveRegion(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const name=regionName.trim();
  setSaved('');setError('');
  if(!name){setError('نام منطقه را وارد کنید.');return}
  setBusy(true);
  try{
   const region:Ref=await request('/api/admin/regions',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name}),
   });
   setRegions(current=>[...current.filter(item=>item.id!==region.id),region].sort((a,b)=>a.name.localeCompare(b.name,'fa')));
   setRegionName('');
   setSaved(`منطقهٔ «${region.name}» ثبت شد.`);
  }catch(error){setError(error instanceof Error?error.message:'ثبت منطقه انجام نشد.')}
  finally{setBusy(false)}
 }
 const canChangeSample=canManageRegions||adminIdentity?.role==='data_entry';
 function sampleForRow(property:SampleProperty & {property_type_code?:string;cover_photo_url?:string;media?:MediaItem[]}){
  if(property.cover_photo_url||property.media?.some(item=>item.kind==='image'))return null;
  return propertySamplePhoto({...property,property_code:property.property_type_code});
 }
 async function advanceSample(publicCode:string){
  setBusy(true);setError('');setSaved('');
  try{
   const {sample_photo_index}=await request(`/api/admin/properties/${encodeURIComponent(publicCode)}/sample-photo`,{method:'POST'});
   setItems(current=>current.map(item=>item.public_code===publicCode?{...item,sample_photo_index}:item));
   setSaved(`تصویر نمونهٔ ملک ${publicCode} تغییر کرد.`);
  }catch(error){setError(error instanceof Error?error.message:'تغییر تصویر نمونه انجام نشد.')}
  finally{setBusy(false)}
 }
 const [featuredEdit,setFeaturedEdit]=useState<{code:string;value:string}|null>(null);
 async function setFeatured(publicCode:string,enabled:boolean,position?:number){
  setBusy(true);setError('');setSaved('');
  try{
   const result=await request(`/api/admin/properties/${encodeURIComponent(publicCode)}/featured`,{
    method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled,position}),
   });
   if(position!==undefined&&result.position!==position){
    throw Error('نسخهٔ بک‌اند روی سرور هنوز تغییر ترتیب آگهی‌های ویژه را پشتیبانی نمی‌کند.');
   }
   setFeaturedEdit(null);
   setListRetry(value=>value+1);
  }catch(error){setError(error instanceof Error?error.message:'تغییر وضعیت ویژه انجام نشد.')}
  finally{setBusy(false)}
 }
 const [selling,setSelling]=useState<{code:string;date:string;price:string;notes:string}|null>(null);
 const [estimates,setEstimates]=useState<any[]>([]);
 const [submissions,setSubmissions]=useState<any[]>([]);
 const [fromSubmission,setFromSubmission]=useState<string|null>(null);
 const [submissionRevision,setSubmissionRevision]=useState(0);
 const [pendingApprovalCode,setPendingApprovalCode]=useState<string|null>(null);
 const [media,setMedia]=useState<MediaItem[]>([]),[uploading,setUploading]=useState(false);
 const [form,setForm]=useState<Form>(initial);
 const [kind,setKind]=useState<Kind|null>(null);
 const [editCode,setEditCode]=useState<string|null>(null);
 const [codeNonce,setCodeNonce]=useState(()=>newCodeRequestId()),[codeReservation,setCodeReservation]=useState<string|null>(null),[codeBusy,setCodeBusy]=useState(false),[codeRetry,setCodeRetry]=useState(0),[codeError,setCodeError]=useState('');
 function resetCode(){setCodeNonce(newCodeRequestId());setCodeReservation(null);setCodeError('')}
 useEffect(()=>{
  if(!token||section!=='ثبت ملک'||!kind||editCode||pendingApprovalCode){setCodeBusy(false);return;}
  let live=true;const controller=new AbortController();setCodeBusy(true);setCodeError('');
  request('/api/admin/properties/reserve-code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({request_id:codeNonce}),signal:controller.signal}).then(d=>{if(live){setCodeReservation(d.reservation_id);set('public_code',d.public_code)}}).catch(e=>{if(live)setCodeError(e.message)}).finally(()=>{if(live)setCodeBusy(false)});
  return()=>{live=false;controller.abort()};
 },[token,section,!!kind,editCode,pendingApprovalCode,codeNonce,codeRetry]);
 const [estimate,setEstimate]=useState({period:'',segment:'land_residential',region_key:'',value_toman:''});
 const set=(key:keyof Form,value:string)=>setForm(v=>({...v,[key]:value}));
 async function request(path:string,options:RequestInit={}){const r=await fetch(API+path,{...options,headers:{Authorization:`Bearer ${token}`,...options.headers}});const d=await r.json();if(r.status===401){clearAdminSession('برای ادامه دوباره وارد شوید.');throw Error('برای ادامه دوباره وارد شوید.')}if(options.method==='DELETE'&&(r.status===404||r.status===405)&&['Not Found','Method Not Allowed'].includes(d.detail))throw Error('نسخهٔ بک‌اند روی سرور هنوز قابلیت حذف آگهی را ندارد.');if(!r.ok)throw Error(typeof d.detail==='string'?d.detail:'درخواست انجام نشد');return d;}
 useEffect(()=>{if(!token)return;let live=true;request('/api/admin/me').then(d=>{if(live)setAdminIdentity(d)}).catch(e=>{if(live)setError(e.message)});request('/api/admin/reference').then(d=>{if(live){setTypes(d.property_types);setRegions(d.regions)}}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[token]);
 useEffect(()=>{
  if(!token||section!=='املاک ثبت‌شده')return;
  let live=true;const controller=new AbortController();setListLoading(true);setItems([]);setError('');
  const params=new URLSearchParams({offset:String(listOffset),limit:String(listLimit),q:listCode,...listOrder});
  request('/api/admin/properties/direct?'+params,{signal:controller.signal}).then(d=>{
   if(!live)return;
   if(typeof d.total!=='number')throw Error('نسخهٔ فهرست املاک روی سرور هنوز به‌روز نشده است.');
   setListTotal(d.total);
   if(listOffset>0&&listOffset>=d.total){setListOffset(Math.max(0,Math.ceil(d.total/listLimit)-1)*listLimit);return}
   setItems(d.items||[]);
   if(listOrder.sort==='featured'&&d.items?.some((item:object)=>!('featured_rank' in item))){
    setError('برای شماره‌گذاری املاک ویژه، نسخهٔ جدید بک‌اند باید روی سرور منتشر شود.');
   }
  }).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setListLoading(false)});
  return()=>{live=false;controller.abort()};
 },[token,section,listOffset,listCode,listRetry,listOrder]);
 useEffect(()=>{
  if(!token||!['owner','admin','data_entry'].includes(adminIdentity?.role||''))return;
  let live=true,last='';const controller=new AbortController();
  async function poll(){try{const data=await request('/api/admin/submission-notifications',{signal:controller.signal});if(!live)return;setPendingNotice(data.count);setNotificationError('');const stamp=String(data.latest||'');if(data.count>0&&stamp!==last){setNoticeOpen(true);last=stamp}}catch(e){if(live)setNotificationError('بررسی اعلان درخواست‌ها انجام نشد؛ دوباره تلاش می‌شود.')}}
  void poll();const timer=setInterval(()=>{if(document.visibilityState==='visible')void poll()},20000);return()=>{live=false;controller.abort();clearInterval(timer)};
 },[token,adminIdentity?.role]);
 useEffect(()=>{if(token&&section==='قیمت شاخص')request('/api/admin/index-prices').then(d=>setEstimates(d.items)).catch(e=>setError(e.message))},[token,section]);
 useEffect(()=>{if(token&&section==='درخواست‌های ثبت ملک')request('/api/admin/property-submissions').then(d=>setSubmissions(d.items)).catch(e=>setError(e.message))},[token,section]);
 async function login(e:FormEvent){e.preventDefault();if(loginPending)return;setLoginPending(true);setError('');try{const r=await fetch(API+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:username.trim(),password})});const d=await r.json();if(!r.ok)throw Error(d.detail||'ورود ناموفق بود');sessionStorage.setItem('evazmelk_admin_token',d.access_token);setAdminIdentity(null);setPassword('');setToken(d.access_token)}catch(x){setError(x instanceof Error?x.message:'خطای اتصال')}finally{setLoginPending(false)}}
 async function saveProperty(e:FormEvent){e.preventDefault();setError('');setSaved('');setBusy(true);try{
  if(!kind)throw Error('نوع ملک را انتخاب کنید.');
  if(!editCode&&!pendingApprovalCode&&!codeReservation)throw Error('ابتدا دریافت کد خودکار را تکمیل کنید.');
  const code=kind==='land'?(form.usage_type==='تجاری'?'commercial_land':'raw_land'):kinds.find(k=>k.value===kind)!.codes[0];
  const type=types.find(t=>t.code===code)||types.find(t=>kinds.find(k=>k.value===kind)!.codes.includes(t.code||''));
  if(!type)throw Error('این نوع ملک در پایگاه داده تعریف نشده است.');
  const payload:any={...form,...(fromSubmission?{source_submission_id:fromSubmission,expected_submission_revision:submissionRevision}:{}),code_reservation_id:editCode?null:codeReservation,media,cover_photo_url:media.find(x=>x.kind==='image')?.url||(form.cover_photo_url.startsWith(API+'/api/public/media/')?null:form.cover_photo_url),property_type_id:type.id,registration_month:form.registration_year&&form.registration_month_name?`${form.registration_year}/${form.registration_month_name}`:null};delete payload.registration_year;delete payload.registration_month_name;
  if(kind==='garden')payload.notes=writeGardenDetails(form,form.notes);
  delete payload.garden_water;delete payload.garden_power;delete payload.garden_deed;
  numeric.forEach(k=>payload[k]=form[k as keyof Form]===''?null:Number(form[k as keyof Form]));for(const k of Object.keys(payload))if(payload[k]==='')payload[k]=null;
  const d=pendingApprovalCode?{public_code:pendingApprovalCode}:await request(editCode?`/api/admin/properties/${encodeURIComponent(editCode)}/direct`:'/api/admin/properties/direct',{method:editCode?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(fromSubmission){
   setPendingApprovalCode(d.public_code);
   if(!d.submission_approved)await request(`/api/admin/property-submissions/${encodeURIComponent(fromSubmission)}/decision`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'approved',approved_property_code:d.public_code,expected_revision:submissionRevision})});
   setFromSubmission(null);setPendingApprovalCode(null);
  }
  setMedia([]);setSaved(`ملک ${d.public_code} ${editCode?'ویرایش':'ثبت'} شد.`);setForm(initial);setKind(null);setEditCode(null);resetCode();
  if(editCode){setListRetry(x=>x+1);setSection('املاک ثبت‌شده')}
 }catch(x){setError(x instanceof Error?x.message:'ثبت انجام نشد')}finally{setBusy(false)}}
 function startEdit(p:any){
  const selected=kinds.find(k=>k.codes.includes(p.property_type_code))?.value||null;
  if(!selected){setError('نوع این ملک برای ویرایش در فرم تعریف نشده است.');return}
  const next={...initial};
  for(const key of Object.keys(initial) as (keyof Form)[]){
   if(p[key]!=null && key!=='status')next[key]=String(p[key]);
  }
  if(p.registration_month){const [year,month]=String(p.registration_month).split('/');next.registration_year=year||'';next.registration_month_name=month||''}
  if(selected==='garden'){const {notes,...details}=readGardenDetails(next.notes);Object.assign(next,details,{notes})}
  resetCode();setMedia(p.media||[]);setForm(next);setKind(selected);setEditCode(p.public_code);setFromSubmission(null);setSelling(null);setEditingLocation(null);setError('');setSaved('');setSection('ثبت ملک');
 }
 function prepareSubmission(s:any){
  const next={...initial};
  for(const key of Object.keys(initial) as (keyof Form)[])if(s.details[key]!=null)next[key]=String(s.details[key]);
  const reg=regions.find(r=>r.slug===(s.details.region_key||'evaz'));
  next.region_id=reg?.id||'';
  next.notes=s.details.extra_details||'';
  if(s.kind==='garden'){const {notes,...details}=readGardenDetails(next.notes);Object.assign(next,details,{notes})}
  resetCode();next.public_code='';setMedia(s.details.media||[]);setForm(next);setKind(s.kind);setEditCode(null);setFromSubmission(s.id);setSubmissionRevision(Number(s.details?._revision||0));setPendingApprovalCode(null);setError('');setSaved('');setSection('ثبت ملک');window.scrollTo(0,0);
 }
 const [reviewNotes,setReviewNotes]=useState<Record<string,string>>({});
 async function rejectSubmission(id:string){
  const note=(reviewNotes[id]||'').trim();if(note.length<3){setError('دلیل رد را با حداقل ۳ نویسه بنویسید؛ فروشنده این پیام را می‌بیند.');return;}
  if(!window.confirm('درخواست با این دلیل رد شود؟ پیام برای فروشنده نمایش داده می‌شود.'))return;
  setBusy(true);setError('');try{
   await request(`/api/admin/property-submissions/${encodeURIComponent(id)}/decision`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'rejected',note,expected_revision:Number(submissions.find(s=>s.id===id)?.details?._revision||0)})});
   setSubmissions(v=>v.filter(s=>s.id!==id));setSaved('درخواست رد شد.');
  }catch(e){setError(e instanceof Error?e.message:'ثبت تصمیم انجام نشد')}finally{setBusy(false)}
 }
 async function confirmAvailability(p:any){
  if(busy||uploading||!confirm('آیا موجودبودن این ملک را با فروشنده بررسی کرده‌اید؟ تاریخ امروز به‌عنوان بررسی واقعی ثبت می‌شود.'))return;
  setBusy(true);setError('');setSaved('');
  try{await request(`/api/admin/properties/${encodeURIComponent(p.public_code)}/availability-check`,{method:'POST'});setListRetry(x=>x+1);setSaved('تاریخ بررسی موجودبودن ثبت شد.')}catch(e){setError(e instanceof Error?e.message:'ثبت بررسی انجام نشد.')}finally{setBusy(false)}
 }
 async function changeVisibility(p:any){
  const active=p.status==='غیرفعال';
  if(!window.confirm(active?`آگهی ملک ${p.public_code} دوباره نمایش داده شود؟`:`آگهی ملک ${p.public_code} از سایت برداشته شود؟ این کار معامله ثبت نمی‌کند.`))return;
  setError('');setSaved('');setBusy(true);
  try{await request(`/api/admin/properties/${encodeURIComponent(p.public_code)}/visibility?active=${active}`,{method:'PUT'});setListRetry(x=>x+1);setSaved(active?'آگهی دوباره فعال شد.':'آگهی غیرفعال شد؛ معامله‌ای ثبت نشد.')}
  catch(x){setError(x instanceof Error?x.message:'تغییر وضعیت انجام نشد')}finally{setBusy(false)}
 }
 function changeKind(value:Kind){setMedia(v=>v.filter(x=>x.kind==='image'||['villa','apartment','mehr','national'].includes(value)));setKind(value);setError('');setSaved('');setForm(v=>({...initial,public_code:v.public_code,region_id:value==='land'?v.region_id:regions.find(r=>r.slug==='evaz')?.id||'',neighborhood:v.neighborhood,address:v.address,asking_price_toman:v.asking_price_toman,notes:v.notes,latitude:v.latitude,longitude:v.longitude}));}
 async function saveEstimate(e:FormEvent){e.preventDefault();setError('');setSaved('');setBusy(true);try{await request('/api/admin/index-prices',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...estimate,region_key:estimate.region_key||'all',value_toman:Number(estimate.value_toman)})});const d=await request('/api/admin/index-prices');setEstimates(d.items);setSaved('قیمت اعلامی شما ذخیره شد و مبنای شاخص سایت قرار گرفت.');setEstimate(v=>({...v,value_toman:''}))}catch(x){setError(x instanceof Error?x.message:'ثبت انجام نشد')}finally{setBusy(false)}}
 async function saveSale(e:FormEvent){e.preventDefault();if(!selling)return;setError('');setSaved('');setBusy(true);try{await request(`/api/admin/properties/${encodeURIComponent(selling.code)}/sell`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({sale_date:selling.date,sale_price_toman:Number(selling.price),notes:selling.notes||null})});setListRetry(x=>x+1);setSaved(`معاملهٔ ملک ${selling.code} ثبت شد و آگهی آن بسته شد.`);setSelling(null)}catch(x){setError(x instanceof Error?x.message:'ثبت معامله انجام نشد')}finally{setBusy(false)}}
 async function removeListing(code:string){
  if(busy||!window.confirm(`آگهی ${code} از سایت و فهرست مدیریت حذف شود؟`))return;
  setBusy(true);setError('');setSaved('');
  try{
   await request(`/api/admin/properties/${encodeURIComponent(code)}`,{method:'DELETE'});
   if(editingLocation?.code===code)setEditingLocation(null);
   if(selling?.code===code)setSelling(null);
   setListRetry(value=>value+1);
  }catch(error){setError(error instanceof Error?error.message:'حذف آگهی انجام نشد.')}
  finally{setBusy(false)}
 }
 async function saveLocation(e:FormEvent){e.preventDefault();if(!editingLocation)return;setError('');setSaved('');setBusy(true);try{if((!!editingLocation.lat)!=(!!editingLocation.lng))throw Error('هر دو مختصات را وارد کنید.');await request(`/api/admin/properties/${encodeURIComponent(editingLocation.code)}/location`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({latitude:editingLocation.lat?Number(editingLocation.lat):null,longitude:editingLocation.lng?Number(editingLocation.lng):null})});setListRetry(x=>x+1);setEditingLocation(null)}catch(x){setError(x instanceof Error?x.message:'ثبت موقعیت انجام نشد')}finally{setBusy(false)}}
 const field=(key:keyof Form,label:string,kind='text',required=false)=><label key={key}>{label}{key==='asking_price_toman'||key==='sale_price_toman'?<MoneyInput required={required} value={form[key]} onValue={value=>set(key,value)}/>:<input type={kind} min={kind==='number'?'0':undefined} step={kind==='number'&&!['bedrooms','floor_count','build_year','registration_year','mehr_floor','national_block'].includes(key)?'any':undefined} required={required} readOnly={key==='public_code'} value={form[key]} onChange={e=>set(key,e.target.value)}/>}</label>;
 const select=(key:keyof Form,label:string,options:{value:string;label:string}[],required=false)=><label>{label}<select required={required} value={form[key]} onChange={e=>set(key,e.target.value)}><option value="">انتخاب کنید</option>{options.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select></label>;
 const sections=['ثبت ملک','درخواست‌های ثبت ملک','املاک ثبت‌شده',...(canManageRegions?['مدیریت مناطق']:[]),'قیمت شاخص','کاربران و مخاطبان','پیام‌های تماس',...(adminIdentity?.role==='owner'||adminIdentity?.role==='admin'?['درخواست‌های خرید و مشاوره']:[]),'رفتار بازدیدکنندگان','نگهداری و خطاها',...(adminIdentity?.role==='owner'?['اعلان‌های مدیریت','مدیریت ادمین‌ها','مدیریت بنگاه‌ها','درخواست‌های بنگاه‌ها']:[])];
 if(!token)return <SharedLoginRedirect/>;
 return <div className="shell" dir="rtl"><aside><div className="brand"><img src="/brand/logo-emblem-v2.webp" alt="لوگوی املاک خودمونی"/><span>املاک خودمونی اوز</span></div><div className="muted">مدیریت املاک اوز</div><a className="nav" href="https://evazmelk.ir" target="_blank" rel="noopener noreferrer" style={{display:"block",textDecoration:"none",borderRadius:11,padding:"11px 18px",fontWeight:600}}>مشاهده سایت ↗</a><nav className="admin-desktop-nav" aria-label="بخش‌های مدیریت">{sections.map(x=><button key={x} className={section===x?'nav active':'nav'} onClick={()=>{setSection(x);setError('');setSaved('')}}>{x}{x==='درخواست‌های ثبت ملک'&&pendingNotice>0&&<small className="request-new-badge">جدید {pendingNotice.toLocaleString('fa-IR')}</small>}</button>)}</nav><label className="admin-mobile-nav">بخش مدیریت<select aria-label="بخش مدیریت" value={section} onChange={e=>{setSection(e.target.value);setError('');setSaved('')}}>{sections.map(x=><option key={x} value={x}>{x}{x==='درخواست‌های ثبت ملک'&&pendingNotice>0?' · جدید ('+pendingNotice.toLocaleString('fa-IR')+')':''}</option>)}</select></label><button className="logout" disabled={busy} onClick={()=>void logoutEverywhere()}>خروج امن</button></aside><main className="content"><header><h1>{section}</h1><p>امروز: {new Date().toLocaleDateString('fa-IR-u-ca-persian',{timeZone:'Asia/Tehran',year:'numeric',month:'long',day:'numeric'})}</p></header>{token&&adminIdentity?.role==='owner'&&<ManagerNoticeBanner token={token} onOpen={()=>setSection('اعلان‌های مدیریت')}/>}
 {noticeOpen&&pendingNotice>0&&<div className="request-notification" role="alert"><div><strong>درخواست جدید دارید</strong><p>{pendingNotice.toLocaleString('fa-IR')} درخواست ثبت ملک در انتظار بررسی است.</p></div><button type="button" onClick={()=>{setSection('درخواست‌های ثبت ملک');setNoticeOpen(false)}}>بررسی درخواست‌ها</button><button type="button" aria-label="بستن اعلان" onClick={()=>setNoticeOpen(false)}>×</button></div>}{pendingNotice>0&&<button type="button" className="request-mobile-badge" onClick={()=>{setSection('درخواست‌های ثبت ملک');setNoticeOpen(false)}}>جدید · {pendingNotice.toLocaleString('fa-IR')} درخواست ثبت ملک</button>}{notificationError&&<p className="hint" role="status">{notificationError}</p>}
 {token&&adminIdentity?.role==='owner'&&section==='اعلان‌های مدیریت'&&<ManagerNotifications token={token}/>}
 {section==='درخواست‌های ثبت ملک'&&<div className="panel"><h2>درخواست‌های فروشندگان</h2><p className="hint">درخواست‌ها پیش از بررسی شما در سایت نمایش داده نمی‌شوند.</p>{submissions.length===0?<p>درخواست بررسی‌نشده‌ای ندارید.</p>:<div className="table-wrap"><table><thead><tr><th>زمان</th><th>فروشنده</th><th>شماره تماس</th><th>نوع ملک</th><th>مشخصات</th><th>بررسی</th></tr></thead><tbody>{submissions.map(s=><tr key={s.id}><td>{new Date(s.created_at).toLocaleString('fa-IR')}</td><td>{s.seller_name}</td><td dir="ltr">{s.seller_phone}</td><td>{kinds.find(k=>k.value===s.kind)?.label||s.kind}</td><td><details><summary>دیدن مشخصات</summary><div style={{whiteSpace:'pre-wrap'}}>{Object.entries(s.details).filter(([k,v])=>v!=null&&v!==''&&k!=='kind'&&!k.startsWith('_')).map(([k,v])=>`${k}: ${priceText(k,v)}`).join('\n')}</div></details></td><td><button type="button" className="secondary" onClick={()=>prepareSubmission(s)}>انتقال به فرم ثبت</button> <label className="submission-review-note">دلیل رد (برای فروشنده نمایش داده می‌شود)<textarea maxLength={1000} value={reviewNotes[s.id]||''} onChange={e=>setReviewNotes(v=>({...v,[s.id]:e.target.value}))} placeholder="چه چیزی باید اصلاح شود؟"/></label><button type="button" disabled={busy||uploading||(reviewNotes[s.id]||'').trim().length<3} className="secondary" onClick={()=>rejectSubmission(s.id)}>رد با دلیل</button></td></tr>)}</tbody></table></div>}</div>}
 {section==='ثبت ملک'&&<form className="entry" onSubmit={saveProperty}>
 {fromSubmission&&<div className="panel"><h2>بررسی درخواست فروشنده</h2><p className="hint">{pendingApprovalCode?`آگهی با کد ${pendingApprovalCode} ثبت شده است. برای تکمیل تأیید دوباره دکمهٔ پایین فرم را بزنید.`:'مشخصات را بررسی کنید؛ کد ملک خودکار است. بعد از ذخیره، آگهی منتشر و درخواست تأیید می‌شود.'}</p><button type="button" className="secondary" onClick={()=>{setFromSubmission(null);setPendingApprovalCode(null);setForm(initial);setKind(null);setSection('درخواست‌های ثبت ملک')}}>بازگشت به درخواست‌ها</button></div>}
 {editCode&&<div className="panel"><h2>ویرایش ملک {editCode}</h2><p className="hint">مشخصات و قیمت آگهی را اصلاح کن. وضعیت معامله و کد ملک از اینجا تغییر نمی‌کند.</p><button type="button" className="secondary" onClick={()=>{setEditCode(null);setForm(initial);setKind(null);setSection('املاک ثبت‌شده')}}>انصراف از ویرایش</button></div>}
 <div className="panel"><h2>نوع ملک</h2><div className="kind-grid">{kinds.map(k=><button type="button" key={k.value} disabled={!!editCode} className={kind===k.value?'kind selected':'kind'} onClick={()=>changeKind(k.value)}>{k.label}</button>)}</div></div>
 {kind&&<>
 <div className="panel"><h2>مشخصات {kinds.find(k=>k.value===kind)?.label}</h2><div className="fields">
 <label>کد ملک — خودکار<input readOnly dir="ltr" aria-label="کد ملک — خودکار" value={pendingApprovalCode||form.public_code} placeholder={codeBusy?'در حال دریافت کد…':'کد خودکار'}/><small>کد را سرور تعیین می‌کند و قابل تغییر نیست.</small></label>{codeError&&<div className="error" role="alert">{codeError}<button type="button" onClick={()=>setCodeRetry(x=>x+1)}>تلاش مجدد دریافت کد</button></div>}
 {select('region_id','منطقه',regions.filter(r=>r.slug?.startsWith('R-')||r.slug==='evaz').map(r=>({value:r.id,label:r.name})),true)}
 {kind==='mehr'&&<>{field('building_area_m2','زیربنا (مترمربع)','number',true)}{select('mehr_section','بخش مسکن مهر',[{value:'محلی',label:'محلی'},{value:'فرهنگیان',label:'فرهنگیان'}],true)}{select('mehr_level','موقعیت طبقه',[{value:'بالا',label:'طبقهٔ بالا'},{value:'پایین',label:'طبقهٔ پایین'}],true)}</>}
 {kind==='land'&&<>{select('usage_type','کاربری',[{value:'مسکونی',label:'مسکونی'},{value:'تجاری',label:'تجاری'}],true)}{field('area_m2','متراژ زمین (مترمربع)','number',true)}{field('land_length_m','طول زمین (متر)','number')}{field('land_width_m','عرض زمین (متر)','number')}{select('land_frontage_type','نوع بر زمین',['تک بر','دو بر','دو کله','سه بر'].map(value=>({value,label:value})))}</>}
 {kind==='villa'&&<>{select('house_condition','نوع ساختمان',[{value:'نوساز',label:'نوساز'},{value:'کلنگی',label:'کلنگی'},{value:'نیمه‌کاره',label:'نیمه‌کاره'},{value:'چند سال ساخت',label:'چند سال ساخت'}],true)}{field('area_m2','متراژ زمین (مترمربع)','number',true)}{field('building_area_m2','زیربنا (مترمربع)','number',true)}{field('bedrooms','تعداد خواب','number')}{field('floor_count','تعداد طبقه','number')}</>}
 {kind==='apartment'&&<>{field('building_area_m2','زیربنا (مترمربع)','number',true)}{field('bedrooms','تعداد خواب','number')}{field('floor_count','تعداد طبقات ساختمان','number')}{field('build_year','سال ساخت (شمسی)','number')}</>}
 {kind==='national'&&<>{select('national_phase','فاز مسکن ملی',[1,2,3,4,5].map(x=>({value:String(x),label:`فاز ${x}`})),true)}{field('national_block','بلوک','number',true)}{select('national_level','موقعیت طبقه',[{value:'بالا',label:'بالا'},{value:'پایین',label:'پایین'},{value:'نامشخص',label:'نامشخص'}],true)}{select('national_stage','مرحله ساخت',['مرحله اولیه','دیوارچینی‌شده','مرحله سقف اول','مرحله سقف دوم','اتمام اسکلت کامل','اسکلت + تأسیسات کامل','تأسیسات + نما','کامل‌شده'].map(x=>({value:x,label:x})),true)}{field('building_area_m2','زیربنا (مترمربع)','number',true)}{field('national_notes','توضیحات مسکن ملی')}</>}
 {kind==='shop'&&<>{field('commercial_area_m2','متراژ مغازه (مترمربع)','number',true)}{field('street_frontage_m','بر خیابان (متر)','number')}</>}
 {kind==='garden'&&<>{field('area_m2','متراژ باغ (مترمربع)','number',true)}{field('land_length_m','طول باغ (متر)','number')}{field('land_width_m','عرض باغ (متر)','number')}{select('garden_water','آب',gardenUtilityOptions.map(value=>({value,label:value})))}{select('garden_power','برق',gardenUtilityOptions.map(value=>({value,label:value})))}{select('garden_deed','مدرک مالکیت',gardenDeedOptions.map(value=>({value,label:value})))}</>}
 {field('asking_price_toman','قیمت کل پیشنهادی (تومان)','number',true)}
 {kind==='land'&&<label>قیمت هر متر (تومان)<MoneyInput readOnly={!(Number(form.area_m2)>0)}
  value={Number(form.area_m2)>0&&form.asking_price_toman?String(Math.round(Number(form.asking_price_toman)/Number(form.area_m2))):''}
  onValue={value=>set('asking_price_toman',value?String(Math.round(Number(value)*Number(form.area_m2))):'')}/></label>}
 <label className="wide">توضیحات اضافی<textarea value={form.notes} onChange={e=>set('notes',e.target.value)} placeholder="توضیحات قابل نمایش در آگهی"/></label>
 </div></div>
 {kind!=='national'&&kind!=='shop'&&kind!=='garden'&&<div className="panel"><LocationPicker
  lat={form.latitude} lng={form.longitude}
  onChange={(latitude,longitude)=>setForm(current=>({...current,latitude,longitude}))}/></div>}
 <div className="panel"><MediaUploader items={media} onChange={setMedia} allowVideo={['villa','apartment','mehr','national'].includes(kind)} token={token} onBusy={setUploading}/><p className="hint">تاریخ آخرین به‌روزرسانی با ذخیرهٔ این فرم به صورت خودکار در سرور ثبت و در سایت شمسی نمایش داده می‌شود.</p></div>

 {error&&<div className="error" role="alert">{error}</div>}{saved&&<div className="success" role="status">{saved}</div>}<button disabled={busy||uploading||codeBusy||(!editCode&&!pendingApprovalCode&&!codeReservation)} className="submit">{busy?'در حال ذخیره…':editCode?'ذخیرهٔ تغییرات':'ثبت ملک'}</button>
 </>}
 </form>}
 {section==='مدیریت مناطق'&&canManageRegions&&<section className="panel">
  <h2>افزودن منطقهٔ جدید</h2>
  <form onSubmit={saveRegion}>
   <div className="fields"><label>نام منطقه<input required maxLength={80} value={regionName} onChange={event=>setRegionName(event.target.value)} placeholder="مثلاً شهرک فردوس"/></label></div>
   <div className="actions"><button disabled={busy||!regionName.trim()}>ثبت منطقه</button></div>
  </form>
  <h3>مناطق ثبت‌شده</h3>
  <ul>{regions.filter(region=>region.slug?.startsWith('R-')).map(region=><li key={region.id}><bdi>{region.slug}</bdi> — {region.name}</li>)}</ul>
 </section>}
 {section==='املاک ثبت‌شده'&&<div className="panel registered-properties"><h2>املاک ثبت‌شده</h2><WhatsAppListings/><form className="report-toolbar" onSubmit={e=>{e.preventDefault();setListOffset(0);setListCode(listQuery.trim());setListRetry(x=>x+1)}}><div className="property-live-search"><label htmlFor="property-live-search">جست‌وجوی املاک</label><div><input id="property-live-search" type="search" maxLength={160} dir="auto" value={listQuery} onChange={e=>setListQuery(e.target.value)} placeholder="مثلاً بردسپی"/><button type="submit" aria-label="جست‌وجو"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg></button></div></div><button type="button" className="secondary" disabled={listLoading||busy} onClick={()=>{setListQuery('');setListCode('');setListOffset(0);setListRetry(x=>x+1)}}>نمایش همه و تازه‌سازی</button></form>{listLoading&&<p role="status">در حال دریافت املاک…</p>}{error&&<button type="button" onClick={()=>setListRetry(x=>x+1)}>تلاش مجدد دریافت املاک</button>}{!listLoading&&!error&&<p>نمایش {listTotal?(listOffset+1).toLocaleString('fa-IR'):'۰'} تا {Math.min(listOffset+items.length,listTotal).toLocaleString('fa-IR')} از {listTotal.toLocaleString('fa-IR')} ملک · هر صفحه {listLimit.toLocaleString('fa-IR')} مورد</p>}<div className="table-wrap"><table className="property-list-table"><thead><tr>{propertyListColumns.map(([key,label])=><th key={key} scope="col" aria-sort={listOrder.sort===key?(listOrder.direction==='asc'?'ascending':'descending'):undefined}><button type="button" className="property-sort" onClick={()=>sortProperties(key)}>{label}<span aria-hidden="true">{listOrder.sort===key?(listOrder.direction==='asc'?'↑':'↓'):'↕'}</span></button></th>)}<th scope="col">عملیات</th></tr></thead><tbody>{items.map(p=><tr key={p.public_code}><td data-label="کد"><b className="property-list-code">{p.public_code}</b></td><td data-label="نوع و محدوده"><strong>{p.property_type}</strong><small>{p.neighborhood||p.region||'—'}</small></td><td data-label="وضعیت">{{'آگهی فروش':'فعال','غیرفعال':'متوقف‌شده','فروخته شده':'فروخته‌شده'}[p.status as string]||p.status}<br/><small>بررسی موجودبودن: {p.availability_checked_at?new Date(p.availability_checked_at).toLocaleDateString('fa-IR',{timeZone:'Asia/Tehran'}):'ثبت نشده'}</small></td><td data-label="متراژ">{(p.area_m2||p.building_area_m2||p.commercial_area_m2)?.toLocaleString('fa-IR')||'—'}</td><td data-label="قیمت کل"><strong>{(p.status==='فروخته شده'?p.sale_price_toman:p.asking_price_toman)?.toLocaleString('fa-IR')||'—'}</strong><small>تومان</small></td><td data-label="موقعیت">{!usesPropertyMap({property_code:p.property_type_code,property_type:p.property_type})?'نیازی ندارد':<span className={p.latitude!=null&&p.longitude!=null?'property-location-set':'property-location-missing'}>{p.latitude!=null&&p.longitude!=null?'ثبت‌شده':'بدون موقعیت'}</span>}</td><td data-label="املاک ویژه"><div className="property-feature-controls">
   {canChangeSample?<button type="button" className="property-feature-toggle" role="switch"
    aria-label={`املاک ویژه، کد ${p.public_code}`} aria-checked={!!p.featured_at}
    disabled={busy||uploading||listLoading||(!p.featured_at&&p.status!=='آگهی فروش')}
    onClick={()=>void setFeatured(p.public_code,!p.featured_at)}>{p.featured_at?'روشن':'خاموش'}</button>:p.featured_at?'روشن':'خاموش'}
   {p.featured_rank!=null&&(canChangeSample?
    <button type="button" className="property-feature-rank" disabled={busy||uploading||listLoading}
     aria-label={`ویرایش ترتیب آگهی ${p.public_code}، جایگاه ${p.featured_rank}`}
     onClick={()=>setFeaturedEdit({code:p.public_code,value:String(p.featured_rank)})}>{p.featured_rank.toLocaleString('fa-IR')}</button>
    :<span className="property-feature-rank">{p.featured_rank.toLocaleString('fa-IR')}</span>)}
  </div>
  {featuredEdit&&featuredEdit.code===p.public_code&&p.featured_rank!=null&&<form className="property-feature-order" onSubmit={event=>{
   event.preventDefault();
   const position=Number(featuredEdit.value);
   if(!busy&&!listLoading&&Number.isSafeInteger(position)&&position>=1)void setFeatured(p.public_code,true,position);
  }}>
   <input type="number" min={1} step={1} required autoFocus dir="ltr"
    aria-label="جایگاه جدید آگهی" value={featuredEdit.value} disabled={busy}
    onChange={event=>setFeaturedEdit({code:p.public_code,value:event.target.value})}/>
   <button type="submit" disabled={busy||uploading||listLoading}>ثبت</button>
   <button type="button" className="secondary" disabled={busy} onClick={()=>setFeaturedEdit(null)}>انصراف</button>
  </form>}</td><td data-label="عملیات"><details className="row-actions"><summary aria-label={`عملیات ملک ${p.public_code}`}>عملیات</summary><div className="row-action-buttons">{canChangeSample&&sampleForRow(p)&&<div className="property-sample-admin"><img src={sampleForRow(p)!} alt="تصویر نمونهٔ فعلی" loading="lazy"/><button type="button" className="secondary" disabled={busy||uploading} onClick={()=>void advanceSample(p.public_code)}>تغییر عکس نمونه</button></div>}{p.status==='آگهی فروش'&&<button type="button" disabled={busy||uploading} className="secondary" onClick={()=>void confirmAvailability(p)}>موجودبودن بررسی شد</button>}{p.status==='فروخته شده'?'—':<button type="button" className="secondary" onClick={()=>startEdit(p)}>ویرایش</button>} {p.status==='فروخته شده'?'—':<button type="button" disabled={busy||uploading} className="secondary" onClick={()=>changeVisibility(p)}>{p.status==='غیرفعال'?'فعال‌کردن':'غیرفعال‌کردن'}</button>} {usesPropertyMap({property_code:p.property_type_code,property_type:p.property_type})&&<button type="button" className="secondary" onClick={()=>{setEditingLocation({code:p.public_code,lat:p.latitude==null?'':String(p.latitude),lng:p.longitude==null?'':String(p.longitude)});setLocationOpenCount(count=>count+1);setSaved('');setError('')}}>{p.latitude==null?'تعیین موقعیت':'اصلاح موقعیت'}</button>} {(adminIdentity?.role==='owner'||adminIdentity?.role==='admin')&&<button type="button" className="secondary"
 disabled={busy||uploading} onClick={()=>void removeListing(p.public_code)}>حذف آگهی</button>}
 {p.status==='آگهی فروش'?<button type="button" className="secondary" onClick={()=>{setSelling({code:p.public_code,date:'',price:'',notes:''});setEditingLocation(null);setError('');setSaved('')}}>ثبت معامله</button>:p.status}</div></details></td></tr>)}</tbody></table></div>{!listLoading&&!error&&items.length===0&&<p>{listCode?'ملکی با این عبارت پیدا نشد.':'هنوز ملکی برای نمایش ثبت نشده است.'}</p>}<nav className="actions" aria-label="صفحه‌بندی املاک"><button type="button" disabled={listLoading||busy||listOffset===0} onClick={()=>setListOffset(0)}>صفحهٔ اول</button><button type="button" disabled={listLoading||busy||listOffset===0} onClick={()=>setListOffset(v=>Math.max(0,v-listLimit))}>صفحهٔ قبل</button><button type="button" disabled={listLoading||busy||listOffset+listLimit>=listTotal} onClick={()=>setListOffset(v=>v+listLimit)}>صفحهٔ بعد</button><button type="button" disabled={listLoading||busy||listOffset+listLimit>=listTotal} onClick={()=>setListOffset(Math.max(0,Math.ceil(listTotal/listLimit)-1)*listLimit)}>صفحهٔ آخر</button></nav>{selling&&<form className="location-edit" onSubmit={saveSale}><h3>ثبت معاملهٔ ملک {selling.code}</h3><p className="hint">پس از ثبت معامله، آگهی عمومی این ملک بسته می‌شود. قیمت این معامله در شاخص قیمت اعلامی شما وارد نمی‌شود.</p><div className="fields"><label>تاریخ معامله (شمسی: ۱۴۰۵/۰۷/۰۳)<input required dir="ltr" placeholder="1405/07/03" pattern="[0-9]{4}/(0[1-9]|1[0-2])/(0[1-9]|[12][0-9]|3[01])" value={selling.date} onChange={e=>setSelling(v=>v?{...v,date:e.target.value}:v)}/></label><label>قیمت قطعی معامله (تومان)<MoneyInput required value={selling.price} onValue={value=>setSelling(v=>v?{...v,price:value}:v)}/></label><label className="wide">یادداشت داخلی<textarea value={selling.notes} onChange={e=>setSelling(v=>v?{...v,notes:e.target.value}:v)}/></label></div><div className="actions"><button disabled={busy||uploading}>ثبت معامله و بستن آگهی</button><button type="button" className="secondary" onClick={()=>setSelling(null)}>انصراف</button></div></form>}{editingLocation&&<form className="location-edit" onSubmit={saveLocation}><h3 ref={locationHeading} className="location-edit-heading" tabIndex={-1}>موقعیت ملک {editingLocation.code}</h3><LocationPicker lat={editingLocation.lat} lng={editingLocation.lng} onChange={(lat,lng)=>setEditingLocation(v=>v?{...v,lat,lng}:v)}/><div className="actions"><button disabled={busy||uploading}>ذخیرهٔ موقعیت</button><button type="button" className="secondary" onClick={()=>setEditingLocation(null)}>انصراف</button></div></form>}</div>}
 {section==='قیمت شاخص'&&<div className="panel"><h2>قیمت اعلامی خودمونی</h2><p className="hint">فقط قیمت اعلامی شما در شاخص سایت نمایش داده می‌شود. برای هر ماه، گروه و منطقه یک قیمت ثبت کنید؛ ثبت دوباره همان قیمت را به‌روز می‌کند. قیمت زمین و زیربنا برای هر متر و قیمت مسکن مهر برای کل واحد است.</p>
 <form className="fields" onSubmit={saveEstimate}>
 <label>ماه شمسی (مانند 1405/07)<input required dir="ltr" placeholder="1405/07" pattern="[0-9]{4}/(0[1-9]|1[0-2])" value={estimate.period} onChange={e=>setEstimate(v=>({...v,period:e.target.value}))}/></label>
 <label>نوع نمودار<select value={estimate.segment.startsWith('land_')?'land':estimate.segment.startsWith('mehr')?'mehr':'building'} onChange={e=>setEstimate(v=>({...v,segment:e.target.value==='land'?'land_residential':e.target.value==='building'?'house_new':'mehr_upper',region_key:e.target.value==='land'?'':'all'}))}><option value="land">زمین</option><option value="building">زیربنا</option><option value="mehr">مسکن مهر</option></select></label>
 {estimate.segment.startsWith('land_')&&<label>کاربری زمین<select value={estimate.segment} onChange={e=>setEstimate(v=>({...v,segment:e.target.value}))}><option value="land_residential">مسکونی</option><option value="land_commercial">تجاری</option></select></label>}
 {(estimate.segment==='house_new'||estimate.segment==='apartment')&&<label>نوع زیربنا<select value={estimate.segment} onChange={e=>setEstimate(v=>({...v,segment:e.target.value}))}><option value="house_new">خانهٔ ویلایی نوساز</option><option value="apartment">آپارتمان</option></select></label>}
 {estimate.segment.startsWith('mehr')&&<label>موقعیت طبقهٔ مسکن مهر<select value={estimate.segment} onChange={e=>setEstimate(v=>({...v,segment:e.target.value}))}><option value="mehr_upper">طبقهٔ بالا</option><option value="mehr_lower">طبقهٔ پایین</option></select></label>}
 <label>منطقه<select required={estimate.segment.startsWith('land_')} value={estimate.region_key} onChange={e=>setEstimate(v=>({...v,region_key:e.target.value}))}>{!estimate.segment.startsWith('land_')&&<option value="all">کل اوز</option>}{estimate.segment.startsWith('land_')&&<option value="">انتخاب کنید</option>}{estimate.segment.startsWith('land_')&&regions.filter(r=>r.slug?.startsWith('R-')&&r.land_price_eligible!==false).map(r=><option key={r.id} value={r.slug}>{r.slug} — {r.name}</option>)}</select></label>
 <label>{estimate.segment.startsWith('mehr')?'قیمت اعلامی کل واحد (تومان)':'قیمت اعلامی هر متر (تومان)'}<MoneyInput required value={estimate.value_toman} onValue={value=>setEstimate(v=>({...v,value_toman:value}))}/></label><button disabled={busy||uploading} className="submit">ذخیرهٔ قیمت اعلامی</button></form>
 <h3>آخرین قیمت‌های ثبت‌شده</h3><div className="table-wrap"><table><thead><tr><th>ماه</th><th>گروه</th><th>منطقه</th><th>قیمت (تومان)</th></tr></thead><tbody>{estimates.map((x,i)=><tr key={i}><td>{x.period}</td><td>{({land_residential:'زمین مسکونی',land_commercial:'زمین تجاری',house_new:'خانهٔ ویلایی نوساز',apartment:'آپارتمان',mehr:'مسکن مهر · قدیمی بدون تفکیک طبقه',mehr_upper:'مسکن مهر · طبقهٔ بالا',mehr_lower:'مسکن مهر · طبقهٔ پایین'} as Record<string,string>)[x.segment]||x.segment}</td><td>{x.region_key==='all'?'کل اوز':regions.find(r=>r.slug===x.region_key)?.name||x.region_key}</td><td>{Number(x.value_toman).toLocaleString('fa-IR')}</td></tr>)}</tbody></table></div>{estimates.length===0&&<p>هنوز قیمتی ثبت نشده است.</p>}</div>}
 {token&&adminIdentity?.role==='owner'&&section==='مدیریت بنگاه‌ها'&&<AgencyAdmin key="accounts" token={token} mode="accounts"/>}
 {token&&adminIdentity?.role==='owner'&&section==='درخواست‌های بنگاه‌ها'&&<AgencyAdmin key="review" token={token} mode="review"/>}
 {token&&(adminIdentity?.role==='owner'||adminIdentity?.role==='admin')&&section==='درخواست‌های خرید و مشاوره'&&<AgencyAdmin key="inquiries" token={token} mode="inquiries"/>}
 {token&&section==='مدیریت ادمین‌ها'&&adminIdentity?.role==='owner'&&<AdminAccounts token={token} currentId={adminIdentity.sub} onSessionChanged={()=>clearAdminSession('حساب شما ذخیره شد؛ با نام کاربری و رمز فعلی دوباره وارد شوید.')}/>}
 {token&&['پیام‌های تماس',...(adminIdentity?.role==='owner'||adminIdentity?.role==='admin'?['درخواست‌های خرید و مشاوره']:[]),'رفتار بازدیدکنندگان','نگهداری و خطاها'].includes(section)&&<LaunchAdmin token={token} section={section} canCleanup={adminIdentity?.role==='owner'}/>}
 {token&&(section==='کاربران و مخاطبان'||section==='پیامک‌ها')&&<CRM token={token} section={section}/>}
 {section!=='ثبت ملک'&&error&&<div className="error" role="alert">{error}</div>}{section!=='ثبت ملک'&&saved&&<div className="success" role="status">{saved}</div>}
 </main></div>;
}
