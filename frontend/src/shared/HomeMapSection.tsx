import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react';
import SectionBanner from './SectionBanner';
import PropertyPage from './PropertyPage';
import './homeMapSection.css';

const PropertyMap=lazy(()=>import('../PropertyMap'));

export default function HomeMapSection(){
 const [selectedCode,setSelectedCode]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 const openProperty=useCallback((item:{public_code:string})=>setSelectedCode(item.public_code),[]);

 useEffect(()=>{
  if(!selectedCode||!dialog.current)return;
  const panel=dialog.current;
  const overflow=document.body.style.overflow;
  panel.showModal();
  document.body.style.overflow='hidden';
  return()=>{
   document.body.style.overflow=overflow;
   if(panel.open)panel.close();
  };
 },[selectedCode]);

 return <section className="content-section home-map-section" aria-labelledby="home-map-title" id="home-online-map">
  <SectionBanner label="نقشهٔ آنلاین اوز" title="املاک را روی نقشه ببینید" id="home-map-title"/>
  <Suspense fallback={<p className="home-map-loading" role="status">در حال بارگذاری نقشه و آگهی‌ها…</p>}>
   <PropertyMap embedded onOpen={openProperty}/>
  </Suspense>
  {selectedCode&&<dialog ref={dialog} className="home-map-property" aria-label="مشخصات ملک" onClose={()=>setSelectedCode('')}>
   <button type="button" className="link-button" onClick={()=>dialog.current?.close()}>بازگشت به نقشه</button>
   <PropertyPage code={selectedCode} embedded/>
  </dialog>}
 </section>;
}
