// The database stores text only. Build new nodes from that text, never from pasted HTML.
function inline(parent:HTMLElement,text:string){
 const token=/\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/gi;
 let start=0;
 for(const match of text.matchAll(token)){
  parent.append(text.slice(start,match.index));
  if(match[1]){
   const bold=document.createElement('strong');
   bold.textContent=match[1];parent.append(bold);
  }else{
   const a=document.createElement('a');
   a.textContent=match[2];a.href=match[3];a.rel='noopener noreferrer';parent.append(a);
  }
  start=match.index!+match[0].length;
 }
 parent.append(text.slice(start));
}
function cells(line:string){
 const trimmed=line.trim();
 if(!trimmed.includes('|'))return [];
 return trimmed.replace(/^\||\|$/g,'').split('|').map(v=>v.trim().replace(/&#124;/g,'|'));
}
export function formatReport(text:string){
 const root=document.createElement('div');
 const lines=text.replace(/\r\n?/g,'\n').split('\n');
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();
  if(!line)continue;
  const header=cells(line),rule=cells(lines[i+1]||'');
  if(header.length>1&&rule.length===header.length&&rule.every(v=>/^:?-{2,}:?$/.test(v))){
   const frame=document.createElement('div');frame.className='report-grid';
   const table=document.createElement('table');
   const head=table.createTHead().insertRow();
   for(const v of header){
    const th=document.createElement('th');th.scope='col';inline(th,v);head.append(th);
   }
   const body=table.createTBody();
   i++;
   while(i+1<lines.length){
    const values=cells(lines[i+1]);
    if(values.length!==header.length)break;
    const row=body.insertRow();
    for(const v of values)inline(row.insertCell(),v);
    i++;
   }
   frame.append(table);root.append(frame);continue;
  }
  if(/^---+$/.test(line)){root.append(document.createElement('hr'));continue}
  const h=line.match(/^(#{1,6})\s+(.+)/);
  if(h){
   const el=document.createElement('h'+h[1].length);
   inline(el,h[2]);root.append(el);continue;
  }
  if(/^[-*•]\s+/.test(line)){
   const list=root.lastElementChild?.tagName==='UL'?root.lastElementChild:document.createElement('ul');
   const li=document.createElement('li');inline(li,line.slice(2));list.append(li);
   if(!list.parentNode)root.append(list);
   continue;
  }
  const p=document.createElement('p');inline(p,line);root.append(p);
 }
 return root;
}

export function readText(root:HTMLElement|DocumentFragment){
 function walk(node:Node,bold=false):string{
  if(node.nodeType===3){
   const value=(node.nodeValue||'').replace(/\u00a0/g,' ');
   return bold&&value.trim()&&!value.includes('**')?value.replace(/[^\n]+/g,s=>s.trim()?'**'+s+'**':s):value;
  }
  if(!(node instanceof HTMLElement))return '';
  const tag=node.tagName;
  if(/^(SCRIPT|STYLE|NOSCRIPT|BUTTON|SVG|IFRAME|OBJECT|TEMPLATE|INPUT|SELECT)$/.test(tag)||node.getAttribute('aria-hidden')==='true')return '';
  if(tag==='BR')return '\n';
  if(tag==='HR')return '\n---\n';
  if(node instanceof HTMLTableElement){
   const rows=Array.from(node.rows,row=>Array.from(row.cells,cell=>children(cell).trim().replace(/\s*\n+\s*/g,' ').replace(/\|/g,'&#124;')));
   if(!rows.length)return '';
   const width=Math.max(...rows.map(r=>r.length));
   rows.splice(1,0,Array(width).fill('---'));
   return '\n'+rows.map(row=>'| '+row.concat(Array(width-row.length).fill('')).join(' | ')+' |').join('\n')+'\n';
  }
  const weight=node.style.fontWeight;
  const strong=/^(B|STRONG)$/.test(tag)||weight==='bold'||Number(weight)>=600;
  const normal=weight==='normal'||(Number(weight)>0&&Number(weight)<600);
  const value=children(node,!normal&&(strong||bold));
  if(tag==='A'&&/^https?:\/\/[^\s)]+$/i.test(node.getAttribute('href')||''))return '['+value+']('+node.getAttribute('href')+')';
  if(/^H[1-6]$/.test(tag))return '\n'+'#'.repeat(Number(tag[1]))+' '+value.trim()+'\n';
  if(tag==='LI')return '\n- '+value.trim()+'\n';
  if(/^(DIV|P|UL|OL|ARTICLE|SECTION|BLOCKQUOTE|PRE|FIGURE)$/.test(tag))return '\n'+value+'\n';
  return value;
 }
 function children(el:Node,bold=false):string{
  return Array.from(el.childNodes,n=>walk(n,bold)).join('');
 }
 return children(root).replace(/\n[ \t]*\n+/g,'\n').trim();
}

export function pastedText(plain:string,html:string){
 const raw=plain.replace(/\r\n?/g,'\n');
 if(!html&&raw.includes('\t')){
  const lines=raw.split('\n');
  for(let i=0;i<lines.length;i++){
   const columns=lines[i].split('\t').length;
   if(columns<2)continue;
   let end=i+1;
   while(end<lines.length&&lines[end].split('\t').length===columns)end++;
   if(end-i<2)continue;
   const rows=lines.slice(i,end).map(v=>'| '+v.replace(/\|/g,'&#124;').split('\t').join(' | ')+' |');
   rows.splice(1,0,'| '+Array(columns).fill('---').join(' | ')+' |');
   lines.splice(i,end-i,...rows);i=end;
  }
  return lines.join('\n');
 }
 if(!html||/^\s*\|?\s*:?-{2,}:?\s*\|\s*:?-{2,}/m.test(raw))return raw;
 const template=document.createElement('template');
 template.innerHTML=html;
 // Clipboard wrappers can carry the source page's font weight. Only import
 // explicit emphasis, not the inherited styling of a whole document.
 for(const el of template.content.querySelectorAll<HTMLElement>('div,section,article,main,body,ul,ol,table')){
  el.style.removeProperty('font-weight');
 }
 const first=template.content.firstElementChild;
 if(first?.tagName==='B'&&first.querySelector('p,div,table,h1,h2'))first.replaceWith(...Array.from(first.childNodes));
 const rich=readText(template.content);
 return rich||raw;
}
