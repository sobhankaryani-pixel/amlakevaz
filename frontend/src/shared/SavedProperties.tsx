import {useState} from 'react';
import {propertyPath} from './navigation';
import {toggleSavedProperty,useSavedProperties} from './savedPropertyStore';
import './saved-properties.css';

export function SavePropertyButton({code,title}:{code:string;title:string}) {
 const saved = useSavedProperties().some(item => item.code === code);
 const [message,setMessage] = useState('');
 return <div className="save-property-action">
  <button type="button" className="property-share-action" aria-pressed={saved} onClick={()=>{
   const success = toggleSavedProperty({code,title});
   setMessage(success?(saved?'نشان آگهی برداشته شد.':'آگهی نشان شد.'):'ذخیره در این مرورگر انجام نشد.');
  }}>{saved?'★ آگهی نشان شده':'☆ نشان کردن آگهی'}</button>
  {message&&<span role="status">{message}</span>}
  {saved&&<a href="/search?saved=1">دیدن نشان‌شده‌ها</a>}
 </div>;
}

export default function SavedProperties() {
 const saved = useSavedProperties();
 const [open,setOpen] = useState(()=>new URLSearchParams(location.search).get('saved')==='1');
 const [error,setError] = useState('');
 return <details className="saved-properties" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>نشان‌شده‌های من ({saved.length.toLocaleString('fa-IR')})</summary>
  <p>آگهی‌ها در همین مرورگر ذخیره می‌شوند.</p>
  {saved.length?<ul>{saved.map(item=><li key={item.code}>
   <a href={propertyPath(item.code)}>{item.title} · کد {item.code}</a>
   <button type="button" aria-label={`برداشتن نشان آگهی ${item.code}`} onClick={()=>setError(toggleSavedProperty(item)?'':'برداشتن نشان انجام نشد.')}>برداشتن نشان</button>
  </li>)}</ul>:<p>از داخل هر آگهی، دکمهٔ «نشان کردن آگهی» را بزنید.</p>}
  {error&&<p role="alert">{error}</p>}
 </details>;
}
