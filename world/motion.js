/* SONGGOLLAB WORLD · 움직임 레이어 (2.5D)
   - NEXUS CITY 그림(1600×900) 위에 Canvas 2D로 차량 불빛·창문 조명·분수·연못 물빛·랜드마크 링을 그린다.
   - 좌표는 실제 NEXUS 그림에서 잰 이미지 픽셀 좌표(0~1600, 0~900). 화면에는 그림이 그려진 상자에 맞춰 환산한다.
   - 시각 연출일 뿐 실제 차량·업무 데이터가 아니다.
   - 기존 라우터·팝업을 그대로 쓰고, 화면 전환(확대·페이드)과 층 강조만 더한다. */
(function(){
'use strict';
const IW=1600,IH=900;
const REDUCE=matchMedia('(prefers-reduced-motion: reduce)');
const SMALL=matchMedia('(max-width:760px),(pointer:coarse)');
const store={get(k,d){try{const v=sessionStorage.getItem('sgm-'+k);return v===null?d:v}catch(e){return d}},set(k,v){try{sessionStorage.setItem('sgm-'+k,v)}catch(e){}}};
const S={strength:store.get('strength','strong'),playing:store.get('playing',REDUCE.matches?'0':'1')==='1',wide:false};

/* ── 실제 NEXUS CITY 그림에서 잰 위치 ── */
const ROADS=[
 [[10,600],[100,640],[200,682],[300,735],[400,790],[500,845],[560,885]],   // 남서쪽 큰길(태양광 주차장 옆)
 [[960,885],[1100,822],[1250,766],[1400,712],[1530,665],[1600,640]],       // 남동쪽 큰길(드론장 옆)
 [[1450,300],[1520,273],[1600,245]],                                         // 북동쪽 길(흰 승합차)
 [[1000,215],[1050,240],[1100,262],[1150,278],[1190,290]],                 // 본사 동쪽 고가 다리
 [[450,300],[520,285],[600,258],[680,240],[720,235]],                       // 본사 서쪽 고가 도로
 [[0,540],[40,505],[80,475],[125,448]]                                      // 서쪽 끝 길(구급차)
];
const TRACK={cx:450,cy:208,rx:145,ry:26};                 // 모빌리티 연구소 시험 주행장(분홍 링)
const FOUNTAIN={x:960,y:566,rx:58,ry:20};                 // 중앙 광장 오른쪽 분수
const PONDS=[[430,690,48,24],[1165,665,70,20],[960,566,58,20]]; // 실제 물이 있는 연못
const RINGS=[[800,478,95,22],[848,66,70,14]];              // 중앙 지구본 받침, 본사 꼭대기 링
const WINDOWS=[[300,160],[360,175],[545,150],[210,370],[430,352],[470,372],[240,560],[420,540],[465,545],[1260,372],[1440,362],[1150,540],[1450,540],[760,250],[880,300],[1320,200],[1225,170],[620,665],[900,700]];

/* 경로 길이 미리 계산 */
function prep(pts){const seg=[];let total=0;for(let i=1;i<pts.length;i++){const l=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);seg.push(l);total+=l}return{pts,seg,total}}
const PATHS=ROADS.map(prep);
function along(p,t,out){let dist=t*p.total;for(let i=0;i<p.seg.length;i++){if(dist<=p.seg[i]||i===p.seg.length-1){const k=p.seg[i]?dist/p.seg[i]:0,a=p.pts[i],b=p.pts[i+1];out[0]=a[0]+(b[0]-a[0])*k;out[1]=a[1]+(b[1]-a[1])*k;out[2]=Math.atan2(b[1]-a[1],b[0]-a[0]);return out}dist-=p.seg[i]}return out}
function makeCars(n){const cars=[];PATHS.forEach((p,i)=>{for(let j=0;j<n;j++)cars.push({p,offset:(j/n+i*.17)%1,speed:62+((i*7+j*5)%5)*9,reverse:(i+j)%2===0})});for(let j=0;j<Math.max(2,n);j++)cars.push({track:true,offset:j/Math.max(2,n),speed:.11+j*.012});return cars}

/* 빛 번짐 스프라이트(프레임마다 그라디언트를 새로 만들지 않도록) */
const sprites={};
function sprite(color){if(sprites[color])return sprites[color];const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,color);r.addColorStop(.35,color+'99');r.addColorStop(1,color+'00');g.fillStyle=r;g.fillRect(0,0,64,64);return sprites[color]=c}

/* ── 한 장면(캔버스) ── */
function Layer(host,mapFn){
 const cv=document.createElement('canvas');cv.className='mt-canvas';cv.setAttribute('aria-hidden','true');host.appendChild(cv);
 const ctx=cv.getContext('2d');
 const L={cv,ctx,host,w:0,h:0,dpr:1,visible:true,raf:0,last:0,t:0,cars:makeCars(SMALL.matches?2:3),mapFn,dead:false};
 L.resize=()=>{const r=host.getBoundingClientRect();L.dpr=Math.min(window.devicePixelRatio||1,SMALL.matches?1.5:2);L.w=Math.max(1,r.width);L.h=Math.max(1,r.height);cv.width=Math.round(L.w*L.dpr);cv.height=Math.round(L.h*L.dpr);L.m=mapFn(L.w,L.h);draw(L);};
 L.ro=new ResizeObserver(L.resize);L.ro.observe(host);
 L.io=new IntersectionObserver(e=>{L.visible=e[0].isIntersecting;sync(L)});L.io.observe(cv);
 L.resize();
 return L;
}
function night(L){const img=L.host.querySelector('.map-image');if(!img)return 1;return img.classList.contains('day')?.55:img.classList.contains('evening')?.8:1}
function draw(L){
 const {ctx,m}=L;if(!m)return;const sx=m.s,ox=m.ox,oy=m.oy,P=(x,y)=>[ox+x*sx,oy+y*sx];
 ctx.setTransform(L.dpr,0,0,L.dpr,0,0);ctx.clearRect(0,0,L.w,L.h);
 const strong=S.strength==='strong',nt=night(L),u=sx*IW/900,small=SMALL.matches,t=L.t;
 const glow=(x,y,r,col,a)=>{if(a<=.01)return;ctx.globalAlpha=Math.min(1,a);const s=sprite(col);ctx.drawImage(s,x-r,y-r,r*2,r*2)};
 ctx.globalCompositeOperation='lighter';
 /* 창문 조명 */
 WINDOWS.forEach(([x,y],i)=>{const[X,Y]=P(x,y);glow(X,Y,(strong?9:5)*u,'#ffdb9b',nt*((strong?.3:.16)+(strong?.42:.24)*(.5+.5*Math.sin(t*1.4+i*2.2))))});
 /* 랜드마크 링 */
 RINGS.forEach(([x,y,rx,ry],i)=>{const[X,Y]=P(x,y);const n=strong?3:2;for(let j=0;j<n;j++){const k=((t*(strong?.36:.25))+j/n+i*.5)%1;ctx.globalAlpha=(1-k)*(strong?.85:.45)*(.6+.4*nt);ctx.strokeStyle='#84ffec';ctx.lineWidth=(strong?2.2:1.2)*u*.8;ctx.beginPath();ctx.ellipse(X,Y,(rx*.55+rx*.75*k)*sx,(ry*.55+ry*.75*k)*sx,0,0,Math.PI*2);ctx.stroke()}});
 /* 연못 물빛(물이 있는 곳에만) */
 PONDS.forEach(([x,y,rx,ry],pi)=>{const n=small?7:11;for(let i=0;i<n;i++){const a=i*2.399+pi,rr=((i*37)%100)/100;const gx=x+Math.cos(a)*rx*.8*rr+Math.sin(t*.6+i)*rx*.08,gy=y+Math.sin(a)*ry*.75*rr;const[X,Y]=P(gx,gy);glow(X,Y,(strong?5:3)*u,'#c0faff',((strong?.32:.16)+.14*Math.sin(t*2+i+pi))*(.5+.5*nt))}
  const k=(t*.5+pi*.3)%1,[X,Y]=P(x-rx*.8+rx*1.6*k,y);ctx.globalAlpha=(strong?.35:.18)*Math.sin(Math.PI*k);ctx.strokeStyle='#d8fbff';ctx.lineWidth=1.2*u;ctx.beginPath();ctx.ellipse(X,Y,rx*.18*sx,ry*.25*sx,0,0,Math.PI*2);ctx.stroke()});
 /* 분수 물방울과 퍼지는 파동 */
 {const f=FOUNTAIN,n=small?12:20;for(let j=0;j<n;j++){const k=(t*.8+j/n)%1,a=j*Math.PI*2/n;const x=f.x+Math.cos(a)*(4+(strong?f.rx*.6:f.rx*.38)*k),y=f.y-6+Math.sin(a)*(2+f.ry*.45*k)-Math.sin(Math.PI*k)*(strong?34:16);const[X,Y]=P(x,y);glow(X,Y,(strong?6:3)*u,'#b2fff6',nt*(1-k)*.95);if(strong){ctx.globalAlpha=(1-k)*.7;ctx.fillStyle='#dcfffb';ctx.beginPath();ctx.arc(X,Y,1.5*u,0,Math.PI*2);ctx.fill()}}
  const rn=strong?3:1,[FX,FY]=P(f.x,f.y);for(let j=0;j<rn;j++){const k=(t*.33+j/rn)%1;ctx.globalAlpha=(1-k)*(strong?.8:.35);ctx.strokeStyle='#84ffec';ctx.lineWidth=(strong?1.8:1)*u*.8;ctx.beginPath();ctx.ellipse(FX,FY,(8+f.rx*.85*k)*sx,(3+f.ry*.85*k)*sx,0,0,Math.PI*2);ctx.stroke()}}
 /* 차량: 전조등·후미등과 잔상 */
 const size=(strong?2.6:1.3)*u*.75,trail=strong?(small?4:8):0,o=[0,0,0],q=[0,0,0];
 L.cars.forEach(c=>{let X,Y,ang,fade=1,col;
  if(c.track){const a=(t*c.speed+c.offset)*Math.PI*2;X=TRACK.cx+Math.cos(a)*TRACK.rx;Y=TRACK.cy+Math.sin(a)*TRACK.ry;ang=Math.atan2(Math.cos(a)*TRACK.ry,-Math.sin(a)*TRACK.rx);col='#ff8ad8';
   if(trail)for(let j=trail;j>=1;j--){const b=a-j*.035,[tx,ty]=P(TRACK.cx+Math.cos(b)*TRACK.rx,TRACK.cy+Math.sin(b)*TRACK.ry);glow(tx,ty,(6-j*.4)*u*.8,col,(1-j/(trail+2))*.55)}
   [X,Y]=P(X,Y)}
  else{const per=c.p.total/(c.speed*(strong?1.35:1));let k=(t/per+c.offset)%1;if(c.reverse)k=1-k;along(c.p,k,o);ang=o[2]+(c.reverse?Math.PI:0);fade=Math.min(1,k*14,(1-k)*14);col=c.reverse?'#ffaf52':'#70f7ff';
   if(trail)for(let j=trail;j>=1;j--){const pk=k+(c.reverse?1:-1)*j*(9/c.p.total);if(pk<0||pk>1)continue;along(c.p,pk,q);const[tx,ty]=P(q[0],q[1]);glow(tx,ty,(6-j*.35)*u*.8,col,(1-j/10)*fade*.75)}
   [X,Y]=P(o[0],o[1])}
  if(strong)glow(X,Y,11*u*.8,col,.7*fade);else glow(X,Y,5*u*.8,'#e6fbff',.45*fade);
  ctx.save();ctx.globalCompositeOperation='source-over';ctx.translate(X,Y);ctx.rotate(ang);ctx.scale(size,size);ctx.globalAlpha=fade*(nt*.5+.5);
  ctx.fillStyle='#d2f7ff';ctx.fillRect(-1.7,-1.1,3.4,2.2);ctx.fillStyle='#ff7355';ctx.fillRect(-3,-1.2,1.5,.9);ctx.fillRect(-3,.5,1.5,.9);ctx.fillStyle='#fff8d2';ctx.fillRect(1,-1.3,2,1);ctx.fillRect(1,.4,2,1);ctx.restore()});
 ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
}
function loop(L){return now=>{if(L.dead)return;const dt=Math.min(.1,(now-(L.last||now))/1000);L.last=now;L.t+=dt;draw(L);L.raf=requestAnimationFrame(loop(L))}}
function running(L){return !L.dead&&S.playing&&L.visible&&!document.hidden}
function sync(L){if(!L)return;if(running(L)){if(!L.raf){L.last=0;L.raf=requestAnimationFrame(loop(L))}}else{if(L.raf){cancelAnimationFrame(L.raf);L.raf=0}draw(L)}}
function kill(L){if(!L)return;L.dead=true;cancelAnimationFrame(L.raf);L.ro.disconnect();L.io.disconnect();L.cv.remove()}

let layers=[],page='',worldId=null;
document.addEventListener('visibilitychange',()=>layers.forEach(sync));
REDUCE.addEventListener?.('change',()=>{if(REDUCE.matches){S.playing=false;refreshUI();layers.forEach(sync)}});

/* ── 컨트롤 ── */
function refreshUI(){
 document.querySelectorAll('.world').forEach(w=>{w.classList.toggle('mt-wide',S.wide);w.classList.toggle('mt-paused',!S.playing);w.dataset.strength=S.strength});
 document.querySelectorAll('[data-mt-strength]').forEach(b=>{const on=b.dataset.mtStrength===S.strength;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on))});
 const p=document.querySelector('#mtPlay');if(p){p.textContent=S.playing?'Ⅱ 일시정지':'▶ 움직임 재생';p.setAttribute('aria-pressed',String(S.playing))}
 const w=document.querySelector('#mtWide');if(w){w.textContent=S.wide?'축소 보기':'⛶ 크게 보기';w.setAttribute('aria-pressed',String(S.wide))}
}
function controls(world){
 const box=document.createElement('div');box.className='mt-controls';box.setAttribute('role','group');box.setAttribute('aria-label','도시 움직임');
 box.innerHTML='<span class="mt-seg"><button type="button" data-mt-strength="strong">움직임 강조</button><button type="button" data-mt-strength="natural">자연스럽게</button></span><button type="button" id="mtPlay"></button><button type="button" id="mtWide"></button>';
 const panel=world.querySelector('.world-panel');panel?world.insertBefore(box,panel):world.appendChild(box);
 box.querySelectorAll('[data-mt-strength]').forEach(b=>b.onclick=()=>{S.strength=b.dataset.mtStrength;store.set('strength',S.strength);refreshUI();layers.forEach(draw)});
 box.querySelector('#mtPlay').onclick=()=>{S.playing=!S.playing;store.set('playing',S.playing?'1':'0');refreshUI();layers.forEach(sync)};
 box.querySelector('#mtWide').onclick=()=>{S.wide=!S.wide;refreshUI()};
 refreshUI();
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.wide&&!document.querySelector('dialog[open]')){S.wide=false;refreshUI()}});

/* ── 도시 → 건물: 핀 위치로 확대 후 페이드, 기존 라우터로 이동 ── */
let busy=false;
function zoomTo(id,href){
 const content=document.querySelector('#mapContent'),d=(window.SONGGOL_WORLD.districts||[]).find(x=>x.id===id);
 if(!content||!d||REDUCE.matches||busy){location.hash=href;return}
 busy=true;const veil=document.createElement('div');veil.className='mt-veil';document.querySelector('#mapStage').appendChild(veil);
 content.style.transformOrigin=d.x+'% '+d.y+'%';content.classList.add('mt-zooming');
 requestAnimationFrame(()=>{content.style.transform='scale(2.5)'});
 setTimeout(()=>veil.classList.add('cover'),560);
 setTimeout(()=>{busy=false;S.arrive=true;location.hash=href},860);
}
document.addEventListener('click',e=>{
 if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey)return;
 const pin=e.target.closest('.map-pin[data-district]'),a=e.target.closest('a[href^="#building/"]');
 if(!document.querySelector('#mapContent'))return;
 let id=null;if(pin)id=pin.dataset.district;else if(a)id=a.getAttribute('href').split('/')[1];
 const d=id&&(window.SONGGOL_WORLD.districts||[]).find(x=>x.id===id);if(!d||!d.cut)return;
 e.preventDefault();e.stopImmediatePropagation();zoomTo(id,'building/'+id);
},true);

/* ── 건물 → 층: 층 면적 강조 후 기존 팝업 ── */
function floorFocus(districtId,f){
 const st=document.querySelector('.building-stage');if(!st||page!=='building')return 0;
 let h=st.querySelector('.mt-floor');if(!h){h=document.createElement('div');h.className='mt-floor';h.setAttribute('aria-hidden','true');st.appendChild(h)}
 const was=h.classList.contains('active')&&h.dataset.floor===f.id;
 h.dataset.floor=f.id;h.style.top=f.top+'%';h.style.height=f.h+'%';h.classList.add('active');
 st.classList.toggle('mt-strong',S.strength==='strong');
 return (REDUCE.matches||was||document.querySelector('#floorDialog').open)?0:380;
}

/* ── 라우팅 연결 ── */
function before(){layers.forEach(kill);layers=[];S.wide=false}
function after(p,id){
 page=p;worldId=id;
 if(p==='world'){const content=document.querySelector('#mapContent'),world=document.querySelector('.world');if(!content)return;
  layers.push(Layer(content,(w,h)=>({s:w/IW,ox:0,oy:0})));controls(world)}
 else if(p==='home'){const hv=document.querySelector('.hero-visual');if(!hv)return;
  layers.push(Layer(hv,(w,h)=>{const s=Math.max(w/IW,h/IH);return{s,ox:(w-IW*s)/2,oy:(h-IH*s)/2}}))}
 else if(p==='building'){const st=document.querySelector('.building-stage');if(st&&S.arrive&&!REDUCE.matches)st.classList.add('mt-reveal');S.arrive=false;if(st)st.classList.toggle('mt-strong',S.strength==='strong')}
 layers.forEach(sync);
}
window.SGMotion={before,after,floorFocus,state:S};
/* app.js가 먼저 첫 화면을 그렸으면 지금 붙인다 */
{const[p0,id0]=location.hash.slice(1).split('/');const pg=p0||'home';if(document.querySelector('#app')&&document.querySelector('#app').children.length)after(['world','building','product','lab','products','experience','downloads','about'].includes(pg)?pg:'home',id0);}
})();
