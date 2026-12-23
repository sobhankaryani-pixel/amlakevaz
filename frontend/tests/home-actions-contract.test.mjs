import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';

const root=dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read=path=>readFile(join(root,path),'utf8');

test('both home layouts show listings, the live map, and price charts in order',async()=>{
 const [desktop,mobile,map]=await Promise.all([
  read('frontend/src/desktop/DesktopView.tsx'),
  read('frontend/src/mobile/MobileView.tsx'),
  read('frontend/src/shared/HomeMapSection.tsx')
 ]);
 for(const layout of [desktop,mobile]){
  assert.match(layout,/تازه‌ترین آگهی‌های اوز[\s\S]*?<HomeMapSection\/>[\s\S]*?<PriceDashboard compact onViewDetails=/);
  assert.doesNotMatch(layout,/<HomeActionCards|از جستجو تا تصمیم/);
  assert.match(layout,/className="header-register"/);
 }
 assert.match(map,/املاک را روی نقشه ببینید/);
 assert.match(map,/<PropertyMap embedded onOpen=/);
 assert.match(map,/<PropertyPage code=\{selectedCode\} embedded/);
 assert.doesNotMatch(map,/home-map-preview|نمایش نقشهٔ آنلاین/);
});
