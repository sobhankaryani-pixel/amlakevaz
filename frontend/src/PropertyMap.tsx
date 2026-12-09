import {API} from './api';
import {fetchWithTimeout as fetch} from './shared/http';
import {useEffect,useRef,useState} from 'react';
import {navigate} from './shared/navigation';
import MapInteraction from './shared/MapInteraction';
import './shared/property-map-colors.css';
import type {Property} from './shared/propertyUI';
import {isLand,isHouse,markerLabel,markerPalette,markerTone,validLocation,usesPropertyMap} from './shared/mapPresentation';

const KEY=import.meta.env.VITE_NESHAN_MAP_KEY as string|undefined;
const MAP_FILTERS=[{label:'همه',kind:'all'},{label:'زمین',kind:'land'},{label:'خانه',kind:'house'}] as const;
const EVaz={lat:27.7600,lng:54.0073};
type Listing={public_code:string;property_code:string;property_type:string;category:string;region:string|null;area_m2:number|null;building_area_m2:number|null;latitude:number;longitude:number;asking_price_toman:number;usage_type:string|null;land_length_m:number|null;land_width_m:number|null;mehr_section:string|null;mehr_level:string|null;house_condition:string|null;bedrooms:number|null;floor_count:number|null;commercial_area_m2:number|null;national_phase:string|null;national_block:string|null;national_level:string|null;national_stage:string|null;cover_photo_url?:string|null;neighborhood?:string|null;public_notes?:string|null;build_year?:number|null;street_width?:number|null;street_frontage_m?:number|null;floor?:number|null};
declare global {interface Window {L:any;__evazNeshanPromise?:Promise<any>}}
function loadNeshan(){
 if(window.L?.Map)return Promise.resolve(window.L);
 if(window.__evazNeshanPromise)return window.__evazNeshanPromise;
 const base='https://static.neshan.org/sdk/leaflet/v1.9.4/neshan-sdk/v1.0.8/';
 window.__evazNeshanPromise=new Promise((resolve,reject)=>{
  if(!document.querySelector('link[data-evaz-neshan]')){const css=document.createElement('link');css.rel='stylesheet';css.href=base+'index.css';css.dataset.evazNeshan='';document.head.appendChild(css)}
  const script=document.createElement('script');script.src=base+'index.js';script.async=true;
  const finish=(error?:Error)=>{clearTimeout(timer);script.onload=null;script.onerror=null;if(error){script.remove();reject(error)}else resolve(window.L)};
  const timer=setTimeout(()=>finish(Error('بارگذاری نقشه بیش از حد طول کشید؛ دوباره تلاش کنید.')),30000);
  script.onload=()=>finish(window.L?.Map?undefined:Error('نقشهٔ نشان بارگذاری نشد.'));
  script.onerror=()=>finish(Error('ارتباط با نقشهٔ نشان برقرار نشد.'));
  document.head.appendChild(script);
 }).catch(e=>{window.__evazNeshanPromise=undefined;throw e});
 return window.__evazNeshanPromise;
}

const fmt=(n:number)=>Number(n).toLocaleString('fa-IR');
export default function PropertyMap({focusCode='',onOpen,embedded=false}:{focusCode?:string;embedded?:boolean;onOpen?:(item:Property)=>void}){
 const initialBoundsSet=useRef(false);
 const host=useRef<HTMLDivElement>(null),mapRef=useRef<any>(null),markers=useRef<any[]>([]);
 const [items,setItems]=useState<Listing[]>([]),[filter,setFilter]=useState('همه'),[retry,setRetry]=useState(0),[dataError,setDataError]=useState(''),[mapError,setMapError]=useState(''),[loading,setLoading]=useState(true),[ready,setReady]=useState(false);
 const [offset,setOffset]=useState(0),[total,setTotal]=useState(0),[hasMore,setHasMore]=useState(false),[focused,setFocused]=useState<Listing|null>(null);
 useEffect(()=>{const controller=new AbortController();setLoading(true);setDataError('');
  const kind=filter==='زمین'?'land':filter==='خانه'?'house':'all';
  fetch(API+'/api/public/map-listings?'+new URLSearchParams({offset:String(offset),limit:'200',kind}),{signal:controller.signal}).then(async r=>{if(!r.ok)throw Error('دریافت نقاط نقشه انجام نشد.');return r.json()}).then(d=>{if(controller.signal.aborted)return;const next=(d.items||[]).filter(validLocation);setItems(previous=>offset?Array.from(new Map([...previous,...next].map(p=>[p.public_code,p])).values()):next);setTotal(d.total??next.length);setHasMore(Boolean(d.has_more))}).catch(e=>{if(e.name!=='AbortError')setDataError(e.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});return()=>controller.abort();
 },[offset,filter,retry]);
 useEffect(()=>{setFocused(null);if(!focusCode)return;const controller=new AbortController();fetch(API+'/api/public/property-detail?code='+encodeURIComponent(focusCode),{signal:controller.signal}).then(async r=>{if(!r.ok)return null;return (await r.json()).item}).then(item=>{if(!controller.signal.aborted&&item&&usesPropertyMap(item)&&validLocation(item))setFocused(item)}).catch(()=>{});return()=>controller.abort()},[focusCode,retry]);
 const plotted=(focused&&!items.some(p=>p.public_code===focused.public_code)?[...items,focused]:items).filter(usesPropertyMap);
 useEffect(()=>{if(!KEY){setMapError('کلید نقشهٔ نشان برای سایت تنظیم نشده است.');return}let active=true;loadNeshan().then(L=>{if(!active||!host.current)return;mapRef.current=new L.Map(host.current,{key:KEY,maptype:'dreamy',center:[EVaz.lat,EVaz.lng],zoom:14});setReady(true)}).catch(e=>{if(active)setMapError(e.message)});return()=>{active=false;markers.current.forEach(m=>m.remove());markers.current=[];mapRef.current?.remove();mapRef.current=null}},[]);
 useEffect(()=>{if(!ready||!host.current)return;const observer=new ResizeObserver(()=>mapRef.current?.invalidateSize({pan:false}));observer.observe(host.current);return()=>observer.disconnect()},[ready]);
 const shown=plotted.filter(p=>filter==='همه'||(filter==='زمین'?isLand(p):isHouse(p)));
 useEffect(()=>{if(!ready||!mapRef.current)return;const L=window.L;markers.current.forEach(m=>m.remove());markers.current=[];
 for(const p of plotted.filter(p=>filter==='همه'||(filter==='زمین'?isLand(p):isHouse(p)))){
 const pin=document.createElement('span');pin.className=`evaz-map-pin pin-${markerPalette(p)} tone-${markerTone(p.public_code)}${p.public_code===focusCode?' focused-property':''}`;
 const balloon=document.createElement('span');balloon.className='evaz-map-balloon';balloon.textContent=markerLabel(p);
 const dot=document.createElement('span');dot.className='evaz-map-dot';pin.append(balloon,dot);
 const label=`${p.property_type}، ${markerLabel(p)}، نمایش مشخصات ملک ${p.public_code}`;
 const icon=L.divIcon({html:pin,className:'evaz-map-marker',iconSize:[144,64],iconAnchor:[72,56]});
 const marker=L.marker([Number(p.latitude),Number(p.longitude)],{icon,title:label,alt:label,keyboard:true,riseOnHover:true}).addTo(mapRef.current).on('click',()=>onOpen?onOpen(p as unknown as Property):navigate('property',p.public_code));markers.current.push(marker);
 }
 if(embedded&&!initialBoundsSet.current&&plotted.length>0){
  initialBoundsSet.current=true;
  mapRef.current.fitBounds(plotted.map(p=>[Number(p.latitude),Number(p.longitude)]),{paddingTopLeft:[56,76],paddingBottomRight:[56,30],maxZoom:14});
 }
 const target=plotted.find(p=>p.public_code===focusCode);if(target)mapRef.current.setView([Number(target.latitude),Number(target.longitude)],17);
 },[items,focused,filter,ready,focusCode,onOpen,embedded]);
 return <div className="map-page property-map-view"><div className="map-toolbar"><div>{!embedded&&<h2>املاک روی نقشهٔ اوز</h2>}<p className="map-color-legend"><strong className="map-legend-house">خانه‌ها با رنگ آبی</strong> و <strong className="map-legend-land">زمین‌ها با رنگ قرمز</strong> نمایش داده می‌شوند.</p></div><div className="map-filters" aria-label="فیلتر نوع ملک">{MAP_FILTERS.map(({label,kind})=><button type="button" key={kind} data-kind={kind} aria-pressed={filter===label} className={filter===label?'active':''} onClick={()=>{if(label===filter)return;setOffset(0);setItems([]);setFilter(label)}}>{label}</button>)}</div></div><MapInteraction requireActivation={embedded} map={mapRef.current} ready={ready} blocked={Boolean(mapError||dataError||loading)}><div className="property-map" ref={host} role="region" aria-label="نقشه آگهی‌های املاک اوز"/>{(mapError||dataError)&&<div className="map-error" role="alert">{mapError||dataError}<button type="button" onClick={()=>{if(mapError)location.reload();else setRetry(v=>v+1)}}>تلاش مجدد</button></div>}{!mapError&&!dataError&&(loading||!ready)&&<div className="map-empty" role="status">در حال دریافت نقشه و آگهی‌ها…</div>}{!loading&&ready&&!mapError&&!dataError&&shown.length===0&&<div className="map-empty">برای این انتخاب هنوز آگهیِ دارای موقعیت ثبت نشده است.</div>}</MapInteraction><p className="map-count">{fmt(shown.length)} آگهی بارگذاری‌شده از {fmt(total)} نتیجه · زمین: متراژ، خانه: قیمت</p>{hasMore&&<button type="button" className="link-button" disabled={loading||Boolean(dataError)} onClick={()=>setOffset(x=>x+200)}>{loading?'در حال دریافت…':'نمایش نقاط بیشتر روی نقشه'}</button>}{focusCode&&!loading&&!plotted.some(p=>p.public_code===focusCode)&&<p role="status">موقعیت این ملک در دسترس نیست یا آگهی دیگر فعال نیست.</p>}</div>
}
