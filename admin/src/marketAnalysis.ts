export const titles:Record<string,string>={land_residential:'زمین مسکونی',land_commercial:'زمین تجاری',building:'ویلایی و آپارتمان',mehr:'مسکن مهر'};
export const months='فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند'.split(' ');
export type Row={region_key:string;segment:string;name:string};
export type Price={region_key:string;segment:string;period:string;value_toman:number};
export type Data={tables:Record<string,Row[]>;items:Price[];saved:string[];legacy:Price[]};
export const key=(r:Pick<Row,'region_key'|'segment'>)=>r.region_key==='all'?r.segment:r.region_key;
export const period=(year:number,m:number)=>year+'/'+String(m).padStart(2,'0');
export const fa=(v:number)=>v.toLocaleString('fa-IR',{maximumFractionDigits:2});
export function previous(p:string,n:number){
 const [y,m]=p.split('/').map(Number),i=y*12+m-1-n;
 return period(Math.floor(i/12),i%12+1);
}
export function column(data:Data,sheet:string,p:string){
 const values:Record<string,number>={};
 for(const item of data.items)if(item.period===p&&data.tables[sheet].some(r=>r.segment===item.segment&&r.region_key===item.region_key))values[key(item)]=Number(item.value_toman);
 return values;
}
function mean(values:number[]){
 return values.length?values.reduce((a,b)=>a+b,0)/values.length:0;
}
const growth=(v:number,base:number)=>!base||!v?null:(v/base-1)*100;
function percent(change:number|null){
 if(change===null)return 'دادهٔ ناکافی';
 return change===0?'ثابت':fa(Math.abs(change))+'٪ '+(change>0?'رشد':'افت');
}
export function analyze(data:Data,p:string){
 const last=previous(p,1),base=previous(p,2);
 const lines=['املاک خودمونی اوز | گزارش آماری '+p,
 'مبالغ به تومان، برای زمین و زیربنا به ازای هر متر مربع و برای مهر به ازای کل واحد است.',
 'منبع، قیمت‌های اعلامی ثبت‌شده است. این ارقام قیمت قطعی معاملات نیستند.',
 'میانگین سادهٔ ردیف‌های دارای قیمت، بدون جایگزینی مقادیر خالی. تغییر پوشش ردیف‌ها می‌تواند میانگین را تغییر دهد.',
 'تغییر ماهانه نسبت به '+last+' و تغییر سه‌ماهه نسبت به '+base+' محاسبه شده است.'];
 for(const [sheet,title] of Object.entries(titles)){
  const rows=data.tables[sheet], [now,prev,old]=[p,last,base].map(t=>column(data,sheet,t));
  const values=Object.values(now),avg=mean(values);
  lines.push('',title+' • '+fa(values.length)+' از '+fa(rows.length)+' ردیف');
  if(!avg){lines.push('قیمتی برای این ماه ثبت نشده است.');continue}
  lines.push('میانگین سه ماه به ترتیب از قدیم به جدید‌ '+[old,prev,now].map(c=>Object.keys(c).length?fa(Math.round(mean(Object.values(c)))):'ناموجود').join(' | '),
   'تغییر میانگین ماهانه '+percent(growth(avg,mean(Object.values(prev))))+'، سه‌ماهه '+percent(growth(avg,mean(Object.values(old)))));
  const stats=rows.map(r=>({name:r.name,v:now[key(r)],m:growth(now[key(r)],prev[key(r)]),q:growth(now[key(r)],old[key(r)])}));
  const filled=stats.filter(r=>r.v).sort((a,b)=>b.v-a.v);
  const missing=stats.filter(r=>!r.v);
  if(missing.length)lines.push('فاقد قیمت این ماه‌ '+missing.map(r=>r.name).join('، '));
  if(sheet.startsWith('land')){
   const ranked=filled.filter(r=>r.q!==null).sort((a,b)=>b.q!-a.q!);
   lines.push('بالاترین قیمت‌ '+filled[0].name+' '+fa(filled[0].v)+'، پایین‌ترین قیمت‌ '+filled[filled.length-1].name+' '+fa(filled[filled.length-1].v));
   if(ranked.length)lines.push('سه‌ماهه در مناطق قابل مقایسه‌ '+fa(ranked.filter(r=>r.q!>0).length)+' افزایشی، '+fa(ranked.filter(r=>r.q!<0).length)+' کاهشی، '+fa(ranked.filter(r=>r.q===0).length)+' ثابت');
   filled.sort((a,b)=>(b.q??-Infinity)-(a.q??-Infinity));
  }
  for(const r of filled)lines.push(r.name+' | '+fa(r.v)+' | ماهانه '+percent(r.m)+' | سه‌ماهه '+percent(r.q));
 }
 return lines.join('\n');
}
