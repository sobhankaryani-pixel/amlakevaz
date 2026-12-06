const paths = {
  pin: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  tag: 'M3 11l8-8h8l2 2v8l-8 8L3 11Z M16 8h.1',
  area: 'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6',
  layers: 'm12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  length: 'M3 5v14m18-14v14M3 12h18',
  width: 'M12 3v18m-4-14 4-4 4 4m-8 10 4 4 4-4',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4',
  check: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12l3 3 5-6',
  price: 'M21 6c0 2-4 4-9 4S3 8 3 6s4-4 9-4 9 2 9 4ZM3 6v5c0 2 4 4 9 4s9-2 9-4V6M3 11v5c0 2 4 4 9 4s9-2 9-4v-5',
  phone: 'M21 16v3a2 2 0 0 1-2 2C10 20 4 14 3 5a2 2 0 0 1 2-2h3l2 5-2 2a14 14 0 0 0 6 6l2-2 5 2Z',
} as const;

export default function PropertyIcon({name}:{name:keyof typeof paths}){
 return <svg className="property-symbol" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}
