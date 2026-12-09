export const gardenUtilityOptions=['دارد (مشاع)','دارد (مستقل)','ندارد'];
export const gardenDeedOptions=['قباله‌ای','سند رسمی'];
const labels={garden_water:'آب باغ',garden_power:'برق باغ',garden_deed:'مدرک مالکیت باغ'} as const;

export function readGardenDetails(notes:string){
 const fields={garden_water:'',garden_power:'',garden_deed:''};
 const lines=notes.split('\n').filter(line=>{
  for(const key of Object.keys(labels) as (keyof typeof labels)[]){
   const prefix=labels[key]+': ';
   const options=key==='garden_deed'?gardenDeedOptions:gardenUtilityOptions;
   if(line.startsWith(prefix)&&options.includes(line.slice(prefix.length))){
    fields[key]=line.slice(prefix.length);
    return false;
   }
  }
  return true;
 });
 return {...fields,notes:lines.join('\n')};
}

export function writeGardenDetails(fields:Pick<Record<keyof typeof labels,string>,keyof typeof labels>,notes:string){
 const details=(Object.keys(labels) as (keyof typeof labels)[]).flatMap(key=>fields[key]?[labels[key]+': '+fields[key]]:[]);
 return [notes,...details].filter(Boolean).join('\n');
}
