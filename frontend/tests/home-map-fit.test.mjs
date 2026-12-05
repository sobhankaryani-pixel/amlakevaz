import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {dirname,join} from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'vite';import react from '@vitejs/plugin-react';
const {JSDOM}=await import(process.env.JSDOM_MODULE||'jsdom');
const mockMap = `
import MapInteraction from './shared/MapInteraction';
const dragging = {
 enabled:()=>window.testDragging,
 enable:()=>{window.testDragging=true},
 disable:()=>{window.testDragging=false},
};
const map={dragging};
export default function Map({embedded,onOpen}){
 return <MapInteraction map={map} ready requireActivation={embedded}>
  <div className="property-map"><button onClick={()=>onOpen({public_code:'42'})}>نشانگر ملک</button></div>
 </MapInteraction>;
}`;

test('home loads the map immediately and gates interaction on desktop and mobile',async()=>{
 const root=dirname(fileURLToPath(new URL('../package.json',import.meta.url)));
 const folder=await mkdtemp(join(root,'.qa-home-map-'));
 const saved=new Map();
 let dom,instance,act;
 const put=(key,value)=>{
  saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 };
 try{
  const entry=join(folder,'entry.tsx');
  await writeFile(entry,"export {default as Home} from '../src/shared/HomeMapSection';export {act,createElement} from 'react';export {createRoot} from 'react-dom/client';");
  const mocks={name:'mock-map',enforce:'pre',load(id){
   if(id.endsWith('/src/PropertyMap.tsx'))return mockMap;
   if(id.endsWith('/src/shared/PropertyPage.tsx'))return 'export default function Property({code}){return <article>ملک {code}</article>}';
  }};
  await build({root,configFile:false,plugins:[react(),mocks],logLevel:'silent',build:{
   lib:{entry,formats:['es'],fileName:()=> 'test.mjs'},outDir:folder,emptyOutDir:false,
   rollupOptions:{external:['react','react/jsx-runtime','react/jsx-dev-runtime','react-dom/client']},
  }});
  process.env.NODE_ENV='test';
  dom=new JSDOM('<div id="root"></div>',{url:'https://evazmelk.ir'});
  for(const key of ['window','document','HTMLElement'])put(key,dom.window[key]);
  put('IS_REACT_ACT_ENVIRONMENT',true);
  dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new window.Event('close'))};
  let scrolls=0;
  window.scrollTo=()=>{scrolls++};
  const module=await import(pathToFileURL(join(folder,'test.mjs')));
  act=module.act;

  for(const mobile of [false,true]){
   window.matchMedia=()=>({matches:mobile,addEventListener(){},removeEventListener(){}});
   window.testDragging=true;
   instance=module.createRoot(document.querySelector('#root'));
   await act(async()=>instance.render(module.createElement(module.Home)));
   for(let i=0;i<10&&!document.querySelector('.map-control-cover');i++){
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,30))});
   }
   const map=document.querySelector('.property-map');
   const cover=document.querySelector('.map-control-cover');
   assert.ok(map);
   assert.match(cover.textContent,/برای زوم کردن ضربه بزنید/);
   assert.equal(window.testDragging,false);
   assert.equal(map.inert,true);
   assert.equal(scrolls,0);

   await act(async()=>cover.click());
   assert.equal(window.testDragging,true);
   assert.equal(map.inert,false);
   await act(async()=>map.querySelector('button').click());
   const dialog=document.querySelector('dialog');
   assert.equal(dialog.open,true);
   assert.equal(window.location.pathname,'/');
   await act(async()=>dialog.querySelector('button').click());
   assert.equal(document.querySelector('dialog'),null);
   await act(async()=>document.querySelector('.map-control-exit').click());
   assert.equal(window.testDragging,false);
   assert.equal(map.inert,true);

   await act(async()=>instance.unmount());
   instance=null;
  }
 }finally{
  if(instance)await act(async()=>instance.unmount());
  dom?.window.close();
  for(const [key,value] of saved){
   if(value)Object.defineProperty(globalThis,key,value);
   else delete globalThis[key];
  }
  await rm(folder,{recursive:true,force:true});
 }
});
