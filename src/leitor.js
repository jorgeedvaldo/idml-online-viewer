'use strict';
/* Prova — leitor IDML com composição por páginas (aproximação ao InDesign) */
const $=id=>document.getElementById(id), PT=4/3, SVGNS='http://www.w3.org/2000/svg';
const mainBox=document.querySelector('main'),hooks={},hook=(k,...a)=>hooks[k]?.(...a);
const msg=$('status'), meta=$('meta'), pagesBox=$('pages'), decoder=new TextDecoder();
const fail=m=>{throw Error(m)};
const el=(k,c)=>{const e=document.createElement(k);if(c)e.className=c;return e};
const sv=(k,a={})=>{const e=document.createElementNS(SVGNS,k);for(const x in a)e.setAttribute(x,a[x]);return e};
const attr=(a,k)=>a?a.getAttribute(k):null, all=(a,k)=>a?Array.from(a.getElementsByTagNameNS('*',k)):[], kids=(a,k)=>a?Array.from(a.children).filter(x=>x.localName===k):[];
const num=(x,d=0)=>Number.isFinite(parseFloat(x))?parseFloat(x):d, pt=v=>(+v.toFixed(3))+'pt';
const I=[1,0,0,1,0,0];

/* ---------- ZIP ---------- */
async function archive(file){
 if(file.size>80*1024**2)fail('O ficheiro excede 80 MB.');
 const b=new Uint8Array(await file.arrayBuffer());
 if(b.length<22)fail('Seleccione um IDML válido.');
 const v=new DataView(b.buffer),u=i=>v.getUint16(i,true),l=i=>v.getUint32(i,true);
 let end=b.length-22;
 while(end>Math.max(0,b.length-65557)&&l(end)!==0x06054b50)end--;
 if(l(end)!==0x06054b50)fail('Seleccione um IDML válido. Os ficheiros INDD precisam de ser exportados para IDML.');
 let pos=l(end+16),total=0;const entries=new Map();
 for(let n=u(end+10);n--;){
  if(pos+46>b.length||l(pos)!==0x02014b50)fail('Arquivo ZIP inválido.');
  const name=decoder.decode(b.subarray(pos+46,pos+46+u(pos+28)));
  entries.set(name,[u(pos+10),l(pos+20),l(pos+24),l(pos+42),u(pos+8),l(pos+16)]);
  pos+=46+u(pos+28)+u(pos+30)+u(pos+32)
 }
 const read=async(name,binary)=>{
  if(!entries.has(name))fail('Componente em falta: '+name);
  const [method,len,size,o,flags]=entries.get(name);
  if(flags&1)fail('IDML cifrado não suportado.');
  if(o+30>b.length||l(o)!==0x04034b50)fail('Arquivo ZIP danificado.');
  const start=o+30+u(o+26)+u(o+28);
  if(![0,8].includes(method)||start+len>b.length||size>48*1024**2||(total+=size)>160*1024**2)fail('Compressão ou dimensão XML não suportada.');
  let bytes=b.subarray(start,start+len);
  if(method===8){
   const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
   bytes=new Uint8Array(size);let i=0;
   while(true){const {done,value}=await reader.read();if(done)break;if(i+value.length>size){reader.cancel();fail('Dimensão ZIP incorrecta.')}bytes.set(value,i);i+=value.length}
   if(i!==size)fail('Dados incompletos.')
  }
  if(binary)return bytes;
  const xml=decoder.decode(bytes);
  if(/<!ENTITY/i.test(xml))fail('Entidades XML não suportadas.');
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)fail('XML inválido em '+name);
  return doc
 };
 return Object.assign(read,{bytes:b,entries})
}

/* ---------- estilos e propriedades ---------- */
let D=null;const userFiles=new Map(),userFonts=[];
const normName=n=>(n||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
function findUser(name){const k=normName(name);if(!k)return null;if(userFiles.has(k))return userFiles.get(k);for(const [key,v] of userFiles)if(key.endsWith(k)||k.endsWith(key))return v;return null}
function props(a){
 const r=Object.fromEntries(Array.from(a.attributes,x=>[x.name,x.value]));
 for(const p of kids(a,'Properties'))for(const x of p.children){
  const k=x.localName;
  if(k==='BulletChar')r.BulletChar={type:attr(x,'BulletCharacterType'),value:attr(x,'BulletCharacterValue')};
  else if(k==='TabList')r.TabList=kids(x,'ListItem').map(li=>{const g=n=>kids(li,n)[0]?.textContent||'';return{pos:num(g('Position')),al:g('Alignment')||'LeftAlign',ch:g('AlignmentCharacter')||'.',lead:g('Leader')}}).sort((a,b)=>a.pos-b.pos);
  else if(k==='InsetSpacing')r.InsetSpacing=kids(x,'ListItem').map(li=>li.textContent).join(' ');
  else if(!x.children.length)r[k]=x.textContent
 }
 return r
}
const PREFIX=['ParagraphStyle/','CharacterStyle/','TableStyle/','CellStyle/','ObjectStyle/'];
function inherit(id,depth=0){const p=id&&(D.styles.get(id)||PREFIX.map(x=>D.styles.get(x+id)).find(Boolean));return !p||depth>15?{}:{...inherit(p.BasedOn,depth+1),...p}}

/* ---------- cores ---------- */
function cmyk([c,m,y,k]){return[c,m,y].map(x=>255*(1-x/100)*(1-k/100))}
function lab([L,a,b]){
 let y=(L+16)/116,x=a/500+y,z=y-b/200;const f=t=>t**3>0.008856?t**3:(t-16/116)/7.787;
 x=0.96422*f(x);y=f(y);z=0.82521*f(z);
 const g=t=>255*(t<=0.0031308?12.92*t:1.055*t**(1/2.4)-0.055);
 return[g(3.1338561*x-1.6168667*y-0.4906146*z),g(-0.9787684*x+1.9161415*y+0.033454*z),g(0.0719453*x-0.2289914*y+1.4052427*z)]
}
function rgbOf(id,depth=0){
 const e=D.colors.get(id);if(!e||depth>5)return id==='Color/Paper'?[255,255,255,100]:null;
 if(e.localName==='Tint'){const r=rgbOf(attr(e,'BaseColor'),depth+1);return r&&[r[0],r[1],r[2],num(attr(e,'TintValue'),100)]}
 if(e.localName==='Gradient'){const s=kids(e,'GradientStop')[0];return s?rgbOf(attr(s,'StopColor'),depth+1):null}
 if(e.localName!=='Color')return null;
 if(id==='Color/Paper')return[255,255,255,100];
 const v=(attr(e,'ColorValue')||'').split(/\s+/).map(Number),s=attr(e,'Space');
 return[...(s==='RGB'?v:s==='LAB'?lab(v):cmyk(v)),100]
}
function color(id,tint=-1){
 if(!id||/Swatch\/None|\/None$/.test(id))return null;
 const r=rgbOf(id);if(!r)return null;
 const t=(tint>=0?tint:r[3])/100;
 return'rgb('+r.slice(0,3).map(c=>Math.round(255-(255-Math.max(0,Math.min(255,c)))*t)).join(',')+')'
}
function gradient(id){const e=D.colors.get(id);return e?.localName==='Gradient'?kids(e,'GradientStop').map(s=>({c:color(attr(s,'StopColor'))||'#000',o:num(attr(s,'Location'))})):null}

/* ---------- fontes ---------- */
const WEIGHTS=[['extralight',200],['ultralight',200],['semibold',600],['demibold',600],['extrabold',800],['ultrabold',800],['hairline',100],['thin',100],['light',300],['book',400],['regular',400],['roman',400],['medium',500],['demi',600],['bold',700],['heavy',900],['black',900]];
function fontFace(s){s=(s||'').toLowerCase().replace(/[\s_-]/g,'');let w=400;for(const [k,v] of WEIGHTS)if(s.includes(k)){w=v;break}return{w,i:/italic|oblique|kursiv/.test(s),c:/cond|narrow|compress/.test(s)}}
const STACKS=[
 [/abel|narrow|condensed|compress|bebas|oswald|league gothic|roboto condensed|agency|impact/i,'"Arial Narrow","Roboto Condensed","Liberation Sans Narrow","Nimbus Sans Narrow","Open Sans Condensed","Ubuntu Condensed",sans-serif'],
 [/tw cen/i,'"Tw Cen MT","Arial Narrow","Roboto Condensed","Liberation Sans Narrow",sans-serif'],
 [/avenir|futura|gotham|proxima|akrobat|nunito|jost|epic|montserrat|century gothic/i,'"Avenir Next","Avenir","Segoe UI","Helvetica Neue",Arial,"Liberation Sans",sans-serif'],
 [/garamond|caslon|minion|times|georgia|baskerville|palatino|antiqua|cambria|serif|crimson|merriweather|playfair|bodoni|didot|dutch|book|vollkorn|lora|cormorant|slab|charter|cheltenham|sabon|bembo|plantin|utopia|cardo/i,'"Minion Pro","Times New Roman","Liberation Serif",Georgia,serif'],
 [/courier|mono|consolas|menlo/i,'"Courier New","Liberation Mono",monospace']
];
const SANS_STACK='"Helvetica Neue",Helvetica,Arial,"Liberation Sans",Carlito,sans-serif';
function aliases(n){const out=[];let x=n;for(let i=0;i<4;i++){const y=x.replace(/\s+(LT|Std|Pro|OTF|MT|W\d+|Variable|VF|Display|Text)$/i,'').trim();if(y===x||!y)break;out.push(y);x=y}return out}
function family(name){
 const n=name.split('\t')[0].replace(/[^\p{L}\d _.-]/gu,'').trim();D.fonts.add(n);
 const stack=(STACKS.find(([r])=>r.test(n))||[0,SANS_STACK])[1];
 return[n,...aliases(n)].map(x=>`"${x}"`).join(', ')+', '+stack
}
function substitute(n){
 const stack=(STACKS.find(([r])=>r.test(n))||[0,SANS_STACK])[1];
 for(const c of [...aliases(n),...stack.split(',').map(x=>x.replace(/"/g,'').trim())]){if(/^(sans-serif|serif|monospace)$/.test(c))return c;if(!fontMissing(c))return c}
 return'genérica'
}
function fontMissing(name){
 const c=fontMissing.c||(fontMissing.c=document.createElement('canvas').getContext('2d')),t='mmmmmmmmmlli1WQ@#&';
 return['monospace','serif','sans-serif'].every(g=>{c.font=`40px ${g}`;const a=c.measureText(t).width;c.font=`40px "${name}", ${g}`;return c.measureText(t).width===a})
}
function fontName(buf){
 try{
  const v=new DataView(buf),tag=v.getUint32(0);if(![0x00010000,0x4F54544F,0x74727565].includes(tag))return null;
  let name=-1;for(let i=0;i<v.getUint16(4);i++){const o=12+i*16;if(v.getUint32(o)===0x6E616D65){name=v.getUint32(o+8);break}}
  if(name<0)return null;
  const count=v.getUint16(name+2),so=name+v.getUint16(name+4),got={};
  for(let i=0;i<count;i++){
   const r=name+6+i*12,plat=v.getUint16(r),id=v.getUint16(r+6),len=v.getUint16(r+8),off=so+v.getUint16(r+10);
   if(![1,2,16,17].includes(id))continue;let s='';
   if(plat===3||plat===0)for(let j=0;j<len;j+=2)s+=String.fromCharCode(v.getUint16(off+j));
   else if(plat===1)for(let j=0;j<len;j++)s+=String.fromCharCode(v.getUint8(off+j));else continue;
   if(!got[id]||plat===3)got[id]=s
  }
  return got[1]?{family:got[16]||got[1],sub:got[17]||got[2]||'Regular'}:null
 }catch{return null}
}
const LANG={portuguese:'pt',english:'en',french:'fr',spanish:'es',german:'de',italian:'it',dutch:'nl',catalan:'ca'};
function lang(v){const m=/\$ID\/([A-Za-z]+)(?::\s*([A-Za-z]+))?/.exec(v||''),b=m&&LANG[m[1].toLowerCase()];return b?b+({USA:'-US',UK:'-GB',Brazilian:'-BR'}[m[2]]||''):''}

/* ---------- formatação de texto ---------- */
function charCSS(e,p){
 const s=e.style;
 if(p.AppliedFont)s.fontFamily=family(p.AppliedFont);
 if(p.FontStyle){const f=fontFace(p.FontStyle);s.fontWeight=f.w;s.fontStyle=f.i?'italic':'normal';s.fontStretch=f.c?'condensed':'normal'}
 const size=num(p.PointSize,0);if(size)s.fontSize=pt(size);
 if(p.Leading!=null){if(p.Leading==='Auto')s.lineHeight=num(p.AutoLeading,120)/100;else if(num(p.Leading))s.lineHeight=pt(num(p.Leading))}
 if(p.FillColor){s.color=color(p.FillColor,num(p.FillTint,-1))||'transparent'}
 const deco=[];if(p.Underline==='true')deco.push('underline');if(p.StrikeThru==='true')deco.push('line-through');if(deco.length)s.textDecorationLine=deco.join(' ');
 if(p.Capitalization==='AllCaps')s.textTransform='uppercase';else if(p.Capitalization==='SmallCaps')s.fontVariantCaps='small-caps';else if(p.Capitalization==='CapToSmallCap')s.fontVariantCaps='all-small-caps';else if(p.Capitalization==='Normal'){s.textTransform='none';s.fontVariantCaps='normal'}
 if(/Superscript|Subscript/.test(p.Position||'')){s.verticalAlign=/Super/.test(p.Position)?'super':'sub';s.fontSize=size?pt(size*.583):'58.3%';s.lineHeight='0'}
 else if(num(p.BaselineShift)){s.verticalAlign=pt(num(p.BaselineShift));s.lineHeight='0'}
 if(p.Tracking!=null)s.letterSpacing=num(p.Tracking)/1000+'em';
 if(num(p.HorizontalScale,100)!==100)s.fontStretch=num(p.HorizontalScale)+'%';
 if(num(p.Skew))s.fontStyle=`oblique ${num(p.Skew)}deg`;
 if(p.NoBreak==='true')s.whiteSpace='pre';
 if(p.AppliedLanguage){const lg=lang(p.AppliedLanguage);if(lg)e.lang=lg}
}
const JUST={LeftAlign:['left','auto'],CenterAlign:['center','auto'],RightAlign:['right','auto'],LeftJustified:['justify','left'],CenterJustified:['justify','center'],RightJustified:['justify','right'],FullyJustified:['justify','justify'],ToBindingSide:['left','auto'],AwayFromBindingSide:['right','auto']};
function rule(p,k){
 if(p[k]!=='true')return null;const c=color(p[k+'Color']||'Color/Black',num(p[k+'Tint'],-1));
 return c&&{c,w:num(p[k+'LineWeight'],1),off:num(p[k+'Offset']),li:num(p[k+'LeftIndent']),ri:num(p[k+'RightIndent'])}
}
function paraCSS(d,p){
 charCSS(d,p);const s=d.style;
 if(p.Leading==null||p.Leading==='Auto')s.lineHeight=num(p.AutoLeading,120)/100;
 const [a,last]=JUST[p.Justification]||JUST.LeftAlign;s.textAlign=a;s.textAlignLast=last;
 s.paddingLeft=pt(num(p.LeftIndent));s.paddingRight=pt(num(p.RightIndent));s.textIndent=pt(num(p.FirstLineIndent));
 if(p.Hyphenation==='true')s.hyphens='auto';
 d._m={sb:num(p.SpaceBefore),sa:num(p.SpaceAfter),ra:rule(p,'RuleAbove'),rb:rule(p,'RuleBelow'),just:a==='justify',
  keep:p.KeepAllLinesTogether==='true'&&p.KeepLinesTogether==='true',kwn:num(p.KeepWithNext),start:p.StartParagraph,grid:p.GridAlignment==='AlignBaseline',wsMin:num(p.MinimumWordSpacing,80),ladder:num(p.HyphenateLadderLimit,0),shade:p.ParagraphShadingOn==='true'?shadeSpec(p,'ParagraphShading'):null,pborder:p.ParagraphBorderOn==='true'?shadeSpec(p,'ParagraphBorder'):null,
  tabs:p.TabList||[],li:num(p.LeftIndent),ri:num(p.RightIndent)};
 decorate(d,false)
}
function shadeSpec(p,k){
 const c=color(p[k+'Color']||'Color/Black',num(p[k+'Tint'],-1));if(!c)return null;
 const g=n=>num(p[k+n]),rad={};for(const cn of ['TopLeft','TopRight','BottomLeft','BottomRight'])rad[cn]=/Rounded|Fancy|Inverse/.test(p[k+cn+'CornerOption']||'')?g(cn+'CornerRadius'):0;
 return{c,top:g('TopOffset'),bottom:g('BottomOffset'),left:g('LeftOffset'),right:g('RightOffset'),text:p[k+'Width']==='TextWidth',rad,
  w:k==='ParagraphBorder'?{t:g('TopLineWeight'),r:g('RightLineWeight'),b:g('BottomLineWeight'),l:g('LeftLineWeight')}:null,ascTop:(p[k+'TopOrigin']||'AscentTopOrigin')}
}
function shadeFix(d){
 const m=d._m;if(!m||(!m.shade&&!m.pborder)||!d.classList.contains('para'))return;
 for(const x of d.querySelectorAll(':scope>.pshade'))x.remove();
 const R=d.getBoundingClientRect(),k=R.width/d.offsetWidth||1,[A,Dd]=ascent(d),b1=(baseY(d,false)-R.top)/k,b2=(baseY(d,true)-R.top)/k;
 const cs=getComputedStyle(d),pl=parseFloat(cs.paddingLeft)||0,pr=parseFloat(cs.paddingRight)||0;
 let tl=pl,tr=d.offsetWidth-pr;
 for(const spec of [m.shade,m.pborder]){
  if(!spec)continue;
  if(spec.text){const r=document.createRange();r.selectNodeContents(d);let a=Infinity,z=-Infinity;for(const q of r.getClientRects())if(q.width){a=Math.min(a,(q.left-R.left)/k);z=Math.max(z,(q.right-R.left)/k)}if(a<z){tl=a;tr=z}}
  else{tl=0;tr=d.offsetWidth}
  const e=el('div','pshade'),P=v=>v*PT;
  Object.assign(e.style,{left:(tl-P(spec.left))+'px',width:(tr-tl+P(spec.left+spec.right))+'px',top:(b1-A-P(spec.top))+'px',height:(b2-b1+A+Dd+P(spec.top+spec.bottom))+'px',
   borderRadius:[spec.rad.TopLeft,spec.rad.TopRight,spec.rad.BottomRight,spec.rad.BottomLeft].map(v=>pt(v)).join(' ')});
  if(spec.w){e.style.borderStyle='solid';e.style.borderColor=spec.c;e.style.borderWidth=[spec.w.t,spec.w.r,spec.w.b,spec.w.l].map(v=>pt(v)).join(' ');e.style.boxSizing='border-box'}
  else e.style.background=spec.c;
  d.prepend(e)
 }
}
function decorate(d,first){
 const m=d._m;if(!m)return;const s=d.style,bg=[],pos=[],size=[];
 let top=first||m.cont?0:m.sb,bottom=m.sa;
 const draw=(r,y,side)=>{bg.push(`linear-gradient(${r.c},${r.c})`);pos.push(`left ${pt(r.li)} ${side} ${pt(Math.max(0,y))}`);size.push(`calc(100% - ${pt(r.li+r.ri)}) ${pt(r.w)}`)};
 if(m.ra&&!m.cont){draw(m.ra,top,'top');top+=m.ra.w+Math.max(0,m.ra.off)}
 if(m.rb){const b=Math.max(bottom,m.rb.off+m.rb.w);draw(m.rb,b-m.rb.off-m.rb.w,'bottom');bottom=b}
 s.paddingTop=pt(top);s.paddingBottom=pt(Math.max(0,bottom));
 s.backgroundImage=bg.join(',');s.backgroundPosition=pos.join(',');s.backgroundSize=size.join(',');s.backgroundRepeat='no-repeat'
}

/* ---------- translineação portuguesa (regras próprias) ---------- */
const VOG=/[aeiouáéíóúâêôãõàüy]/i;
const INSEP=new Set(['ch','lh','nh','qu','gu','pr','br','tr','dr','cr','gr','fr','vr','pl','bl','cl','gl','fl','tl','vl']);
function ptBreaks(w){
 const l=w.toLowerCase(),pts=[];let i=0;
 const isV=k=>VOG.test(l[k])&&!(l[k]==='u'&&k>0&&/[qg]/.test(l[k-1])&&k+1<l.length&&/[aeioáéíóâêô]/.test(l[k+1]));
 while(i<l.length&&!isV(i))i++;
 while(i<l.length){
  while(i<l.length&&isV(i))i++;
  const c0=i;while(i<l.length&&!isV(i))i++;
  if(i>=l.length)break;
  const cs=l.slice(c0,i);let cut;
  if(cs.length===0)continue;
  if(cs.length===1)cut=c0;
  else{const tail=cs.slice(-2);cut=INSEP.has(tail)?i-2:i-1;if(cut<c0)cut=c0}
  if(cut>0)pts.push(cut)
 }
 return pts
}
function hyphenateText(t,o){
 return t.replace(/\p{L}+/gu,w=>{
  if(w.length<o.longer||(!o.caps&&/^\p{Lu}/u.test(w)))return w;
  const pts=ptBreaks(w).filter(p=>p>=o.first&&w.length-p>=o.last);if(!pts.length)return w;
  let r='',a=0;for(const p of pts){r+=w.slice(a,p)+'­';a=p}return r+w.slice(a)})
}
function hyphenatePara(d,p){
 if(p.Hyphenation!=='true'||!/^pt/.test(d.lang||lang(p.AppliedLanguage)))return;
 const o={first:num(p.HyphenateAfterFirst,2),last:num(p.HyphenateBeforeLast,2),longer:num(p.HyphenateWordsLongerThan,5),caps:p.HyphenateCapitalizedWords!=='false'};
 const tw=document.createTreeWalker(d,NodeFilter.SHOW_TEXT),ns=[];while(tw.nextNode())if(!tw.currentNode.parentElement.closest('.atom'))ns.push(tw.currentNode);
 for(const n of ns)n.data=hyphenateText(n.data,o);
 d.style.hyphens='manual'
}
/* ---------- listas ---------- */
function fmtNum(n,f){
 f=f||'1, 2, 3, 4...';
 if(/^0+1/.test(f))return String(n).padStart(f.match(/^0+1/)[0].length,'0');
 if(/^I,/.test(f)||/^i,/.test(f)){let r='',x=n;for(const [v,s] of [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']])while(x>=v){r+=s;x-=v}return /^i/.test(f)?r.toLowerCase():r}
 if(/^[Aa],/.test(f)){let r='',x=n;while(x>0){x--;r=String.fromCharCode(65+x%26)+r;x=Math.floor(x/26)}return f[0]==='a'?r.toLowerCase():r}
 return String(n)
}
const expand=(s,lv,cur)=>s.replace(/\^#/g,cur).replace(/\^([1-9])/g,(_,k)=>lv[k]!=null?lv[k]:'').replace(/\^t/g,'\t').replace(/\^\S/g,'');
function listPrefix(p,ctx){
 if(p.BulletsAndNumberingListType==='BulletList'){
  const b=p.BulletChar,ch=String.fromCodePoint(num(b?.value,8226)||8226);
  return{text:ch+expand(p.BulletsTextAfter||'^t',[],''),style:p.BulletsCharacterStyle}
 }
 if(p.BulletsAndNumberingListType==='NumberedList'){
  const key=p.AppliedNumberingList||'default',lv=num(p.NumberingLevel,1),arr=ctx.lists[key]||(ctx.lists[key]=[]);
  const n=p.NumberingContinue==='false'||arr[lv]==null?num(p.NumberingStartAt,1):arr[lv]+1;
  arr[lv]=n;arr.length=lv+1;
  const shown=arr.map((x,i)=>x==null?x:fmtNum(x,p.NumberingFormat));
  return{text:expand(p.NumberingExpression||'^#.^t',shown,fmtNum(n,p.NumberingFormat)),style:p.NumberingCharacterStyle}
 }
 return null
}

/* ---------- ligação texto desenhado → XML (usada pelo editor) ---------- */
const SRC=[null],srcIds=new WeakMap();
const srcId=n=>{let i=srcIds.get(n);if(!i){i=SRC.length;SRC.push(n);srcIds.set(n,i)}return i};
const tag=(e,src,o=0)=>{if(src){e.dataset.s=src;e.dataset.o=o}return e};
/* Percorre os caracteres de um troço desenhado e devolve a posição de cada um no XML, ignorando hífenes automáticos. */
function spanMap(sp,visit){
 const n=SRC[sp.dataset.s],src=n?.nodeType===3?n.data:'',tw=document.createTreeWalker(sp,NodeFilter.SHOW_TEXT);let j=+sp.dataset.o;
 while(tw.nextNode()){
  const t=tw.currentNode;
  for(let i=0;i<t.length;i++){
   if(visit(t,i,j)===false)return j;
   const c=t.data[i];
   if(c===src[j]||(c==='\n'&&src[j]==='\u2028'))j++;
   else if(c==='\u00ad'||c==='-');
   else{while(src[j]==='\u00ad')j++;j++}
  }
  if(visit(t,t.length,j)===false)return j
 }
 return j
}
/* ---------- construção do texto ---------- */
function addText(line,text,style,src){
 const parts=text.replace(/\u2028/g,'\n').split('\t');let o=0;
 parts.forEach((t,i)=>{
  if(i){const tab=el('span','tab atom');charCSS(tab,style);tag(tab,src,o);o++;line.append(tab)}
  if(t){const s=el('span');charCSS(s,style);s.textContent=t;tag(s,src,o);o+=t.length;line.append(s)}
 })
}
function content(x,line,style,ctx){
 for(const n of x.childNodes){
  if(n.nodeType===3)addText(line,n.data,style,ctx.src&&srcId(n));
  else if(n.nodeType===7&&n.target==='ACE'){
   const code=parseInt(n.data);
   if(code===18||code===4){const s=el('span','atom'+(code===18?' pgnum':''));charCSS(s,style);s.textContent=code===18?(ctx.page||'#'):String(ctx.fnNumber||'');tag(s,ctx.src&&srcId(n));line.append(s)}
   else if(code===8){const t=el('span','tab atom');t._rit=true;charCSS(t,style);tag(t,ctx.src&&srcId(n));line.append(t)}
  }
 }
}
const hiddenCond=x=>(attr(x,'AppliedConditions')||'').split(/\s+/).some(c=>D.hiddenConds.has(c));
const INLINE=new Set(['Rectangle','Oval','Polygon','GraphicLine','TextFrame','Group']);
function paragraphs(psr,out,ctx){
 const base={...inherit(attr(psr,'AppliedParagraphStyle')),...props(psr)};
 let line=null,cont=false;
 const start=()=>{
  line=el('div','para');paraCSS(line,base);line._m.style=attr(psr,'AppliedParagraphStyle');out.push(line);
  if(ctx.pendingBreak){line._m.start=ctx.pendingBreak;ctx.pendingBreak=null}
  if(cont){line._m.cont=true;line.style.textIndent='0';decorate(line,false);return}
  const pre=listPrefix(base,ctx);if(pre)addText(line,pre.text,pre.style?inherit(pre.style):{});
 };
 const close=br=>{
  if(!line)start();
  if(ctx.src&&br)line.dataset.e=srcId(br);
  if(!line.textContent&&!line.querySelector('.atom')){line.append('\u200b');if(ctx.src&&!br)line.dataset.e=srcId(psr.parentNode.closest('Cell,Footnote,Story'))}
  strut(line,base);hyphenatePara(line,base);
  if(!cont)dropCap(line,base);
  line=null;cont=false
 };
 const walk=(a,style)=>{
  for(const x of a.children){
   switch(x.localName){
    case 'CharacterStyleRange':if(!hiddenCond(x))walk(x,{...style,...inherit(attr(x,'AppliedCharacterStyle')),...props(x)});break;
    case 'Content':if(!line)start();content(x,line,style,ctx);break;
    case 'Br':{
     const bt=style.ParagraphBreakType;
     if(bt&&bt!=='Anywhere'){
      if(line&&!line.textContent&&!line.querySelector('.atom')){out.splice(out.indexOf(line),1);line=null;cont=false}
      else if(line)close(x);
      else cont=false;
      ctx.pendingBreak=bt;break
     }
     if(!line&&cont){cont=false;break}
     close(x);break}
    case 'Table':{if(line&&line.textContent)line=null;const tw=table(x,base,ctx);if(ctx.pendingBreak){tw._m.start=ctx.pendingBreak;ctx.pendingBreak=null}out.push(tw);line=null;cont=true;break}
    case 'Footnote':if(!line)start();footnote(x,line,style,ctx);break;
    case 'TextVariableInstance':{if(!line)start();const v=D.vars.get(attr(x,'AssociatedTextVariable'));
     if(v&&/^Match(Paragraph|Character)StyleType$/.test(v.type)){const s=el('span','atom rh');charCSS(s,style);s._v=v;s.textContent=attr(x,'ResultText')||'';tag(s,ctx.src&&srcId(x));line.append(s)}
     else{const s=el('span','atom');charCSS(s,style);s.textContent=attr(x,'ResultText')||'';tag(s,ctx.src&&srcId(x));line.append(s)}break}
    case 'Change':if(attr(x,'ChangeType')!=='DeletedText')walk(x,style);break;
    case 'HyperlinkTextSource':case 'XMLElement':case 'HyperlinkTextDestination':walk(x,style);break;
    default:if(INLINE.has(x.localName)){if(!line)start();inline(x,line,ctx)}
   }
  }
 };
 walk(psr,{});
 if(line)close()
}
function strut(d,p){
 const base=num(p.PointSize,12);let max=base;
 for(const s of d.children){
  if(s.tagName!=='SPAN'||s.style.lineHeight==='0'||s.classList.contains('inl'))continue;
  if(!s.style.fontSize)s.style.fontSize=pt(base);
  const v=parseFloat(s.style.fontSize);if(s.style.fontSize.endsWith('pt')&&v>max)max=v
 }
 if(max>base){
  const tr=num(p.Tracking);for(const s of d.children)if(s.tagName==='SPAN'&&!s.style.letterSpacing)s.style.letterSpacing=tr/1000+'em';
  d.style.fontSize=pt(max)
 }
}
const metricsCache=new Map();
function ascent(d){
 let big=d,bs=0;for(const s of d.querySelectorAll(':scope>span:not(.tab):not(.atom)')){const v=parseFloat(getComputedStyle(s).fontSize);if(v>bs){bs=v;big=s}if(bs&&s.offsetTop>40)break}
 const cs=getComputedStyle(big),font=`${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
 if(!metricsCache.has(font)){const c=fontMissing.c||(fontMissing.c=document.createElement('canvas').getContext('2d'));c.font=font;const m=c.measureText('Hg');let dA=0;for(const ch of 'dhlbk'){dA=c.measureText(ch).actualBoundingBoxAscent;if(dA>0)break}if(!(dA>0)){const h=c.measureText('H').actualBoundingBoxAscent;dA=h>0?h*1.06:(m.fontBoundingBoxAscent||parseFloat(cs.fontSize)*.94)*.8}const dD=c.measureText('gjpqy').actualBoundingBoxDescent;metricsCache.set(font,[dA,dD>0?dD:parseFloat(cs.fontSize)*.25])}
 return metricsCache.get(font)
}
function firstBaseline(d,first){
 if(!d.classList.contains('para'))return;
 d.style.marginTop='';if(!first)return;
 const mk=el('span');mk.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
 d.prepend(mk);const base=mk.getBoundingClientRect().bottom;mk.remove();
 const top=d.getBoundingClientRect().top+parseFloat(getComputedStyle(d).paddingTop||0);
 let [A]=ascent(d);
 for(const x of d.querySelectorAll('.inl,.drop')){const r=x.getBoundingClientRect();if(r.top<base+1&&r.bottom>top)A=Math.max(A,base-Math.max(top,r.top))}
 const delta=A-(base-top);
 if(Number.isFinite(delta)&&Math.abs(delta)>.3)d.style.marginTop=delta.toFixed(2)+'px'
}
function dropCap(d,p){
 const n=num(p.DropCapCharacters),L=num(p.DropCapLines);if(!n||L<2)return;
 const t=atoms(d).find(a=>a[0].nodeType===3&&a[0].data.trim());if(!t)return;
 const node=t[0],size=num(p.PointSize,12),lead=p.Leading&&p.Leading!=='Auto'?num(p.Leading,size*1.2):size*num(p.AutoLeading,120)/100;
 const i=node.data.search(/\S/),r=document.createRange();r.setStart(node,i);r.setEnd(node,Math.min(node.length,i+n));
 const s=el('span','drop atom');r.surroundContents(s);
 const F=((L-1)*lead+size*.7)/.7;
 Object.assign(s.style,{float:'left',fontSize:pt(F),lineHeight:pt(L*lead),height:pt(L*lead),paddingRight:pt(size*.25),marginTop:pt(-lead*.05)});
 d.style.textIndent='0'
}
function footnote(x,line,style,ctx){
 const n=++ctx.fn,ref=el('span','fnref atom');charCSS(ref,style);
 Object.assign(ref.style,{verticalAlign:'super',fontSize:'58.3%',lineHeight:'0'});ref.textContent=n;
 const saved=ctx.fnNumber;ctx.fnNumber=n;const notes=[];
 for(const p of kids(x,'ParagraphStyleRange'))paragraphs(p,notes,ctx);
 ctx.fnNumber=saved;ref._notes=notes;tag(ref,ctx.src&&srcId(x));line.append(ref)
}
function cellContent(c,box,ctx){
 let last=null,n=0;
 const walk=e=>{for(const x of e.children){if(x.localName==='ParagraphStyleRange'){const o=[];paragraphs(x,o,ctx);last=x;n=o.length;box.append(...o)}else if(x.localName==='XMLElement')walk(x)}};
 walk(c);if(ctx.src&&needsTail(last,n))box.append(tailPara(c,last))
}
/* Parágrafo vazio depois do último <Br/>: não tem conteúdo no XML mas existe no InDesign e recebe o cursor. */
const needsTail=(psr,n)=>!psr||!n||lastBreak(psr);
function lastBreak(psr){
 const w=e=>{for(let x=e.lastElementChild;x;x=x.previousElementSibling){
  if(x.localName==='Br')return true;if(x.localName==='Content'){if(x.childNodes.length||!x.previousElementSibling)return false;continue}
  if(x.localName==='Properties')continue;if(['CharacterStyleRange','HyperlinkTextSource','XMLElement'].includes(x.localName)){const r=w(x);if(r!=null)return r;continue}return false}return null};
 return w(psr)===true
}
function tailPara(root,psr){
 const d=el('div','para tail'),csr=psr&&kids(psr,'CharacterStyleRange').at(-1),p={...(psr?{...inherit(attr(psr,'AppliedParagraphStyle')),...props(psr)}:{}),...(csr?{...inherit(attr(csr,'AppliedCharacterStyle')),...props(csr)}:{})};
 paraCSS(d,p);if(p.PointSize)d.style.fontSize=pt(num(p.PointSize));d.append('\u200b');d.dataset.e=srcId(root);d._m.style=psr&&attr(psr,'AppliedParagraphStyle');return d
}
const STROKE=t=>/Dash/i.test(t||'')?'dashed':/Dot/i.test(t||'')?'dotted':/Thick|Thin|Double/i.test(t||'')?'double':'solid';
function table(t,base,ctx){
 const w=el('div','tblw'),tb=el('table');w.append(tb);
 const al=(JUST[base.Justification]||JUST.LeftAlign)[0];
 tb.style.marginLeft=al==='center'||al==='right'?'auto':pt(num(base.LeftIndent));tb.style.marginRight=al==='center'?'auto':'0';
 const tp={...inherit(attr(t,'AppliedTableStyle')),...props(t)},sa=num(tp.SpaceAfter,-4);
 w._m={sb:Math.max(0,num(tp.SpaceBefore,4)),sa:Math.max(0,sa),start:base.StartParagraph};if(sa<0)w.style.marginBottom=pt(sa);
 let tw=0;for(const c of kids(t,'Column')){const col=el('col'),a=num(attr(c,'SingleColumnWidth'),72);col.style.width=pt(a);tb.append(col);tw+=a}
 if(tw)tb.style.width=pt(tw);
 const hc=num(attr(t,'HeaderRowCount')),rowH=[],exact=kids(t,'Row').every(r=>attr(r,'SingleRowHeight')!=null);
 const rows=kids(t,'Row').map((r,i)=>{const tr=el('tr'),h=Math.max(num(attr(r,'MinimumHeight'),3),num(attr(r,'SingleRowHeight'),0));rowH.push(h);tr.style.height=pt(h);tr._h=i<hc;return tr});
 const tIns=k=>num(tp['Text'+k+'Inset'],4);
 for(const c of kids(t,'Cell')){
  const [ci,ri]=(attr(c,'Name')||'0:0').split(':').map(Number),p={...inherit(attr(c,'AppliedCellStyle')),...props(c)},td=el('td');
  td.colSpan=num(p.ColumnSpan,1);td.rowSpan=num(p.RowSpan,1);
  const ins=k=>num(p['Text'+k+'Inset']??p[k+'Inset'],tIns(k));
  const vj=({CenterAlign:'center',BottomAlign:'flex-end',JustifyAlign:'space-between'})[p.VerticalJustification]||'flex-start';
  const fill=color(p.FillColor,num(p.FillTint,-1));if(fill)td.style.background=fill;
  for(const E of ['Top','Right','Bottom','Left']){
   const sw=num(p[E+'EdgeStrokeWeight'],1),sc=color(p[E+'EdgeStrokeColor']||'Color/Black',num(p[E+'EdgeStrokeTint'],-1));
   td.style['border'+E]=sw>0&&sc?`${pt(sw)} ${STROKE(p[E+'EdgeStrokeType'])} ${sc}`:'none';td['_'+E]=sw>0&&sc?sw:0
  }
  const rot=num(p.RotationAngle)%360,box=el('div',rot?'rot':'');cellContent(c,box,ctx);
  if(rot===180)box.style.transform='rotate(180deg)';
  else if(rot)Object.assign(box.style,{writingMode:'vertical-rl',maxHeight:pt(Math.max(12,rowH.slice(ri,ri+td.rowSpan).reduce((a,b)=>a+b,0)-ins('Top')-ins('Bottom'))),transform:rot===270?'rotate(180deg)':''});
  if(exact||(rot&&rot!==180)){
   td.classList.add('abs');td.style.padding='0';
   const cb=el('div','cb'+(rot&&rot!==180?' clipcb':''));Object.assign(cb.style,{top:pt(ins('Top')),right:pt(ins('Right')),bottom:pt(ins('Bottom')),left:pt(ins('Left')),justifyContent:vj,alignItems:rot&&rot!==180?'center':'stretch'});
   cb.append(...(box.className?[box]:[...box.childNodes]));td.append(cb)
  }else{
   td.style.padding=['Top','Right','Bottom','Left'].map(k=>pt(ins(k))).join(' ');
   td.style.verticalAlign=({center:'middle','flex-end':'bottom'})[vj]||'top';
   if(box.className)td.append(box);else td.append(...box.childNodes)
  }
  const ps=td.querySelectorAll('.para');if(ps.length){decorate(ps[0],true);const l0=ps[ps.length-1];if(l0._m){l0._m.sa=0;decorate(l0,l0===ps[0])}}
  td._col=ci;
  if(rows[ri])rows[ri].append(td)
 }
 rows.forEach((tr,i)=>{let bt=0,bb=0;for(const r2 of rows.slice(0,i+1))for(const c of r2.cells){const s0=rows.indexOf(r2);if(s0===i)bt=Math.max(bt,c._Top||0);if(s0+c.rowSpan-1===i)bb=Math.max(bb,c._Bottom||0)}
  tr.style.height=pt(Math.max(1,rowH[i]-(bt+bb)/2))});
 const head=el('thead'),body=el('tbody');for(const r of rows)(r._h?head:body).append(r);
 if(head.rows.length)tb.append(head);tb.append(body);return w
}
function itemBox(e,M){
 if(e.localName==='Group'){let b=null;for(const c of e.children)if(INLINE.has(c.localName)){const r=itemBox(c,mul(M,mat(attr(c,'ItemTransform'))));if(r)b=b?union(b,r):r}return b}
 const g=geometry(e);if(!g.length)return null;
 const pts=g.flatMap(p=>p.pts.map(q=>apply(M,q.a[0],q.a[1])));
 return boxOf(pts)
}
function inline(x,line,ctx){
 const b=itemBox(x,I);if(!b)return;
 const set=kids(x,'AnchoredObjectSetting')[0],custom=attr(set,'AnchoredPosition')==='Anchored';
 const s=el('span','atom inl');Object.assign(s.style,{display:'inline-block',position:'relative',width:custom?'0':pt(b.w),height:custom?'0':pt(b.h),textIndent:'0'});
 const h=el('div','it');h.style.transform=`translate(${-b.x*PT}px,${-b.y*PT}px)`;s.append(h);
 renderItem(x,h,ctx.R,I,true);tag(s,ctx.src&&srcId(x));line.append(s)
}
const psrVer=new WeakMap();
function hash(t){let a=0xdeadbeef,b=0x41c6ce57;for(let i=0;i<t.length;i++){const c=t.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}return(b>>>0).toString(36)+(a>>>0).toString(36)}
const nodeSig=d=>{let t=d.outerHTML+JSON.stringify(d._m||0);for(const r of d.querySelectorAll('.fnref'))for(const p of r._notes||[])t+=p.outerHTML;return hash(t)};
const ctxKey=c=>JSON.stringify([c.fn,c.lists,c.pendingBreak||null]);
/* Lista de parágrafos da história. Cada entrada tem uma assinatura; o DOM só é (re)construído quando é preciso. */
function storyNodes(story,ctx,store){
 const list=[];let last=null,n=0;
 const setCtx=k=>{const [fn,lists,pb]=JSON.parse(k);ctx.fn=fn;ctx.lists=lists;ctx.pendingBreak=pb};
 const add=psr=>{
  const key=ctxKey(ctx),ver=psrVer.get(psr)||0;let c=store.get(psr);
  if(!c||c.ver!==ver||c.key!==key){const out=[];paragraphs(psr,out,ctx);c={ver,key,end:ctxKey(ctx),nodes:out,sigs:out.map(nodeSig)};store.set(psr,c)}
  else setCtx(c.end);
  last=psr;n=c.sigs.length;
  c.sigs.forEach((sig,k)=>list.push({sig,get(){
   if(!c.nodes?.[k]){setCtx(c.key);c.nodes=[];paragraphs(psr,c.nodes,ctx)}
   const d=c.nodes[k];c.nodes[k]=null;return d}}))
 };
 const walk=e=>{for(const x of e.children){if(x.localName==='ParagraphStyleRange')add(x);else if(x.localName==='XMLElement'||(x.localName==='Change'&&attr(x,'ChangeType')!=='DeletedText'))walk(x)}};
 walk(story);
 if(ctx.src&&needsTail(last,n)){const psr=last;list.push({sig:'tail'+nodeSig(tailPara(story,psr)),tail:true,get:()=>tailPara(story,psr)})}
 return list
}

/* ---------- geometria ---------- */
const mat=s=>{const m=(s||'').trim().split(/\s+/).map(Number);return m.length===6&&m.every(Number.isFinite)?m:I};
const mul=(A,B)=>[A[0]*B[0]+A[2]*B[1],A[1]*B[0]+A[3]*B[1],A[0]*B[2]+A[2]*B[3],A[1]*B[2]+A[3]*B[3],A[0]*B[4]+A[2]*B[5]+A[4],A[1]*B[4]+A[3]*B[5]+A[5]];
const apply=(M,x,y)=>[M[0]*x+M[2]*y+M[4],M[1]*x+M[3]*y+M[5]];
const boxOf=pts=>{const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);return{x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y}};
const union=(a,b)=>boxOf([[a.x,a.y],[a.x+a.w,a.y+a.h],[b.x,b.y],[b.x+b.w,b.y+b.h]]);
const css=M=>`matrix(${M[0]},${M[1]},${M[2]},${M[3]},${M[4]*PT},${M[5]*PT})`;
const xy=s=>(s||'0 0').split(/\s+/).map(Number);
function geometry(e){
 const g=kids(kids(e,'Properties')[0],'PathGeometry')[0];
 return kids(g,'GeometryPathType').map(gp=>({open:attr(gp,'PathOpen')==='true',pts:all(gp,'PathPointType').map(p=>{const a=xy(attr(p,'Anchor'));return{a,l:attr(p,'LeftDirection')?xy(attr(p,'LeftDirection')):a,r:attr(p,'RightDirection')?xy(attr(p,'RightDirection')):a}})})).filter(p=>p.pts.length)
}
function pathD(paths,ox=0,oy=0,k=1){
 const f=p=>((p[0]-ox)*k).toFixed(2)+' '+((p[1]-oy)*k).toFixed(2);
 return paths.map(({open,pts})=>{
  let d='M'+f(pts[0].a);
  for(let i=1;i<pts.length;i++)d+='C'+f(pts[i-1].r)+' '+f(pts[i].l)+' '+f(pts[i].a);
  if(!open)d+='C'+f(pts.at(-1).r)+' '+f(pts[0].l)+' '+f(pts[0].a)+'Z';
  return d
 }).join('')
}
const isRect=paths=>paths.length===1&&paths[0].pts.length===4&&paths[0].pts.every(p=>p.l+''===p.a+''&&p.r+''===p.a+'')&&new Set(paths[0].pts.map(p=>p.a[0])).size===2&&new Set(paths[0].pts.map(p=>p.a[1])).size===2;

/* ---------- itens de página ---------- */
const GRAPHICS=new Set(['Image','EPS','PDF','PICT','WMF','ImportedPage','SVG']);
let gradId=0;
function shape(w,paths,bb,p,mode){
 const sw=num(p.StrokeWeight,1);
 let paint=null,defs=null;
 if(mode==='fill'){
  const g=gradient(p.FillColor);
  if(g){const id='g'+(++gradId),lg=sv('linearGradient',{id,gradientTransform:`rotate(${-num(p.GradientFillAngle)} .5 .5)`});for(const s of g)lg.append(sv('stop',{offset:s.o+'%','stop-color':s.c}));defs=sv('defs');defs.append(lg);paint=`url(#${id})`}
  else paint=color(p.FillColor,num(p.FillTint,-1))
 }else paint=sw>0?color(p.StrokeColor,num(p.StrokeTint,-1)):null;
 if(!paint)return;
 const pad=(mode==='stroke'?sw:0)+1,W=bb.w+2*pad,H=bb.h+2*pad;
 const s=sv('svg',{viewBox:`${bb.x-pad} ${bb.y-pad} ${W} ${H}`,width:pt(W),height:pt(H),class:'shape'});
 Object.assign(s.style,{left:pt(bb.x-pad),top:pt(bb.y-pad)});
 if(defs)s.append(defs);
 const rad=p.CornerOption&&p.CornerOption!=='None'&&isRect(paths)?num(p.CornerRadius,12):0;
 const node=rad?sv('rect',{x:bb.x,y:bb.y,width:bb.w,height:bb.h,rx:rad}):sv('path',{d:pathD(paths)});
 if(mode==='fill'){node.setAttribute('fill',paint)}
 else{node.setAttribute('fill','none');node.setAttribute('stroke',paint);node.setAttribute('stroke-width',sw);
  const st=STROKE(p.StrokeType);if(st==='dashed')node.setAttribute('stroke-dasharray',`${sw*3} ${sw*2}`);if(st==='dotted'){node.setAttribute('stroke-dasharray',`0 ${sw*2}`);node.setAttribute('stroke-linecap','round')}}
 s.append(node);w.append(s)
}
function obstacle(e,R,MM){
 const tw=kids(e,'TextWrapPreference')[0],mode=attr(tw,'TextWrapMode');
 if(!R.wraps||!mode||mode==='None'||attr(tw,'Inverse')==='true')return;
 const b=itemBox(e,e.localName==='Group'?MM:MM);if(!b)return;
 const o=kids(kids(tw,'Properties')[0],'TextWrapOffset')[0],g=k=>num(attr(o,k));
 const ob={id:attr(e,'Self'),mode,box:{x:b.x-g('Left')+R.off[0],y:b.y-g('Top')+R.off[1],w:b.w+g('Left')+g('Right'),h:b.h+g('Top')+g('Bottom')}};
 R.wraps.push(ob);if(R.docWraps)R.docWraps.push(ob)
}
function renderItem(e,parent,R,M,noT){
 const k=e.localName;
 if(!INLINE.has(k)||attr(e,'Visible')==='false'||D.hiddenLayers.has(attr(e,'ItemLayer'))||R.hide?.has(attr(e,'Self')))return;
 const T=noT?I:mat(attr(e,'ItemTransform')),MM=mul(M,T),w=el('div','it');
 if(T!==I&&T.join()!==I.join())w.style.transform=css(T);
 const bs=kids(kids(e,'TransparencySetting')[0],'BlendingSetting')[0],op=num(attr(bs,'Opacity'),100);if(op<100)w.style.opacity=op/100;
 if(R.frames===D.frames)w.dataset.id=attr(e,'Self');
 parent.append(w);
 if(k==='Group'){if(!noT)obstacle(e,R,MM);for(const c of e.children)renderItem(c,w,R,MM);return}
 if(!noT)obstacle(e,R,MM);
 const p={...inherit(attr(e,'AppliedObjectStyle')),...props(e)},paths=geometry(e);if(!paths.length)return;
 const bb=boxOf(paths.flatMap(q=>q.pts.map(x=>x.a)));
 if(k!=='TextFrame'){const ed=el('div','edge');Object.assign(ed.style,{left:pt(bb.x),top:pt(bb.y),width:pt(bb.w),height:pt(bb.h)});w.append(ed)}
 shape(w,paths,bb,p,'fill');
 if(k==='TextFrame')frame(e,w,bb,R,MM);
 else{
  const inner=[...e.children].filter(c=>GRAPHICS.has(c.localName)||INLINE.has(c.localName));
  if(inner.length){
   const clip=el('div','clip');Object.assign(clip.style,{left:pt(bb.x),top:pt(bb.y),width:pt(bb.w),height:pt(bb.h)});
   if(!isRect(paths))clip.style.clipPath=`path('${pathD(paths,bb.x,bb.y,PT)}')`;
   const lay=el('div','it');lay.style.transform=`translate(${-bb.x*PT}px,${-bb.y*PT}px)`;clip.append(lay);w.append(clip);
   for(const c of inner)GRAPHICS.has(c.localName)?graphic(c,lay,bb):renderItem(c,lay,R,MM)
  }
 }
 shape(w,paths,bb,p,'stroke')
}
function sniff(b64){try{const h=atob(b64.slice(0,24));return h.startsWith('\x89PNG')?'png':h.startsWith('\xff\xd8')?'jpeg':h.startsWith('GIF8')?'gif':h.startsWith('RIFF')&&h.slice(8,12)==='WEBP'?'webp':/^\s*(<\?xml|<svg)/.test(h)?'svg+xml':null}catch{return null}}
function graphic(c,lay,bb){
 const gp=kids(c,'Properties')[0],gb=kids(gp,'GraphicBounds')[0],link=kids(c,'Link')[0];
 let name='';try{name=decodeURIComponent((attr(link,'LinkResourceURI')||'').split(/[\\/:]/).pop())}catch{name=(attr(link,'LinkResourceURI')||'').split(/[\\/:]/).pop()}
 const raw=kids(gp,'Contents')[0]?.textContent?.replace(/\s/g,'');let src=null,pdf=null;
 if(raw){const t=sniff(raw);if(t)src=`data:image/${t};base64,${raw}`;else if(/^JVBER/.test(raw))pdf={key:'emb:'+raw.length+':'+raw.slice(0,64),bytes:async()=>Uint8Array.from(atob(raw),ch=>ch.charCodeAt(0))}}
 const u=!src&&!pdf&&findUser(name);
 if(u?.kind==='image')src=u.url;
 if(u?.kind==='pdf')pdf={key:'file:'+u.key,bytes:async()=>new Uint8Array(await u.file.arrayBuffer())};
 if(pdf&&(c.localName!=='PDF'&&c.localName!=='ImportedPage'&&c.localName!=='Image'))pdf=null;
 if((!src&&!pdf)||!gb){
  D.missing.add(name||c.localName);
  const m=el('div','missing');Object.assign(m.style,{left:pt(bb.x),top:pt(bb.y),width:pt(bb.w),height:pt(bb.h)});
  const s=sv('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none'});s.append(sv('path',{d:'M0 0L100 100M100 0L0 100',stroke:'#9aa7a3','stroke-width':'.6','vector-effect':'non-scaling-stroke'}));
  const t=el('span');t.textContent=(name||'Imagem')+' · em falta';m.append(s,t);lay.append(m);return
 }
 const iw=el('div','it'),img=el('img'),L=num(attr(gb,'Left')),T=num(attr(gb,'Top')),W=num(attr(gb,'Right'))-L,H=num(attr(gb,'Bottom'))-T;
 iw.style.transform=css(mat(attr(c,'ItemTransform')));img.alt=name;
 Object.assign(img.style,{left:pt(L),top:pt(T),width:pt(W),height:pt(H)});
 if(src)img.src=src;
 else{
  const pa=kids(c,'PDFAttribute')[0];img.classList.add('pdfpending');
  D.pdfJobs.push({img,name,pdf,page:num(attr(pa,'PageNumber'),1),w:W,h:H,L,T,transparent:attr(pa,'TransparentBackground')!=='false'})
 }
 iw.append(img);lay.append(iw)
}
/* ---------- PDF ligados (pdf.js) ---------- */
const pdfDocs=new Map(),pdfRenders=new Map();
function pdfDoc(job){
 if(!pdfDocs.has(job.pdf.key))pdfDocs.set(job.pdf.key,(async()=>window.pdfjsLib.getDocument({data:await job.pdf.bytes(),isEvalSupported:false,disableFontFace:true,useSystemFonts:true,verbosity:0}).promise)());
 return pdfDocs.get(job.pdf.key)
}
async function renderPdf(job){
 const key=[job.pdf.key,job.page,Math.round(job.w),Math.round(job.h),job.transparent].join('|');
 if(!pdfRenders.has(key))pdfRenders.set(key,(async()=>{
  const doc=await pdfDoc(job),page=await doc.getPage(Math.min(Math.max(1,job.page),doc.numPages)),v1=page.getViewport({scale:1});
  let scale=Math.max(1,job.w*PT*2/v1.width);
  const lim=Math.min(4096/v1.width,4096/v1.height,Math.sqrt(16e6/(v1.width*v1.height)));scale=Math.min(scale,lim);
  const vp=page.getViewport({scale}),cv=document.createElement('canvas');cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
  await page.render({canvasContext:cv.getContext('2d'),viewport:vp,background:job.transparent?'rgba(0,0,0,0)':'#ffffff'}).promise;
  const blob=await new Promise(r=>cv.toBlob(r,'image/png'));
  return{url:URL.createObjectURL(blob),pw:v1.width,ph:v1.height}
 })());
 return pdfRenders.get(key)
}
async function renderPdfJobs(){
 const jobs=D.pdfJobs;if(!jobs.length)return;
 if(!window.pdfjsLib){for(const j of jobs){D.missing.add(j.name+' (motor PDF indisponível)')}return}
 let done=0,fail=0;
 for(const j of jobs){
  try{
   const r=await renderPdf(j);
   if(Math.abs(r.pw-j.w)>1||Math.abs(r.ph-j.h)>1)Object.assign(j.img.style,{left:pt(j.L-(r.pw-j.w)/2),top:pt(j.T-(r.ph-j.h)/2),width:pt(r.pw),height:pt(r.ph)});
   j.img.src=r.url;j.img.classList.remove('pdfpending');done++
  }catch(e){console.warn('PDF',j.name,e);fail++;j.img.classList.add('pdffail');j.img.title=j.name+' — não foi possível desenhar o PDF'}
  D.pdfStatus.textContent='PDF ligados: '+done+' de '+jobs.length+(fail?' · '+fail+' com erro':'');
 }
}
function frame(e,w,bb,R,MM){
 const tp=kids(e,'TextFramePreference')[0],tpp=tp?props(tp):{};
 const cols=Math.max(1,num(tpp.TextColumnCount,1)),gut=num(tpp.TextColumnGutter,12);
 let ins=(tpp.InsetSpacing||'0').split(/\s+/).map(Number);if(ins.length<4)ins=[0,1,2,3].map(()=>ins[0]||0);
 const f=el('div','frame'),inner=el('div','inner');
 Object.assign(f.style,{left:pt(bb.x),top:pt(bb.y),width:pt(bb.w),height:pt(bb.h)});
 Object.assign(inner.style,{top:pt(ins[0]),left:pt(ins[1]),bottom:pt(ins[2]),right:pt(ins[3]),columnGap:pt(gut)});
 const units=[];
 for(let i=0;i<cols;i++){const col=el('div','col'),flow=el('div','flow'),notes=el('div','notes');col.append(flow,notes);inner.append(col);units.push({flow,notes,first:i===0})}
 f.append(inner);w.append(f);
 if(Math.abs(MM[1])<1e-6&&Math.abs(MM[2])<1e-6&&MM[0]>0&&MM[3]>0&&R.wraps&&tpp.IgnoreWrap!=='true'){
  const x0=MM[0]*(bb.x+ins[1])+MM[4]+R.off[0],y0=MM[3]*(bb.y+ins[0])+MM[5]+R.off[1],iw=MM[0]*(bb.w-ins[1]-ins[3]),ih=MM[3]*(bb.h-ins[0]-ins[2]),cw=(iw-MM[0]*gut*(cols-1))/cols;
  units.forEach((u,i)=>{u.rect={x:x0+i*(cw+MM[0]*gut),y:y0,w:cw,h:ih,s:MM[0]};u.wraps=R.wraps})
 }
 const c=apply(MM,bb.x+bb.w/2,bb.y+bb.h/2),po=R.fixedPage!=null?R.pages[0]:(R.pages.find(q=>c[0]>=q.r.x&&c[0]<=q.r.x+q.r.w&&c[1]>=q.r.y&&c[1]<=q.r.y+q.r.h)||R.pages[0]),pg=R.fixedPage??po?.name??'';
 if(po&&Math.abs(MM[1])<1e-6&&Math.abs(MM[2])<1e-6&&MM[3]>0){const mp=kids(po.el,'MarginPreference')[0];for(const u of units)u.grid={originY:MM[3]*(bb.y+ins[0])+MM[5],sy:MM[3],pageTop:po.r.y,marginTop:num(attr(mp,'Top'))}}
 const id=attr(e,'Self')||'tf'+Math.random();
 const fr={id,story:attr(e,'ParentStory'),prev:attr(e,'PreviousTextFrame')||'n',next:attr(e,'NextTextFrame')||'n',f,vj:tpp.VerticalJustification,page:pg,R,spread:R.spread};
 for(const u of units)Object.assign(u,{fr,page:pg});fr.units=units;R.frames.set(id,fr)
}
/* Página à esquerda da lombada (as margens interior e exterior trocam de lado). */
const isLeft=r=>r.x+r.w<=.5;
function pageRect(pg){
 const b=(attr(pg,'GeometricBounds')||'0 0 841.89 595.28').split(/\s+/).map(Number),M=mat(attr(pg,'ItemTransform'));
 return boxOf([apply(M,b[1],b[0]),apply(M,b[3],b[2])])
}
function renderSpread(sp,jobs,si){
 const pages=kids(sp,'Page').map(pg=>({el:pg,name:attr(pg,'Name')||'',r:pageRect(pg),master:attr(pg,'AppliedMaster')}));
 if(!pages.length)return null;
 const U=pages.map(p=>p.r).reduce(union),wrap=el('figure','sp'),box=el('div','spread'),lay=el('div','it');
 Object.assign(box.style,{width:pt(U.w),height:pt(U.h)});lay.style.transform=`translate(${-U.x*PT}px,${-U.y*PT}px)`;box.append(lay);
 const label=el('figcaption');label.textContent=sp.localName==='MasterSpread'?'Página-mestre '+(attr(sp,'Name')||''):pages.length>1?'Páginas '+pages[0].name+'–'+pages.at(-1).name:'Página '+pages[0].name;
 wrap.append(box,label);wrap.dataset.i=si;
 const place=(d,r)=>Object.assign(d.style,{left:pt(r.x),top:pt(r.y),width:pt(r.w),height:pt(r.h)});
 for(const p of pages){const d=el('div','page');place(d,p.r);lay.append(d)}
 const wraps=[];
 const hide=new Set(all(sp,'*').map(x=>attr(x,'OverriddenMasterPageItem')).filter(Boolean));
 pages.forEach((p,pi)=>{
  const m=D.masters.get(p.master);if(!m)return;
  const mps=kids(m,'Page');if(!mps.length)return;
  const mp=mps.length===pages.length?mps[pi]:mps.length===1?mps[0]:(p.r.x+p.r.w<=0.5?mps[0]:mps.at(-1)),mr=pageRect(mp);
  const clip=el('div','clip');place(clip,p.r);const ml=el('div','it');ml.style.transform=`translate(${-mr.x*PT}px,${-mr.y*PT}px)`;clip.append(ml);lay.append(clip);
  const R={frames:new Map(),fixedPage:p.name,pages:[{r:mr,name:p.name,el:mp}],hide,wraps:[],docWraps:wraps,off:[p.r.x-mr.x,p.r.y-mr.y]};jobs.push(R.frames);
  for(const c of m.children)renderItem(c,ml,R,I)
 });
 const R={frames:D.frames,pages,wraps,off:[0,0],spread:attr(sp,'Self')};
 for(const c of sp.children)renderItem(c,lay,R,I);
 const gl=el('div','guides-layer');lay.append(gl);
 for(const p of pages){
  const mpf=kids(p.el,'MarginPreference')[0];if(!mpf)continue;
  const t=num(attr(mpf,'Top')),b=num(attr(mpf,'Bottom')),l=num(attr(mpf,'Left')),r=num(attr(mpf,'Right'));
  const left=isLeft(p.r),L=left?r:l,Rr=left?l:r;
  const mr={x:p.r.x+L,y:p.r.y+t,w:p.r.w-L-Rr,h:p.r.h-t-b},d=el('div','mg');place(d,mr);gl.append(d);
  const n=num(attr(mpf,'ColumnCount'),1),g=num(attr(mpf,'ColumnGutter'),12),cw=(mr.w-g*(n-1))/n;
  for(let i=1;i<n;i++)for(const x of [mr.x+i*cw+(i-1)*g,mr.x+i*(cw+g)]){const c=el('div','cg');place(c,{x,y:mr.y,w:0,h:mr.h});gl.append(c)}
 }
 for(const g of kids(sp,'Guide')){if(D.hiddenLayers.has(attr(g,'ItemLayer')))continue;const loc=num(attr(g,'Location')),h=attr(g,'Orientation')==='Horizontal',d=el('div','rg');place(d,h?{x:U.x,y:loc,w:U.w,h:0}:{x:loc,y:U.y,w:0,h:U.h});gl.append(d)}
 return{wrap,pages,U}
}

/* ---------- composição (fluxo entre caixas) ---------- */
function atoms(n,out=[]){for(const c of n.childNodes){if(c.nodeType===3)out.push([c,c.length]);else if(c.nodeType===1){if(c.classList.contains('atom'))out.push([c,1]);else atoms(c,out)}}return out}
function breaks(n){const r=[];let i=0;for(const [c,len] of atoms(n)){if(c.nodeType===3){for(let j=0;j<len;j++){i++;if(/[\s\-\u00ad\/\u2013]/.test(c.data[j]))r.push(i)}}else{i++;if(c.classList.contains('tab'))r.push(i)}}return r.filter(x=>x<i)}
function cutAt(n,k){
 const r=document.createRange();let c=0,set=false;
 for(const [x,len] of atoms(n)){if(c+len>k){x.nodeType===3?r.setStart(x,k-c):r.setStartBefore(x);set=true;break}c+=len}
 if(!set)return null;
 const x=r.startContainer,sp=x.nodeType===3&&x.parentElement.closest('[data-s]');let at=null;
 if(sp)spanMap(sp,(t,i,j)=>{if(t===x&&i===r.startOffset){at=j;return false}});
 r.setEnd(n,n.childNodes.length);const f=r.extractContents();
 if(at!=null){const c=f.querySelector('[data-s]');if(c)c.dataset.o=at}
 return f
}
const visLen=d=>{let k=0;for(const [c,len] of atoms(d))k+=c.nodeType===3?c.data.replace(/[\u00ad\u200b]/g,'').length:len;return k};
function updateNotes(f){
 const refs=f.flow.querySelectorAll('.fnref');if(!refs.length&&!f.notes.firstChild)return;
 f.notes.replaceChildren();if(!refs.length)return;
 f.notes.append(el('div','sep'));for(const r of refs)f.notes.append(...r._notes);
 for(const p of f.notes.querySelectorAll('.para'))fixTabs(p)
}
function contentBottom(n){
 if(n.classList.contains('para')){
  const mk=el('span');mk.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
  n.append(mk);let b=mk.getBoundingClientRect().bottom;mk.remove();
  for(const x of n.querySelectorAll('.inl,.drop'))b=Math.max(b,x.getBoundingClientRect().bottom);
  return b
 }
 const R=n.getBoundingClientRect();return R.bottom-parseFloat(getComputedStyle(n).paddingBottom||0)
}
const over=f=>{
 updateNotes(f);const b=f.flow,last=[...b.children].reverse().find(c=>!c.classList.contains('wrap'));
 if(!last)return false;
 if(b.scrollHeight<=b.clientHeight+1)return false;
 return contentBottom(last)>b.getBoundingClientRect().bottom+1
};
const firstIn=f=>f.flow.querySelector(':scope>:not(.wrap)');
function fixTabs(d){
 const tabs=[...d.querySelectorAll('.tab')];if(!tabs.length)return;
 for(const t of tabs){t.style.width='0';t.textContent='';t.classList.remove('lead')}
 const m=d._m||{tabs:[],li:0,ri:0},R=d.getBoundingClientRect(),sc=R.width/d.offsetWidth||1,colW=d.offsetWidth/PT;
 tabs.forEach((t,i)=>{
  const x=(t.getBoundingClientRect().left-R.left)/sc/PT;let stop,al='LeftAlign',ch='.',lead='';
  if(t._rit){stop=colW-m.ri;al='RightAlign'}
  else{const s=m.tabs.find(s=>s.pos>x+.5);if(m.li>x+.5&&(!s||m.li<=s.pos))stop=m.li;else if(s)({pos:stop,al,ch,lead}=s);else stop=(Math.floor((x+.5)/36)+1)*36}
  stop=Math.min(stop,colW-m.ri);let w=stop-x-.4;
  if(al!=='LeftAlign'){
   const r=document.createRange();r.setStartAfter(t);tabs[i+1]?r.setEndBefore(tabs[i+1]):r.setEnd(d,d.childNodes.length);
   if(al==='CharacterAlign'){const j=r.toString().indexOf(ch);if(j>=0)endAt(d,r,j)}
   const sw=r.getBoundingClientRect().width/sc/PT;w-=al==='CenterAlign'?sw/2:sw
  }
  w=Math.max(0,w);t.style.width=pt(w);
  if(lead&&w>3){t.classList.add('lead');t.textContent=lead.repeat(Math.ceil(w/2)+4)}
 })
}
function endAt(d,r,j){
 const tw=document.createTreeWalker(d,NodeFilter.SHOW_TEXT);let c=0;
 while(tw.nextNode()){const n=tw.currentNode;if(!r.intersectsNode(n))continue;const s=n===r.startContainer?r.startOffset:0,len=n.length-s;if(c+len>=j){r.setEnd(n,s+j-c);return}c+=len}
}
function fitCells(n){
 for(const cb of n.querySelectorAll('.cb:not(.clipcb)')){
  const over=cb.scrollHeight-cb.clientHeight;if(over<=0)continue;
  const p=cb.querySelector('.para');const lh=p?parseFloat(getComputedStyle(p).lineHeight)||16:16;
  if(over<lh*.5)continue;
  const td=cb.parentElement,tr=td.parentElement,rows=[...tr.parentElement.rows],last=rows[Math.min(rows.length-1,rows.indexOf(tr)+td.rowSpan-1)];
  last.style.height=(last.getBoundingClientRect().height+over)/ (td.getBoundingClientRect().height/td.offsetHeight||1)+'px'
 }
}
function baseY(d,atEnd){const mk=el('span');mk.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';atEnd?d.append(mk):d.prepend(mk);const y=mk.getBoundingClientRect().bottom;mk.remove();return y}
function leadingFix(n,f){
 if(!n.classList.contains('para')||firstIn(f)===n||n.querySelector('.inl,.drop'))return;
 const prev=n.previousElementSibling;if(!prev||!prev.classList.contains('para'))return;
 const L=parseFloat(getComputedStyle(n).lineHeight);if(!Number.isFinite(L))return;
 const sa=parseFloat(getComputedStyle(prev).paddingBottom)||0,sb=parseFloat(getComputedStyle(n).paddingTop)||0;
 const want=L+sa+sb,actual=baseY(n,false)-baseY(prev,true),delta=want-actual;
 n.style.marginTop=Math.abs(delta)>.3?delta.toFixed(2)+'px':''
}
function gridAlign(d,f){
 const G=D.grid;if(!G||!d._m?.grid||!f.grid||!d.classList.contains('para'))return;
 const div=G.div;if(!(div>0))return;
 const L=parseFloat(getComputedStyle(d).lineHeight)/PT;
 if(Number.isFinite(L)&&!d._gridLH){d._gridLH=Math.max(div,Math.ceil(L/div-.01)*div);d.style.lineHeight=pt(d._gridLH);for(const s of d.querySelectorAll(':scope>span'))if(s.style.lineHeight&&s.style.lineHeight!=='0')s.style.lineHeight=pt(d._gridLH)}
 const mk=el('span');mk.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';d.prepend(mk);
 const base=(mk.getBoundingClientRect().bottom-f.flow.getBoundingClientRect().top)/PT;mk.remove();
 const y=f.grid.originY+base*f.grid.sy-f.grid.pageTop,start=G.start+(G.rel==='margin'?f.grid.marginTop:0);
 const k=Math.ceil((y-start)/div-1e-3),delta=(start+k*div-y)/f.grid.sy;
 if(delta>.05)d.style.paddingTop=pt(parseFloat(d.style.paddingTop||'0')+delta)
}
function wordSpace(d){
 if(!d._m?.just||d._ws!=null)return;
 const ratio=(d._m.wsMin-100)/100*1.0;if(!(ratio<0)){d._ws=0;return}
 const c=fontMissing.c||(fontMissing.c=document.createElement('canvas').getContext('2d'));
 for(const e of [d,...d.querySelectorAll(':scope>span:not(.atom)')]){const cs=getComputedStyle(e);c.font=`${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;e.style.wordSpacing=(c.measureText(' ').width*ratio).toFixed(2)+'px'}
 d._ws=ratio
}
function ladderFix(d){
 const lim=d._m?.ladder;if(!(lim>0)||!d.textContent.includes('\u00ad'))return;
 for(let it=0;it<20;it++){
  const ends=[],r=document.createRange(),tw=document.createTreeWalker(d,NodeFilter.SHOW_TEXT);let lastTop=null,run=0,bad=null;
  const lineOf=(n,i)=>{r.setStart(n,i);r.setEnd(n,i+1);const q=r.getClientRects();return q.length?q[q.length-1].top:null};
  const items=[];while(tw.nextNode()){const n=tw.currentNode;for(let i=0;i<n.length;i++)if(n.data[i]==='\u00ad')items.push([n,i])}
  const lines=[];for(const [n,i] of items){if(i===0||i+1>=n.length)continue;const a=lineOf(n,i-1),b=lineOf(n,i+1);if(a!=null&&b!=null&&b>a+1)lines.push({n,i,top:a})}
  if(!lines.length)return;
  const lh=parseFloat(getComputedStyle(d).lineHeight)||16;
  for(let k=0;k<lines.length;k++){if(k>0&&Math.abs(lines[k].top-lines[k-1].top-lh)<lh*.5)run++;else run=1;if(run>lim){bad=lines[k];break}}
  if(!bad)return;
  bad.n.data=bad.n.data.slice(0,bad.i)+bad.n.data.slice(bad.i+1)
 }
}
function place(n,f){
 f.flow.append(n);if(n.classList.contains('para'))wordSpace(n);else for(const p of n.querySelectorAll('.para'))wordSpace(p);decorate(n,firstIn(f)===n);firstBaseline(n,firstIn(f)===n);leadingFix(n,f);gridAlign(n,f);shadeFix(n);
 for(const s of n.querySelectorAll('.pgnum'))s.textContent=f.page;
 for(const s of n.querySelectorAll('.rh')){s._p=f.page;s.textContent=runningText(s._v,f.page)}
 for(const d of n.classList.contains('para')?[n]:n.querySelectorAll('.para'))fixTabs(d);
 if(n.classList.contains('para'))ladderFix(n);
 if(n.classList.contains('tblw'))fitCells(n);
 for(const r of n.querySelectorAll('.fnref'))for(const p of r._notes){decorate(p,false);fixTabs(p)}
}
function split(n,f){
 if(n.classList.contains('tblw'))return splitTable(n,f);
 if(!n.classList.contains('para'))return null;
 const br=breaks(n);let lo=0,hi=br.length-1,best=-1;
 while(lo<=hi){const mid=(lo+hi)>>1,frag=cutAt(n,br[mid]);fixTabs(n);const ok=!over(f);if(frag)n.append(frag);if(ok){best=mid;lo=mid+1}else hi=mid-1}
 if(best<0){fixTabs(n);return null}
 const frag=cutAt(n,br[best]),rest=n.cloneNode(false);
 rest._m={...n._m,cont:true};rest.append(frag);rest.style.textIndent='0';rest._i=n._i;rest._off=(n._off||0)+visLen(n);
 n._m={...n._m,rb:null};if(n._m.just)n.style.textAlignLast='justify';
 {const tw=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);let last=null;while(tw.nextNode())if(tw.currentNode.data.length)last=tw.currentNode;if(last&&last.data.endsWith('\u00ad'))last.data=last.data.slice(0,-1)+'-'}
 decorate(n,firstIn(f)===n);firstBaseline(n,firstIn(f)===n);leadingFix(n,f);gridAlign(n,f);fixTabs(n);shadeFix(n);over(f);
 return rest
}
function splitTable(w,f){
 const tb=w.querySelector('table'),tbody=tb.tBodies[0],body=[...tbody.rows];
 if(body.length<2)return null;
 let lo=1,hi=body.length-1,best=0;
 while(lo<=hi){const mid=(lo+hi)>>1,moved=body.slice(mid);for(const r of moved)r.remove();const ok=!over(f);tbody.append(...moved);if(ok){best=mid;lo=mid+1}else hi=mid-1}
 if(!best)return null;
 const moved=body.slice(best),cont=[];
 body.slice(0,best).forEach((tr,i)=>{for(const td of tr.cells){const end=i+td.rowSpan;if(end>best){const c=td.cloneNode(false);c._col=td._col;c.rowSpan=end-best;td.rowSpan=best-i;cont.push(c)}}});
 for(const c of cont.sort((a,b)=>a._col-b._col)){const r=moved[0],after=[...r.cells].find(x=>x._col>c._col);r.insertBefore(c,after||null)}
 const nw=w.cloneNode(false);nw._i=w._i;nw._off='T'+(parseInt(String(w._off||'T0').slice(1))+best);const nt=tb.cloneNode(false),nb=el('tbody');
 nw._m={...w._m,cont:true};
 for(const c of tb.querySelectorAll(':scope>col'))nt.append(c.cloneNode());
 if(tb.tHead)nt.append(tb.tHead.cloneNode(true));
 nb.append(...moved);nt.append(nb);nw.append(nt);over(f);return nw
}
const unitSig=(u,grid)=>JSON.stringify([u.fr.id,u.fr.f.style.width,u.fr.f.style.height,u.fr.units[0].flow.parentElement.parentElement.style.cssText,u.fr.units.length,u.fr.units.indexOf(u),u.page,u.fr.vj||'',grid?u.grid:0,wrapSpec(u)]);
/* Neutraliza as transformações e a ampliação dos quadros a medir; restore() repõe tudo. */
function flattener(){
 const done=new Set(),undo=[];let top=null;
 return{
  add(u){
   if(done.has(u.fr))return;done.add(u.fr);
   if(top==null)top=mainBox.scrollTop;
   for(let e=u.fr.f.parentElement;e&&e!==pagesBox;e=e.parentElement){
    if(e.classList.contains('it')&&e.style.transform&&e.style.transform!=='none'){undo.push([e,'transform',e.style.transform]);e.style.transform='none'}
    else if(e.classList.contains('sp')&&e.style.zoom!=='1'){undo.push([e,'zoom','']);e.style.zoom='1'}
   }
  },
  restore(){for(const [e,k,v] of undo.reverse())e.style[k]=v;undo.length=0;done.clear();if(top!=null){mainBox.scrollTop=top;top=null}}
 }
}
function clearUnit(u){u.flow.replaceChildren();u.notes.replaceChildren();u.flow.removeAttribute('style')}
function moveUnit(from,to){
 if(from===to)return;clearUnit(to);to.flow.append(...from.flow.childNodes);to.notes.append(...from.notes.childNodes);
 to.flow.style.cssText=from.flow.style.cssText
}
function startAt(e,st){
 const n=e.get();n._i=st.i;if(!st.off)return n;
 let k=0,c=0;for(const [x,len] of atoms(n)){
  if(x.nodeType!==3){if(c>=st.off)break;c+=len;k+=len;continue}
  let i=0;for(;i<len;i++){if(c>=st.off&&x.data[i]!=='\u00ad')break;if(!/[\u00ad\u200b]/.test(x.data[i]))c++}k+=i;if(i<len)break}
 const frag=cutAt(n,k);if(!frag)return n;
 const rest=n.cloneNode(false);rest._m={...n._m,cont:true};rest.append(frag);rest.style.textIndent='0';rest._i=st.i;rest._off=st.off;return rest
}
/* Composição incremental: recomeça na primeira caixa afectada e pára quando o resto coincide com o que já lá estava.
   cache.rec[j] = estado no início da unidade j: parágrafo i, caracteres consumidos off, assinaturas S com que foi composta. */
async function flowStory(cache,chain,list,ctl){
 const S=list.map(e=>e.sig),old=cache.rec||[],rec=[],N=list.length,memo=new Map();
 const hasGrid=!!D.grid&&(cache.grid=true);
 const sigs=chain.map(u=>unitSig(u,hasGrid));
 const cmp=T=>{let m=memo.get(T);if(!m){let a=0,b=0;const n=Math.min(T.length,N);while(a<n&&T[a]===S[a])a++;while(b<n&&T[T.length-1-b]===S[N-1-b])b++;m=[a,b];memo.set(T,m)}return m};
 let r=0;
 while(r+1<old.length&&r+1<chain.length&&old[r].sig===sigs[r]){const o=old[r+1];if(o.broken||!o.S||o.i>=cmp(o.S)[0]-1)break;r++}
 while(r>0&&(old[r].skip||typeof old[r].off==='string'))r--;
 let lastDiff=-1;for(let j=0;j<chain.length;j++)if(old[j]?.sig!==sigs[j])lastDiff=j;
 let lastBroken=-1;old.forEach((o,j)=>{if(o.broken||!o.S)lastBroken=j});
 for(let j=0;j<r;j++){rec[j]={...old[j],u:chain[j]};moveUnit(old[j].u,chain[j])}
 for(const u of chain)for(const m of u.fr.f.querySelectorAll(':scope>.oversetmark'))m.remove();
 const queue=[];let next=r?old[r].i:0,fi=r,stopped=false;
 const head=()=>{if(!queue.length&&next<N){const st=next===(r?old[r].i:0)&&r&&!cache._started?{i:next,off:old[r].off}:{i:next,off:0};cache._started=true;queue.push(startAt(list[next],st));next++}return queue[0]};
 cache._started=false;
 const state=()=>queue.length?{i:queue[0]._i,off:queue[0]._off||0}:{i:next,off:0};
 const enter=(j,skip)=>{
  const u=chain[j],st=j===r?(r?{i:old[r].i,off:old[r].off}:{i:0,off:0}):state(),o=old[j];
  if(j>r&&!skip&&o&&o.S&&!o.skip&&!o.broken&&j>lastDiff&&j>=lastBroken&&old.length===chain.length&&o.off===st.off&&o.S.length-o.i===N-st.i&&cmp(o.S)[1]>=N-st.i){
   for(let k=j;k<chain.length;k++){moveUnit(old[k].u,chain[k]);rec[k]={...old[k],u:chain[k],i:old[k].i-old[k].S.length+N,S}}
   return stopped=true
  }
  if(o&&o.u===u)o.u={flow:el('div'),notes:el('div')};
  clearUnit(u);rec[j]={S,...st,skip,sig:sigs[j],u};ctl.flat.add(u);wrapFloats(u);return false
 };
 const step=skip=>{finish(chain[fi]);fi++;return chain[fi]?enter(fi,skip):false};
 const overset=()=>{
  const u=chain.at(-1),rest=[...queue.map(paraText)];const only=!queue.some(q=>!q.classList.contains('tail'))&&list.slice(next).every(e=>e.tail);
  cache.over=null;if(only)return;
  for(let k=next;k<N;k++){if(rest.length>200)break;rest.push(paraText(list[k].get()))}
  const t=rest.join(' ').trim();cache.over={rest:N-next+queue.length,n:N,page:u.page,chars:t.length,text:t.slice(0,60),more:Math.max(0,N-next-200)}
 };
 if(chain.length)enter(r);
 let first=true;
 while(!stopped&&head()){
  if(!first&&ctl.due()){
   ctl.flat.restore();await ctl.pause();
   if(ctl.cancelled()){ // guarda o que ficou feito; o resto continua na próxima passagem
    for(let k=fi+1;k<Math.max(chain.length,old.length);k++)rec[k]=old[k]||{u:chain[k]||{flow:el('div'),notes:el('div')}};
    if(rec[fi+1])rec[fi+1]={...rec[fi+1],broken:true};
    cache.rec=rec.slice(0,Math.max(chain.length,old.length));return false
   }
   if(chain[fi])ctl.flat.add(chain[fi])
  }
  first=false;
  const f=chain[fi];if(!f){overset();break}
  const n=queue[0],m=n._m||{};
  if(firstIn(f)&&!m.cont){
   if(m.start==='NextColumn'){step();continue}
   if(m.start==='NextFrame'){step();while(!stopped&&chain[fi]&&!chain[fi].first){rec[fi].skip=true;step(false)}continue}
   if(/^Next(Page|OddPage|EvenPage)$/.test(m.start||'')){
    const pg=f.page,ok=u=>{if(u.page===pg||!u.first)return false;const n=parseInt(u.page);if(!Number.isFinite(n)||m.start==='NextPage')return true;return m.start==='NextOddPage'?n%2===1:n%2===0};
    step(chain[fi+1]&&!ok(chain[fi+1]));while(!stopped&&chain[fi]&&!ok(chain[fi]))step(chain[fi+1]&&!ok(chain[fi+1]));continue
   }
  }
  place(n,f);
  if(!over(f)){queue.shift();ctl.count++;continue}
  const alone=firstIn(f)===n,rest=m.keep&&!alone?null:split(n,f);
  if(rest){queue[0]=rest;step();continue}
  if(!alone){
   n.remove();
   for(let prev=f.flow.lastElementChild;prev&&prev._m?.kwn>0&&!prev._m.cont&&firstIn(f)!==prev;prev=f.flow.lastElementChild){prev.remove();queue.unshift(prev)}
   over(f);step();continue
  }
  if(!n.classList.contains('tail'))rec[fi].big=true;queue.shift();step()
 }
 if(!stopped){if(!queue.length&&next>=N)cache.over=null;if(chain[fi])finish(chain[fi]);while(!stopped&&fi<chain.length-1){fi++;enter(fi)}}
 cache.rec=rec.slice(0,chain.length);
 if(cache.over){const u=chain.at(-1),m=el('div','oversetmark');m.textContent='+';m.title='Texto em excesso';u.fr.f.append(m)}
 return true
}
function wrapSpec(u){
 if(!u.rect||!u.wraps?.length)return null;
 const {w:W,h:H,s}=u.rect,L=[],Rt=[];
 for(const o of u.wraps){
  if(o.id===u.fr.id)continue;const b=o.box,x1=b.x-u.rect.x,x2=x1+b.w,y1=b.y-u.rect.y,y2=y1+b.h;
  if(y2<=0||y1>=H||x2<=0||x1>=W)continue;
  const a=Math.max(0,y1),z=Math.min(H,y2);
  if(o.mode==='NextColumnTextWrap')L.push([a,H,W]);
  else if(o.mode==='JumpObjectTextWrap'||(x1<=0&&x2>=W))L.push([a,z,W]);
  else if(x1>=W-x2)Rt.push([a,z,W-Math.max(0,x1)]);else L.push([a,z,Math.min(W,x2)])
 }
 return L.length||Rt.length?{L,Rt,s}:null
}
function wrapFloats(u){
 const spec=wrapSpec(u);if(!spec)return;
 const {L,Rt,s}=spec,out=[];
 const make=(list,side)=>{
  if(!list.length)return;
  const ys=[...new Set(list.flatMap(r=>[r[0],r[1]]))].sort((a,b)=>a-b);let prev=0;
  for(let i=0;i<ys.length-1;i++){
   const m=(ys[i]+ys[i+1])/2,wd=Math.max(0,...list.filter(r=>r[0]<=m&&r[1]>=m).map(r=>r[2]));if(wd<=0)continue;
   const add=(w,h)=>{const f=el('div','wrap');Object.assign(f.style,{float:side,clear:side,width:pt(w/s),height:pt(h/s)});out.push(f)};
   if(ys[i]>prev+.01)add(0,ys[i]-prev);
   add(wd,ys[i+1]-ys[i]);prev=ys[i+1]
  }
 };
 make(Rt,'right');make(L,'left');
 if(out.length)u.flow.prepend(...out)
}
function finish(u){
 const vj=u.fr.vj;
 if(/Center|Bottom|Justify/.test(vj||'')&&firstIn(u)&&!u.flow.querySelector('.wrap')&&!over(u))
  Object.assign(u.flow.style,{display:'flex',flexDirection:'column',justifyContent:{CenterAlign:'center',BottomAlign:'flex-end',JustifyAlign:'space-between'}[vj]||'flex-start'})
}
function paraText(d){let t='';const w=n=>{for(const c of n.childNodes){if(c.nodeType===3)t+=c.data;else if(c.nodeType===1&&!c.classList.contains('tab')&&!c.classList.contains('fnref'))w(c);else if(c.classList?.contains('tab'))t+=' '}};w(d);return t.replace(/\u00ad/g,'').replace(/[\u200b\n]/g,' ').replace(/\s+/g,' ').trim()}
function indexPages(){
 const per=new Map();
 for(const fr of D.frames.values())for(const u of fr.units)for(const d of u.flow.children){
  if(!d._m?.style)continue;const r=d.getBoundingClientRect();
  (per.get(u.page)||per.set(u.page,[]).get(u.page)).push({style:d._m.style,cont:d._m.cont,text:paraText(d),y:r.top,x:r.left})
 }
 for(const l of per.values())l.sort((a,b)=>a.y-b.y||a.x-b.x);
 D.pageParas=per;D.rhCache=new Map()
}
function runningText(v,page){
 const key=v.id+'|'+page;if(D.rhCache?.has(key))return D.rhCache.get(key);
 let val='';
 for(const p of D.pageOrder){
  const l=(D.pageParas?.get(p)||[]).filter(x=>x.style===v.style&&!x.cont);
  if(l.length)val=(v.strategy==='LastOnPage'?l.at(-1):l[0]).text;
  if(p===page)break
 }
 if(val){
  if(v.delEnd)val=val.replace(/[.,;:!?]+$/,'');
  val={UpperCase:val.toUpperCase(),LowerCase:val.toLowerCase(),TitleCase:val.replace(/\p{L}+/gu,w=>w[0].toUpperCase()+w.slice(1).toLowerCase()),SentenceCase:val.charAt(0).toUpperCase()+val.slice(1).toLowerCase()}[v.changeCase]??val;
  val=v.before+val+v.after
 }
 D.rhCache?.set(key,val);return val
}
const chainOf=(f,map)=>{const c=[],seen=new Set();while(f&&!seen.has(f.id)){seen.add(f.id);c.push(f);f=map.get(f.next)}return c};
const headOf=(f,map)=>{const seen=new Set();while(f.prev!=='n'&&map.has(f.prev)&&!seen.has(f.id)){seen.add(f.id);f=map.get(f.prev)}return f};
function flowCtl(slice,token){
 let last=performance.now();
 return{flat:flattener(),count:0,due:()=>performance.now()-last>slice,cancelled:()=>token!=null&&token!==editToken,
  async pause(){meta.textContent='A compor o texto… '+this.count+' parágrafo(s)';await new Promise(r=>setTimeout(r));last=performance.now()}}
}
let editToken=0;
/* Compõe as histórias de um mapa de quadros. only: conjunto de histórias (ou null para todas). Devolve as que ficaram por acabar. */
async function flowMap(map,only,ctl){
 const heads=new Set(),main=map===D.frames,left=new Set();
 for(const f of map.values())if(!only||only.has(f.story))heads.add(headOf(f,map));
 for(const h of heads){
  if(left.has(h.story))continue;
  const story=D.stories.get(h.story);if(!story)continue;
  const chain=chainOf(h,map),ctx={fn:0,lists:{},R:h.R,page:h.page,src:main};
  let cache=main?D.flow.get(h.story):null;if(!cache){cache={psr:new WeakMap()};if(main)D.flow.set(h.story,cache)}
  if(!await flowStory(cache,chain.flatMap(f=>f.units),storyNodes(story,ctx,cache.psr),ctl))left.add(h.story)
 }
 return left
}

/* ---------- carregar e desenhar ---------- */
let loading=false;
/* Lê de D.parts (os XML do pacote) tudo o que o desenho precisa. Pode ser repetido depois de cada edição. */
function collect(d){
 const map=d.parts.get('designmap.xml'),refs=k=>kids(map.documentElement,k).map(a=>d.parts.get(attr(a,'src'))).filter(Boolean),one=(doc,k)=>all(doc,k).find(a=>attr(a,'Self'));
 Object.assign(d,{map,styles:new Map(),colors:new Map(),hiddenLayers:new Set(),hiddenConds:new Set(),stories:new Map(),spreads:[],masters:new Map(),vars:new Map(),grid:null});
 for(const l of all(map,'Layer'))if(attr(l,'Visible')==='false')d.hiddenLayers.add(attr(l,'Self'));
 for(const c of all(map,'Condition'))if(attr(c,'Visible')==='false')d.hiddenConds.add(attr(c,'Self'));
 for(const g of refs('Graphic'))for(const k of ['Color','Tint','Gradient','Swatch','MixedInk'])for(const a of all(g,k))d.colors.set(attr(a,'Self'),a);
 for(const doc of refs('Styles'))for(const k of ['ParagraphStyle','CharacterStyle','CellStyle','TableStyle','ObjectStyle'])for(const a of all(doc,k))d.styles.set(attr(a,'Self'),props(a));
 for(const x of refs('MasterSpread')){const m=one(x,'MasterSpread');if(m)d.masters.set(attr(m,'Self'),m)}
 for(const x of refs('Spread')){const s=one(x,'Spread');if(s)d.spreads.push(s)}
 for(const x of refs('Story')){const s=one(x,'Story');if(s)d.stories.set(attr(s,'Self'),s)}
 for(const v of all(map,'TextVariable')){const m=kids(v,'MatchParagraphStylePreference')[0]||kids(v,'MatchCharacterStylePreference')[0];
  d.vars.set(attr(v,'Self'),{id:attr(v,'Self'),type:attr(v,'VariableType'),style:attr(m,'AppliedParagraphStyle')||attr(m,'AppliedCharacterStyle'),strategy:attr(m,'SearchStrategy'),before:attr(m,'TextBefore')||'',after:attr(m,'TextAfter')||'',changeCase:attr(m,'ChangeCase'),delEnd:attr(m,'DeleteEndPunctuation')==='true'})}
 for(const x of refs('Preferences')){const g=all(x,'GridPreference')[0];if(g)d.grid={start:num(attr(g,'BaselineStart'),36),div:num(attr(g,'BaselineDivision'),12),rel:/Margin/.test(attr(g,'BaselineGridRelativeOption')||'')?'margin':'page'}}
}
async function load(file){
 if(!file||loading)return;loading=true;msg.textContent='A abrir o documento…';const before=D;
 try{
  const read=await archive(file),map=await read('designmap.xml'),parts=new Map([['designmap.xml',map]]);
  for(const k of ['Graphic','Styles','Fonts','Preferences','MasterSpread','Spread','Story'])for(const a of all(map,k)){const n=attr(a,'src');if(!n||parts.has(n)||(k==='Fonts'&&!read.entries.has(n)))continue;parts.set(n,await read(n))}
  D={name:file.name,parts,zip:read,view:'pages'};collect(D);
  if(!D.spreads.length)fail('Este IDML não tem páginas.');
  hook('loaded');await render();hook('ready')
 }catch(err){console.error(err);msg.textContent='Não foi possível abrir o documento. '+err.message+' Use uma versão recente do Chrome, Edge ou Firefox.';
  if(before?.figs)D=before;else{$('intro').hidden=false;$('viewer').hidden=true;document.body.classList.remove('open')}}
 finally{loading=false}
}
const viewList=()=>D.view==='masters'?[...D.masters.values()]:D.spreads;
/* Desenha um spread e guarda-o em D.figs; devolve as tarefas das páginas-mestre. */
function mount(sp,i,before){
 const id=attr(sp,'Self'),jobs=[],r=renderSpread(sp,jobs,i);if(!r)return null;
 const old=D.figs.get(id);D.figs.set(id,{...r,sp});
 if(old)old.wrap.replaceWith(r.wrap);else pagesBox.insertBefore(r.wrap,before||null);
 r.wrap.dataset.sp=id;return jobs
}
function pageList(){
 const opts=[];let pw=0,ph=0;D.maxW=0;D.print=[];D.pageOrder=[];D.np=0;
 viewList().forEach((sp,i)=>{const r=D.figs.get(attr(sp,'Self'));if(!r)return;r.wrap.dataset.i=i;D.np+=r.pages.length;D.maxW=Math.max(D.maxW,r.U.w);
  for(const p of r.pages){opts.push(new Option((D.view==='masters'?'Mestre ':'Página ')+p.name,i));D.pageOrder.push(p.name);D.print.push({wrap:r.wrap,x:p.r.x-r.U.x,y:p.r.y-r.U.y,w:p.r.w,h:p.r.h});pw=Math.max(pw,p.r.w);ph=Math.max(ph,p.r.h)}});
 const s=$('pageSel'),k=s.selectedIndex;s.replaceChildren(...opts);if(k>=0&&k<opts.length)s.selectedIndex=k;
 ($('pagesize')||document.head.appendChild(Object.assign(el('style'),{id:'pagesize'}))).textContent=`@page{size:${pt(pw)} ${pt(ph)};margin:0}`
}
function report(){
 const miss=[...D.fonts].filter(fontMissing),over=[...D.flow].filter(([id,c])=>c.over&&D.stories.has(id)).map(([,c])=>c.over),big=[...D.flow.values()].reduce((a,c)=>a+(c.rec||[]).filter(r=>r.big).length,0);
 meta.replaceChildren();
 const add=(t,warn)=>{const s=el('span',warn?'bad':'');s.textContent=t;meta.append(s)};
 add(D.name+' · '+D.np+' página(s)');
 add(over.length?over.length+' caixa(s) com texto em excesso (+ a vermelho)':'Sem texto em excesso',over.length>0);
 if(over.length)meta.lastChild.title=over.map(o=>'Página '+o.page+': '+o.chars+(o.more?'+':'')+' caracteres — «'+o.text+'…»').join('\n');
 if(big)add(big+' elemento(s) maiores do que a caixa',true);
 add(miss.length?'Fontes em falta: '+miss.map(n=>n+' → '+substitute(n)).join(', '):'Todas as fontes disponíveis',miss.length>0);
 if(D.missing.size)add('Imagens em falta: '+[...D.missing].join(', '),true);
 if(D.pdfJobs.length){D.pdfStatus=el('span');D.pdfStatus.textContent='A desenhar '+D.pdfJobs.length+' PDF ligado(s)…';meta.append(D.pdfStatus)}
}
async function render(){
 Object.assign(D,{pdfJobs:[],frames:new Map(),figs:new Map(),flow:new Map(),fonts:new Set(),missing:new Set(),pageParas:null,rhCache:null,rendering:true});gradId=0;
 $('intro').hidden=true;$('viewer').hidden=false;document.body.classList.add('open');msg.textContent='';
 const top=mainBox.scrollTop;pagesBox.replaceChildren();
 try{
  const jobs=viewList().flatMap((sp,i)=>mount(sp,i)||[]);pageList();resize();mainBox.scrollTop=top;
  const ctl=flowCtl(40);
  try{
   await flowMap(D.frames,null,ctl);
   if(D.vars.size)indexPages();for(const j of jobs)await flowMap(j,null,ctl)
  }finally{ctl.flat.restore()}
 }finally{D.rendering=false}
 runHeads();report();search();renderPdfJobs();mainBox.dispatchEvent(new Event('scroll'))
}
function runHeads(){
 const l=pagesBox.querySelectorAll('.rh');if(!l.length)return;indexPages();
 for(const s of l){const t=runningText(s._v,s._p);if(s.textContent!==t)s.textContent=t}
}
/* Actualiza só os spreads e as histórias alteradas. Devolve as histórias por acabar. */
async function refresh(spreads,stories,token){
 const seen=new Set(),jobs=[],st=new Set(stories);D.pdfJobs=[];
 const list=viewList(),ids=new Set(list.map(s=>attr(s,'Self')));
 for(const [id,f] of D.figs)if(!ids.has(id)){f.wrap.remove();D.figs.delete(id);seen.add(id)}
 list.forEach(sp=>{const id=attr(sp,'Self');if(!D.figs.has(id)||spreads.has(id)||D.figs.get(id).sp!==sp)seen.add(id)});
 for(const [id,f] of [...D.frames])if(seen.has(f.spread)){D.frames.delete(id);st.add(f.story)}
 let prev=null;
 list.forEach((sp,i)=>{const id=attr(sp,'Self');if(seen.has(id))jobs.push(...mount(sp,i,prev?prev.nextSibling:pagesBox.firstChild)||[]);
  const w=D.figs.get(id)?.wrap;if(!w)return;if(w.previousSibling!==prev)pagesBox.insertBefore(w,prev?prev.nextSibling:pagesBox.firstChild);prev=w});
 for(const f of D.frames.values())if(seen.has(f.spread))st.add(f.story);
 if(seen.size)pageList();
 const ctl=flowCtl(180,token);let left;
 try{left=await flowMap(D.frames,st,ctl);for(const j of jobs)await flowMap(j,null,ctl)}finally{ctl.flat.restore()}
 if(!left.size){runHeads();report()}
 if(D.pdfJobs.length)renderPdfJobs();
 return left
}
let zoomNow=1;
function resize(){if(!D||$('viewer').hidden)return;zoomNow=parseFloat($('zoom').value)/100||Math.min(1.5,Math.max(.1,(mainBox.clientWidth-60)/(D.maxW*PT)));pagesBox.style.setProperty('--z',zoomNow);hook('zoom')}

/* ---------- pesquisa (sem alterar o DOM) ---------- */
let hits=[],cur=-1;
function search(){
 const q=$('find').value.toLowerCase();hits=[];cur=-1;$('hits').textContent='';
 if(!window.CSS?.highlights){if(q)$('hits').textContent='Pesquisa indisponível neste navegador';return}
 CSS.highlights.delete('find');CSS.highlights.delete('cur');if(!q)return;
 for(const d of pagesBox.querySelectorAll('.para')){
  let s='';const map=[];
  const walk=n=>{for(const c of n.childNodes){if(c.nodeType===3){for(let i=0;i<c.data.length;i++)if(c.data[i]!=='\u00ad'){map.push([c,i]);s+=c.data[i]}}else if(c.nodeType===1&&!c.classList.contains('tab')&&!c.classList.contains('para'))walk(c)}};walk(d);
  const low=s.toLowerCase();
  for(let i=low.indexOf(q);i>=0;i=low.indexOf(q,i+q.length)){const r=document.createRange();r.setStart(...map[i]);const e=map[i+q.length-1];r.setEnd(e[0],e[1]+1);hits.push(r)}
 }
 CSS.highlights.set('find',new Highlight(...hits));$('hits').textContent=hits.length?hits.length+' resultado(s)':'Sem resultados';
 if(hits.length)go(0)
}
function go(i){
 if(!hits.length)return;cur=(i+hits.length)%hits.length;CSS.highlights.set('cur',new Highlight(hits[cur]));
 const r=hits[cur].getBoundingClientRect(),b=mainBox.getBoundingClientRect();mainBox.scrollBy(r.left-b.left-b.width/2,r.top-b.top-b.height/2);
 $('hits').textContent=(cur+1)+' / '+hits.length
}

/* ---------- recursos do utilizador ---------- */
async function addResources(files){
 const added=[];
 for(const f of files){
  if(/\.(otf|ttf)$/i.test(f.name)){
   const buf=await f.arrayBuffer(),info=fontName(buf)||{family:f.name.replace(/\.\w+$/,'').replace(/[-_](Regular|Bold|Italic|Light|Medium|Semibold).*$/i,''),sub:f.name},st=fontFace(info.sub);
   try{const ff=new FontFace(info.family,buf,{weight:String(st.w),style:st.i?'italic':'normal',stretch:st.c?'condensed':'normal'});await ff.load();document.fonts.add(ff);userFonts.push(ff);added.push(info.family+' '+info.sub)}catch{added.push(f.name+' (inválida)')}
  }else if(/\.(png|jpe?g|gif|webp|svg)$/i.test(f.name)){userFiles.set(normName(f.name),{kind:'image',url:URL.createObjectURL(f)});added.push(f.name)}
  else if(/\.pdf$/i.test(f.name)){const k=normName(f.name);userFiles.set(k,{kind:'pdf',file:f,key:k+':'+f.size+':'+f.lastModified});added.push(f.name)}
 }
 if(D&&added.length)await render();
 msg.textContent=added.length?'Adicionado: '+added.join(', '):'Nenhum ficheiro compatível (.otf, .ttf, .pdf, .png, .jpg, .gif, .webp, .svg).';
}

/* ---------- interface ---------- */
$('find').oninput=search;
$('find').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();go(cur+(e.shiftKey?-1:1))}};
$('guide').onchange=e=>pagesBox.classList.toggle('show-guides',e.target.checked);
const toSpread=()=>{const i=$('pageSel').value;pagesBox.querySelector(`figure[data-i="${i}"]`)?.scrollIntoView({block:'start'})};
$('pageSel').onchange=toSpread;
for(const [id,d] of [['prev',-1],['next',1]])$(id).onclick=()=>{const s=$('pageSel');s.selectedIndex=Math.max(0,Math.min(s.options.length-1,s.selectedIndex+d));toSpread()};
let ticking=false;
mainBox.addEventListener('scroll',()=>{if(ticking||$('viewer').hidden)return;ticking=true;requestAnimationFrame(()=>{ticking=false;const f=[...pagesBox.children].find(x=>x.getBoundingClientRect().bottom>mainBox.getBoundingClientRect().top+60);const s=$('pageSel');if(f&&s.value!==f.dataset.i){const k=[...s.options].findIndex(o=>o.value===f.dataset.i);if(k>=0)s.selectedIndex=k}})});
$('zoom').onchange=resize;window.addEventListener('resize',resize);
$('openBtn').onclick=$('choose').onclick=()=>$('file').click();
$('file').onchange=e=>{if(e.target.files[0]&&hook('leave')!==false)load(e.target.files[0]);e.target.value=''};
$('resBtn').onclick=()=>$('res').click();
$('res').onchange=e=>{addResources([...e.target.files]);e.target.value=''};
function buildPrint(){
 const box=$('printBox');box.replaceChildren();
 if(!D?.print||$('viewer').hidden)return[];
 for(const p of D.print){
  const sheet=el('div','sheet');Object.assign(sheet.style,{width:pt(p.w),height:pt(p.h)});
  const c=p.wrap.querySelector('.spread').cloneNode(true);Object.assign(c.style,{position:'absolute',left:'0',top:'0',width:pt(p.w),height:pt(p.h)});
  const lay=c.firstElementChild,m=/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(lay.style.transform||''),U={x:m?-m[1]/PT:0,y:m?-m[2]/PT:0};
  Object.assign(lay.style,{transform:'none',left:pt(-(U.x+p.x)),top:pt(-(U.y+p.y))});
  for(const t of c.querySelectorAll('.it')){const q=/^translate\(([-\d.]+)px,\s*([-\d.]+)px\)$/.exec(t.style.transform||'');if(q){Object.assign(t.style,{transform:'none',left:(+q[1])+'px',top:(+q[2])+'px'})}}
  sheet.append(c);box.append(sheet)
 }
 return[...box.querySelectorAll('img')]
}
let printReady=false;
$('printBtn').onclick=async()=>{
 const imgs=buildPrint();msg.textContent='A preparar a impressão…';
 await Promise.all(imgs.map(i=>i.decode().catch(()=>{})));
 msg.textContent='';printReady=true;window.print()
};
window.addEventListener('beforeprint',()=>{if(!printReady)buildPrint()});
window.addEventListener('afterprint',()=>{printReady=false;$('printBox').replaceChildren()});
window.ondragover=e=>{e.preventDefault();if(![...e.dataTransfer.types].includes('Files'))return;document.body.classList.add('drag')};
window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')};
window.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');const fs=[...e.dataTransfer.files],idml=fs.find(f=>/\.idml$/i.test(f.name)),rest=fs.filter(f=>f!==idml);
 (async()=>{if(rest.length)await addResources(rest);if(idml&&hook('leave')!==false)await load(idml)})()};
