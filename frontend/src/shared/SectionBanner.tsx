import './section-banner.css';

export default function SectionBanner({label,title,id,level='h2'}:{label:string;title:string;id?:string;level?:'h1'|'h2'}){
 const Heading=level;
 return <header className="section-banner">
  <span className="section-kicker"><span aria-hidden="true"/> {label}</span>
  <Heading id={id}>{title}</Heading>
 </header>;
}
