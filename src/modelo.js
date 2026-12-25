'use strict';
/* Prova — modelo de edição: altera o XML do IDML, com anular/refazer e gravação do pacote. Sem interface. */

/* ---------- transacções, anular e refazer ---------- */
const Hist={undo:[],redo:[],dirty:new Set(),changed:false};
const partOf=new WeakMap();
const mo=new MutationObserver(()=>{});
function watchPart(name,doc){D.parts.set(name,doc);partOf.set(doc,name);mo.observe(doc,{subtree:true,childList:true,attributes:true,attributeOldValue:true,characterData:true,characterDataOldValue:true})}
function resetHistory(){mo.disconnect();mo.takeRecords();Hist.undo=[];Hist.redo=[];Hist.dirty=new Set();Hist.changed=false;usedIds=null;for(const [n,d] of D.parts)watchPart(n,d)}
let snapshot=()=>null,restoreSnap=()=>{},onEdit=()=>{},depth=0;
/* Executa fn e regista tudo o que mudou no XML. Edições seguidas com a mesma key juntam-se num só passo. */
function tx(fn,key){
 if(depth)return fn();
 const before=snapshot();depth++;let r;
 try{r=fn()}catch(e){const recs=mo.takeRecords();revert(recs);mo.takeRecords();throw e}finally{depth--}
 const recs=mo.takeRecords();if(!recs.length)return r;
 const last=Hist.undo.at(-1),now=Date.now();
 if(key&&last?.key===key&&(key[0]==='#'||now-last.time<1200)&&!Hist.redo.length){last.recs.push(...recs);last.time=now;last.after=null}
 else{Hist.undo.push({recs,before,key,time:now});if(Hist.undo.length>300)Hist.undo.shift()}
 Hist.redo=[];touched(recs);return r
}
function revert(recs){
 for(const m of [...recs].reverse()){
  if(m.type==='attributes'){m.oldValue==null?m.target.removeAttribute(m.attributeName):m.target.setAttribute(m.attributeName,m.oldValue)}
  else if(m.type==='characterData')m.target.data=m.oldValue;
  else{for(const n of m.addedNodes)n.remove();const ref=m.nextSibling&&m.nextSibling.parentNode===m.target?m.nextSibling:null;for(const n of m.removedNodes)m.target.insertBefore(n,ref)}
 }
}
function travel(from,to){
 const s=from.pop();if(!s)return false;const now=snapshot();
 revert(s.recs);const recs=mo.takeRecords();to.push({recs,before:now,time:0});restoreSnap(s.before);touched(recs);return true
}
const undo=()=>travel(Hist.undo,Hist.redo),redo=()=>travel(Hist.redo,Hist.undo);
/* Traduz as mutações em spreads/histórias a redesenhar. */
function touched(recs){
 const d={spreads:new Set(),stories:new Set(),full:false,collect:false};
 for(const m of recs){
  const doc=m.target.ownerDocument,name=partOf.get(doc);if(!name)continue;Hist.dirty.add(name);
  const root=doc.documentElement,kind=root.localName,e=m.target.nodeType===1?m.target:m.target.parentElement;
  for(let p=e;p;p=p.parentElement)if(p.localName==='ParagraphStyleRange')psrVer.set(p,(psrVer.get(p)||0)+1);
  if(kind==='Story'){const s=root.firstElementChild&&all(root,'Story').find(a=>attr(a,'Self'));if(s)d.stories.add(attr(s,'Self'))}
  else if(kind==='Spread')d.spreads.add(attr(kids(root,'Spread')[0],'Self'));
  else if(kind==='MasterSpread'){d.spreads.add(attr(kids(root,'MasterSpread')[0],'Self'));if(D.view!=='masters')d.full=true}
  else if(kind==='Document'){d.collect=true;if(m.type==='attributes'&&m.target.localName==='Layer')d.full=true}
  else{d.collect=true;if(m.type!=='childList'||m.removedNodes.length||!m.addedNodes.length)d.full=true}
 }
 if(d.collect){collect(D)}
 Hist.changed=true;onEdit(d)
}

/* ---------- nós XML ---------- */
let usedIds=null,idSeq=0x1000;
function newId(){
 if(!usedIds){usedIds=new Set();for(const doc of D.parts.values())for(const e of all(doc,'*')){const s=attr(e,'Self');if(s)usedIds.add(s)}}
 let id;do id='u'+(idSeq++).toString(16);while(usedIds.has(id));usedIds.add(id);return id
}
function X(doc,name,a={},...ch){const e=doc.createElementNS(null,name);for(const k in a)if(a[k]!=null)e.setAttribute(k,a[k]);e.append(...ch.filter(c=>c!=null));return e}
/* Propriedades que o IDML guarda como elementos dentro de <Properties>. */
const PROP_EL={AppliedFont:()=>'string',Leading:v=>v==='Auto'?'enumeration':'unit',BasedOn:v=>/^\$ID/.test(v)?'string':'object',RuleAboveColor:()=>'object',RuleBelowColor:()=>'object',PageNumberStyle:()=>'enumeration'};
function propsEl(e,make){let p=kids(e,'Properties')[0];if(!p&&make){p=X(e.ownerDocument,'Properties');e.prepend(p)}return p}
function setProp(e,k,v){
 const p=propsEl(e),old=p&&kids(p,k)[0];
 if(PROP_EL[k]){
  if(e.hasAttribute(k))e.removeAttribute(k);
  if(v==null){old?.remove();return}
  const n=X(e.ownerDocument,k,{type:PROP_EL[k](String(v))},String(v));old?old.replaceWith(n):propsEl(e,true).append(n);return
 }
 old?.remove();v==null?(e.hasAttribute(k)&&e.removeAttribute(k)):attr(e,k)!==String(v)&&e.setAttribute(k,v)
}
const setProps=(e,o)=>{for(const k in o)setProp(e,k,o[k])};
const n3=v=>String(+(+v).toFixed(4));
const matS=M=>M.map(n3).join(' ');
const inv=M=>{const d=M[0]*M[3]-M[1]*M[2]||1e-9;return[M[3]/d,-M[1]/d,-M[2]/d,M[0]/d,(M[2]*M[5]-M[3]*M[4])/d,(M[1]*M[4]-M[0]*M[5])/d]};

/* ---------- texto: vista linear de uma raiz (Story, Cell ou Footnote) ---------- */
const rootOf=n=>(n.nodeType===1?n:n.parentElement)?.closest('Cell,Footnote,Story');
const ACE=new Set([4,8,18]);
function flat(root){
 const items=[],by=new Map();let pos=0;
 const add=(k,n,len,csr,psr)=>{const it={k,n,start:pos,end:pos+len,csr,psr};items.push(it);by.set(n,it);pos+=len};
 const walk=(e,csr,psr)=>{for(const x of e.children)switch(x.localName){
  case 'ParagraphStyleRange':walk(x,null,x);break;
  case 'CharacterStyleRange':if(!hiddenCond(x))walk(x,x,psr);break;
  case 'Content':for(const n of x.childNodes){if(n.nodeType===3||n.nodeType===4){if(n.length)add('t',n,n.length,csr,psr)}else if(n.nodeType===7&&n.target==='ACE'&&ACE.has(parseInt(n.data)))add('o',n,1,csr,psr)}break;
  case 'Br':add('b',x,1,csr,psr);break;
  case 'Table':add('T',x,1,csr,psr);break;
  case 'Footnote':case 'TextVariableInstance':add('o',x,1,csr,psr);break;
  case 'Change':if(attr(x,'ChangeType')!=='DeletedText')walk(x,csr,psr);break;
  case 'HyperlinkTextSource':case 'HyperlinkTextDestination':case 'XMLElement':walk(x,csr,psr);break;
  default:if(INLINE.has(x.localName))add('o',x,1,csr,psr)}};
 walk(root,null,null);return{items,by,len:pos,root}
}
const itemAt=(F,p)=>F.items.find(i=>i.start<=p&&p<i.end);
const itemBefore=(F,p)=>p>0?itemAt(F,p-1):null;
/* Item cujo formato manda na posição p: o da esquerda, excepto no início de parágrafo. */
const itemFor=(F,p)=>{const l=itemBefore(F,p),r=itemAt(F,p);return l&&l.k!=='b'&&l.k!=='T'?l:r||l};
const plain=(F,a=0,b=F.len)=>{let s='';for(const i of F.items){if(i.end<=a||i.start>=b)continue;s+=i.k==='t'?i.n.data.slice(Math.max(0,a-i.start),b-i.start):i.k==='b'?'\n':'\ufffc'}return s};
const lastPSR=root=>{let l=null;const w=e=>{for(const x of e.children)if(x.localName==='ParagraphStyleRange')l=x;else if(x.localName==='XMLElement')w(x)};w(root);return l};
const isBreakCSR=c=>{const b=attr(c,'ParagraphBreakType');return b&&b!=='Anywhere'};
function newCSR(doc,like){const c=like?like.cloneNode(false):X(doc,'CharacterStyleRange',{AppliedCharacterStyle:'CharacterStyle/$ID/[No character style]'});if(like){const p=propsEl(like);if(p)c.append(p.cloneNode(true));c.removeAttribute('ParagraphBreakType')}return c}
/* Fronteira de inserção em p: {parent, ref}. Divide o <Content> se for preciso. */
function point(root,p,right){
 const F=flat(root),doc=root.ownerDocument,l=right?null:itemBefore(F,p),r=itemAt(F,p);
 const it=l&&l.k!=='b'&&l.k!=='T'?l:r||l;
 if(!it){
  let ps=lastPSR(root);if(!ps){ps=X(doc,'ParagraphStyleRange',{AppliedParagraphStyle:'ParagraphStyle/$ID/NormalParagraphStyle'});root.append(ps)}
  let c=kids(ps,'CharacterStyleRange').at(-1);if(!c){c=newCSR(doc);ps.append(c)}
  return{parent:c,ref:null}
 }
 if(it===l&&(l.k==='b'||l.k==='T')&&!r){ // fim da história, depois do último parágrafo
  const ps=lastPSR(root),c=kids(ps,'CharacterStyleRange').at(-1);
  if(c&&ps!==l.psr)return{parent:c,ref:null};
  if(isBreakCSR(l.csr)){const n=newCSR(doc,l.csr);l.csr.after(n);return{parent:n,ref:null}}
  return{parent:l.n.parentNode,ref:l.n.nextSibling}
 }
 if(it.k==='b'&&isBreakCSR(it.csr)){const n=newCSR(doc,it.csr);it.csr.before(n);return{parent:n,ref:null}}
 if(it.n.parentNode.localName!=='Content')return it===l?{parent:it.n.parentNode,ref:it.n.nextSibling}:{parent:it.n.parentNode,ref:it.n};
 const C=it.n.parentNode,off=p-it.start;let cut; // cut: primeiro nó à direita dentro de C
 if(it.k==='t'&&off>0&&off<it.n.length)cut=it.n.splitText(off);else cut=off>0?it.n.nextSibling:it.n;
 if(!cut)return{parent:C.parentNode,ref:C.nextSibling};
 if(!cut.previousSibling)return{parent:C.parentNode,ref:C};
 const C2=C.cloneNode(false);while(cut){const n=cut.nextSibling;C2.append(cut);cut=n}
 C.after(C2);return{parent:C.parentNode,ref:C2}
}
const cleanText=s=>s.replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffc\ufffe\uffff]/g,'');
function textNodes(doc,s){const out=[];s.split('\n').forEach((t,i)=>{if(i)out.push(X(doc,'Br'));if(t)out.push(X(doc,'Content',{},t))});return out}
function insertNodes(root,p,nodes){
 const{parent,ref}=point(root,p);for(const n of nodes)parent.insertBefore(n,ref);
 for(const c of kids(parent,'Content'))if(!c.childNodes.length)c.remove()
}
function insertText(root,p,s){
 s=cleanText(s);if(!s)return p;
 if(!s.includes('\n')){
  const F=flat(root),l=itemBefore(F,p),r=itemAt(F,p);
  if(l?.k==='t'){l.n.insertData(p-l.start,s);return p+s.length}
  if(r?.k==='t'&&(!l||l.k==='b'||l.k==='T')){r.n.insertData(0,s);return p+s.length}
 }
 insertNodes(root,p,textNodes(root.ownerDocument,s));return p+s.length
}
/* Garante uma fronteira entre CharacterStyleRange em p; devolve {psr, ref}. */
function splitCSR(root,p,right){
 let{parent,ref}=point(root,p,right);
 while(parent.localName!=='CharacterStyleRange'){if(!parent.parentElement||parent.localName==='ParagraphStyleRange')return{psr:parent,ref};ref=parent.nextSibling;parent=parent.parentElement}
 const psr=parent.parentElement,before=n=>{for(let x=n.previousElementSibling;x;x=x.previousElementSibling)if(x.localName!=='Properties'&&(x.localName!=='Content'||x.childNodes.length))return true;return false};
 if(!ref)return{psr,ref:parent.nextSibling};
 if(!before(ref))return{psr,ref:parent};
 const c=parent.cloneNode(false),pp=propsEl(parent);if(pp)c.append(pp.cloneNode(true));
 while(ref){const n=ref.nextSibling;c.append(ref);ref=n}
 parent.after(c);return{psr,ref:c}
}
function splitPSR(root,p){
 const{psr,ref}=splitCSR(root,p);if(psr.localName!=='ParagraphStyleRange'||!ref)return;
 let prev=ref.previousElementSibling;while(prev&&prev.localName==='Properties')prev=prev.previousElementSibling;if(!prev)return;
 const q=psr.cloneNode(false),pp=propsEl(psr);if(pp)q.append(pp.cloneNode(true));
 let x=ref;while(x){const n=x.nextSibling;q.append(x);x=n}psr.after(q)
}
const flatPSR=psr=>flat({children:[psr]});
function deleteRange(root,a,b){
 const F=flat(root),del=F.items.filter(i=>i.end>a&&i.start<b);if(!del.length)return;
 const P=del[0].psr,endsBr=del.some(i=>i.k==='b'&&i.psr===P&&flatPSR(P).items.at(-1).n===i.n),csrs=new Set(),psrs=new Set();
 for(const i of del.reverse()){
  csrs.add(i.csr);psrs.add(i.psr);
  if(i.k==='t'){const s=Math.max(a,i.start)-i.start,e=Math.min(b,i.end)-i.start;if(e-s<i.n.length){i.n.deleteData(s,e-s);continue}}
  const c=i.n.parentNode;i.n.remove();if(c.localName==='Content'&&!c.childNodes.length)c.remove()
 }
 const bare=e=>[...e.children].every(x=>x.localName==='Properties');
 // junta o parágrafo seguinte quando a marca de fim foi apagada
 if(P&&endsBr){
  let Q=P.nextElementSibling;while(Q&&psrs.has(Q)&&!flatPSR(Q).len){const n=Q.nextElementSibling;Q.remove();Q=n}
  if(Q?.localName==='ParagraphStyleRange'&&flatPSR(P).len){
   while(Q?.localName==='ParagraphStyleRange'){
    const G=flatPSR(Q),br=G.items.find(i=>i.k==='b');
    if(br&&G.items.at(-1)!==br){const root2=X(P.ownerDocument,'Story');Q.before(root2);root2.append(Q);splitPSR(root2,br.end);root2.replaceWith(...root2.children)}
    for(const x of [...Q.children])if(x.localName!=='Properties')P.append(x);
    const n=Q.nextElementSibling;Q.remove();Q=n;if(br)break
   }
  }
 }
 for(const c of csrs)if(c?.parentNode&&bare(c)&&[...c.parentNode.children].filter(x=>x.localName==='CharacterStyleRange').length>1)c.remove();
 for(const p of psrs)if(p?.parentNode&&p!==lastPSR(root)&&!flatPSR(p).len)p.remove();
 const l=lastPSR(root);
 if(l&&psrs.has(l)&&!flatPSR(l).len){const prev=l.previousElementSibling;
  if(prev?.localName==='ParagraphStyleRange'&&a>0&&itemBefore(flat(root),a)?.k!=='b')l.remove();
  else if(!all(l,'Content').length){let c=kids(l,'CharacterStyleRange').at(-1);if(!c){c=newCSR(l.ownerDocument);l.append(c)}c.append(X(l.ownerDocument,'Content'))}}
}
const sameRange=(a,b)=>{const s=e=>[...e.attributes].map(x=>x.name+'='+x.value).sort().join('|')+(propsEl(e)?[...propsEl(e).children].map(x=>x.localName+x.textContent).sort().join('|'):'');return s(a)===s(b)};
function mergeRanges(psr){
 let c=kids(psr,'CharacterStyleRange')[0];
 while(c){const n=c.nextElementSibling;
  if(n?.localName==='CharacterStyleRange'&&!isBreakCSR(c)&&!isBreakCSR(n)&&sameRange(c,n)){
   const l=c.lastElementChild;for(const x of [...n.children])if(x.localName!=='Properties')c.append(x);n.remove();
   const f=l?.nextElementSibling;if(l?.localName==='Content'&&f?.localName==='Content'&&l.lastChild?.nodeType===3&&f.childNodes.length===1&&f.firstChild.nodeType===3){l.lastChild.appendData(f.firstChild.data);f.remove()}
   continue}
  c=n}
}
/* Aplica propriedades de carácter a [a,b). fn(csr) pode devolver as propriedades. */
function applyChar(root,a,b,set){
 if(a>=b)return;splitCSR(root,b);splitCSR(root,a);
 const F=flat(root),cs=new Set(),ps=new Set();
 for(const i of F.items)if(i.end>a&&i.start<b&&i.csr){cs.add(i.csr);ps.add(i.psr)}
 for(const c of cs)setProps(c,typeof set==='function'?set(c):set);
 for(const p of ps)mergeRanges(p)
}
function paraRange(F,a,b){
 let s=0,e=F.len;for(const i of F.items)if(i.k==='b'&&i.end<=a)s=i.end;
 const ref=b>a?b-1:b;for(const i of F.items)if(i.k==='b'&&i.start>=ref){e=i.end;break}
 return[s,Math.max(s,e)]
}
function applyPara(root,a,b,set){
 let F=flat(root);const[s,e]=paraRange(F,a,b);let ps;
 if(s===e){
  let l=lastPSR(root);
  if(!l||flatPSR(l).len){const q=l?l.cloneNode(false):X(root.ownerDocument,'ParagraphStyleRange',{AppliedParagraphStyle:'ParagraphStyle/$ID/NormalParagraphStyle'});if(l&&propsEl(l))q.append(propsEl(l).cloneNode(true));
   const c=newCSR(root.ownerDocument,l&&kids(l,'CharacterStyleRange').at(-1));c.append(X(root.ownerDocument,'Content'));q.append(c);l?l.after(q):root.append(q);l=q}
  ps=[l]
 }else{splitPSR(root,e);splitPSR(root,s);F=flat(root);ps=[...new Set(F.items.filter(i=>i.end>s&&i.start<e).map(i=>i.psr))]}
 for(const p of ps)if(p)setProps(p,typeof set==='function'?set(p):set)
}
/* Formato efectivo numa posição. */
function formatAt(root,p,right){
 const F=flat(root),it=(right&&itemAt(F,p))||itemFor(F,p),last=lastPSR(root),l=itemBefore(F,p),psr=(l?.k==='b'&&!itemAt(F,p))?last:it?it.psr:last,csr=it&&it.psr===psr?it.csr:kids(psr,'CharacterStyleRange').at(-1);
 const para=psr?{...inherit(attr(psr,'AppliedParagraphStyle')),...props(psr)}:{},cs=csr?{...inherit(attr(csr,'AppliedCharacterStyle')),...props(csr)}:{};
 return{psr,csr,para,char:{...para,...cs}}
}

/* ---------- histórias e quadros ---------- */
const NO_CS='CharacterStyle/$ID/[No character style]';
const baseStyle=()=>{const m=D.styles;for(const k of ['ParagraphStyle/$ID/NormalParagraphStyle','ParagraphStyle/$ID/[No paragraph style]'])if(m.has(k))return k;return[...m.keys()].find(k=>k.startsWith('ParagraphStyle/'))||'ParagraphStyle/$ID/NormalParagraphStyle'};
function newPart(kind,file,root){
 const map=D.map.documentElement,NS='http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging',doc=document.implementation.createDocument(NS,'idPkg:'+kind,null);
 doc.documentElement.setAttribute('DOMVersion',attr(map,'DOMVersion')||'16.0');doc.documentElement.append(root);
 const name=file;watchPart(name,doc);Hist.dirty.add(name);
 const ref=D.map.createElementNS(NS,'idPkg:'+kind);ref.setAttribute('src',name);return{doc,ref,name}
}
function addRef(ref,kind,after){const map=D.map.documentElement,l=kids(map,kind);if(after)after.after(ref);else if(l.length)l.at(-1).after(ref);else{const s=['Story','Spread','MasterSpread'].map(k=>kids(map,k)).find(x=>x.length);s?(kind==='Story'?s.at(-1).after(ref):s[0].before(ref)):map.append(ref)}}
const refOf=(kind,el)=>{const n=partOf.get(el.ownerDocument);return kids(D.map.documentElement,kind).find(r=>attr(r,'src')===n)};
function storyList(){const m=D.map.documentElement;if(m.hasAttribute('StoryList')){const have=kids(m,'Story').map(r=>D.parts.get(attr(r,'src'))).filter(Boolean).map(d=>attr(all(d,'Story').find(a=>attr(a,'Self')),'Self')),old=(attr(m,'StoryList')||'').split(/\s+/).filter(x=>x&&(have.includes(x)||!removedStories.has(x)));m.setAttribute('StoryList',[...new Set([...old,...have])].join(' '))}}
const removedStories=new Set();
function newStory(content){
 const id=newId(),doc=document.implementation.createDocument(null,'x',null);
 const st=X(doc,'Story',{Self:id,AppliedTOCStyle:'n',TrackChanges:'false',StoryTitle:'$ID/'},X(doc,'StoryPreference',{OpticalMarginAlignment:'false',OpticalMarginSize:'12',FrameType:'TextFrameType',StoryOrientation:'Horizontal',StoryDirection:'LeftToRightDirection'}),
  X(doc,'InCopyExportOption',{IncludeGraphicProxies:'true',IncludeAllResources:'false'}),
  ...(content||[X(doc,'ParagraphStyleRange',{AppliedParagraphStyle:baseStyle()},X(doc,'CharacterStyleRange',{AppliedCharacterStyle:NO_CS},X(doc,'Content')))]));
 const{ref}=newPart('Story','Stories/Story_'+id+'.xml',st);addRef(ref,'Story');D.stories.set(id,st);storyList();return id
}
function dropStory(id){const s=D.stories.get(id);if(!s)return;removedStories.add(id);refOf('Story',s)?.remove();storyList()}
const activeLayer=()=>{const l=all(D.map,'Layer').filter(x=>attr(x,'Visible')!=='false'&&attr(x,'Locked')!=='true'),a=attr(D.map.documentElement,'ActiveLayer');return attr(l.find(x=>attr(x,'Self')===a)||l[0]||all(D.map,'Layer')[0],'Self')};
function rectPath(doc,x,y,w,h){
 const P=(a,b)=>`${n3(a)} ${n3(b)}`,q=[P(x,y),P(x,y+h),P(x+w,y+h),P(x+w,y)];
 return X(doc,'PathGeometry',{},X(doc,'GeometryPathType',{PathOpen:'false'},X(doc,'PathPointArray',{},...q.map(a=>X(doc,'PathPointType',{Anchor:a,LeftDirection:a,RightDirection:a})))))
}
function ovalPath(doc,x,y,w,h){
 const k=.5522847,cx=x+w/2,cy=y+h/2,rx=w/2,ry=h/2,P=(a,b)=>`${n3(a)} ${n3(b)}`,Q=(a,l,r)=>X(doc,'PathPointType',{Anchor:P(...a),LeftDirection:P(...l),RightDirection:P(...r)});
 return X(doc,'PathGeometry',{},X(doc,'GeometryPathType',{PathOpen:'false'},X(doc,'PathPointArray',{},
  Q([cx,y],[cx+k*rx,y],[cx-k*rx,y]),Q([x,cy],[x,cy-k*ry],[x,cy+k*ry]),Q([cx,y+h],[cx-k*rx,y+h],[cx+k*rx,y+h]),Q([x+w,cy],[x+w,cy+k*ry],[x+w,cy-k*ry]))))
}
function linePath(doc,a,b){const P=p=>p.map(n3).join(' ');return X(doc,'PathGeometry',{},X(doc,'GeometryPathType',{PathOpen:'true'},X(doc,'PathPointArray',{},...[a,b].map(p=>X(doc,'PathPointType',{Anchor:P(p),LeftDirection:P(p),RightDirection:P(p)})))))}
const wrapPref=doc=>X(doc,'TextWrapPreference',{Inverse:'false',ApplyToMasterPageOnly:'false',TextWrapSide:'BothSides',TextWrapMode:'None'},X(doc,'Properties',{},X(doc,'TextWrapOffset',{Top:0,Left:0,Bottom:0,Right:0})));
/* kind: TextFrame | Rectangle | Oval | GraphicLine; r em coordenadas do spread. */
function addItem(sp,kind,r,o={}){
 const doc=sp.ownerDocument,os='ObjectStyle/$ID/'+(kind==='TextFrame'?'[Normal Text Frame]':'[Normal Graphics Frame]'),geo=kind==='Oval'?ovalPath(doc,0,0,r.w,r.h):kind==='GraphicLine'?linePath(doc,[0,0],[r.x2-r.x,r.y2-r.y]):rectPath(doc,0,0,r.w,r.h);
 const e=X(doc,kind,{Self:newId(),...(kind==='TextFrame'?{ParentStory:o.story||newStory(),PreviousTextFrame:'n',NextTextFrame:'n',ContentType:'TextType'}:{ContentType:o.graphic?'GraphicType':'Unassigned'}),
  AppliedObjectStyle:D.styles.has(os)?os:'ObjectStyle/$ID/[None]',Visible:'true',Name:'$ID/',Locked:'false',ItemLayer:activeLayer(),
  FillColor:o.fill||'Swatch/None',StrokeColor:o.stroke||'Swatch/None',StrokeWeight:o.weight??(o.stroke?1:0),ItemTransform:matS([1,0,0,1,r.x,r.y])},
  X(doc,'Properties',{},geo),kind==='TextFrame'?X(doc,'TextFramePreference',{TextColumnCount:o.cols||1,TextColumnGutter:o.gutter||12,VerticalJustification:'TopAlign'},X(doc,'Properties',{},X(doc,'InsetSpacing',{type:'list'},...[0,0,0,0].map(()=>X(doc,'ListItem',{type:'unit'},'0'))))):null,wrapPref(doc));
 sp.append(e);return e
}
function allItems(kind){const out=[];for(const l of [D.spreads,[...D.masters.values()]])for(const s of l)for(const e of all(s,kind||'TextFrame'))out.push(e);return out}
const tfById=id=>id&&id!=='n'?allItems().find(e=>attr(e,'Self')===id):null;
const nextOf=e=>tfById(attr(e,'NextTextFrame')),prevOf=e=>tfById(attr(e,'PreviousTextFrame'));
function chainEls(e){const m=new Map(allItems().map(x=>[attr(x,'Self'),x]));let h=e,seen=new Set();while(m.has(attr(h,'PreviousTextFrame'))&&!seen.has(h)){seen.add(h);h=m.get(attr(h,'PreviousTextFrame'))}const c=[];seen=new Set();while(h&&!seen.has(h)){seen.add(h);c.push(h);h=m.get(attr(h,'NextTextFrame'))}return c}
const storyEmpty=id=>{const s=D.stories.get(id);return!s||!flat(s).len};
/* Liga b a seguir a a. Se b tiver texto, junta-o ao fim da história de a. */
function linkFrames(a,b){
 if(a===b)throw Error('Escolha outra caixa de texto.');
 const A=chainEls(a),B=chainEls(b);if(A.includes(b))throw Error('Essas caixas já pertencem à mesma história.');
 if(B[0]!==b)throw Error('Só é possível ligar à primeira caixa de uma cadeia.');
 const sa=attr(a,'ParentStory'),sb=attr(b,'ParentStory'),after=A[A.indexOf(a)+1],S=D.stories.get(sa),T=D.stories.get(sb);
 if(T&&sb!==sa){
  if(flat(T).len){const F=flat(S);if(F.len&&F.items.at(-1).k!=='b')insertNodes(S,F.len,[X(S.ownerDocument,'Br')]);
   const l=lastPSR(S);if(l&&!flatPSR(l).len)l.remove();for(const x of [...T.children])if(['ParagraphStyleRange','XMLElement'].includes(x.localName))S.append(x)}
  dropStory(sb)
 }
 for(const f of B)f.setAttribute('ParentStory',sa);
 a.setAttribute('NextTextFrame',attr(b,'Self'));b.setAttribute('PreviousTextFrame',attr(a,'Self'));
 if(after){const z=B.at(-1);z.setAttribute('NextTextFrame',attr(after,'Self'));after.setAttribute('PreviousTextFrame',attr(z,'Self'))}
}
/* Corta a ligação depois de a: o texto fica na primeira parte. */
function unlinkAfter(a){
 const c=chainEls(a),rest=c.slice(c.indexOf(a)+1);if(!rest.length)return;
 a.setAttribute('NextTextFrame','n');rest[0].setAttribute('PreviousTextFrame','n');const id=newStory();for(const f of rest)f.setAttribute('ParentStory',id)
}
function removeItem(e){
 for(const f of e.localName==='TextFrame'?[e]:all(e,'TextFrame')){
  const c=chainEls(f),i=c.indexOf(f),p=c[i-1],n=c[i+1];
  if(p)p.setAttribute('NextTextFrame',n?attr(n,'Self'):'n');if(n)n.setAttribute('PreviousTextFrame',p?attr(p,'Self'):'n');
  if(!p&&!n)dropStory(attr(f,'ParentStory'))
 }
 e.remove()
}
/* Copia um item com novos identificadores; as caixas copiadas ficam com uma cópia independente da história. */
function cloneItem(e,sp,dx=0,dy=0){
 const c=sp.ownerDocument.importNode(e,true),map=new Map(),re=x=>{const o=attr(x,'Self');if(o!=null){const n=newId();map.set(o,n);x.setAttribute('Self',n)}for(const k of x.children)re(k)};re(c);
 for(const f of c.localName==='TextFrame'?[c]:all(c,'TextFrame')){
  f.setAttribute('NextTextFrame','n');f.setAttribute('PreviousTextFrame','n');
  const s=D.stories.get(attr(f,'ParentStory'));const copy=s?[...s.children].filter(x=>['ParagraphStyleRange','XMLElement'].includes(x.localName)).map(x=>{const y=x.cloneNode(true);re(y);return y}):null;
  f.setAttribute('ParentStory',newStory(copy?.length?copy:null))
 }
 const T=mat(attr(c,'ItemTransform'));T.length&&c.setAttribute('ItemTransform',matS([T[0],T[1],T[2],T[3],T[4]+dx,T[5]+dy]));sp.append(c);return c
}
function imageItem(doc,name,mime,b64,w,h,M){
 const fmt={'image/jpeg':'JPEG','image/png':'Portable Network Graphics (PNG)','image/gif':'CompuServe GIF','image/svg+xml':'SVG','application/pdf':'Adobe Portable Document Format (PDF)'}[mime]||'JPEG';
 return X(doc,mime==='application/pdf'?'PDF':mime==='image/svg+xml'?'SVG':'Image',{Self:newId(),ItemTransform:matS(M)},
  X(doc,'Properties',{},X(doc,'GraphicBounds',{Left:0,Top:0,Right:n3(w),Bottom:n3(h)}),X(doc,'Contents',{},doc.createCDATASection(b64))),
  X(doc,'Link',{Self:newId(),AssetURL:'$ID/',AssetID:'$ID/',LinkResourceURI:'file:'+encodeURIComponent(name),LinkResourceFormat:'$ID/'+fmt,StoredState:'Embedded',LinkClassID:'35906',LinkClientID:'257',LinkResourceModified:'false',LinkObjectModified:'false',ShowInUI:'true',CanEmbed:'true',CanUnembed:'true',CanPackage:'true',ImportPolicy:'NoAutoImport',ExportPolicy:'NoAutoExport'}))
}

/* ---------- páginas ---------- */
const PAGE_KIDS=new Set(['Page','Properties','FlattenerPreference']);
const facing=()=>{for(const d of D.parts.values())for(const p of all(d,'DocumentPreference'))return attr(p,'FacingPages')!=='false';return D.spreads.some(s=>kids(s,'Page').length>1)};
const allPages=()=>D.spreads.flatMap(s=>kids(s,'Page'));
function shiftItem(e,dx,dy){const T=mat(attr(e,'ItemTransform'));e.setAttribute('ItemTransform',matS([T[0],T[1],T[2],T[3],T[4]+dx,T[5]+dy]))}
function newSpread(like){
 const id=newId(),sp=like.cloneNode(false);sp.setAttribute('Self',id);
 const f=kids(like,'FlattenerPreference')[0];if(f)sp.append(f.cloneNode(true));
 const{ref}=newPart('Spread','Spreads/Spread_'+id+'.xml',sp);addRef(ref,'Spread');return sp
}
/* Altera a lista de páginas (mut) e volta a distribuí-las pelos spreads, levando os objectos de cada página. */
function repage(mut){
 const F=facing(),list=[],SP=[...D.spreads];
 if(SP.some(s=>kids(s,'Page').length>(F?2:1)))throw Error('Este documento tem spreads especiais (mais páginas do que o normal); a alteração de páginas não é suportada.');
 for(const sp of SP){const pages=kids(sp,'Page').map(pg=>({pg,r:pageRect(pg),items:[],sp}));
  for(const e of sp.children){if(PAGE_KIDS.has(e.localName))continue;let b=null;if(INLINE.has(e.localName))b=itemBox(e,mat(attr(e,'ItemTransform')));const cx=b?b.x+b.w/2:0;
   (pages.find(p=>cx>=p.r.x&&cx<=p.r.x+p.r.w)||pages.reduce((a,p)=>Math.abs(p.r.x+p.r.w/2-cx)<Math.abs(a.r.x+a.r.w/2-cx)?p:a)).items.push(e)}
  list.push(...pages)}
 const startLeft=F&&kids(SP[0],'Page').length===2;
 mut(list);if(!list.length)throw Error('O documento precisa de ter pelo menos uma página.');
 const slots=[];if(F){let i=0;if(!startLeft)slots.push(list.slice(0,i=1));for(;i<list.length;i+=2)slots.push(list.slice(i,i+2))}else for(const p of list)slots.push([p]);
 const dying=new Set(SP.flatMap(s=>kids(s,'Page')).filter(p=>!list.some(l=>l.pg===p)));
 for(const sp of SP)for(const p of kids(sp,'Page'))if(dying.has(p))p.remove();
 slots.forEach((sl,k)=>{
  const sp=SP[k]||newSpread(SP.at(-1)),left=F&&(k>0||startLeft);
  sl.forEach((p,j)=>{
   const T=mat(attr(p.pg,'ItemTransform')),w=p.r.w,tx=F?(left&&j===0?-w:0):T[4],dx=tx-T[4];
   if(dx)p.pg.setAttribute('ItemTransform',matS([T[0],T[1],T[2],T[3],tx,T[5]]));
   if(dx)for(const e of p.items)if(INLINE.has(e.localName))shiftItem(e,dx,0);
   if(p.sp!==sp){p.moved=true}
  });
  const want=sl.map(p=>p.pg),now=kids(sp,'Page').filter(p=>want.includes(p));
  if(want.some((p,i)=>now[i]!==p)){const first=[...sp.children].find(c=>!PAGE_KIDS.has(c.localName))||null;for(const p of want)sp.insertBefore(p,first)}
  for(const p of sl)if(p.moved)sp.append(...p.items);
  if(+attr(sp,'PageCount')!==sl.length)sp.setAttribute('PageCount',sl.length);const bl=F?(left?1:0):0;if(attr(sp,'BindingLocation')!=null&&+attr(sp,'BindingLocation')!==bl)sp.setAttribute('BindingLocation',bl)
 });
 for(const sp of SP.slice(slots.length))refOf('Spread',sp)?.remove();
 collect(D);renumber()
}
const NUMF={Arabic:'1, 2, 3, 4...',UpperRoman:'I, II, III, IV...',LowerRoman:'i, ii, iii, iv...',UpperLetters:'A, B, C, D...',LowerLetters:'a, b, c, d...'};
function renumber(){
 const pages=allPages(),ids=pages.map(p=>attr(p,'Self')),secs=kids(D.map.documentElement,'Section').map(s=>({s,at:ids.indexOf(attr(s,'PageStart'))}));
 if(secs.length&&!secs.some(x=>x.at===0)){const f=secs[0];f.s.setAttribute('PageStart',ids[0]);f.at=0}
 for(const x of secs)if(x.at<0)x.s.remove();
 const live=secs.filter(x=>x.at>=0).sort((a,b)=>a.at-b.at);let n=0,cur=null;
 pages.forEach((p,i)=>{const x=live.find(x=>x.at===i);if(x){cur=x.s;if(attr(cur,'ContinueNumbering')!=='true')n=num(attr(cur,'PageNumberStart'),1)-1;const nx=live[live.indexOf(x)+1],len=(nx?nx.at:pages.length)-i;if(+attr(cur,'Length')!==len)cur.setAttribute('Length',len)}
  n++;const st=cur&&props(cur).PageNumberStyle,name=(cur&&attr(cur,'IncludeSectionPrefix')==='true'?attr(cur,'SectionPrefix')||'':'')+fmtNum(n,NUMF[st]||st);
  if(attr(p,'Name')!==name)p.setAttribute('Name',name)})
}
function clonePage(pg){const c=pg.cloneNode(true);c.setAttribute('Self',newId());if(c.hasAttribute('OverrideList'))c.setAttribute('OverrideList','');return c}
/* Insere n páginas depois do índice i. */
function insertPages(i,n){const made=[];repage(l=>{const ref=l[Math.min(i,l.length-1)];for(let k=0;k<n;k++){const like=l[Math.max(0,i-1+(k%2))]||ref,pg=clonePage(like.pg);made.push(pg);l.splice(i+1+k,0,{pg,r:ref.r,items:[],sp:null})}});return made}
function deletePages(set){
 for(const sp of D.spreads){const pages=kids(sp,'Page').map(pg=>({pg,r:pageRect(pg)}));if(!pages.some(p=>set.has(p.pg)))continue;
  for(const e of [...sp.children]){if(!INLINE.has(e.localName))continue;const b=itemBox(e,mat(attr(e,'ItemTransform')));if(!b)continue;const cx=b.x+b.w/2,p=pages.reduce((a,p)=>Math.abs(p.r.x+p.r.w/2-cx)<Math.abs(a.r.x+a.r.w/2-cx)?p:a);if(set.has(p.pg))removeItem(e)}}
 repage(l=>{for(let i=l.length;i--;)if(set.has(l[i].pg))l.splice(i,1)})
}
function movePage(from,to){repage(l=>{const [p]=l.splice(from,1);l.splice(to,0,p)})}

/* ---------- estilos e cores ---------- */
const partKind=k=>[...D.parts.values()].find(d=>d.documentElement.localName===k);
const styleEl=id=>all(partKind('Styles'),id.split('/')[0]).find(e=>attr(e,'Self')===id);
const styleName=id=>(id||'').replace(/^\w+\//,'').replace(/%3a/gi,':').replace(/^\$ID\//,'').replace('NormalParagraphStyle','[Parágrafo básico]').replace('[No paragraph style]','[Sem estilo de parágrafo]').replace('[No character style]','[Nenhum]').replace('[None]','[Nenhum]');
function addStyle(kind,name,based,p={}){
 const doc=partKind('Styles'),root=all(doc,'Root'+kind+'Group')[0]||doc.documentElement,safe=name.replace(/:/g,'%3a');let id=kind+'/'+safe,i=2;while(D.styles.has(id))id=kind+'/'+safe+' '+i++;
 const e=X(doc,kind,{Self:id,Imported:'false',Name:id.slice(kind.length+1).replace(/%3a/g,':'),...(kind==='ParagraphStyle'?{NextStyle:id}:{})});
 setProp(e,'BasedOn',based||(kind==='ParagraphStyle'?'$ID/[No paragraph style]':'$ID/[No character style]'));setProps(e,p);root.append(e);return id
}
function addColor(name,space,vals){
 const doc=partKind('Graphic');for(const [id,e] of D.colors)if(e.localName==='Color'&&attr(e,'Space')===space&&attr(e,'ColorValue')===vals.map(n3).join(' ')&&attr(e,'Visible')!=='false')return id;
 let nm=name||(space==='RGB'?['R','G','B']:['C','M','Y','K']).map((k,i)=>k+'='+Math.round(vals[i])).join(' '),id='Color/'+nm,i=2;while(D.colors.has(id))id='Color/'+nm+' '+i++;nm=id.slice(6);
 const e=X(doc,'Color',{Self:id,Model:'Process',Space:space,ColorValue:vals.map(n3).join(' '),ColorOverride:'Normal',AlternateSpace:'NoAlternateColor',AlternateColorValue:'',Name:nm,ColorEditable:'true',ColorRemovable:'true',Visible:'true',SwatchCreatorID:'7937'});
 const last=all(doc,'Color').at(-1);last?last.after(e):doc.documentElement.append(e);
 const g=all(D.map,'ColorGroup')[0];if(g)g.append(X(D.map,'ColorGroupSwatch',{Self:newId(),SwatchItemRef:id}));return id
}

/* ---------- gravação ---------- */
const CRC=(()=>{const t=new Uint32Array(256);for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[i]=c>>>0}return t})();
const crc32=b=>{let c=-1;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return(c^-1)>>>0};
const deflate=async b=>new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
/* files: [{name, data} | {name, raw, method, crc, size}] */
async function zipFiles(files){
 const enc=new TextEncoder(),out=[],dir=[];let off=0;
 for(const f of files){
  let{raw,method,crc,size}=f;const nm=enc.encode(f.name);
  if(!raw){size=f.data.length;crc=crc32(f.data);method=f.store?0:8;raw=f.store?f.data:await deflate(f.data)}
  const h=new DataView(new ArrayBuffer(30)),c=new DataView(new ArrayBuffer(46));
  [[0,0x04034b50,4],[4,20],[6,f.store?0:0x800],[8,method],[10,0],[12,0x21],[14,crc,4],[18,raw.length,4],[22,size,4],[26,nm.length],[28,0]].forEach(([o,v,w])=>w?h.setUint32(o,v,true):h.setUint16(o,v,true));
  [[0,0x02014b50,4],[4,20],[6,20],[8,f.store?0:0x800],[10,method],[12,0],[14,0x21],[16,crc,4],[20,raw.length,4],[24,size,4],[28,nm.length],[42,off,4]].forEach(([o,v,w])=>w?c.setUint32(o,v,true):c.setUint16(o,v,true));
  out.push(h,nm,raw);dir.push(c,nm);off+=30+nm.length+raw.length
 }
 const len=dir.reduce((a,x)=>a+x.byteLength,0),e=new DataView(new ArrayBuffer(22));
 e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,len,true);e.setUint32(16,off,true);
 return new Blob([...out,...dir,e],{type:'application/vnd.adobe.indesign-idml-package'})
}
const xmlText=doc=>'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'+new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/,'');
async function exportIdml(){
 const enc=new TextEncoder(),z=D.zip,map=D.map.documentElement,live=new Set(['designmap.xml',...[...map.children].filter(x=>/^idPkg:|^\w+:/.test(x.nodeName)).map(x=>attr(x,'src'))]);
 const files=[{name:'mimetype',data:enc.encode('application/vnd.adobe.indesign-idml-package'),store:true}],seen=new Set(['mimetype']);
 for(const [name,[method,len,size,o,,crc]] of z.entries){
  if(seen.has(name)||/\/$/.test(name))continue;if(/^(Stories|Spreads|MasterSpreads)\//.test(name)&&!live.has(name))continue;seen.add(name);
  if(D.parts.has(name)&&Hist.dirty.has(name)){files.push({name,data:enc.encode(xmlText(D.parts.get(name)))});continue}
  const v=new DataView(z.bytes.buffer),s=o+30+v.getUint16(o+26,true)+v.getUint16(o+28,true);files.push({name,raw:z.bytes.subarray(s,s+len),method,crc,size})
 }
 for(const [name,doc] of D.parts)if(!seen.has(name)&&live.has(name))files.push({name,data:enc.encode(xmlText(doc))});
 return zipFiles(files)
}
