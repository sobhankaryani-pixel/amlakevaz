import {usesPropertyMap} from './mapPresentation';
import PropertyIcon from './PropertyIcon';
import PropertySample from './PropertySample';
import './property-photo-preview.css';
import {mediaUrl,thumbnailUrl} from './mediaOrigin';
import PhotoViewer from './PhotoViewer';
import VisitCounts from './VisitCounts';
import {SavePropertyButton} from './SavedProperties';
import PropertyInquiry from './PropertyInquiry';
import {applyMetadata} from './seo';
import {canonicalPath,pageMetadata,propertyMetadata,propertyFailureMetadata} from './seoMetadata.js';
import {fetchWithTimeout as fetch} from './http';
import {useEffect,useState} from 'react';
import {API,isLandListing,landUnitPrice,type Property} from './propertyUI';
import {propertyPath,navigate} from './navigation';
import {track} from './analytics';
import type {MediaItem} from './MediaUploader';
export type PropertyDetail=Property & {media?:MediaItem[];updated_at?:string|null;availability_checked_at?:string|null;registration_month?:string|null;public_notes?:string|null;build_year?:number|null;street_width?:number|null;street_frontage_m?:number|null;floor?:number|null;land_length_m?:number|null;land_width_m?:number|null};
export const persianDate=(date?:string|null)=>date?new Date(date).toLocaleDateString('fa-IR-u-ca-persian',{timeZone:'Asia/Tehran',year:'numeric',month:'long',day:'numeric'}):'ثبت نشده';
const fmt=(n:number)=>Number(n).toLocaleString('fa-IR');
function PreviewPhoto({url,alt,main=false}:{url:string;alt:string;main?:boolean}){
 const original=mediaUrl(url);
 const [useOriginal,setUseOriginal]=useState(false);
 const preview=thumbnailUrl(url);
 return <img className={main?'property-main-photo':undefined} src={useOriginal?original:preview}
  alt={alt} loading={main?'eager':'lazy'} fetchPriority={main?'high':'low'} decoding="async" onError={event=>{
   if(!useOriginal&&preview!==original)setUseOriginal(true);
   else event.currentTarget.alt='تصویر در دسترس نیست';
  }}/>;
}
const factIcons = {
 'نوع ملک':'tag', 'منطقه':'pin', 'محله یا محدوده':'pin', 'متراژ زمین':'area',
 'زیربنا':'area', 'متراژ تجاری':'area', 'کاربری':'layers', 'طول زمین':'length',
 'عرض زمین':'width', 'سال ساخت':'calendar', 'ماه ثبت توسط مدیریت':'calendar',
 'عرض گذر':'width', 'بر ملک':'length',
} as const;
export function PropertyContent({item,embedded=false}:{item:PropertyDetail;embedded?:boolean}){
 const [sharing,setSharing]=useState(false);
 const [notice,setNotice]=useState(''),[active,setActive]=useState(0),[viewer,setViewer]=useState(false);
 const images=(item.media||[]).filter(x=>x.kind==='image');if(item.cover_photo_url&&!images.some(x=>x.url===item.cover_photo_url))images.unshift({url:item.cover_photo_url,kind:'image'});
 const videos=(item.media||[]).filter(x=>x.kind==='video');
 const fields:[string,unknown][]=[['نوع ملک',item.property_type],['متراژ زمین',item.area_m2?`${fmt(item.area_m2)} متر مربع`:null],['منطقه',item.region],['محله یا محدوده',item.neighborhood],['زیربنا',item.building_area_m2?`${fmt(item.building_area_m2)} مترمربع`:null],['متراژ تجاری',item.commercial_area_m2?`${fmt(item.commercial_area_m2)} مترمربع`:null],['کاربری',item.usage_type],['طول زمین',item.land_length_m?`${fmt(item.land_length_m)} متر`:null],['نوع بر زمین',isLandListing(item)?item.land_frontage_type:null],['عرض زمین',item.land_width_m?`${fmt(item.land_width_m)} متر`:null],['تعداد خواب',item.bedrooms!=null?fmt(item.bedrooms):null],['تعداد طبقات',item.floor_count!=null?fmt(item.floor_count):null],['طبقه',item.floor!=null?fmt(item.floor):null],['سال ساخت',item.build_year?fmt(item.build_year):null],['وضعیت بنا',item.house_condition],['بخش مسکن مهر',item.mehr_section],['طبقهٔ مسکن مهر',item.mehr_level],['فاز مسکن ملی',item.national_phase],['بلوک',item.national_block],['طبقهٔ مسکن ملی',item.national_level],['مرحلهٔ ساخت',item.national_stage],['عرض گذر',item.street_width?`${fmt(item.street_width)} متر`:null],['بر ملک',item.street_frontage_m?`${fmt(item.street_frontage_m)} متر`:null],['ماه ثبت توسط مدیریت',item.registration_month]];
 async function share(){
  if(sharing)return;setSharing(true);
  const url=location.origin+propertyPath(item.public_code),title=`${item.property_type} در ${item.neighborhood||item.region||'اوز'} — کد ${item.public_code}`;
  try{if(navigator.share)await navigator.share({title,url});else if(navigator.clipboard){await navigator.clipboard.writeText(url);setNotice('لینک آگهی کپی شد.')}else setNotice(url);track('share',{},item.public_code)}catch(e){if((e as Error).name!=='AbortError')setNotice(url)}finally{setSharing(false)}
 }
 const unitPrice=isLandListing(item)?landUnitPrice(Number(item.asking_price_toman),item.area_m2):'';
 const hasMap=!embedded&&usesPropertyMap(item)&&item.latitude!=null&&item.longitude!=null;
 return <article className={`property-full property-detail-card${embedded?' property-detail-embedded':''}`}>
  <header className="property-detail-heading">
   <h1>{item.property_type} در {item.neighborhood||item.region||'اوز'}</h1>
   <div className="property-heading-actions"><span className="property-active"><PropertyIcon name="check"/>آگهی فعال</span><button className="property-share-action" type="button" disabled={sharing} aria-busy={sharing} onClick={()=>void share()}>اشتراک‌گذاری آگهی</button></div>
  </header>
  <div className="property-detail-grid">
   <div className="property-detail-media">{images.length?<div className="property-gallery"><button type="button" className="property-photo-open" aria-label="بزرگ‌نمایی عکس‌های ملک" onClick={()=>setViewer(true)}><PreviewPhoto key={images[Math.min(active,images.length-1)].url} url={images[Math.min(active,images.length-1)].url} alt={`تصویر ملک ${item.public_code}`} main/></button>{viewer&&<PhotoViewer images={images} active={Math.min(active,images.length-1)} onChange={setActive} onClose={()=>setViewer(false)} code={item.public_code}/>}{images.length>1&&<div className="property-thumbnails">{images.map((x,i)=><button type="button" key={x.url} className={i===active?'active':''} aria-label={`نمایش عکس ${i+1}`} aria-pressed={i===active} onClick={()=>setActive(i)}><PreviewPhoto url={x.url} alt={`عکس ${i+1}`}/></button>)}</div>}</div>:<PropertySample property={item} className="property-sample-detail"/>}</div>
   <div className="property-detail-prices"><strong className="property-full-price"><PropertyIcon name="price"/><span>{fmt(item.asking_price_toman)} تومان</span></strong>{unitPrice&&<strong className="property-unit-price">{unitPrice}</strong>}<p className="property-availability">{item.availability_checked_at?`آخرین بررسی موجودی: ${persianDate(item.availability_checked_at)}`:'برای اطمینان از موجود بودن ملک، قبل از بازدید تماس بگیرید.'}</p></div>
   <dl className="property-facts">
    {fields.filter(([,value])=>value!=null&&value!=='').map(([label,value])=><div key={label}>
     <PropertyIcon name={factIcons[label as keyof typeof factIcons]??'layers'}/>
     <dt>{label}</dt><dd>{String(value)}</dd>
    </div>)}
   </dl>
   {hasMap&&<button className="property-map-action" type="button" onClick={()=>{track('map_open',{},item.public_code);navigate('map',item.public_code)}}>
    <PropertyIcon name="pin"/>نمایش روی نقشه
   </button>}
  </div>
  <PropertyInquiry code={item.public_code}/>
  <SavePropertyButton code={item.public_code} title={`${item.property_type} در ${item.neighborhood||item.region||'اوز'}`}/>
  {item.public_notes&&<section><h2>توضیحات ملک</h2><p className="property-description">{item.public_notes}</p></section>}
  {videos.length>0&&<section><h2>فیلم ملک</h2>{videos.map(x=><video key={x.url} src={mediaUrl(x.url)} controls playsInline preload="none" aria-label="فیلم ملک"/>)}</section>}
  <footer className="property-detail-footer">
   <div><PropertyIcon name="calendar"/><span>آخرین به‌روزرسانی<time dateTime={item.updated_at||undefined}>{item.updated_at?persianDate(item.updated_at):'ثبت نشده'}</time></span></div>
   <div><PropertyIcon name="calendar"/><span>تاریخ انتشار<time dateTime={item.published_at||undefined}>{persianDate(item.published_at)}</time></span></div>
   <div className="property-detail-meta"><VisitCounts code={item.public_code}/><small>کد ملک {item.public_code}</small></div>
  </footer>
  {notice&&<p role="status" className="share-notice">{notice}</p>}
 </article>
}
export default function PropertyPage({code,embedded=false}:{code:string;embedded?:boolean}){
 const [resolvedCode,setResolvedCode]=useState(''),[errorStatus,setErrorStatus]=useState(0);
 const [item,setItem]=useState<PropertyDetail|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setLoading(true);setError('');setItem(null);fetch(API+'/api/public/property-detail?code='+encodeURIComponent(code)).then(async r=>{const d=await r.json();if(!r.ok)throw Object.assign(Error(typeof d.detail==='string'?d.detail:'دریافت آگهی انجام نشد'),{status:r.status});return d.item}).then(d=>{if(live){setItem(d);setResolvedCode(code);track('property_view',{},code)}}).catch(e=>{if(live){setError(e.message);setErrorStatus(e.status||503);setResolvedCode(code)}}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[code,retry]);
 useEffect(()=>{
  if(canonicalPath(window.location.pathname)!==propertyPath(code))return;
  const metadata=!loading&&resolvedCode===code?(error?propertyFailureMetadata(propertyPath(code),errorStatus):item?propertyMetadata(item):pageMetadata(propertyPath(code))):pageMetadata(propertyPath(code));
  applyMetadata(metadata);
 },[code,item,error,errorStatus,loading,resolvedCode]);
 return <section className="content-section property-page">{!embedded&&<button className="link-button" onClick={()=>navigate('listings')}>همهٔ آگهی‌ها</button>}{loading?<p role="status" className="state-message">در حال دریافت مشخصات ملک…</p>:error?<div role="alert" className="state-message"><p>{error}</p>{errorStatus!==404&&<button onClick={()=>setRetry(x=>x+1)}>تلاش مجدد</button>}<a href="tel:09212745755">تماس با مشاور</a></div>:item&&<PropertyContent key={code} item={item} embedded={embedded}/>}</section>
}
