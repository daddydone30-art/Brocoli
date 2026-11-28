/* Brocoli glow-up: loaded after index.html's own scripts. Play-money only, no real item wagering. */
(function(){'use strict';
const css=`
body::before{content:"";position:fixed;inset:0;pointer-events:none;z-index:0;background:radial-gradient(circle,#fff6 1px,transparent 2px) 0 0/90px 90px,radial-gradient(circle,#fc6f2955 1.5px,transparent 2.5px) 45px 45px/130px 130px;animation:bgDrift 60s linear infinite;opacity:.5}
@keyframes bgDrift{to{background-position:90px 90px,175px 175px}}
#app.nochat{grid-template-columns:76px minmax(0,1fr)!important}
.banner h1,.banner p{transition:opacity .35s,transform .35s}.banner .fadeo{opacity:0;transform:translateY(8px)}
.bdots{display:flex;gap:7px;margin-top:18px;position:relative;z-index:3}.bdots i{width:26px;height:5px;border-radius:5px;background:#ffffff33;cursor:pointer;transition:.3s}.bdots i.on{background:#fc6f29;width:44px}
.menu{position:absolute;right:20px;top:64px;background:#171b27;border:1px solid #2a3143;border-radius:12px;padding:6px;z-index:60;min-width:160px;box-shadow:0 14px 35px #000a;animation:chatIn .2s}
.menu button{display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:0;border-radius:8px;color:#dce1eb;font:600 13px Outfit;cursor:pointer}.menu button:hover{background:#311f24;color:#fff}
.scene{perspective:700px;display:flex;gap:26px;justify-content:center;flex-wrap:wrap;padding:26px 0 14px}
.cube{width:64px;height:64px;position:relative;transform-style:preserve-3d;transition:transform 1.9s cubic-bezier(.12,.8,.2,1)}
.cube i{position:absolute;inset:0;border-radius:13px;border:2px solid #ffffff66;box-shadow:inset 0 0 14px #0006,inset 3px 3px 8px #fff5;display:grid;place-items:center}
.cube i:after{content:"";width:14px;height:14px;border-radius:50%;background:#ffffffaa;box-shadow:0 0 8px #fff8}
.cube .f0{transform:translateZ(32px)}.cube .f1{transform:rotateY(180deg) translateZ(32px)}.cube .f2{transform:rotateY(90deg) translateZ(32px)}.cube .f3{transform:rotateY(-90deg) translateZ(32px)}.cube .f4{transform:rotateX(90deg) translateZ(32px)}.cube .f5{transform:rotateX(-90deg) translateZ(32px)}
.cube.toss{animation:toss 1.9s cubic-bezier(.2,.7,.3,1)}@keyframes toss{30%{margin-top:-60px}60%{margin-top:6px}78%{margin-top:-14px}100%{margin-top:0}}
.cshadow{width:64px;height:10px;border-radius:50%;background:#0008;filter:blur(5px);margin:12px auto 0}
.hrow{display:grid;grid-template-columns:44px 1fr 1fr 1fr;gap:8px;align-items:center;padding:9px 12px;border-bottom:1px solid #2a3143;font-size:12px;animation:chatIn .3s}
.hrow .sw{display:inline-block;width:14px;height:14px;border-radius:4px;margin-right:3px}.hrow.win{background:#fb4c1e14}
.dial g#ptr{transform-origin:150px 150px}
`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
const $=s=>document.querySelector(s),rnd=n=>{const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]%n},sl=ms=>new Promise(r=>setTimeout(r,ms));
const note=t=>{const n=document.createElement('div');n.className='toast';n.textContent=t;document.body.appendChild(n);setTimeout(()=>n.remove(),2400)};
const COL=[['Red','#e44d55'],['Orange','#fb762d'],['Yellow','#eabf48'],['Green','#40aa7a'],['Blue','#4c8bdc'],['Purple','#9b70d4']];
/* ---- home hero carousel ---- */
const SL=[['Play your <span>PS99</span> games.','Color Dice, Coinflip and the PS99 Upgrader, all practice play with zero stakes.'],['Roll the <span>3D dice</span>.','Pick two colours, toss four cubes and out-hit your rival.'],['Browse every <span>Huge, Titanic &amp; Gargantuan</span>.','The full live PS99 catalogue in your collection wallet.']];
let carTimer=null;
const home0=window.home;
window.home=function(){home0();clearInterval(carTimer);const b=$('.banner');if(!b)return;const h=b.querySelector('h1'),p=b.querySelector('p');if(!h||!p)return;let i=0;
 const dots=document.createElement('div');dots.className='bdots';dots.innerHTML=SL.map((_,k)=>'<i data-k="'+k+'"></i>').join('');p.after(dots);
 const set=k=>{i=k;h.classList.add('fadeo');p.classList.add('fadeo');setTimeout(()=>{h.innerHTML=SL[k][0];p.innerHTML=SL[k][1];h.classList.remove('fadeo');p.classList.remove('fadeo')},320);dots.querySelectorAll('i').forEach((d,j)=>d.classList.toggle('on',j===k))};
 dots.onclick=e=>{const d=e.target.closest('i');if(d)set(+d.dataset.k)};dots.firstChild.classList.add('on');
 carTimer=setInterval(()=>{if(!document.body.contains(b)){clearInterval(carTimer);return}set((i+1)%SL.length)},5200)};
/* ---- header: real giveaway countdown, profile menu with logout, chat column collapse ---- */
const enter0=window.enter;
window.enter=async function(){await enter0();
 const end=Date.now()+18*3600e3+8*60e3;clearInterval(window.__gt);window.__gt=setInterval(()=>{const el=$('#giveTime');if(!el)return;let s=Math.max(0,Math.floor((end-Date.now())/1e3));el.textContent=[s/3600,s/60%60,s%60].map(v=>String(Math.floor(v)).padStart(2,'0')).join(':')},1000);
 const up=$('#hd .user-pill');if(up&&!up.dataset.m){up.dataset.m=1;up.style.cursor='pointer';up.onclick=e=>{e.stopPropagation();const old=$('.menu');if(old){old.remove();return}const m=document.createElement('div');m.className='menu';m.innerHTML='<button data-a="p">Profile</button><button data-a="i">Inventory</button><button data-a="l">Logout</button>';document.body.appendChild(m);m.onclick=async ev=>{const a=ev.target.dataset.a;m.remove();if(a==='l'){try{await siteApi('/api/me/logout',{method:'POST'})}catch(_){}clearSession();location.reload()}else renderCollection()};setTimeout(()=>document.addEventListener('click',()=>m.remove(),{once:true}),0)}}
 const cf=$('.chat-float');if(cf&&!cf.dataset.n){cf.dataset.n=1;cf.addEventListener('click',()=>$('#app').classList.toggle('nochat'))}};
/* ---- 3D colour dice (fixes: highest hits wins the roll, ties score nobody) ---- */
const ROT=[[0,0],[0,180],[0,-90],[0,90],[-90,0],[90,0]];
window.diceGame=function(){
 let mode=2,goal=2,round=1,busy=false,hist=[],spin=[0,0,0,0].map(()=>[0,0]);
 let pl=[{n:'Player 1',c:[0,4],s:0},{n:'Player 2',c:[3,5],s:0}];
 const cube=(k,rx,ry)=>'<div><div class="cube" id="cb'+k+'" style="transform:rotateX('+rx+'deg) rotateY('+ry+'deg)">'+COL.map((c,j)=>'<i class="f'+j+'" style="background:linear-gradient(140deg,'+c[1]+','+c[1]+'aa)"></i>').join('')+'</div><div class="cshadow"></div></div>';
 function draw(){main.innerHTML='<section class="panel"><div class="sub" style="font-size:10px;letter-spacing:1px">LOCAL PASS-AND-PLAY / NO STAKES</div><h2>Color Dice</h2><p class="sub">Each cube has six colour faces. Most hits wins the roll; ties score nobody.</p><div class="row" style="gap:8px;flex-wrap:wrap;margin:12px 0">'+[2,3].map(m=>'<button class="chip '+(mode===m?'on':'')+'" data-m="'+m+'">'+(m===2?'1v1':'1v1v1')+'</button>').join('')+[1,2,3].map(g=>'<button class="chip '+(goal===g?'on':'')+'" data-g="'+g+'">First to '+g+'</button>').join('')+'<button class="chip" id="rst">New match</button></div><div class="gg" style="grid-template-columns:repeat('+mode+',minmax(0,1fr))">'+pl.map((p,i)=>'<div class="panel"><h3>'+p.n+'</h3><div class="score">'+p.s+' <span class="sub" style="font-size:12px">wins</span></div><div class="row" style="gap:5px;flex-wrap:wrap;margin-top:8px">'+COL.map((c,j)=>'<button class="chip '+(p.c.includes(j)?'on':'')+'" data-p="'+i+'" data-c="'+j+'" style="font-size:11px;border-color:'+c[1]+'88!important">'+c[0]+'</button>').join('')+'</div></div>').join('')+'</div><div class="stage" style="margin-top:14px;display:block"><div class="scene">'+[0,1,2,3].map(k=>cube(k,spin[k][0],spin[k][1])).join('')+'</div><div style="text-align:center"><button class="btn" id="go">Toss four dice</button><div id="res" class="sub" style="margin-top:10px">Pick exactly two colours each, then toss.</div></div></div><section class="panel" style="margin-top:14px"><h3>Roll history</h3><div class="hrow sub"><span>#</span><span>Dice</span><span>Hits</span><span>Result</span></div><div id="hist">'+(hist.map(h=>h).join('')||'<div class="sub" style="padding:10px">No rolls yet.</div>')+'</div></section></section>'+historyMarkup();
  main.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{mode=+b.dataset.m;pl=Array.from({length:mode},(_,i)=>pl[i]||{n:'Player '+(i+1),c:[1,2],s:0});pl.forEach(p=>p.s=0);round=1;hist=[];draw()});
  main.querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>{goal=+b.dataset.g;draw()});$('#rst').onclick=()=>{pl.forEach(p=>p.s=0);round=1;hist=[];draw()};
  main.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{const p=pl[+b.dataset.p],c=+b.dataset.c;p.c=p.c.includes(c)?p.c.filter(x=>x!==c):p.c.length<2?[...p.c,c]:p.c;draw()});
  $('#go').onclick=toss}
 async function toss(){if(busy)return;if(pl.some(p=>p.c.length!==2)){note('Each player needs exactly two colours');return}busy=true;$('#go').disabled=true;
  const r=[0,1,2,3].map(()=>rnd(6));r.forEach((f,k)=>{const cb=$('#cb'+k);spin[k]=[ROT[f][0]-(1440+rnd(2)*360),ROT[f][1]+(1080+rnd(3)*360)];cb.classList.remove('toss');void cb.offsetWidth;cb.classList.add('toss');cb.style.transitionDelay=k*90+'ms';cb.style.transform='rotateX('+spin[k][0]+'deg) rotateY('+spin[k][1]+'deg)'});
  await sl(2200);const hits=pl.map(p=>r.filter(f=>p.c.includes(f)).length),best=Math.max(...hits),w=hits.reduce((a,h,i)=>h===best?[...a,i]:a,[]),one=w.length===1&&best>0;if(one)pl[w[0]].s++;
  const dots=r.map(f=>'<span class="sw" style="background:'+COL[f][1]+'"></span>').join('');
  hist.unshift('<div class="hrow '+(one?'win':'')+'"><b>'+round+'</b><span>'+dots+'</span><span>'+hits.join(' - ')+'</span><span>'+(one?pl[w[0]].n+' wins':'Tie')+'</span></div>');
  const fin=pl.find(p=>p.s>=goal);$('#res').textContent=(fin?fin.n+' wins the match!':one?pl[w[0]].n+' takes roll '+round:'Tie - no point')+' ('+hits.join(' - ')+' hits)';
  localMatches.unshift({game:'Color Dice',result:one?pl[w[0]].n+' won roll':'Tie',detail:'Round '+round+' / '+hits.join('-')+' hits'});round++;
  const hh=$('#hist');if(hh)hh.innerHTML=hist.join('');if(fin){note('Match over: '+fin.n);$('#go').textContent='New match';$('#go').onclick=()=>{pl.forEach(p=>p.s=0);round=1;hist=[];draw()}}else $('#go').onclick=toss;
  $('#go').disabled=false;busy=false;main.querySelectorAll('.score').forEach((s,i)=>s.firstChild.textContent=pl[i].s+' ')}
 draw()};
/* ---- upgrader dial: pointer-only spin, arc matches the real chance, lands where the result says ---- */
const up0=window.upgradeGame;
window.upgradeGame=async function(){await up0();const svg=$('#upgradeDial'),btn=$('#upgradeBtn');if(!svg||!btn)return;
 const tri=svg.querySelector('path[d^="M150 20"]');if(!tri)return;const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.id='ptr';tri.replaceWith(g);g.appendChild(tri);svg.classList.add('dial');
 const arc=[...svg.querySelectorAll('circle')][1];let mult=2;const ch=()=>50/mult;
 const paint=()=>{arc.style.strokeDasharray=(ch()/100*729)+' 729';$('#dialPct').textContent=ch().toFixed(1)+'%'};paint();
 $('#multPicks').addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(b){mult=+b.dataset.m;paint()}});
 const nb=btn.cloneNode(true);btn.replaceWith(nb);let lock=false;
 nb.onclick=async()=>{const a=document.querySelector('#sourceGrid .selected strong'),b=document.querySelector('#targetGrid .selected strong');if(lock)return;if(!a||!b){note('Pick a starting and a target pet');return}
  lock=true;nb.disabled=true;const win=Math.random()*100<ch(),w=ch()*3.6,ang=win?4+Math.random()*(w-8):w+6+Math.random()*(350-w-6);
  g.style.transition='none';g.style.transform='rotate(0)';void g.getBoundingClientRect();g.style.transition='transform 4.6s cubic-bezier(.08,.78,.13,1)';g.style.transform='rotate('+(1800+ang)+'deg)';$('#upgradeStatus').textContent='Dial spinning';await sl(4750);
  $('#upgradeStatus').textContent=win?'Practice success!':'Practice miss';$('#upgradeResult').innerHTML='<div class="result-card"><b>'+(win?'Success':'Not this time')+'</b><div class="sub">'+a.textContent+' to '+b.textContent+' / '+mult+'x demo</div></div>';
  localMatches.unshift({game:'Upgrader',result:win?'Success':'Miss',detail:mult+'x'});if(win)svg.style.filter='drop-shadow(0 0 22px #fc6f29)';else svg.style.filter='none';nb.disabled=false;lock=false}};
})();
