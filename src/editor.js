'use strict';
/* Prova — editor: ferramentas, selecção, texto e painéis. Todas as alterações passam por tx() (modelo.js). */
const E={on:false,tool:'select',sel:[],text:null,loaded:null,pend:null,tab:'props',goal:null,warn:'',style:null,page:0};
const canvas=$('canvas'),ov=$('ov'),caretEl=$('caret'),ime=$('ime'),main=mainBox;
const h=(t,a={},...c)=>{const e=document.createElement(t);for(const k in a){const v=a[k];if(v==null||v===false)continue;if(k.startsWith('on'))e[k]=v;else if(k in e&&typeof v!=='string')e[k]=v;else e.setAttribute(k,v===true?'':v)}e.append(...c.flat().filter(x=>x!=null&&x!==false));return e};
const say=(t,warn)=>{E.warn=warn?t:'';$('hint').textContent=t;$('hint').classList.toggle('warn',!!warn)};
const attempt=(fn,key)=>{try{return tx(fn,key)}catch(e){console.error(e);say(e.message,true)}};
const isMac=/Mac|iP/.test(navigator.platform||''),mod=e=>isMac?e.metaKey:e.ctrlKey;

/* ---------- actualização depois de cada edição ---------- */
let pending=null,running=null,panelTimer=0,saveTimer=0;
snapshot=()=>({sel:E.sel.map(e=>attr(e,'Self')),text:E.text&&{...E.text}});
restoreSnap=s=>{if(!s)return;E.sel=[];E.text=s.text?{...s.text}:null;E.want=s.sel};
onEdit=d=>{
 pending=pending||{sp:new Set(),st:new Set(),full:false};
 for(const x of d.spreads)pending.sp.add(x);for(const x of d.stories)pending.st.add(x);if(d.full)pending.full=true;
 editToken++;if(!running)running=pump().finally(()=>{running=null});autosave()
};
async function pump(){
 while(pending){
  const p=pending,t=editToken;pending=null;
  if(p.full)await render();
  else{const left=await refresh(p.sp,p.st,t);if(left.size){pending=pending||{sp:new Set(),st:new Set(),full:false};for(const x of left)pending.st.add(x)}}
  after()
 }
}
const settle=async()=>{while(running||D?.rendering){if(running)await running;else await new Promise(r=>setTimeout(r,30))}};
function after(){
 if(E.want){E.sel=E.want.map(findItem).filter(Boolean);E.want=null}
 E.sel=E.sel.filter(e=>e.isConnected);
 if(E.text&&!liveRoot(E.text.root))E.text=null;
 if(E.text){const n=flat(E.text.root).len;E.text.a=Math.min(E.text.a,n);E.text.f=Math.min(E.text.f,n)}
 draw();panelSoon();buttons()
}
const liveRoot=r=>r.isConnected&&D.stories.has(attr(r.closest('Story'),'Self'))&&D.stories.get(attr(r.closest('Story'),'Self'))===r.closest('Story');
function buttons(){$('undoBtn').disabled=!Hist.undo.length;$('redoBtn').disabled=!Hist.redo.length;document.title=(D?(Hist.changed?'• ':'')+D.name+' — ':'')+'Prova'}
const findItem=id=>{for(const s of viewList())for(const e of all(s,'*'))if(attr(e,'Self')===id&&INLINE.has(e.localName))return e;return null};

/* ---------- geometria no ecrã ---------- */
const parentM=e=>{let M=I;for(let p=e.parentElement;p&&!/Spread$/.test(p.localName);p=p.parentElement)if(INLINE.has(p.localName))M=mul(mat(attr(p,'ItemTransform')),M);return M};
const absM=e=>mul(parentM(e),mat(attr(e,'ItemTransform')));
const spreadOf=e=>e.closest('Spread,MasterSpread');
const figOf=sp=>D.figs.get(attr(sp,'Self'));
const localBox=e=>itemBox(e,I)||{x:0,y:0,w:0,h:0};
const corners=(b,M)=>[[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h]].map(p=>apply(M,...p));
const outer=e=>boxOf(corners(localBox(e),absM(e)));
function view(sp){const f=figOf(sp);if(!f)return null;const r=f.wrap.querySelector('.spread').getBoundingClientRect(),c=canvas.getBoundingClientRect();return{f,k:r.width/f.U.w,x:r.left-c.left-f.U.x*r.width/f.U.w,y:r.top-c.top-f.U.y*r.width/f.U.w,cx:c.left,cy:c.top}}
const toPx=(v,p)=>[v.x+p[0]*v.k,v.y+p[1]*v.k];
/* Ponto do rato → spread mais próximo e coordenadas em pontos. */
function locate(e){
 let best=null,bd=Infinity;
 for(const sp of viewList()){const f=figOf(sp);if(!f)continue;const r=f.wrap.getBoundingClientRect(),d=e.clientY<r.top?r.top-e.clientY:e.clientY>r.bottom?e.clientY-r.bottom:0;if(d<bd){bd=d;best=sp}if(!d)break}
 const v=view(best);return{sp:best,v,p:[(e.clientX-v.cx-v.x)/v.k,(e.clientY-v.cy-v.y)/v.k]}
}
const pageAt=(sp,p)=>{const f=figOf(sp);return f.pages.find(q=>p[0]>=q.r.x&&p[0]<=q.r.x+q.r.w&&p[1]>=q.r.y&&p[1]<=q.r.y+q.r.h)||f.pages.reduce((a,q)=>Math.abs(q.r.x+q.r.w/2-p[0])<Math.abs(a.r.x+a.r.w/2-p[0])?q:a)};
function marginRect(sp,pg){const m=kids(pg.el,'MarginPreference')[0],g=k=>num(attr(m,k)),right=!isLeft(pg.r),l=right?g('Left'):g('Right'),r=right?g('Right'):g('Left');return{x:pg.r.x+l,y:pg.r.y+g('Top'),w:pg.r.w-l-r,h:pg.r.h-g('Top')-g('Bottom'),cols:num(attr(m,'ColumnCount'),1),gutter:num(attr(m,'ColumnGutter'),12)}}
function hits2(sp,p,tol,deep){
 const out=[],shown=e=>attr(e,'Visible')!=='false'&&!D.hiddenLayers.has(attr(e,'ItemLayer'));
 const test=e=>{if(!shown(e))return false;const b=localBox(e),q=apply(inv(absM(e)),...p),t=tol/Math.max(.01,Math.hypot(...absM(e).slice(0,2)));return q[0]>=b.x-t&&q[0]<=b.x+b.w+t&&q[1]>=b.y-t&&q[1]<=b.y+b.h+t};
 const walk=(c,inG)=>{for(const e of [...c.children].reverse()){if(!INLINE.has(e.localName)||!test(e))continue;if(e.localName==='Group'&&deep){walk(e,true)}if(e.localName!=='Group'||!deep)out.push(e)}};walk(sp);return out
}
const pick=(L,deep)=>{const l=hits2(L.sp,L.p,3/L.v.k,deep);return l.find(e=>e.localName!=='Rectangle'||attr(e,'FillColor')!=='Swatch/None'||all(e,'*').some(x=>GRAPHICS.has(x.localName))||onEdge(e,L))||l[0]};
const onEdge=(e,L)=>{const b=localBox(e),q=apply(inv(absM(e)),...L.p),t=5/L.v.k;return Math.min(Math.abs(q[0]-b.x),Math.abs(q[0]-b.x-b.w),Math.abs(q[1]-b.y),Math.abs(q[1]-b.y-b.h))<t};

/* ---------- camada de selecção ---------- */
const HANDLES=[[0,0],[.5,0],[1,0],[1,.5],[1,1],[.5,1],[0,1],[0,.5]];
let ovBusy=[];
function draw(){
 ov.replaceChildren();if(!E.on||!D?.figs)return;
 const poly=(pts,c)=>ov.append(sv('polygon',{points:pts.map(p=>p.join()).join(' '),class:c}));
 for(const e of E.sel){const v=view(spreadOf(e));if(!v)continue;const pts=corners(localBox(e),absM(e)).map(p=>toPx(v,p));poly(pts,'sel')}
 if(E.sel.length===1&&!E.text&&E.tool==='select'){for(const [,x,y] of handles(E.sel[0]))ov.append(sv('rect',{x:x-4,y:y-4,width:8,height:8,class:'hd'}));const r=rotHandle(E.sel[0]);if(r){ov.append(sv('line',{x1:r[2],y1:r[3],x2:r[0],y2:r[1],class:'sel'}),sv('circle',{cx:r[0],cy:r[1],r:4.5,class:'hd'}))}}
 // ligações entre caixas de texto da mesma história
 const stories=new Set(E.sel.filter(e=>e.localName==='TextFrame').map(e=>attr(e,'ParentStory')));if(E.text)stories.add(attr(E.text.root.closest('Story'),'Self'));
 const frames=[];for(const sp of viewList())for(const e of all(sp,'TextFrame'))if(E.loaded?.port||stories.has(attr(e,'ParentStory')))frames.push(e);
 const byId=new Map(frames.map(e=>[attr(e,'Self'),e]));
 for(const e of frames){
  const v=view(spreadOf(e));if(!v)continue;const po=ports(e,v),n=byId.get(attr(e,'NextTextFrame'));
  if(n&&stories.has(attr(e,'ParentStory'))){const b=ports(n,view(spreadOf(n)));ov.append(sv('line',{x1:po.out[0],y1:po.out[1],x2:b.in[0],y2:b.in[1],class:'th'}))}
  const over=attr(e,'NextTextFrame')==='n'&&D.flow.get(attr(e,'ParentStory'))?.over;
  for(const [k,on] of [['in',attr(e,'PreviousTextFrame')!=='n'],['out',attr(e,'NextTextFrame')!=='n']]){const [x,y]=po[k],o=k==='out'&&over;ov.append(sv('rect',{x:x-6,y:y-6,width:12,height:12,class:'port'+(o?' over':'')}));if(on||o){const t=sv('text',{x,y:y+4,class:o?'over':''});t.textContent=o?'+':'▸';ov.append(t)}}
 }
 ov.append(...ovBusy);caret()
}
const handles=e=>{const v=view(spreadOf(e));if(!v)return[];const b=localBox(e),M=absM(e);return HANDLES.map(([a,c],i)=>[i,...toPx(v,apply(M,b.x+a*b.w,b.y+c*b.h))])};
function rotHandle(e){if(attr(e,'Locked')==='true')return null;const v=view(spreadOf(e));if(!v)return null;const b=localBox(e),M=absM(e),a=toPx(v,apply(M,b.x+b.w/2,b.y)),c=toPx(v,apply(M,b.x+b.w/2,b.y+b.h/2)),d=Math.hypot(a[0]-c[0],a[1]-c[1])||1;return[a[0]+(a[0]-c[0])/d*22,a[1]+(a[1]-c[1])/d*22,a[0],a[1]]}
function ports(e,v){const b=localBox(e),M=absM(e),P=(x,y)=>toPx(v,apply(M,x,y)),k=Math.min(16/v.k,b.h/3);const i=P(b.x,b.y+k),o=P(b.x+b.w,b.y+b.h-k),c=Math.hypot(M[0],M[1])||1,u=[M[0]/c*7,M[1]/c*7];return{in:[i[0]-u[0],i[1]-u[1]],out:[o[0]+u[0],o[1]+u[1]]}}
const cxy=e=>{const c=canvas.getBoundingClientRect();return[e.clientX-c.left,e.clientY-c.top]};
const near=(a,b,r=8)=>Math.abs(a[0]-b[0])<=r&&Math.abs(a[1]-b[1])<=r;

/* ---------- texto: posição ↔ ecrã ---------- */
const spansOf=n=>{const id=srcIds.get(n);return id?[...pagesBox.querySelectorAll(`[data-s="${id}"]`)]:[]};
function pointIn(n,off,left){ // nó de texto do XML → ponto no DOM
 let best=null;
 for(const sp of spansOf(n)){const o=+sp.dataset.o;if(o>off||(o===off&&left&&best))continue;
  if(sp.classList.contains('tab')||(sp.classList.contains('atom')&&n.nodeType!==3)){if(o===off)best={sp,before:true};else if(o+1===off)best={sp,before:false};continue}
  let hit=null,last=null;spanMap(sp,(t,i,j)=>{if(j===off&&!hit)hit={t,i};last={t,i,j};if(j>off)return false});
  if(hit&&!(left&&hit.t.length===0))best={sp,...hit};else if(last&&last.j<off&&!best)best={sp,t:last.t,i:last.i,far:true}}
 return best
}
function domAt(root,p){
 const F=flat(root),l=itemBefore(F,p),r=itemAt(F,p),R=x=>x&&x.k!=='b'&&x.k!=='T';
 if(R(l)){const q=l.k==='t'?pointIn(l.n,p-l.start,true):(s=>s&&{sp:s,before:false})(spansOf(l.n)[0]);if(q&&!q.far)return q}
 if(R(r)){const q=r.k==='t'?pointIn(r.n,p-r.start):(s=>s&&{sp:s,before:true})(spansOf(r.n)[0]);return q&&!q.far?q:null}
 const id=srcIds.get(r&&r.k==='b'?r.n:root),d=id&&!R(r)&&pagesBox.querySelector(`.para[data-e="${id}"]`);return d?{para:d}:null
}
function rectAt(q){
 if(!q)return null;
 if(q.para){const r=document.createRange();const t=document.createTreeWalker(q.para,NodeFilter.SHOW_TEXT);let n=null;while(t.nextNode())if(t.currentNode.length){n=t.currentNode;if(n.data==='\u200b')break}if(!n)return q.para.getBoundingClientRect();r.setStart(n,n.data==='\u200b'?0:n.length);r.collapse(true);const c=r.getClientRects();return c[c.length-1]||q.para.getBoundingClientRect()}
 if(q.t){const r=document.createRange();r.setStart(q.t,q.i);r.collapse(true);const c=r.getClientRects();if(c.length)return c[c.length-1];r.selectNodeContents(q.sp);const b=r.getBoundingClientRect();return new DOMRect(q.i?b.right:b.left,b.top,0,b.height)}
 const b=q.sp.getBoundingClientRect(),H=b.height||16;return new DOMRect(q.before?b.left:b.right,b.top,0,H)
}
function posOf(node,off,x){ // ponto do DOM → {root,pos}
 let e=node.nodeType===1?(node.childNodes[off]||node.childNodes[off-1]||node):node;const base=e.nodeType===1?e:e.parentElement;if(!base||!pagesBox.contains(base))return null;
 const sp=base.closest('[data-s]')||(e.nodeType===1?e.querySelector?.('[data-s]'):null),para=base.closest('.para');
 if(sp){const n=SRC[sp.dataset.s],root=rootOf(n);if(!root?.isConnected)return null;const it=flat(root).by.get(n);if(!it)return null;
  if(n.nodeType!==3||sp.classList.contains('tab')){const b=sp.getBoundingClientRect(),o=it.start+(+sp.dataset.o||0);return{root,pos:o+(x>b.left+b.width/2?1:0)}}
  let j=null;const T=node.nodeType===3?node:null;const end=spanMap(sp,(t,i,k)=>{if(T?(t===T&&i===off):true){j=k;return false}});return{root,pos:it.start+(j??end)}}
 if(para){const s=[...para.querySelectorAll('[data-s]')];
  if(para.dataset.e&&(!s.length||x>para.getBoundingClientRect().left+10)){const n=SRC[para.dataset.e],root=/^(Story|Cell|Footnote)$/.test(n.localName)?n:rootOf(n);if(root?.isConnected){const F=flat(root);return{root,pos:n===root?F.len:F.by.get(n)?.start??F.len}}}
  const t=x>para.getBoundingClientRect().left+10?s.at(-1):s[0];if(t){const n=SRC[t.dataset.s],root=rootOf(n),it=flat(root).by.get(n);if(it)return{root,pos:t===s[0]&&s.length>1?it.start:n.nodeType===3&&!t.classList.contains('tab')?it.start+spanMap(t,()=>{}):it.start+(+t.dataset.o||0)+1}}}
 return null
}
function posAt(cx,cy,root){
 let n,o;const p=document.caretPositionFromPoint?.(cx,cy);if(p){n=p.offsetNode;o=p.offset}else{const r=document.caretRangeFromPoint?.(cx,cy);if(!r)return null;n=r.startContainer;o=r.startOffset}
 const q=n&&posOf(n,o,cx);if(q&&(!root||q.root===root))return q;
 // fora das linhas: parágrafo mais próximo da caixa sob o ponteiro
 let best=null,bd=Infinity;
 for(const flow of pagesBox.querySelectorAll('.flow,.cb,.notes')){const b=flow.getBoundingClientRect();if(cx<b.left-4||cx>b.right+4||cy<b.top-4||cy>b.bottom+4||!flow.closest('[data-id]'))continue;
  for(const d of flow.querySelectorAll('.para')){const r=d.getBoundingClientRect(),y=cy<r.top?r.top-cy:cy>r.bottom?cy-r.bottom:0;if(y<bd&&cx>=r.left-30&&cx<=r.right+30){bd=y;best=d}}}
 if(!best)return null;const r=best.getBoundingClientRect(),q2=posOf(best,0,cy>r.bottom?r.right:cx);return q2&&(!root||q2.root===root)?q2:null
}
const lo=()=>Math.min(E.text.a,E.text.f),hi=()=>Math.max(E.text.a,E.text.f);
function caret(){
 CSS.highlights?.delete('sel');caretEl.hidden=true;if(!E.text)return;
 const{root,f}=E.text,a=lo(),b=hi();
 if(a<b&&window.CSS?.highlights){const rs=[];for(const it of flat(root).items){if(it.k!=='t'||it.end<=a||it.start>=b)continue;const x=Math.max(0,a-it.start),y=Math.min(it.end,b)-it.start;
   for(const sp of spansOf(it.n)){if(sp.classList.contains('tab')){if(+sp.dataset.o>=x&&+sp.dataset.o<y){const r=document.createRange();r.selectNode(sp);rs.push(r)}continue}
    if(+sp.dataset.o>=y)continue;let s=null,e=null;spanMap(sp,(t,i,j)=>{if(j>=x&&!s)s=[t,i];if(j<=y)e=[t,i];else return false});if(s&&e&&+sp.dataset.o<y){const r=document.createRange();try{r.setStart(...s);r.setEnd(...e);if(!r.collapsed)rs.push(r)}catch{}}}}
  CSS.highlights.set('sel',new Highlight(...rs))}
 const r=rectAt(domAt(root,f));if(!r)return;const c=canvas.getBoundingClientRect();
 if(a===b){caretEl.hidden=false;caretEl.style.animation='none';caretEl.offsetWidth;caretEl.style.animation=''}
 for(const e of [caretEl,ime]){e.style.left=r.left-c.left+'px';e.style.top=r.top-c.top+'px';e.style.height=Math.max(8,r.height)+'px'}
}
function reveal(){if(!E.text)return;const r=rectAt(domAt(E.text.root,E.text.f)),b=main.getBoundingClientRect();if(!r)return;if(r.top<b.top+30)main.scrollTop-=b.top+60-r.top;else if(r.bottom>b.bottom-30)main.scrollTop+=r.bottom-b.bottom+60;if(r.left<b.left+10)main.scrollLeft-=b.left+40-r.left;else if(r.left>b.right-10)main.scrollLeft+=r.left-b.right+40}
function setText(root,a,f=a,keep){E.text={root,a,f};E.pend=null;if(!keep)E.goal=null;const s=attr(root.closest('Story'),'Self');if(!E.sel.some(e=>attr(e,'ParentStory')===s))E.sel=[];draw();reveal();ime.focus({preventScroll:true});panelSoon();hint()}
function endText(){E.text=null;E.pend=null;ime.blur();draw();panelSoon();hint()}

/* ---------- escrever e navegar ---------- */
function typeText(s,key='type'){
 const T=E.text;if(!T)return;const root=T.root,pend=E.pend;
 attempt(()=>{let a=lo(),b=hi();if(b>a){deleteRange(root,a,b);T.a=T.f=a}const e=insertText(root,a,s);if(pend)applyChar(root,a,e,pend);T.a=T.f=e},s==='\n'||pend?null:key);
 E.pend=null;E.goal=null;later()
}
const later=()=>{caret();reveal();hint()};
function erase(dir,word){
 const T=E.text,F=flat(T.root);let a=lo(),b=hi();
 if(a===b){if(dir<0){if(!a)return;a=word?wordEdge(F,a,-1):a-1}else{if(b>=F.len)return;b=word?wordEdge(F,b,1):b+1}}
 attempt(()=>{deleteRange(T.root,a,b);T.a=T.f=a},word?null:'del'+dir);later()
}
function wordEdge(F,p,d){const s=plain(F),W=/[\p{L}\p{N}\u00ad]/u;let i=p;if(d<0){while(i>0&&!W.test(s[i-1]))i--;while(i>0&&W.test(s[i-1]))i--}else{while(i<s.length&&W.test(s[i]))i++;while(i<s.length&&!W.test(s[i]))i++}return i}
function moveV(d){
 const T=E.text;reveal();const r=rectAt(domAt(T.root,T.f));if(!r)return T.f;const x=E.goal??(E.goal=r.left);
 const u=[...pagesBox.querySelectorAll('.flow')].find(f=>{const b=f.getBoundingClientRect();return f.closest('[data-id]')&&r.left>=b.left-3&&r.left<=b.right+3&&r.top<b.bottom&&r.bottom>b.top});
 const lim=u?.getBoundingClientRect(),H=Math.max(6,r.height);
 for(let k=.35;k<6;k+=.3){const y=d>0?r.bottom+H*k:r.top-H*k;if(lim&&(y>lim.bottom+2||y<lim.top-2))break;const q=posAt(x,y,T.root);if(q&&q.pos!==T.f&&(d>0?q.pos>T.f:q.pos<T.f)){const z=rectAt(domAt(T.root,q.pos));if(z&&Math.abs(z.top-r.top)>r.height*.4)return q.pos}}
 // caixa seguinte ou anterior da mesma história
 const units=D.flow.get(attr(T.root,'Self'))?.rec?.map(q=>q.u.flow).filter(Boolean)||[],i=units.indexOf(u),n=units[i+d];
 if(u&&n){const ps=n.querySelectorAll(':scope>.para'),q=ps.length&&ps[d>0?0:ps.length-1];if(q){const s=[...q.querySelectorAll('[data-s]')],t=d>0?s[0]:s.at(-1);if(t){const it=flat(T.root).by.get(SRC[t.dataset.s]);if(it)return it.start+(d>0?+t.dataset.o:(it.k==='t'?spanMap(t,()=>{}):1))}if(q.dataset.e)return posOf(q,0,1e5)?.pos??T.f}}
 return d>0&&!n?flat(T.root).len:!n?0:T.f
}
function lineEdge(d){const T=E.text,r=rectAt(domAt(T.root,T.f)),p=domAt(T.root,T.f),e=(p?.sp||p?.para)?.closest('.para');if(!r||!e)return T.f;const b=e.getBoundingClientRect(),q=posAt(d<0?b.left+1:b.right-1,r.top+r.height/2,T.root);return q?.pos??T.f}
ime.onkeydown=e=>{
 const T=E.text;if(!T||e.isComposing)return;const m=mod(e),alt=isMac?e.altKey:e.ctrlKey,F=()=>flat(T.root),go2=(p,keep)=>{e.preventDefault();e.stopPropagation();setText(T.root,e.shiftKey?T.a:p,p,keep)};
 switch(e.key){
  case 'ArrowLeft':return go2(!e.shiftKey&&T.a!==T.f?lo():alt?wordEdge(F(),T.f,-1):Math.max(0,T.f-1));
  case 'ArrowRight':return go2(!e.shiftKey&&T.a!==T.f?hi():alt?wordEdge(F(),T.f,1):Math.min(F().len,T.f+1));
  case 'ArrowUp':return go2(m?paraRange(F(),Math.max(0,T.f-1),Math.max(0,T.f-1))[0]:moveV(-1),true);
  case 'ArrowDown':return go2(m?paraRange(F(),T.f,T.f)[1]:moveV(1),true);
  case 'Home':return go2(m?0:lineEdge(-1));
  case 'End':return go2(m?F().len:lineEdge(1));
  case 'Backspace':e.preventDefault();return erase(-1,alt);
  case 'Delete':e.preventDefault();return erase(1,alt);
  case 'Enter':e.preventDefault();return typeText(e.shiftKey?'\u2028':'\n');
  case 'Tab':{e.preventDefault();if(T.root.localName==='Cell'){const c=kids(T.root.parentElement,'Cell'),n=c[c.indexOf(T.root)+(e.shiftKey?-1:1)];if(n)setText(n,0,flat(n).len);return}return typeText('\t')}
  case 'Escape':{e.preventDefault();e.stopPropagation();const s=attr(T.root.closest('Story'),'Self'),q=domAt(T.root,T.f),id=(q?.sp||q?.para)?.closest('[data-id]')?.dataset.id;endText();const fr=id&&findItem(id);E.sel=fr?[fr]:viewList().flatMap(x=>all(x,'TextFrame')).filter(x=>attr(x,'ParentStory')===s).slice(0,1);tool('select');return}
 }
 if(m){const k=e.key.toLowerCase();
  if(k==='a')return go2sel(0,F().len,e);
  if('biu'.includes(k)){e.preventDefault();e.stopPropagation();k==='u'?toggle('Underline'):toggleStyle(k==='b'?'Bold':'Italic')}
 }
};
const go2sel=(a,b,e)=>{e.preventDefault();e.stopPropagation();setText(E.text.root,a,b)};
ime.oninput=e=>{if(e.isComposing)return;const v=ime.value;ime.value='';if(v)typeText(v)};
ime.addEventListener('compositionend',()=>{const v=ime.value;ime.value='';if(v)typeText(v)});
ime.onblur=()=>{caretEl.style.visibility='hidden'};ime.onfocus=()=>{caretEl.style.visibility=''};
ime.oncopy=ime.oncut=e=>{if(!E.text||E.text.a===E.text.f)return;e.preventDefault();e.clipboardData.setData('text/plain',plain(flat(E.text.root),lo(),hi()).replace(/\ufffc/g,'').replace(/\u2028/g,'\n'));if(e.type==='cut')erase(-1)};
ime.onpaste=e=>{e.preventDefault();const t=e.clipboardData.getData('text/plain');if(t)typeText(t,null)};

/* ---------- ferramentas ---------- */
const ICON={select:'<path d="M5 3l12 8-6 1-3 6z" fill="currentColor"/>',text:'<path d="M4 6V4h12v2M10 4v12M8 16h4"/>',textframe:'<rect x="3" y="4" width="14" height="12"/><path d="M6 8h8M6 11h8M6 14h4"/>',image:'<rect x="3" y="4" width="14" height="12"/><path d="M3 4l14 12M17 4L3 16"/>',rect:'<rect x="3" y="5" width="14" height="10"/>',oval:'<ellipse cx="10" cy="10" rx="7" ry="5.5"/>',line:'<path d="M4 16L16 4"/>',link:'<path d="M8 12l4-4M7 9l-2 2a2.8 2.8 0 004 4l2-2M13 11l2-2a2.8 2.8 0 00-4-4L9 7"/>',hand:'<path d="M6 10V6a1 1 0 012 0v3-5a1 1 0 012 0v5-4a1 1 0 012 0v5-3a1 1 0 012 0v5c0 3-2 5-4.500 5S7 16 6 14l-2-3a1 1 0 012-1z"/>',zoom:'<circle cx="9" cy="9" r="5"/><path d="M13 13l4 4M7 9h4M9 7v4"/>'};
const TOOLS=[['select','V','Selecção'],['text','T','Texto: clique numa caixa para escrever, arraste para criar'],['link','N','Ligar caixas de texto'],0,['image','F','Quadro de imagem'],['rect','M','Rectângulo'],['oval','L','Elipse'],['line','\\','Linha'],0,['hand','H','Mão (ou Espaço)'],['zoom','Z','Ampliar (Alt: reduzir)']];
const HINT={select:'Clique para seleccionar, arraste para mover. Duplo clique numa caixa para escrever. Shift: proporcional · Ctrl ao redimensionar: escala também a imagem.',text:'Clique numa caixa para escrever ou arraste para criar uma nova.',link:'Clique na primeira caixa e depois na caixa seguinte, ou arraste numa zona vazia para criar a continuação.',image:'Arraste para criar um quadro de imagem.',rect:'Arraste para desenhar. Shift: quadrado.',oval:'Arraste para desenhar. Shift: círculo.',line:'Arraste para desenhar. Shift: 45°.',hand:'Arraste para deslocar a vista.',zoom:'Clique para ampliar, Alt+clique para reduzir.'};
function hint(){if(!E.on)return;const over=E.text&&D.flow.get(attr(E.text.root.closest('Story'),'Self'))?.over;say(E.loaded?.port?'Texto carregado: clique noutra caixa para a ligar, ou arraste numa zona vazia para criar a continuação. Esc cancela.':E.loaded?.image?'Clique ou arraste para colocar a imagem. Esc cancela.':E.loaded?.paras?'Texto carregado: clique numa caixa ou arraste para criar uma. Shift+clique: criar páginas até caber todo o texto.':over?'Esta história tem texto em excesso: aumente a caixa, ligue outra ou use «Fluir automaticamente».':HINT[E.tool]);main.dataset.c=E.loaded?'load':{text:'text',hand:'grab',zoom:'zoom',select:''}[E.tool]??'cross'}
function tool(t){E.tool=t;if(t!=='text'&&E.text)endText();E.loaded=null;for(const b of $('tools').children)if(b.dataset.t)b.setAttribute('aria-pressed',b.dataset.t===t);draw();hint();panelSoon()}
for(const t of TOOLS)$('tools').append(t?h('button',{'data-t':t[0],title:t[2]+' ('+t[1]+')','aria-label':t[2],onclick:()=>tool(t[0])}):h('hr'));
for(const b of $('tools').children)if(b.dataset.t)b.innerHTML=`<svg viewBox="0 0 20 20">${ICON[b.dataset.t]}</svg>`;

/* ---------- ponteiro ---------- */
let G=null,space=false,lastClick={t:0,n:0,x:0,y:0};
const bounds=()=>E.sel.map(outer).reduce(union);
/* Ajusta um deslocamento às margens, páginas, guias e outros objectos. */
function snapper(sp){
 const f=figOf(sp),xs=[],ys=[],skip=new Set(E.sel),add=(b,c)=>{xs.push(b.x,b.x+b.w);ys.push(b.y,b.y+b.h);if(c){xs.push(b.x+b.w/2);ys.push(b.y+b.h/2)}};
 for(const p of f.pages){add(p.r,true);const m=marginRect(sp,p);add(m);const w=(m.w-m.gutter*(m.cols-1))/m.cols;for(let i=1;i<m.cols;i++)xs.push(m.x+i*(w+m.gutter),m.x+i*(w+m.gutter)-m.gutter)}
 for(const g of kids(sp,'Guide'))(attr(g,'Orientation')==='Horizontal'?ys:xs).push(num(attr(g,'Location')));
 for(const e of sp.children)if(INLINE.has(e.localName)&&!skip.has(e)&&attr(e,'Visible')!=='false')add(outer(e),true);
 return(px,py,k)=>{const t=6/k,s=(vals,c)=>{let b=null;for(const v of vals)for(const q of c)if(Math.abs(q-v)<t&&(!b||Math.abs(q-v)<Math.abs(b.d)))b={d:q-v,at:q};return b};return{x:s(px,xs),y:s(py,ys)}}
}
function snapLines(v,s){const H=canvas.offsetHeight,W=canvas.offsetWidth,o=[];if(s.x){const x=v.x+s.x.at*v.k;o.push(sv('line',{x1:x,x2:x,y1:Math.max(0,v.y-2000),y2:Math.min(H,v.y+2000),class:'snap'}))}if(s.y){const y=v.y+s.y.at*v.k;o.push(sv('line',{y1:y,y2:y,x1:0,x2:W,class:'snap'}))}return o}
const wrapperOf=e=>pagesBox.querySelector(`.it[data-id="${CSS.escape(attr(e,'Self'))}"]`);
const locked=e=>attr(e,'Locked')==='true';

main.addEventListener('pointerdown',e=>{
 if(!E.on||!D?.figs||e.button>1)return;const mb=main.getBoundingClientRect();if(e.clientX>mb.left+main.clientWidth||e.clientY>mb.top+main.clientHeight)return;
 e.preventDefault();document.activeElement!==ime&&document.activeElement?.blur?.();if(D.rendering)return;
 const at=cxy(e),L=locate(e),now=performance.now();lastClick=now-lastClick.t<400&&near([e.clientX,e.clientY],[lastClick.x,lastClick.y],5)?{t:now,n:lastClick.n+1,x:e.clientX,y:e.clientY}:{t:now,n:1,x:e.clientX,y:e.clientY};
 main.setPointerCapture(e.pointerId);G={at,L,start:[e.clientX,e.clientY],moved:false};const nc=lastClick.n;
 if(e.button===1||space||E.tool==='hand'){G.mode='pan';G.scroll=[main.scrollLeft,main.scrollTop];return}
 if(E.tool==='zoom'){zoomBy(e.altKey?1/1.25:1.25,e);G=null;return}
 if(E.loaded){G.mode='load';return}
 // portas de ligação
 if(E.sel.length||E.text)for(const f of framesShown()){const p=ports(f,view(spreadOf(f)));for(const k of ['out','in'])if(near(at,p[k])){G=null;loadPort(f,k);return}}
 if(E.tool==='link'){const f=pickText(L);G=null;if(f)loadPort(f,'out');else say('Clique primeiro numa caixa de texto.',true);return}
 if(E.tool==='text'){
  const q=posAt(e.clientX,e.clientY),fr=pickText(L);
  if(q&&fr){const F=flat(q.root);if(nc===2){let a=wordEdge(F,Math.min(F.len,q.pos+1),-1),b=a;const s=plain(F);while(b<s.length&&/[\p{L}\p{N}]/u.test(s[b]))b++;setText(q.root,a,Math.max(a,b))}else if(nc>2)setText(q.root,...paraRange(F,q.pos,q.pos));else setText(q.root,e.shiftKey&&E.text?.root===q.root?E.text.a:q.pos,q.pos);G.mode='textsel';G.root=q.root;E.sel=[fr];draw();return}
  if(fr){const s=D.stories.get(attr(fr,'ParentStory'));if(s){E.sel=[fr];setText(s,flat(s).len)}G=null;return}
  if(E.text)endText();G.mode='make';G.kind='TextFrame';return
 }
 if(E.tool!=='select'){G.mode='make';G.kind={image:'Rectangle',rect:'Rectangle',oval:'Oval',line:'GraphicLine'}[E.tool];return}
 // selecção
 if(E.sel.length===1&&!locked(E.sel[0])){const s=E.sel[0],r=rotHandle(s);if(r&&near(at,r)){G.mode='rotate';return}
  for(const [i,x,y] of handles(s).reverse())if(near(at,[x,y],7)){G.mode='resize';G.i=i;return}}
 if(nc===2){const d=pick(L,true);if(d?.localName==='TextFrame'){E.sel=[d];tool('text');const q=posAt(e.clientX,e.clientY),s=D.stories.get(attr(d,'ParentStory'));if(q)setText(q.root,q.pos);else if(s)setText(s,flat(s).len);G.mode='textsel';G.root=E.text?.root;return}
  if(d){E.sel=[d];draw();panelSoon();G=null;return}}
 const inside=E.sel.find(s=>hits2(L.sp,L.p,3/L.v.k,true).includes(s)&&s.parentElement?.localName==='Group'),t=inside||pick(L);
 if(!t){if(!e.shiftKey)E.sel=[];G.mode='marquee';draw();panelSoon();return}
 if(e.shiftKey){if(E.sel.includes(t))G.off=t;else E.sel=[...E.sel,t]}else if(!E.sel.includes(t))E.sel=[t];
 G.mode='move';draw();panelSoon()
});
const framesShown=()=>{const st=new Set(E.sel.map(e=>attr(e,'ParentStory')));if(E.text)st.add(attr(E.text.root.closest('Story'),'Self'));return viewList().flatMap(s=>figOf(s)?all(s,'TextFrame'):[]).filter(f=>st.has(attr(f,'ParentStory')))};
const pickText=L=>hits2(L.sp,L.p,2/L.v.k,true).find(e=>e.localName==='TextFrame');
main.addEventListener('pointermove',e=>{
 if(!E.on||!D?.figs)return;
 if(!G){if(E.loaded?.port&&!D.rendering){const f=pickText(locate(e));ovBusy=[];if(f&&f!==E.loaded.port){const v=view(spreadOf(f));ovBusy=[sv('polygon',{class:'tgt',points:corners(localBox(f),absM(f)).map(p=>toPx(v,p).join()).join(' ')})]}draw()}return}
 if(!G.moved&&near([e.clientX,e.clientY],G.start,3))return;G.moved=true;G.ev=e;
 if(!G.raf)G.raf=requestAnimationFrame(()=>{if(!G)return;G.raf=0;drag(G.ev)})
});
function rectFrom(e,L,line){
 const v=view(L.sp),c=cxy(e);let p=[(c[0]-v.x)/v.k,(c[1]-v.y)/v.k];const s=G.snap||(G.snap=snapper(L.sp));let a=L.p;
 if(!G.s0){const q=s([a[0]],[a[1]],v.k);G.s0=[a[0]+(q.x?.d||0),a[1]+(q.y?.d||0)]}a=G.s0;
 const q=s([p[0]],[p[1]],v.k);p=[p[0]+(q.x?.d||0),p[1]+(q.y?.d||0)];
 if(e.shiftKey){let dx=p[0]-a[0],dy=p[1]-a[1];if(line){const an=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4,r=Math.hypot(dx,dy);dx=r*Math.cos(an);dy=r*Math.sin(an)}else{const m=Math.max(Math.abs(dx),Math.abs(dy));dx=m*Math.sign(dx||1);dy=m*Math.sign(dy||1)}p=[a[0]+dx,a[1]+dy]}
 ovBusy=[line?sv('line',{class:'sel',x1:v.x+a[0]*v.k,y1:v.y+a[1]*v.k,x2:v.x+p[0]*v.k,y2:v.y+p[1]*v.k}):sv('rect',{class:'drag',x:v.x+Math.min(a[0],p[0])*v.k,y:v.y+Math.min(a[1],p[1])*v.k,width:Math.abs(p[0]-a[0])*v.k,height:Math.abs(p[1]-a[1])*v.k}),...snapLines(v,q)];
 if(line)return{x:a[0],y:a[1],x2:p[0],y2:p[1]};
 const r=boxOf([a,p]);say(`${fmt(r.w)} × ${fmt(r.h)} mm`);return r
}
function drag(e){
 if(G.mode==='pan'){main.scrollLeft=G.scroll[0]-(e.clientX-G.start[0]);main.scrollTop=G.scroll[1]-(e.clientY-G.start[1]);return}
 if(G.mode==='textsel'){const q=posAt(e.clientX,e.clientY,G.root);if(q&&E.text&&q.pos!==E.text.f){E.text.f=q.pos;draw()}return}
 if(G.mode==='make'||(G.mode==='load')){G.r=rectFrom(e,G.L,G.kind==='GraphicLine');draw();return}
 if(G.mode==='marquee'){G.r=rectFrom(e,{...G.L},false);draw();return}
 const v=view(G.L.sp),c=cxy(e),p=[(c[0]-v.x)/v.k,(c[1]-v.y)/v.k];let d=[p[0]-G.L.p[0],p[1]-G.L.p[1]];
 if(G.mode==='move'){
  const mv=E.sel.filter(x=>!locked(x));if(!mv.length){say('Objecto bloqueado.',true);return}
  if(!G.b){G.b=bounds();G.snap=snapper(G.L.sp)}
  if(e.shiftKey)Math.abs(d[0])>Math.abs(d[1])?d[1]=0:d[0]=0;
  const b=G.b,s=G.snap([b.x+d[0],b.x+b.w/2+d[0],b.x+b.w+d[0]],[b.y+d[1],b.y+b.h/2+d[1],b.y+b.h+d[1]],v.k);if(!e.shiftKey||d[0])d[0]+=s.x?.d||0;if(!e.shiftKey||d[1])d[1]+=s.y?.d||0;
  G.d=d;G.copy=e.altKey;ovBusy=snapLines(v,s);
  for(const x of mv){const w=wrapperOf(x);if(w&&!G.copy)w.style.transform=css(moved(x,d));const V=view(spreadOf(x));if(V)ovBusy.push(sv('polygon',{class:'drag',points:corners(localBox(x),mul([1,0,0,1,...d],absM(x))).map(q=>toPx(V,q).join()).join(' ')}))}
  say(`Δ ${fmt(d[0])} × ${fmt(d[1])} mm${G.copy?' · copiar':''}`);draw();return
 }
 const s=E.sel[0],M=absM(s),b=localBox(s);
 if(G.mode==='rotate'){const o=apply(M,b.x+b.w/2,b.y+b.h/2),a0=Math.atan2(G.L.p[1]-o[1],G.L.p[0]-o[0]);let a=Math.atan2(p[1]-o[1],p[0]-o[0])-a0;const cur=Math.atan2(M[1],M[0]);if(e.shiftKey)a=Math.round((cur+a)/(Math.PI/12))*Math.PI/12-cur;G.T=rotated(s,a);const w=wrapperOf(s);if(w)w.style.transform=css(G.T);ovBusy=[sv('polygon',{class:'drag',points:corners(b,mul(parentM(s),G.T)).map(q=>toPx(v,q).join()).join(' ')})];say(`${(-(cur+a)*180/Math.PI).toFixed(1)}°`);draw();return}
 if(G.mode==='resize'){
  const[hx,hy]=HANDLES[G.i];if(!G.snap)G.snap=snapper(G.L.sp);const straight=Math.abs(M[1])<1e-6&&Math.abs(M[2])<1e-6;let q=p,sn={};if(straight){sn=G.snap(hx!==.5?[p[0]]:[],hy!==.5?[p[1]]:[],v.k);q=[p[0]+(sn.x?.d||0),p[1]+(sn.y?.d||0)]}
  const l=apply(inv(M),...q);let x0=b.x,x1=b.x+b.w,y0=b.y,y1=b.y+b.h;const line=s.localName==='GraphicLine',mn=line?0:4;if(hx===0)x0=Math.min(l[0],x1-mn);if(hx===1)x1=Math.max(l[0],x0+mn);if(hy===0)y0=Math.min(l[1],y1-mn);if(hy===1)y1=Math.max(l[1],y0+mn);
  if(e.shiftKey&&b.w&&b.h){const k=hx===.5?(y1-y0)/b.h:hy===.5?(x1-x0)/b.w:Math.max((x1-x0)/b.w,(y1-y0)/b.h),w=b.w*k,H=b.h*k;if(hx===0)x0=x1-w;else x1=x0+w;if(hy===0)y0=y1-H;else y1=y0+H}
  G.nb={x:x0,y:y0,w:x1-x0,h:y1-y0};G.scale=mod(e);ovBusy=[sv('polygon',{class:'drag',points:corners(G.nb,M).map(q=>toPx(v,q).join()).join(' ')}),...snapLines(v,sn)];const sc=[Math.hypot(M[0],M[1]),Math.hypot(M[2],M[3])];say(`${fmt(G.nb.w*sc[0])} × ${fmt(G.nb.h*sc[1])} mm`);draw()
 }
}
const moved=(e,d)=>{const P=inv(parentM(e)),T=mat(attr(e,'ItemTransform'));return[T[0],T[1],T[2],T[3],T[4]+P[0]*d[0]+P[2]*d[1],T[5]+P[1]*d[0]+P[3]*d[1]]};
const setT=(e,T)=>e.setAttribute('ItemTransform',matS(T));
function rotated(e,a){const b=localBox(e),T=mat(attr(e,'ItemTransform')),o=apply(T,b.x+b.w/2,b.y+b.h/2),c=Math.cos(a),s=Math.sin(a);return mul([1,0,0,1,...o],mul([c,s,-s,c,0,0],mul([1,0,0,1,-o[0],-o[1]],T)))}
/* Redimensiona no espaço local; content: escala também a imagem ou o conteúdo. */
function resize2(e,nb,content){
 const b=localBox(e),sx=b.w?nb.w/b.w:1,sy=b.h?nb.h/b.h:1,S=[sx,0,0,sy,nb.x-b.x*sx,nb.y-b.y*sy];
 if(e.localName==='Group'){setT(e,mul(mat(attr(e,'ItemTransform')),S));return}
 for(const p of all(kids(kids(e,'Properties')[0],'PathGeometry')[0],'PathPointType'))for(const k of ['Anchor','LeftDirection','RightDirection'])if(p.hasAttribute(k)){const q=apply(S,...xy(attr(p,k)));p.setAttribute(k,n3(q[0])+' '+n3(q[1]))}
 if(content)for(const c of e.children)if(GRAPHICS.has(c.localName)||INLINE.has(c.localName))setT(c,mul(S,mat(attr(c,'ItemTransform'))))
}
main.addEventListener('pointerup',e=>{
 if(!G)return;const g=G;cancelAnimationFrame(g.raf);if(g.moved&&g.mode)drag(e);G=null;const drop=()=>{ovBusy=[];draw();hint()};
 if(g.mode==='make'){
  if(!g.moved||(g.kind!=='GraphicLine'&&(g.r.w<3||g.r.h<3))){if(E.tool==='text')E.sel=[];drop();return}
  ovBusy=[];const o={TextFrame:{},Oval:{stroke:'Color/Black',weight:1},GraphicLine:{stroke:'Color/Black',weight:1}}[g.kind]||(E.tool==='image'?{graphic:true}:{stroke:'Color/Black',weight:1});
  const n=attempt(()=>addItem(g.L.sp,g.kind,g.r,o));if(!n)return;E.sel=[n];
  if(g.kind==='TextFrame')settle().then(()=>setText(D.stories.get(attr(n,'ParentStory')),0));else tool('select');hint();return}
 if(g.mode==='load'){ovBusy=[];placeLoaded(g,e);return}
 if(g.mode==='marquee'){if(g.moved){const r=g.r,L=[...g.L.sp.children].filter(x=>INLINE.has(x.localName)&&attr(x,'Visible')!=='false'&&!D.hiddenLayers.has(attr(x,'ItemLayer'))).filter(x=>{const b=outer(x);return b.x<r.x+r.w&&b.x+b.w>r.x&&b.y<r.y+r.h&&b.y+b.h>r.y});E.sel=e.shiftKey?[...new Set([...E.sel,...L])]:L;panelSoon()}drop();return}
 if(g.mode==='textsel'){panelSoon();return}
 if(!g.moved||!E.sel.length){if(g.off){E.sel=E.sel.filter(x=>x!==g.off);panelSoon()}drop();return}
 if(g.mode==='move'&&g.d){const mv=E.sel.filter(x=>!locked(x)),to=locate(e).sp;
  attempt(()=>{const out=[];for(const x of mv){const from=spreadOf(x);if(g.copy){out.push(cloneItem(x,from,...g.d));continue}
    if(to!==from&&x.parentElement===from&&g.L.sp===from){const a=view(from),b=view(to),T=mul([1,0,0,1,...g.d],mat(attr(x,'ItemTransform'))),px=toPx(a,[T[4],T[5]]);setT(x,[T[0],T[1],T[2],T[3],(px[0]-b.x)/b.k,(px[1]-b.y)/b.k]);to.append(x)}else setT(x,moved(x,g.d));out.push(x)}E.sel=out})}
 if(g.mode==='rotate'&&g.T)attempt(()=>setT(E.sel[0],g.T));
 if(g.mode==='resize'&&g.nb)attempt(()=>resize2(E.sel[0],g.nb,g.scale||E.sel[0].localName==='Group'));
 drop();panelSoon()
});
main.addEventListener('pointercancel',()=>{G=null;ovBusy=[];draw()});

/* ---------- cursor carregado: ligações, imagens e texto importado ---------- */
function loadPort(f,k){
 if(k==='out'&&attr(f,'NextTextFrame')!=='n'&&lastClick.n===2){attempt(()=>unlinkAfter(f));E.loaded=null;hint();return}
 E.loaded={port:f,k};endTextSoft();E.sel=[f];draw();hint()}
const endTextSoft=()=>{E.text=null;ime.blur()};
async function placeLoaded(g,e){
 const l=E.loaded,L=g.L;let r=g.moved&&g.r.w>5&&g.r.h>5?g.r:null;
 if(l.port){
  const t=!r&&pickText(L);
  if(t){if(attempt(()=>{l.k==='out'?linkFrames(l.port,t):linkFrames(t,l.port);return true})){E.sel=[t];E.loaded=null;tool('select');say('Caixas ligadas: o texto passa agora de uma para a outra.')}return}
  r=r||marginRect(L.sp,pageAt(L.sp,L.p));
  const n=attempt(()=>{const n=addItem(L.sp,'TextFrame',r,{cols:r.cols,gutter:r.gutter});l.k==='out'?linkFrames(l.port,n):linkFrames(n,l.port);return n});if(n){E.sel=[n];E.loaded=null;tool('select')}return}
 if(l.image){
  const fr=!r&&hits2(L.sp,L.p,2/L.v.k,true).find(x=>['Rectangle','Oval','Polygon'].includes(x.localName)&&(attr(x,'ContentType')==='GraphicType'||all(x,'*').some(y=>GRAPHICS.has(y.localName))));
  attempt(()=>{let f=fr;const m=l.image;if(!f){let w=m.w,H=m.h;const mr=marginRect(L.sp,pageAt(L.sp,L.p)),k=Math.min(1,mr.w/w,mr.h/H);w*=k;H*=k;if(r){const q=Math.min(r.w/w,r.h/H);w*=q;H*=q;r={x:r.x,y:r.y,w,h:H}}f=addItem(L.sp,'Rectangle',r||{x:L.p[0],y:L.p[1],w,h:H},{graphic:true})}
   putImage(f,m);E.sel=[f]});E.loaded=null;tool('select');return}
 if(l.paras){
  const t=!r&&pickText(L),auto=e.shiftKey;let story;
  attempt(()=>{const f=t||addItem(L.sp,'TextFrame',r||marginRect(L.sp,pageAt(L.sp,L.p)),{});story=attr(f,'ParentStory');fillStory(story,l.paras);E.sel=[f]});
  E.loaded=null;tool('select');if(story){await settle();if(auto)await autoflow(story);else if(D.flow.get(story)?.over)say('O texto não cabe todo. Use «Fluir automaticamente» no painel para criar as páginas necessárias.',true)}}
}
function fillStory(id,paras){
 const S=D.stories.get(id),F=flat(S),def=F.len?attr(lastPSR(S),'AppliedParagraphStyle'):[...D.styles.keys()].find(k=>k==='ParagraphStyle/Corpo')||(lastPSR(S)&&attr(lastPSR(S),'AppliedParagraphStyle'))||baseStyle(),ps=toRanges(S.ownerDocument,paras,def);
 if(!F.len)for(const x of [...S.children])if(x.localName==='ParagraphStyleRange')x.remove();
 if(F.len&&F.items.at(-1).k!=='b')insertNodes(S,F.len,[X(S.ownerDocument,'Br')]);S.append(...ps)
}
function putImage(f,m){for(const c of [...f.children])if(GRAPHICS.has(c.localName))c.remove();f.setAttribute('ContentType','GraphicType');f.append(imageItem(f.ownerDocument,m.name,m.mime,m.b64,m.w,m.h,I));fit(f,'fit')}
function fit(f,how){
 const g=[...f.children].find(c=>GRAPHICS.has(c.localName));if(!g)return;const gb=kids(kids(g,'Properties')[0],'GraphicBounds')[0],L=num(attr(gb,'Left')),T=num(attr(gb,'Top')),w=num(attr(gb,'Right'))-L,H=num(attr(gb,'Bottom'))-T,b=localBox(f),M=mat(attr(g,'ItemTransform'));
 let sx=Math.hypot(M[0],M[1])||1,sy=Math.hypot(M[2],M[3])||1;if(how==='fit')sx=sy=Math.min(b.w/w,b.h/H);if(how==='fill')sx=sy=Math.max(b.w/w,b.h/H);if(how==='stretch'){sx=b.w/w;sy=b.h/H}
 if(how==='frame'){const c=boxOf([[L,T],[L+w,T+H]].map(p=>apply(M,...p)));const saved=attr(g,'ItemTransform');resize2(f,c,false);g.setAttribute('ItemTransform',saved);return}
 setT(g,[sx,0,0,sy,b.x+b.w/2-(L+w/2)*sx,b.y+b.h/2-(T+H/2)*sy])
}
const b64=buf=>{const u=new Uint8Array(buf);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)};
async function readImage(f){
 if(/\.pdf$/i.test(f.name)){const buf=await f.arrayBuffer(),d=await window.pdfjsLib.getDocument({data:new Uint8Array(buf.slice(0)),isEvalSupported:false,verbosity:0}).promise,v=(await d.getPage(1)).getViewport({scale:1});return{name:f.name,mime:'application/pdf',b64:b64(buf),w:v.width,h:v.height}}
 const im=new Image();im.src=URL.createObjectURL(f);await im.decode();let mime=f.type,data;const w=im.naturalWidth||300,H=im.naturalHeight||300;let name=f.name;
 if(mime==='image/webp'){const c=h('canvas');c.width=w;c.height=H;c.getContext('2d').drawImage(im,0,0);data=await (await new Promise(r=>c.toBlob(r,'image/png'))).arrayBuffer();mime='image/png';name=name.replace(/\.\w+$/,'.png')}else data=await f.arrayBuffer();
 const k=mime==='image/svg+xml'?.75:72/Math.min(300,Math.max(72,w/6));return{name,mime,b64:b64(data),w:w*k,h:H*k}
}
$('imgFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const image=await readImage(f);const s=E.sel[0];if(E.sel.length===1&&['Rectangle','Oval','Polygon'].includes(s.localName)){attempt(()=>putImage(s,image));return}tool('select');E.loaded={image};hint()}catch(x){console.error(x);say('Não foi possível ler essa imagem.',true)}};
$('txtFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const paras=await readText(f);const s=E.sel.length===1&&E.sel[0].localName==='TextFrame'&&storyEmpty(attr(E.sel[0],'ParentStory'))?attr(E.sel[0],'ParentStory'):null;endTextSoft();if(s){attempt(()=>fillStory(s,paras));await settle();await autoflow(s);return}tool('select');E.loaded={paras};hint()}catch(x){console.error(x);say('Não foi possível ler esse texto: '+x.message,true)}};
/* Acrescenta páginas com caixas ligadas até caber todo o texto. */
async function autoflow(id){
 if(D.view==='masters')return say('Só disponível nas páginas do documento.',true);
 const key='#flow'+Date.now();let added=0;await settle();
 for(let k=0;k<14;k++){
  const o=D.flow.get(id)?.over;if(!o)break;say('A criar páginas… '+added);
  const fr=viewList().flatMap(s=>all(s,'TextFrame')).filter(f=>attr(f,'ParentStory')===id);if(!fr.length)break;const tail=chainEls(fr[0]).at(-1),used=fr.length,done=Math.max(1,o.n-o.rest);
  const need=Math.min(150,added||used>1?Math.max(1,Math.ceil(o.rest/(done/used)*.98)):Math.max(1,Math.min(6,Math.ceil(o.rest/done))));
  if(attempt(()=>{const sp=spreadOf(tail),b=outer(tail),pg=pageAt(sp,[b.x+b.w/2,b.y+b.h/2]).el,made=insertPages(allPages().indexOf(pg),need);let prev=tail;
   const cols=attr(kids(tail,'TextFramePreference')[0],'TextColumnCount');
   for(const p of made){const s=p.closest('Spread'),r=pageRect(p),m=kids(p,'MarginPreference')[0],g=x=>num(attr(m,x)),right=!isLeft(r),l=right?g('Left'):g('Right'),q=right?g('Right'):g('Left');
    const f=addItem(s,'TextFrame',{x:r.x+l,y:r.y+g('Top'),w:r.w-l-q,h:r.h-g('Top')-g('Bottom')},{cols,story:id});prev.setAttribute('NextTextFrame',attr(f,'Self'));f.setAttribute('PreviousTextFrame',attr(prev,'Self'));prev=f}
   return true},key)!==true)return;
  added+=need;await settle()
 }
 // retira as páginas a mais que ficaram vazias
 const rec=D.flow.get(id)?.rec||[],emptyFr=new Set();for(let i=rec.length-1;i>0&&emptyFr.size<added;i--){if(firstIn(rec[i].u))break;emptyFr.add(rec[i].u.fr.id)}
 if(emptyFr.size)attempt(()=>{const els=[...emptyFr].map(findItem).filter(Boolean),pgs=new Set(els.map(f=>{const s=spreadOf(f),b=outer(f);return pageAt(s,[b.x+b.w/2,b.y+b.h/2]).el}));added-=pgs.size;deletePages(pgs)},key);
 await settle();say(D.flow.get(id)?.over?'Ainda há texto em excesso.':added>0?`Texto composto: ${added} página(s) acrescentada(s).`:'O texto já cabia nas caixas existentes.',!!D.flow.get(id)?.over)
}

/* ---------- objectos ---------- */
const topSel=()=>E.sel.filter(e=>!locked(e));
const removeSel=()=>{const l=topSel();if(!l.length)return;attempt(()=>l.forEach(removeItem));E.sel=[];draw();panelSoon()};
function order(how){attempt(()=>{for(const e of how==='front'||how==='fwd'?E.sel:[...E.sel].reverse()){const p=e.parentElement,s=[...p.children].filter(x=>INLINE.has(x.localName)),i=s.indexOf(e);if(how==='front')p.append(e);if(how==='back'&&i>0)s[0].before(e);if(how==='fwd'&&s[i+1])s[i+1].after(e);if(how==='bwd'&&i>0)s[i-1].before(e)}})}
function group(){const l=topSel();if(l.length<2||l.some(e=>e.parentElement!==l[0].parentElement))return say('Seleccione dois ou mais objectos do mesmo spread.',true);const p=l[0].parentElement,ord=[...p.children].filter(e=>l.includes(e));attempt(()=>{const g=X(p.ownerDocument,'Group',{Self:newId(),AppliedObjectStyle:'ObjectStyle/$ID/[None]',Visible:'true',Name:'$ID/',ItemLayer:attr(ord[0],'ItemLayer')||activeLayer(),Locked:'false',ItemTransform:'1 0 0 1 0 0'},wrapPref(p.ownerDocument));ord.at(-1).after(g);g.append(...ord);E.sel=[g]})}
function ungroup(){attempt(()=>{const out=[];for(const g of E.sel){if(g.localName!=='Group'){out.push(g);continue}const T=mat(attr(g,'ItemTransform'));for(const c of [...g.children])if(INLINE.has(c.localName)){setT(c,mul(T,mat(attr(c,'ItemTransform'))));g.before(c);out.push(c)}g.remove()}E.sel=out})}
function align(k){const l=topSel();if(!l.length)return;const sp=spreadOf(l[0]);let B;if(l.length>1)B=bounds();else{const b=outer(l[0]);B=marginRect(sp,pageAt(sp,[b.x+b.w/2,b.y+b.h/2]))}
 attempt(()=>{for(const e of l){const b=outer(e),d=[0,0];if(k==='l')d[0]=B.x-b.x;if(k==='c')d[0]=B.x+B.w/2-b.x-b.w/2;if(k==='r')d[0]=B.x+B.w-b.x-b.w;if(k==='t')d[1]=B.y-b.y;if(k==='m')d[1]=B.y+B.h/2-b.y-b.h/2;if(k==='b')d[1]=B.y+B.h-b.y-b.h;setT(e,moved(e,d))}})}
let clip=[];
const copySel=()=>{clip=E.sel.map(e=>({e:e.cloneNode(true),sp:attr(spreadOf(e),'Self'),M:absM(e)}))};
function pasteSel(d=12){if(!clip.length)return;const cur=currentSpread();attempt(()=>{E.sel=clip.map(c=>{const n=cloneItem(c.e,cur);setT(n,c.M);shiftItem(n,d,d);return n})});clip.forEach(c=>{c.M=mul([1,0,0,1,d,d],c.M)})}
function currentSpread(){const b=main.getBoundingClientRect();return locate({clientX:b.left+b.width/2,clientY:b.top+b.height/2}).sp}
function zoomBy(k,e){const b=main.getBoundingClientRect(),x=(e?.clientX??b.left+b.width/2),y=(e?.clientY??b.top+b.height/2),c=canvas.getBoundingClientRect(),r=[(x-c.left)/c.width,(y-c.top)/c.height],z=Math.min(6,Math.max(.08,zoomNow*k)),v=Math.round(z*100)+'%';
 const s=$('zoom');let o=[...s.options].find(o=>o.dataset.x);if(!o){o=new Option('');o.dataset.x=1;s.append(o)}o.value=o.textContent=v;s.value=v;resize();const n=canvas.getBoundingClientRect();main.scrollLeft+=n.left+r[0]*n.width-x;main.scrollTop+=n.top+r[1]*n.height-y;draw()}
main.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();zoomBy(Math.exp(-e.deltaY*.002),e)},{passive:false});
hooks.zoom=()=>draw();

/* ---------- formatação ---------- */
function textTarget(){
 if(E.text){const F=flat(E.text.root),sel=lo()<hi();return{root:E.text.root,a:lo(),b:hi(),sel,fmt:formatAt(E.text.root,lo(),sel),n:F.len}}
 const f=E.sel.find(e=>e.localName==='TextFrame'),s=f&&D.stories.get(attr(f,'ParentStory'));return s?{root:s,a:0,b:flat(s).len,sel:true,whole:true,fmt:formatAt(s,0,true)}:null
}
const setChar=o=>{const t=textTarget();if(!t)return;if(!t.sel){E.pend={...E.pend,...o};panelSoon();ime.focus({preventScroll:true});say('O formato aplica-se ao texto que escrever a seguir.');return}attempt(()=>applyChar(t.root,t.a,t.b,o));if(E.text)ime.focus({preventScroll:true})};
const setPara=o=>{const t=textTarget();if(!t)return;attempt(()=>applyPara(t.root,t.a,t.b,o));if(E.text)ime.focus({preventScroll:true})};
const curChar=()=>({...textTarget()?.fmt.char,...E.pend});
const toggle=(k,on='true',off='false')=>setChar({[k]:curChar()[k]===on?off:on});
function toggleStyle(w){const s=curChar().FontStyle||'Regular',f=fontFace(s);let b=f.w>=600,i=f.i;if(w==='Bold')b=!b;else i=!i;setChar({FontStyle:[b&&'Bold',i&&'Italic'].filter(Boolean).join(' ')||'Regular'})}
function clearOver(){const t=textTarget();if(!t)return;const keep=new Set(['AppliedParagraphStyle','AppliedCharacterStyle','AppliedConditions','ParagraphBreakType']),strip=e=>{const o={};for(const a of e.attributes)if(!keep.has(a.name))o[a.name]=null;for(const p of propsEl(e)?.children||[])o[p.localName]=null;return o};attempt(()=>{const[a,b]=paraRange(flat(t.root),t.a,t.b);applyPara(t.root,a,b,strip);applyChar(t.root,a,b,strip)})}

/* ---------- painéis ---------- */
const fmt=v=>String(+(v*25.4/72).toFixed(2)).replace('.',',');
const parseN=s=>{const m=/^\s*(-?[\d.,]+)\s*(mm|cm|pt|p|in)?\s*$/i.exec(s);if(!m)return null;const v=parseFloat(m[1].replace(',','.'));return Number.isFinite(v)?[v,(m[2]||'').toLowerCase()]:null};
const K={mm:MM,cm:MM*10,pt:1,p:12,in:72};
const parseMm=s=>{const r=parseN(s);return r&&r[0]*(K[r[1]]||MM)},parsePt=s=>{const r=parseN(s);return r&&r[0]*(K[r[1]]||1)};
let fid=0;
const wrapF=(label,ctl,c='')=>{ctl.dataset.k=label+'·'+(fid++);return h('label',{class:'f '+c},label,ctl)};
const F={
 mm:(l,v,set,c)=>wrapF(l,h('input',{value:v==null?'':fmt(v),inputmode:'decimal',onchange:e=>{const x=parseMm(e.target.value);x==null?panelSoon():set(x)}}),c),
 num:(l,v,set,c,dflt)=>wrapF(l,h('input',{value:v==null||v===''?'':String(+(+v).toFixed(3)).replace('.',','),placeholder:dflt||'',inputmode:'decimal',onchange:e=>{const t=e.target.value.trim();if(!t&&dflt)return set(null);const x=parsePt(t);x==null?panelSoon():set(x)}}),c),
 text:(l,v,set,c,list)=>wrapF(l,h('input',{value:v||'',list,onchange:e=>e.target.value.trim()&&set(e.target.value.trim())}),c),
 sel:(l,v,opts,set,c)=>wrapF(l,h('select',{onchange:e=>set(e.target.value)},...(opts.some(o=>o[0]===v)?[]:[[v??'',v==null?'—':styleName(v)]]).concat(opts).map(([k,t])=>h('option',{value:k,selected:k===v},t))),c),
 chk:(l,v,set,c='w')=>{const i=h('input',{type:'checkbox',checked:!!v,onchange:e=>set(e.target.checked)});i.dataset.k=l;return h('label',{class:'f c '+c},i,l)},
 color:(l,v,set,c='w')=>{const s=h('select',{onchange:e=>set(e.target.value)},...swatches(v).map(([k,t])=>h('option',{value:k,selected:k===v,style:k!=='Swatch/None'?`background:${color(k)||'#fff'};color:${dark(k)?'#fff':'#000'}`:''},t)));s.dataset.k=l;return h('div',{class:'f '+c},l,h('div',{class:'pair'},h('span',{style:`width:26px;border:1px solid #b8c4bf;border-radius:5px;background:${color(v)||'linear-gradient(135deg,#fff 46%,#d3261d 47%,#d3261d 53%,#fff 54%)'}`}),s,h('button',{title:'Nova cor','aria-label':'Nova cor para '+l,onclick:()=>newColor(set)},'+')))}
};
const dark=k=>{const m=/(\d+),(\d+),(\d+)/.exec(color(k)||'');return m&&(+m[1]*.3+m[2]*.59+m[3]*.11)<130};
const swatches=v=>{const o=[['Swatch/None','Nenhuma']];for(const [k,e] of D.colors)if((e.localName==='Color'&&attr(e,'Visible')!=='false'&&!/Registration$/.test(k))||['Tint','Gradient'].includes(e.localName)&&attr(e,'Visible')!=='false')o.push([k,({'Color/Black':'Preto','Color/Paper':'Papel'})[k]||attr(e,'Name')||k]);if(v&&!o.some(x=>x[0]===v))o.push([v,D.colors.has(v)?attr(D.colors.get(v),'Name')||v:v]);return o};
const btn=(t,fn,o={})=>h('button',{onclick:fn,...o},t),bar=(...b)=>h('div',{class:'bar'},...b),sec=(t,...c)=>h('section',{},h('h4',{},t),...c),grid=(...c)=>h('div',{class:'g'},...c);
const styleOpts=k=>[...D.styles.keys()].filter(x=>x.startsWith(k+'/')).map(x=>[x,styleName(x)]).sort((a,b)=>a[1].localeCompare(b[1],'pt'));
const JOPT=[['LeftAlign','Esquerda'],['CenterAlign','Centro'],['RightAlign','Direita'],['LeftJustified','Justificado'],['CenterJustified','Justificado, última ao centro'],['RightJustified','Justificado, última à direita'],['FullyJustified','Justificado total'],['ToBindingSide','Para a lombada'],['AwayFromBindingSide','Afastado da lombada']];
const START=[['Anywhere','Em qualquer lugar'],['NextColumn','Na coluna seguinte'],['NextFrame','Na caixa seguinte'],['NextPage','Na página seguinte'],['NextOddPage','Na página ímpar seguinte'],['NextEvenPage','Na página par seguinte']];
function fonts(){const s=new Set([...D.fonts,...userFonts.map(f=>f.family)]);for(const k of ['Minion Pro','Times New Roman','Georgia','Garamond','Arial','Helvetica','Verdana','Courier New'])s.add(k);let d=$('fontList');if(!d){d=h('datalist',{id:'fontList'});document.body.append(d)}d.replaceChildren(...[...s].sort().map(f=>h('option',{value:f})))}
/* Campos de carácter e de parágrafo; servem tanto para o texto seleccionado como para os estilos. */
function charFields(p,set){fonts();return[grid(F.text('Tipo de letra',p.AppliedFont,v=>set({AppliedFont:v}),'w','fontList'),
 F.sel('Estilo da letra',p.FontStyle||'Regular',['Regular','Italic','Bold','Bold Italic','Light','Medium','Semibold'].map(x=>[x,x]),v=>set({FontStyle:v}),'w'),
 F.num('Corpo (pt)',num(p.PointSize,12),v=>set({PointSize:n3(Math.max(.1,v))})),F.num('Entrelinha (pt)',p.Leading==='Auto'||p.Leading==null?null:num(p.Leading),v=>set({Leading:v==null?'Auto':n3(v)}),'','auto'),
 F.num('Espacejamento',num(p.Tracking),v=>set({Tracking:n3(v)})),F.sel('Caixa',p.Capitalization||'Normal',[['Normal','Normal'],['AllCaps','Maiúsculas'],['SmallCaps','Versaletes']],v=>set({Capitalization:v})),F.color('Cor do texto',p.FillColor||'Color/Black',v=>set({FillColor:v})))]}
function paraFields(p,set){return[grid(F.sel('Alinhamento',p.Justification||'LeftAlign',JOPT,v=>set({Justification:v}),'w'),
 F.mm('Recuo 1.ª linha (mm)',num(p.FirstLineIndent),v=>set({FirstLineIndent:n3(v)})),F.mm('Recuo esquerdo',num(p.LeftIndent),v=>set({LeftIndent:n3(v)})),F.mm('Recuo direito',num(p.RightIndent),v=>set({RightIndent:n3(v)})),F.num('Capitular (linhas)',num(p.DropCapLines)||null,v=>set({DropCapLines:Math.round(v||0),DropCapCharacters:v>1?Math.max(1,num(p.DropCapCharacters)):0}),'','0'),
 F.mm('Espaço antes',num(p.SpaceBefore),v=>set({SpaceBefore:n3(v)})),F.mm('Espaço depois',num(p.SpaceAfter),v=>set({SpaceAfter:n3(v)})),
 F.sel('Lista',p.BulletsAndNumberingListType||'NoList',[['NoList','Sem lista'],['BulletList','Marcas'],['NumberedList','Numerada']],v=>set(v==='NoList'?{BulletsAndNumberingListType:v}:{BulletsAndNumberingListType:v,LeftIndent:num(p.LeftIndent)||18,FirstLineIndent:num(p.LeftIndent)?p.FirstLineIndent||0:-18}),'w'),
 F.sel('Começar parágrafo',p.StartParagraph||'Anywhere',START,v=>set({StartParagraph:v}),'w'),
 F.chk('Hifenização',p.Hyphenation==='true',v=>set({Hyphenation:String(v)})),F.chk('Manter com o seguinte',num(p.KeepWithNext)>0,v=>set({KeepWithNext:v?1:0})),F.chk('Não dividir o parágrafo',p.KeepLinesTogether==='true'&&p.KeepAllLinesTogether==='true',v=>set({KeepLinesTogether:String(v),KeepAllLinesTogether:String(v)})),F.chk('Alinhar à grelha de base',p.GridAlignment==='AlignBaseline',v=>set({GridAlignment:v?'AlignBaseline':'None'})))]}
function textPanel(){
 const t=textTarget(),p=curChar(),P=t.fmt.para,sid=attr(t.fmt.psr,'AppliedParagraphStyle'),cid=attr(t.fmt.csr,'AppliedCharacterStyle'),on=(l,a,fn,ti)=>btn(l,fn,{'aria-pressed':String(!!a),title:ti}),f=fontFace(p.FontStyle);
 return[sec(t.whole?'Texto (toda a história)':'Texto',grid(F.sel('Estilo de parágrafo',sid,styleOpts('ParagraphStyle'),v=>setPara({AppliedParagraphStyle:v}),'w'),F.sel('Estilo de carácter',cid,styleOpts('CharacterStyle'),v=>setChar({AppliedCharacterStyle:v}),'w')),
  bar(on('B',f.w>=600,()=>toggleStyle('Bold'),'Negrito (Ctrl+B)'),on('I',f.i,()=>toggleStyle('Italic'),'Itálico (Ctrl+I)'),on('U',p.Underline==='true',()=>toggle('Underline'),'Sublinhado (Ctrl+U)'),on('S',p.StrikeThru==='true',()=>toggle('StrikeThru'),'Riscado'),on('x²',p.Position==='Superscript',()=>toggle('Position','Superscript','Normal'),'Superior'),on('x₂',p.Position==='Subscript',()=>toggle('Position','Subscript','Normal'),'Inferior')),
  bar(btn('Limpar formatação local',clearOver,{title:'Volta ao formato definido pelos estilos'}))),sec('Carácter',...charFields(p,setChar)),sec('Parágrafo',...paraFields(P,setPara))]
}
function insertPanel(){
 const at=nodes=>{const T=E.text;attempt(()=>{let a=lo();if(hi()>a)deleteRange(T.root,a,hi());const doc=T.root.ownerDocument,n=nodes(doc,a);insertNodes(T.root,a,n);T.a=T.f=a+n.length});ime.focus({preventScroll:true})};
 const pageNo=doc=>{const c=X(doc,'Content');c.append(doc.createProcessingInstruction('ACE','18'));return[c]};
 const brk=type=>{const T=E.text;attempt(()=>{const a=lo();if(hi()>a)deleteRange(T.root,a,hi());const doc=T.root.ownerDocument,{psr,ref}=splitCSR(T.root,a),c=newCSR(doc,formatAt(T.root,a).csr);c.setAttribute('ParagraphBreakType',type);c.append(X(doc,'Br'));psr.insertBefore(c,ref);T.a=T.f=a+1});ime.focus({preventScroll:true})};
 return sec('Inserir no texto',bar(btn('Número de página',()=>at(pageNo)),btn('Nota de rodapé',footnoteIns,{disabled:E.text.root.localName!=='Story'}),btn('Tabela…',tableIns,{disabled:E.text.root.localName!=='Story'}),btn('Quebra de página',()=>brk('NextPage')),btn('Quebra de coluna',()=>brk('NextColumn')),btn('Quebra de caixa',()=>brk('NextFrame'))))
}
function footnoteIns(){
 const T=E.text,st=D.styles.has('ParagraphStyle/Nota de rodapé')?'ParagraphStyle/Nota de rodapé':attr(formatAt(T.root,T.f).psr,'AppliedParagraphStyle');let fn;
 attempt(()=>{const doc=T.root.ownerDocument,c=X(doc,'Content');c.append(doc.createProcessingInstruction('ACE','4'),'\t');fn=X(doc,'Footnote',{},X(doc,'ParagraphStyleRange',{AppliedParagraphStyle:st},X(doc,'CharacterStyleRange',{AppliedCharacterStyle:NO_CS},c)));insertNodes(T.root,hi(),[fn])});
 if(fn)settle().then(()=>setText(fn,flat(fn).len))
}
async function tableIns(){
 const T=E.text,v=await ask('Inserir tabela',[{k:'r',l:'Linhas',v:4},{k:'c',l:'Colunas',v:3},{k:'h',l:'Primeira linha como cabeçalho',t:'chk',v:true}],'Inserir');if(!v)return;const R=Math.min(200,Math.max(1,parseInt(v.r)||1)),C=Math.min(30,Math.max(1,parseInt(v.c)||1));
 const u=D.flow.get(attr(T.root,'Self'))?.rec?.[0]?.u,w=((u?u.flow.offsetWidth/PT:300)-1)/C;let tb;
 attempt(()=>{const doc=T.root.ownerDocument,id=newId(),F=flat(T.root),p=T.f,l=itemBefore(F,p),st=attr(formatAt(T.root,p).psr,'AppliedParagraphStyle'),cell=(c,r)=>X(doc,'Cell',{Self:id+'i'+(r*C+c),Name:c+':'+r,RowSpan:1,ColumnSpan:1,AppliedCellStyle:'CellStyle/$ID/[None]',TextTopInset:4,TextLeftInset:4,TextBottomInset:4,TextRightInset:4,...(v.h&&r===0?{FillColor:'Color/Black',FillTint:12}:{})},X(doc,'ParagraphStyleRange',{AppliedParagraphStyle:st,FirstLineIndent:0,Justification:'LeftAlign'},X(doc,'CharacterStyleRange',{AppliedCharacterStyle:NO_CS},X(doc,'Content'))));
  const rng=n=>Array.from({length:n},(_,i)=>i);tb=X(doc,'Table',{Self:id,HeaderRowCount:v.h&&R>1?1:0,FooterRowCount:0,BodyRowCount:R-(v.h&&R>1?1:0),ColumnCount:C,AppliedTableStyle:D.styles.has('TableStyle/$ID/[Basic Table]')?'TableStyle/$ID/[Basic Table]':'TableStyle/$ID/[No table style]',TableDirection:'LeftToRightDirection'},
   ...rng(R).map(r=>X(doc,'Row',{Self:id+'Row'+r,Name:r,SingleRowHeight:22,MinimumHeight:3,AutoGrow:'true'})),...rng(C).map(c=>X(doc,'Column',{Self:id+'Column'+c,Name:c,SingleColumnWidth:n3(w)})),...rng(R).flatMap(r=>rng(C).map(c=>cell(c,r))));
  insertNodes(T.root,p,[...(l&&l.k!=='b'?[X(doc,'Br')]:[]),tb,X(doc,'Br')])});
 if(tb)settle().then(()=>setText(kids(tb,'Cell')[0],0))
}
const setAll=(o,f=()=>true)=>attempt(()=>{for(const e of E.sel)if(f(e))setProps(e,o)});
const eff=e=>({...inherit(attr(e,'AppliedObjectStyle')),...props(e)});
function objectPanel(){
 const one=E.sel.length===1?E.sel[0]:null,out=[];
 if(one){
  const sp=spreadOf(one),b=outer(one),lb=localBox(one),M=absM(one),pg=pageAt(sp,[b.x+b.w/2,b.y+b.h/2]),sx=Math.hypot(M[0],M[1]),sy=Math.hypot(M[2],M[3]),rot=-Math.atan2(M[1],M[0])*180/Math.PI,size=(w,H)=>attempt(()=>resize2(one,{x:lb.x,y:lb.y,w,h:H},false));
  out.push(sec(({TextFrame:'Caixa de texto',Group:'Grupo',Oval:'Elipse',GraphicLine:'Linha',Polygon:'Polígono'})[one.localName]||'Rectângulo',grid(F.mm('X (mm)',b.x-pg.r.x,v=>attempt(()=>setT(one,moved(one,[v+pg.r.x-b.x,0])))),F.mm('Y (mm)',b.y-pg.r.y,v=>attempt(()=>setT(one,moved(one,[0,v+pg.r.y-b.y])))),F.mm('Largura',lb.w*sx,v=>size(Math.max(1,v/sx),lb.h)),F.mm('Altura',lb.h*sy,v=>size(lb.w,Math.max(1,v/sy))),F.num('Rotação (°)',Math.abs(rot)<.001?0:rot,v=>attempt(()=>setT(one,rotated(one,(rot-v)*Math.PI/180))))),
   F.chk('Bloqueado',locked(one),v=>setAll({Locked:String(v)}))))
 }else out.push(sec(E.sel.length+' objectos seleccionados'));
 const tf=one?.localName==='TextFrame'?one:null;
 if(tf){
  const t=kids(tf,'TextFramePreference')[0],p=t?props(t):{},setTf=o=>attempt(()=>{let t=kids(tf,'TextFramePreference')[0];if(!t){t=X(tf.ownerDocument,'TextFramePreference');const q=propsEl(tf);q?q.after(t):tf.prepend(t)}setProps(t,o)}),ins=num((p.InsetSpacing||'0').split(/\s+/)[0]);
  const c=chainEls(tf),i=c.indexOf(tf),story=attr(tf,'ParentStory'),over=D.flow.get(story)?.over;
  out.push(sec('Ligação do texto',h('p',{class:'note'},c.length>1?`Caixa ${i+1} de ${c.length} desta história.`:'Esta caixa não está ligada a outras.',over?h('b',{style:'color:#b33a12'},` Há texto em excesso (${over.chars}${over.more?'+':''} caracteres).`):''),
   bar(btn('Ligar a outra caixa…',()=>loadPort(tf,'out')),btn('Desligar da seguinte',()=>attempt(()=>unlinkAfter(tf)),{disabled:i===c.length-1})),bar(btn('Fluir automaticamente',()=>autoflow(story),{disabled:!over||D.view==='masters',title:'Cria páginas com caixas ligadas até caber todo o texto'}),btn('Editar texto',()=>{const s=D.stories.get(story);tool('text');setText(s,0)}))));
  out.push(sec('Opções da caixa',grid(F.num('Colunas',num(p.TextColumnCount,1),v=>setTf({TextColumnCount:Math.max(1,Math.min(20,Math.round(v)))})),F.mm('Medianiz (mm)',num(p.TextColumnGutter,12),v=>setTf({TextColumnGutter:n3(v)})),
   F.mm('Margem interna',ins,v=>attempt(()=>{let t=kids(tf,'TextFramePreference')[0];if(!t){t=X(tf.ownerDocument,'TextFramePreference');propsEl(tf,true).after(t)}const P=propsEl(t,true),d=tf.ownerDocument;kids(P,'InsetSpacing')[0]?.remove();P.append(X(d,'InsetSpacing',{type:'list'},...[0,0,0,0].map(()=>X(d,'ListItem',{type:'unit'},n3(Math.max(0,v))))))})),
   F.sel('Alinhar na vertical',p.VerticalJustification||'TopAlign',[['TopAlign','Topo'],['CenterAlign','Centro'],['BottomAlign','Base'],['JustifyAlign','Justificar']],v=>setTf({VerticalJustification:v})))))
 }
 if(one&&['Rectangle','Oval','Polygon'].includes(one.localName)){const g=[...one.children].some(c=>GRAPHICS.has(c.localName)),ft=(t,k)=>btn(t,()=>attempt(()=>fit(one,k)));out.push(sec('Imagem',bar(btn(g?'Trocar imagem…':'Colocar imagem…',()=>$('imgFile').click())),g?bar(ft('Ajustar','fit'),ft('Preencher','fill'),ft('Centrar','center'),ft('Quadro à imagem','frame')):null))}
 const p=eff(E.sel[0]),noG=e=>e.localName!=='Group',op=kids(kids(E.sel[0],'TransparencySetting')[0],'BlendingSetting')[0];
 if(E.sel.some(noG))out.push(sec('Aspecto',grid(F.color('Preenchimento',p.FillColor||'Swatch/None',v=>setAll({FillColor:v},noG)),F.color('Traço',p.StrokeColor||'Swatch/None',v=>attempt(()=>{for(const e of E.sel)if(noG(e))setProps(e,{StrokeColor:v,...(v!=='Swatch/None'&&!num(eff(e).StrokeWeight)?{StrokeWeight:1}:{})})})),F.num('Espessura (pt)',num(p.StrokeWeight,1),v=>setAll({StrokeWeight:n3(Math.max(0,v))},noG)),
  F.num('Opacidade (%)',num(attr(op,'Opacity'),100),v=>attempt(()=>{for(const e of E.sel){const d=e.ownerDocument;let t=kids(e,'TransparencySetting')[0];if(!t){t=X(d,'TransparencySetting');const q=propsEl(e);q?q.after(t):e.prepend(t)}let b=kids(t,'BlendingSetting')[0];if(!b){b=X(d,'BlendingSetting');t.append(b)}b.setAttribute('Opacity',n3(Math.min(100,Math.max(0,v))))}})),
  F.sel('Cantos',p.CornerOption||'None',[['None','Rectos'],['RoundedCorner','Arredondados']],v=>setAll({CornerOption:v,...Object.fromEntries(['TopLeft','TopRight','BottomLeft','BottomRight'].map(k=>[k+'CornerOption',v]))},noG)),F.mm('Raio (mm)',num(p.CornerRadius,12),v=>setAll({CornerRadius:n3(v),...Object.fromEntries(['TopLeft','TopRight','BottomLeft','BottomRight'].map(k=>[k+'CornerRadius',n3(v)]))},noG)))));
 const w=kids(E.sel[0],'TextWrapPreference')[0],wo=kids(propsEl(w||E.sel[0]),'TextWrapOffset')[0],setW=(mode,off)=>attempt(()=>{for(const e of E.sel){let w=kids(e,'TextWrapPreference')[0];if(!w){w=wrapPref(e.ownerDocument);const f=[...e.children].find(c=>GRAPHICS.has(c.localName)||INLINE.has(c.localName));f?f.before(w):e.append(w)}if(mode)w.setAttribute('TextWrapMode',mode);if(off!=null){const P=propsEl(w,true);let o=kids(P,'TextWrapOffset')[0];if(!o){o=X(e.ownerDocument,'TextWrapOffset');P.append(o)}for(const k of ['Top','Left','Bottom','Right'])o.setAttribute(k,n3(off))}}});
 out.push(sec('Contorno do texto',grid(F.sel('Modo',attr(w,'TextWrapMode')||'None',[['None','Sem contorno'],['BoundingBoxTextWrap','À volta da caixa'],['JumpObjectTextWrap','Saltar o objecto'],['NextColumnTextWrap','Saltar para a coluna seguinte']],v=>setW(v)),F.mm('Distância (mm)',num(attr(wo,'Top')),v=>setW(null,v)))));
 const a=(t,k,ti)=>btn(t,()=>align(k),{title:ti});
 out.push(sec('Dispor',bar(btn('Frente',()=>order('front')),btn('Avançar',()=>order('fwd')),btn('Recuar',()=>order('bwd')),btn('Trás',()=>order('back'))),bar(a('⇤','l','Alinhar à esquerda'),a('↔','c','Centrar na horizontal'),a('⇥','r','Alinhar à direita'),a('⤒','t','Alinhar ao topo'),a('↕','m','Centrar na vertical'),a('⤓','b','Alinhar à base')),h('p',{class:'note'},E.sel.length>1?'Alinha os objectos entre si.':'Alinha às margens da página.'),bar(btn('Agrupar',group,{disabled:E.sel.length<2}),btn('Desagrupar',ungroup,{disabled:!E.sel.some(e=>e.localName==='Group')}),btn('Duplicar',()=>{copySel();pasteSel()}),btn('Eliminar',removeSel))));
 if(tf)out.push(...textPanel());return out
}
function docPanel(){return[sec('Documento',h('p',{class:'note'},'Nada seleccionado. Escolha uma ferramenta à esquerda ou clique num objecto da página.'),bar(btn('Colocar imagem…',()=>$('imgFile').click()),btn('Importar texto (.txt, .docx)…',()=>$('txtFile').click()))),
 sec('Atalhos',h('p',{class:'note'},'V selecção · T texto · N ligar caixas · F imagem · M rectângulo · L elipse · Espaço deslocar'),h('p',{class:'note'},'Ctrl+Z anular · Ctrl+S gravar · Ctrl+C/V copiar e colar · Ctrl+D duplicar · Ctrl+G agrupar · setas mover (Shift: ×10) · Ctrl+roda ampliar'))]}
function pagesPanel(){
 const M=D.view==='masters',list=viewList(),out=[],pages=list.flatMap(s=>kids(s,'Page'));E.page=Math.min(E.page,pages.length-1);const pg=pages[E.page],fac=facing(),r=pageRect(pg);
 const goPage=i=>{E.page=i;const s=pages[i].closest('Spread,MasterSpread');figOf(s)?.wrap.scrollIntoView({block:'start'});panel()};
 out.push(sec('Vista',bar(btn('Páginas',()=>setView('pages'),{'aria-pressed':String(!M)}),btn('Páginas-mestre',()=>setView('masters'),{'aria-pressed':String(M)}))));
 out.push(sec(M?'Páginas-mestre':'Páginas',h('div',{class:'pgs'+(fac?'':' one'),style:`--r:${(r.w/r.h).toFixed(3)}`},...pages.map((p,i)=>btn(attr(p,'Name')||'?',()=>goPage(i),{'aria-pressed':String(i===E.page),class:fac&&!M&&pageRect(p).x>=-.5&&kids(p.parentElement,'Page').length===1&&i===0?'r0':'',title:M?attr(p.parentElement,'Name'):'Página '+attr(p,'Name')}))),
  M?null:bar(btn('+ Página',()=>{attempt(()=>insertPages(E.page,1));E.page++}),btn('+ Várias…',async()=>{const v=await ask('Acrescentar páginas',[{k:'n',l:'Número de páginas',v:10}],'Acrescentar'),n=Math.min(500,parseInt(v?.n));if(n>0)attempt(()=>insertPages(E.page,n))}),btn('Eliminar',()=>{attempt(()=>deletePages(new Set([pages[E.page]])));E.page=Math.max(0,E.page-1)},{disabled:pages.length<2}),btn('↑',()=>{attempt(()=>movePage(E.page,E.page-1));E.page--},{disabled:!E.page,title:'Mover para antes'}),btn('↓',()=>{attempt(()=>movePage(E.page,E.page+1));E.page++},{disabled:E.page>=pages.length-1,title:'Mover para depois'}))));
 const m=kids(pg,'MarginPreference')[0],g=k=>num(attr(m,k));
 const setM=o=>attempt(()=>{for(const p of E.allPages?pages:[pg]){let m=kids(p,'MarginPreference')[0];if(!m){m=X(p.ownerDocument,'MarginPreference');p.append(m)}setProps(m,o);const a={cols:num(attr(m,'ColumnCount'),1),g:num(attr(m,'ColumnGutter'),12)},w=(pageRect(p).w-num(attr(m,'Left'))-num(attr(m,'Right'))-a.g*(a.cols-1))/a.cols;m.setAttribute('ColumnsPositions',Array.from({length:a.cols},(_,i)=>n3(i*(w+a.g))+' '+n3(i*(w+a.g)+w)).join(' '))}});
 out.push(sec((M?'Mestre ':'Página ')+attr(pg,'Name'),grid(M?null:F.sel('Página-mestre',attr(pg,'AppliedMaster')||'n',[['n','Nenhuma'],...[...D.masters].map(([k,e])=>[k,attr(e,'Name')||k])],v=>attempt(()=>{for(const p of E.allPages?pages:[pg])p.setAttribute('AppliedMaster',v)}),'w'),
  F.mm('Margem superior',g('Top'),v=>setM({Top:n3(v)})),F.mm('Margem inferior',g('Bottom'),v=>setM({Bottom:n3(v)})),F.mm(fac?'Margem interior':'Margem esquerda',g('Left'),v=>setM({Left:n3(v)})),F.mm(fac?'Margem exterior':'Margem direita',g('Right'),v=>setM({Right:n3(v)})),F.num('Colunas',num(attr(m,'ColumnCount'),1),v=>setM({ColumnCount:Math.max(1,Math.round(v))})),F.mm('Medianiz',num(attr(m,'ColumnGutter'),12),v=>setM({ColumnGutter:n3(v)})),
  F.chk('Aplicar a todas as páginas',E.allPages,v=>{E.allPages=v})),h('p',{class:'note'},'As margens são guias: as caixas existentes não mudam de tamanho.')));return out
}
async function setView(v){if(D.view===v)return;await settle();E.sel=[];E.text=null;E.page=0;D.view=v;await render();after()}
function stylesPanel(){
 const kind=E.kind||'ParagraphStyle',opts=styleOpts(kind),t=textTarget(),cur=E.style&&D.styles.has(E.style)&&E.style.startsWith(kind)?E.style:t?attr(kind==='ParagraphStyle'?t.fmt.psr:t.fmt.csr,'Applied'+kind):null,builtin=/\[/.test(cur||''),ap=v=>kind==='ParagraphStyle'?setPara({AppliedParagraphStyle:v}):setChar({AppliedCharacterStyle:v});
 const out=[sec('Tipo de estilo',bar(btn('Parágrafo',()=>{E.kind='ParagraphStyle';E.style=null;panel()},{'aria-pressed':String(kind==='ParagraphStyle')}),btn('Carácter',()=>{E.kind='CharacterStyle';E.style=null;panel()},{'aria-pressed':String(kind==='CharacterStyle')})),
  h('p',{class:'note'},t?'Clique num estilo para o aplicar ao texto seleccionado.':'Clique num estilo para o editar.'),h('div',{class:'list'},...opts.map(([k,n])=>btn(n,()=>{E.style=k;if(t)ap(k);panel()},{'aria-pressed':String(k===cur)}))),
  bar(btn('Novo estilo…',async()=>{const v=await ask('Novo estilo',[{k:'n',l:'Nome',v:''},{k:'c',l:'Copiar a formatação do texto seleccionado',t:'chk',v:!!t}],'Criar');if(!v?.n.trim())return;let id;
    attempt(()=>{const o={};if(v.c&&t){for(const e of kind==='ParagraphStyle'?[t.fmt.psr,t.fmt.csr]:[t.fmt.csr])for(const [k,x] of Object.entries(e?props(e):{}))if(typeof x==='string'&&!/^Applied(Paragraph|Character)Style$|^Self$|^AppliedConditions$|^ParagraphBreakType$/.test(k))o[k]=x}
     id=addStyle(kind,v.n.trim(),cur&&!/\[No/.test(cur)?cur:null,o)});if(id){E.style=id;if(t){ap(id);if(v.c)clearOver()}panelSoon()}}),
   btn('Eliminar',()=>attempt(()=>{const s=styleEl(cur),b=props(s).BasedOn||'$ID/[No paragraph style]',to=kind==='ParagraphStyle'?(D.styles.has(b)?b:baseStyle()):NO_CS;for(const doc of D.parts.values())for(const e of all(doc,'*'))for(const k of ['AppliedParagraphStyle','AppliedCharacterStyle','NextStyle'])if(attr(e,k)===cur)e.setAttribute(k,to);for(const [k,p] of D.styles)if(p.BasedOn===cur)setProp(styleEl(k),'BasedOn',b);s.remove();E.style=null}),{disabled:!cur||builtin||/NormalParagraphStyle/.test(cur)})))];
 if(cur&&!/\[No/.test(cur)){const s=styleEl(cur),p=inherit(cur),set=o=>attempt(()=>setProps(s,o));if(s)out.push(sec('Editar «'+styleName(cur)+'»',grid(F.sel('Baseado em',props(s).BasedOn,[[kind==='ParagraphStyle'?'$ID/[No paragraph style]':'$ID/[No character style]','Nenhum'],...opts.filter(o=>o[0]!==cur&&!/\[No/.test(o[0])&&!basedOn(o[0],cur))],v=>set({BasedOn:v}),'w'))),sec('Carácter',...charFields(p,set)),kind==='ParagraphStyle'?sec('Parágrafo',...paraFields(p,set)):null)}
 return out.filter(Boolean)
}
const basedOn=(id,anc)=>{for(let i=0;id&&i<20;i++){if(id===anc)return true;id=D.styles.get(id)?.BasedOn}return false};
const TABS=[['props','Propriedades'],['pages','Páginas'],['styles','Estilos']];
for(const [k,t] of TABS)document.querySelector('.tabs').append(h('button',{role:'tab','data-t':k,onclick:()=>{E.tab=k;panel()}},t));
const panelSoon=()=>{clearTimeout(panelTimer);panelTimer=setTimeout(panel,90)};
function panel(){
 clearTimeout(panelTimer);if(!E.on||!D?.figs||D.rendering)return;fid=0;const box=$('panel'),act=box.contains(document.activeElement)?document.activeElement.dataset.k:null,top=box.scrollTop;
 for(const b of document.querySelector('.tabs').children)b.setAttribute('aria-selected',b.dataset.t===E.tab);
 let c;try{c=E.tab==='pages'?pagesPanel():E.tab==='styles'?stylesPanel():E.text?[insertPanel(),...textPanel()]:E.sel.length?objectPanel():docPanel()}catch(e){console.error(e);c=[h('p',{class:'note'},'Não foi possível mostrar as propriedades: '+e.message)]}
 box.replaceChildren(...c.flat());box.scrollTop=top;if(act){const n=[...box.querySelectorAll('[data-k]')].find(x=>x.dataset.k===act);n?.focus({preventScroll:true});n?.select?.()}
}

/* ---------- diálogos ---------- */
function ask(title,fields,ok='OK',extra){
 return new Promise(res=>{const d=$('dlg'),ctl={};const body=fields.map(f=>{const i=f.t==='sel'?h('select',{},...f.o.map(o=>h('option',{value:o,selected:o===f.v},o))):f.t==='chk'?h('input',{type:'checkbox',checked:!!f.v}):h('input',{value:String(f.v??''),type:f.t||'text'});ctl[f.k]=i;return f.t==='chk'?h('label',{class:'f c w'},i,f.l):h('label',{class:'f '+(f.w?'w':'')},f.l,i)});
  let val=null;const go=()=>{val={};for(const k in ctl)val[k]=ctl[k].type==='checkbox'?ctl[k].checked:ctl[k].value;d.close()};
  d.replaceChildren(h('form',{method:'dialog',onsubmit:e=>{e.preventDefault();go()}},h('h3',{},title),grid(...body),h('div',{class:'bar'},h('button',{type:'button',onclick:()=>d.close()},'Cancelar'),h('button',{class:'primary',type:'submit'},ok))));extra?.(ctl);d.onclose=()=>res(val);d.showModal()})
}
async function newColor(set){
 const v=await ask('Nova cor',[{k:'n',l:'Nome (opcional)',v:'',w:true},{k:'m',l:'Modo',t:'sel',o:['CMYK','RGB'],v:'CMYK'},{k:'x',l:'Amostra RGB',t:'color',v:'#1a6b5c'},{k:'c',l:'Ciano %',v:80},{k:'y1',l:'Magenta %',v:20},{k:'y',l:'Amarelo %',v:60},{k:'k',l:'Preto %',v:20}],'Criar cor',c=>{const u=()=>{const r=c.m.value==='RGB';c.x.closest('label').hidden=!r;for(const k of ['c','y1','y','k'])c[k].closest('label').hidden=r};c.m.onchange=u;u()});if(!v)return;
 const pc=s=>Math.min(100,Math.max(0,parseFloat(String(s).replace(',','.'))||0));attempt(()=>{const id=addColor(v.n.trim(),v.m,v.m==='RGB'?[1,3,5].map(i=>parseInt(v.x.slice(i,i+2),16)):[v.c,v.y1,v.y,v.k].map(pc));if(id){collect(D);set(id)}})
}
async function newDoc(){
 if(hooks.leave()===false)return;const c0={w:148,h:210};
 const v=await ask('Novo documento',[{k:'f',l:'Formato',t:'sel',o:Object.keys(FORMATS),v:'A5 (148 × 210 mm)',w:true},{k:'w',l:'Largura (mm)',v:c0.w},{k:'h',l:'Altura (mm)',v:c0.h},{k:'t',l:'Margem superior',v:20},{k:'b',l:'Margem inferior',v:22},{k:'i',l:'Margem interior',v:20},{k:'o',l:'Margem exterior',v:15},{k:'p',l:'Páginas',v:4},{k:'c',l:'Colunas',v:1},{k:'fc',l:'Páginas opostas (livro)',t:'chk',v:true},{k:'fo',l:'Número de página automático',t:'chk',v:true}],'Criar',c=>{c.f.onchange=()=>{const q=FORMATS[c.f.value];if(q)[c.w.value,c.h.value]=q};c.w.oninput=c.h.oninput=()=>{c.f.value='Personalizado'}});if(!v)return;
 const mm=k=>(parseMm(v[k])??0),w=mm('w'),H=mm('h');if(!(w>=50&&H>=50&&w<=3000&&H<=3000)||mm('i')+mm('o')>w-20||mm('t')+mm('b')>H-20){msg.textContent='Medidas inválidas: verifique o formato e as margens.';return}msg.textContent='';
 const blob=await blankIdml({w,h:H,top:mm('t'),bottom:mm('b'),inside:mm('i'),outside:mm('o'),facing:v.fc,pages:Math.min(400,Math.max(1,parseInt(v.p)||1)),cols:Math.min(10,Math.max(1,parseInt(v.c)||1)),gutter:14,folio:v.fo,font:'Minion Pro'});
 E.start=true;await load(new File([blob],'Novo documento.idml'))
}
async function replaceDlg(){
 const v=await ask('Localizar e substituir',[{k:'a',l:'Localizar',v:$('find').value,w:true},{k:'b',l:'Substituir por',v:'',w:true},{k:'c',l:'Distinguir maiúsculas',t:'chk',v:false}],'Substituir tudo');if(!v?.a)return;let n=0;
 attempt(()=>{for(const s of D.stories.values())for(const root of [s,...all(s,'Cell'),...all(s,'Footnote')]){const t=plain(flat(root)),re=new RegExp(v.a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),v.c?'gu':'giu'),m=[...t.matchAll(re)];for(const x of m.reverse()){const p=x.index;if(v.b)insertText(root,p+1,v.b);if(v.b){deleteRange(root,p+1+v.b.length,p+x[0].length+v.b.length);deleteRange(root,p,p+1)}else deleteRange(root,p,p+x[0].length);n++}}});
 await settle();search();say(n?n+' substituição(ões).':'Nada encontrado.',!n)
}

/* ---------- gravar e recuperar ---------- */
const idb=(mode,fn)=>new Promise((res,rej)=>{const r=indexedDB.open('prova',1);r.onupgradeneeded=()=>r.result.createObjectStore('rec');r.onerror=()=>rej(r.error);r.onsuccess=()=>{const t=r.result.transaction('rec',mode),q=fn(t.objectStore('rec'));t.oncomplete=()=>{res(q?.result);r.result.close()};t.onerror=()=>rej(t.error)}});
function autosave(){clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{if(!Hist.changed||D.rendering)return;try{const blob=await exportIdml(),name=D.name;await idb('readwrite',s=>s.put({name,blob,at:Date.now()},'last'))}catch(e){console.warn('Cópia de segurança',e)}},6000)}
async function save(){
 if(!D?.parts)return;await settle();try{const blob=await exportIdml(),a=h('a',{href:URL.createObjectURL(blob),download:D.name.replace(/\.idml$/i,'')+'.idml'});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);Hist.changed=false;clearTimeout(saveTimer);idb('readwrite',s=>s.delete('last')).catch(()=>{});buttons();say('IDML gravado. Pode abri-lo no InDesign.')}catch(e){console.error(e);say('Não foi possível gravar: '+e.message,true)}
}
idb('readonly',s=>s.get('last')).then(r=>{if(!r||D)return;const b=$('recover');b.hidden=false;b.textContent=`Recuperar «${r.name}» (${new Date(r.at).toLocaleString('pt')})`;b.onclick=async()=>{E.start=true;await load(new File([r.blob],r.name));Hist.changed=true;buttons()}}).catch(()=>{});
window.addEventListener('beforeunload',e=>{if(Hist.changed)e.preventDefault()});
hooks.leave=()=>!Hist.changed||confirm('Há alterações por gravar. Continuar sem gravar?');
hooks.loaded=()=>{E.sel=[];E.text=null;E.loaded=null;E.page=0;E.style=null;clip=[];pending=null;resetHistory()};
hooks.ready=()=>{buttons();if(E.start){E.start=false;edit(true)}else after()};
function edit(on){E.on=on;document.body.classList.toggle('edit',on);$('editBtn').setAttribute('aria-pressed',on);$('editBtn').textContent=on?'Terminar edição':'Editar';$('guide').checked=on;pagesBox.classList.toggle('show-guides',on);if(!on){E.sel=[];E.text=null;CSS.highlights?.delete('sel');delete main.dataset.c;caretEl.hidden=true;if(D.view==='masters'){setView('pages')}}resize();if(on){tool('select');panel()}else draw()}
$('editBtn').onclick=()=>edit(!E.on);$('saveBtn').onclick=save;$('newBtn').onclick=$('newBig').onclick=newDoc;$('undoBtn').onclick=()=>undo();$('redoBtn').onclick=()=>redo();$('replBtn').onclick=replaceDlg;
$('guide').addEventListener('change',draw);
window.addEventListener('keyup',e=>{if(e.key===' '){space=false;hint()}});
window.addEventListener('keydown',e=>{
 if(!D?.figs||$('dlg').open)return;const m=mod(e),k=e.key.toLowerCase();
 if(m&&k==='s'){e.preventDefault();save();return}
 if(m&&k==='p'){e.preventDefault();$('printBtn').click();return}
 if(!E.on)return;const t=e.target,field=/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)&&t!==ime;
 if(field){if(e.key==='Escape')t.blur();return}
 if(m&&(k==='z'||k==='y')){e.preventDefault();if(!D.rendering)k==='y'||e.shiftKey?redo():undo();return}
 if(m&&(k==='='||k==='+'||k==='-')){e.preventDefault();zoomBy(k==='-'?1/1.2:1.2);return}
 if(m&&k==='0'){e.preventDefault();$('zoom').value='0';resize();return}
 if(E.text&&t===ime)return;
 if(e.key==='Escape'){if(E.loaded){E.loaded=null;ovBusy=[]}else E.sel=[];draw();panelSoon();hint();return}
 if(m){const f={c:copySel,x:()=>{copySel();removeSel()},v:()=>pasteSel(),d:()=>{copySel();pasteSel()},g:()=>e.shiftKey?ungroup():group(),a:()=>{const s=currentSpread();E.sel=[...s.children].filter(x=>INLINE.has(x.localName));draw();panelSoon()},']':()=>order('front'),'[':()=>order('back')}[k];if(f){e.preventDefault();f()}return}
 if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();removeSel();return}
 const A={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(A&&E.sel.length){e.preventDefault();const q=e.shiftKey?10:1;attempt(()=>topSel().forEach(x=>setT(x,moved(x,[A[0]*q,A[1]*q]))),'nudge');return}
 if(e.key===' '){e.preventDefault();space=true;main.dataset.c='grab';return}
 const q=TOOLS.find(x=>x&&x[1].toLowerCase()===k);if(q&&!e.altKey)tool(q[0])
});
