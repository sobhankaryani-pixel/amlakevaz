import PropertySample from './PropertySample';
export {API} from '../api';
import {API} from '../api';
import {propertyPath} from './navigation';
import {mediaUrl,thumbnailUrl} from './mediaOrigin';
import {useEffect,useRef,useState} from 'react';


export const contact='https://wa.me/989212745755';
export type Page='home'|'listings'|'map'|'index'|'areas'|'register'|'account'|'about'|'contact'|'property'|'agency'|'notfound';
export type Property={sample_photo_index?:number;sample_land_fronts?:number;land_frontage_type?:string|null;public_code:string;property_code:string;property_type:string;region:string|null;region_key:string|null;neighborhood:string|null;area_m2:number|null;building_area_m2:number|null;commercial_area_m2:number|null;bedrooms:number|null;mehr_section:string|null;mehr_level:string|null;usage_type:string|null;house_condition:string|null;floor_count:number|null;national_phase:string|null;national_block:string|null;national_level:string|null;national_stage:string|null;latitude:number|null;longitude:number|null;cover_photo_url:string|null;asking_price_toman:number;published_at:string|null};
export const money=(n:number)=>`${n.toLocaleString('fa-IR')} تومان`;
export const propertyKinds=[{value:'all',label:'همهٔ املاک'},{value:'land',label:'زمین'},{value:'villa',label:'خانهٔ ویلایی'},{value:'apartment',label:'آپارتمان'},{value:'mehr',label:'مسکن مهر'},{value:'national',label:'مسکن ملی'},{value:'shop',label:'مغازه'},{value:'garden',label:'باغ شهری'}];
export function kindOf(p:Property){const c=p.property_code;return c==='urban_garden'?'garden':c==='mehr_housing'?'mehr':c==='national_housing'?'national':c==='apartment'?'apartment':['shop','commercial'].includes(c)?'shop':['villa_house','villa'].includes(c)?'villa':'land'}
export function isLandListing(item:Property){
 return ['raw_land','commercial_land','land'].includes(item.property_code);
}

export function landUnitPrice(total:number,area:number|null){
 if(!area||area<=0||!Number.isFinite(area)||total<=0||!Number.isFinite(total))return '';
 const unit=total/area;
 const format=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:1});
 return unit>=1000000?`متری ${format.format(unit/1000000)} میلیون تومان`:`متری ${format.format(unit)} تومان`;
}

function listingType(item:Property){
 if(isLandListing(item))return item.property_code==='commercial_land'||item.usage_type==='تجاری'?'زمین تجاری':'زمین مسکونی';
 return propertyKinds.find(kind=>kind.value===kindOf(item))?.label.replace('خانهٔ ویلایی','خانه ویلایی')||item.property_type;
}

export function facts(p:Property){const v:string[]=[];if(p.national_phase)v.push(`فاز ${p.national_phase}`);if(p.national_block)v.push(`بلوک ${p.national_block}`);if(p.national_level)v.push(`طبقهٔ ${p.national_level}`);if(p.national_stage)v.push(p.national_stage);if(p.area_m2)v.push(`${Number(p.area_m2).toLocaleString('fa-IR')} متر زمین`);if(p.building_area_m2)v.push(`${Number(p.building_area_m2).toLocaleString('fa-IR')} متر زیربنا`);if(p.commercial_area_m2)v.push(`${Number(p.commercial_area_m2).toLocaleString('fa-IR')} متر مغازه`);if(p.bedrooms!=null)v.push(`${Number(p.bedrooms).toLocaleString('fa-IR')} خواب`);if(p.mehr_level)v.push(`طبقهٔ ${p.mehr_level}`);if(p.mehr_section)v.push(`بخش ${p.mehr_section}`);if(p.usage_type)v.push(`کاربری ${p.usage_type}`);return v.slice(0,3)}
export function imageUrl(p:Property){return p.cover_photo_url?.startsWith('https://')?mediaUrl(p.cover_photo_url):null}
const featuredIcons = {
 area: 'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6',
 pin: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
 price: 'M21 6c0 2-4 4-9 4S3 8 3 6s4-4 9-4 9 2 9 4ZM3 6v5c0 2 4 4 9 4s9-2 9-4V6M3 11v5c0 2 4 4 9 4s9-2 9-4v-5',
} as const;

function FeaturedIcon({name}:{name:keyof typeof featuredIcons}){
 return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={featuredIcons[name]}/></svg>;
}

function nationalPhaseLabel(item:Property){
 const phase=item.national_phase?.trim();
 return phase?`فاز ${phase.replace(/[0-9]/g,d=>'۰۱۲۳۴۵۶۷۸۹'[Number(d)])}`:'فاز ثبت نشده';
}

function FeaturedListingBody({item}:{item:Property}){
 const kind=kindOf(item);
 const isNational=kind==='national';
 const isMehr=kind==='mehr';
 const isHome=['villa','apartment'].includes(kind);
 const progress=isNational?item.national_stage?.trim()||'مرحلهٔ پیشرفت ثبت نشده'
  :item.mehr_level?.trim()?`طبقهٔ ${item.mehr_level.trim()}`:'طبقه ثبت نشده';
 const area=(kind==='land'||kind==='garden')?item.area_m2:item.commercial_area_m2||item.area_m2;
 const homeAreas=[['زمین',item.area_m2],['زیربنا',item.building_area_m2]] as const;
 const location=isNational?nationalPhaseLabel(item):[item.region,item.neighborhood!==item.region?item.neighborhood:null].filter(Boolean).join('، ')||'اوز';
 return <div className="listing-body featured-listing-body">
  <h3>{listingType(item)}</h3>
  <div className="featured-listing-location"><span><FeaturedIcon name="pin"/><span className="featured-location-name" title={location}>{location}</span></span><small>کد {item.public_code}</small></div>
  {(isNational||isMehr)?<div className="featured-listing-facts"><span>{progress}</span></div>:isHome&&(item.area_m2||item.building_area_m2)?<div className="featured-listing-facts featured-listing-home-areas">
   {homeAreas.map(([label,value])=>value?<span key={label} aria-label={`${label} ${Number(value).toLocaleString('fa-IR')} متر مربع`}>
    <small>{label}</small> {Number(value).toLocaleString('fa-IR')} متر
   </span>:null)}
  </div>:!isHome&&!!area&&<div className="featured-listing-facts">
   <span><FeaturedIcon name="area"/><span>{Number(area).toLocaleString('fa-IR')} متر مربع</span></span>
  </div>}
  <strong className="listing-price featured-listing-price"><FeaturedIcon name="price"/><span><b>{Number(item.asking_price_toman).toLocaleString('fa-IR')}</b> <small>تومان</small></span></strong>
  <span className="featured-listing-action">مشاهدهٔ آگهی</span>
 </div>;
}

export function ListingCard({item,onOpen,eager=false,featured=false}:{item:Property;onOpen:(item:Property)=>void;eager?:boolean;featured?:boolean}){const [broken,setBroken]=useState(false),[original,setOriginal]=useState(false);const full=imageUrl(item);const photo=full?(original?full:thumbnailUrl(full)):null;useEffect(()=>{setBroken(false);setOriginal(false)},[item.cover_photo_url]);return <article className="listing-card"><a href={propertyPath(item.public_code)} className="listing-open" onClick={event=>{if(event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();onOpen(item)}}} aria-label={`مشخصات ملک ${item.public_code}`}><div className="listing-image">{photo&&!broken?<img src={photo} alt={`تصویر ثبت‌شده برای ${item.property_type}`} loading={eager?'eager':'lazy'} fetchPriority={eager?'auto':'low'} decoding="async" onError={()=>{if(!original&&photo!==full)setOriginal(true);else setBroken(true)}}/>:full?<div className="listing-image-empty">تصویر در دسترس نیست</div>:<PropertySample property={item}/>}<span className="listing-tag">{item.property_type}</span></div>{featured?<FeaturedListingBody item={item}/>:<div className="listing-body"><span className="listing-code">کد ملک {item.public_code}</span><h3>{item.property_type} در {item.neighborhood||item.region||'اوز'}</h3><p>{kindOf(item)==='national'?(item.national_stage?.trim()||'مرحلهٔ پیشرفت ثبت نشده'):facts(item).length?facts(item).join(' · '):'مشخصات بیشتر در آگهی'}</p><div className="listing-location"><span aria-hidden="true">⌖</span>{kindOf(item)==='national'?nationalPhaseLabel(item):[item.region||'اوز',item.neighborhood!==item.region?item.neighborhood:null].filter(Boolean).join('، ')}</div><strong className="listing-price"><b>{Number(item.asking_price_toman).toLocaleString('fa-IR')}</b> <small>تومان</small></strong></div>}</a></article>}
export function Carousel({items,onOpen}:{items:Property[];onOpen:(p:Property)=>void}){
 const viewport=useRef<HTMLDivElement>(null),drag=useRef<{x:number;left:number;pointer:number;moved:boolean}|null>(null),suppressClick=useRef(false),manualUntil=useRef(0);
 const [edges,setEdges]=useState({overflow:false,start:true,end:false,progress:0}),[paused,setPaused]=useState(false),[documentVisible,setDocumentVisible]=useState(document.visibilityState!=='hidden');
 const interact=()=>{manualUntil.current=Date.now()+15000};
 function measure(){const el=viewport.current;if(!el)return;const maximum=Math.max(0,el.scrollWidth-el.clientWidth),position=Math.max(0,Math.min(maximum,-el.scrollLeft));setEdges(previous=>{const next={overflow:maximum>2,start:position<2,end:position>=maximum-2,progress:maximum>2?Math.round(position/maximum*100):0};return previous.overflow===next.overflow&&previous.start===next.start&&previous.end===next.end&&previous.progress===next.progress?previous:next})}
 useEffect(()=>{const el=viewport.current;if(!el)return;measure();const observer=new ResizeObserver(measure);observer.observe(el);const track=el.querySelector('.carousel-track');if(track)observer.observe(track);return()=>observer.disconnect()},[items.length]);
 useEffect(()=>{const update=()=>setDocumentVisible(document.visibilityState!=='hidden');document.addEventListener('visibilitychange',update);return()=>document.removeEventListener('visibilitychange',update)},[]);
 function shift(direction:number,automatic=false){const el=viewport.current,card=el?.querySelector<HTMLElement>('.listing-card');if(!el||!card)return;if(!automatic)interact();const gap=parseFloat(getComputedStyle(el.querySelector('.carousel-track')!).gap)||12;const step=card.getBoundingClientRect().width+gap;const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;el.scrollBy({left:-direction*step,behavior:reduced?'auto':'smooth'})}
 useEffect(()=>{if(paused||!documentVisible||!edges.overflow||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const timer=window.setInterval(()=>{if(Date.now()<manualUntil.current)return;const el=viewport.current;if(!el)return;const maximum=el.scrollWidth-el.clientWidth;if(-el.scrollLeft>=maximum-2)el.scrollTo({left:0,behavior:'smooth'});else shift(1,true)},5000);return()=>window.clearInterval(timer)},[paused,documentVisible,edges.overflow]);
 function finishDrag(){const current=drag.current,el=viewport.current;if(current&&el?.hasPointerCapture?.(current.pointer))el.releasePointerCapture(current.pointer);drag.current=null;el?.classList.remove('is-dragging');setPaused(false)}
 return <div className="carousel horizontal-listings" onMouseEnter={()=>setPaused(true)} onMouseLeave={e=>{if(!drag.current&&!e.currentTarget.contains(document.activeElement))setPaused(false)}} onFocusCapture={()=>setPaused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node)){interact();setPaused(false)}}}>
 <div className="carousel-viewport" ref={viewport} role="region" aria-label="آگهی‌های ملک؛ برای دیدن موارد بیشتر به چپ و راست حرکت کنید" tabIndex={0} onScroll={measure} onWheel={interact} onTouchStart={interact} onTouchMove={interact} onTouchEnd={interact} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();shift(e.key==='ArrowLeft'?1:-1)}else if(e.key==='Home'||e.key==='End'){e.preventDefault();interact();const el=viewport.current!;el.scrollTo({left:e.key==='Home'?0:-(el.scrollWidth-el.clientWidth),behavior:'smooth'})}}} onDragStart={e=>e.preventDefault()}
 onPointerDown={e=>{interact();suppressClick.current=false;if(e.pointerType!=='mouse'||e.button!==0)return;drag.current={x:e.clientX,left:e.currentTarget.scrollLeft,pointer:e.pointerId,moved:false};suppressClick.current=false}}
 onPointerMove={e=>{const current=drag.current;if(!current||current.pointer!==e.pointerId)return;if(Math.abs(e.clientX-current.x)>6){current.moved=true;suppressClick.current=true;if(!e.currentTarget.hasPointerCapture?.(e.pointerId))e.currentTarget.setPointerCapture?.(e.pointerId);e.currentTarget.classList.add('is-dragging');setPaused(true)}if(current.moved){e.preventDefault();e.currentTarget.scrollLeft=current.left-(e.clientX-current.x)}}}
 onPointerUp={finishDrag} onPointerCancel={()=>{suppressClick.current=false;finishDrag()}} onClickCapture={e=>{if(suppressClick.current){e.preventDefault();e.stopPropagation();suppressClick.current=false}}}>
 <div className="carousel-track">{items.map((item,index)=><ListingCard featured eager={index<4} item={item} onOpen={onOpen} key={item.public_code}/>)}</div></div>
 {edges.overflow&&<div className="rail-navigation" aria-label="جابه‌جایی آگهی‌ها"><button className="slide-arrow slide-prev" type="button" disabled={edges.start} onClick={()=>shift(-1)} aria-label="آگهی‌های قبلی"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2"/></svg></button><span className="rail-progress" aria-hidden="true"><span style={{insetInlineStart:`${edges.progress*.7}%`}}/></span><button className="slide-arrow slide-next" type="button" disabled={edges.end} onClick={()=>shift(1)} aria-label="آگهی‌های بعدی"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m10 3-5 5 5 5" fill="none" stroke="currentColor" strokeWidth="2"/></svg></button></div>}
 </div>
}
