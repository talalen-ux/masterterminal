'use strict';
/* Fractal Bridge: the deck scene, side consoles and status wires around the view screen.
   Everything shown here is derived from the terminal's own dataset and live feeds.
   Nothing is synthetic: when an input is missing the console says so. */
(function(){
  const cache=new Map();
  const put=(sel,html)=>{if(cache.get(sel)!==html){cache.set(sel,html);const el=$(sel);if(el)el.innerHTML=html;}};
  const box=(title,body,cls='',page='')=>'<section class="console '+cls+'"'+(page?' data-page="'+safe(page)+'" title="Open '+safe(page)+'"':'')+'><h3>'+safe(title)+'</h3>'+body+'</section>';

  /* ---------- deck scene (original vector art, drawn once) ---------- */
  function scene(){
    const W=1600,H=900,hz=640,cx=800;
    let s='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><defs>'+
      '<linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0828"/><stop offset="1" stop-color="#15104a"/></linearGradient>'+
      '<linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1260"/><stop offset=".5" stop-color="#0b0a36"/><stop offset="1" stop-color="#05041a"/></linearGradient>'+
      '<radialGradient id="neb1" cx=".3" cy=".5" r=".6"><stop offset="0" stop-color="#19c7b0" stop-opacity=".9"/><stop offset="1" stop-color="#19c7b0" stop-opacity="0"/></radialGradient>'+
      '<radialGradient id="neb2" cx=".72" cy=".45" r=".55"><stop offset="0" stop-color="#ff4a3a" stop-opacity=".9"/><stop offset="1" stop-color="#ff4a3a" stop-opacity="0"/></radialGradient>'+
      '<filter id="glow" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="5"/></filter></defs>'+
      '<rect width="'+W+'" height="'+H+'" fill="url(#wall)"/>';
    // window strip behind the chair
    s+='<rect x="520" y="470" width="560" height="120" fill="#06041a"/><rect x="520" y="470" width="560" height="120" fill="url(#neb1)"/><rect x="520" y="470" width="560" height="120" fill="url(#neb2)"/>';
    // bulkhead ribs, mirrored
    for(const side of [1,-1]){
      const X=x=>side===1?x:W-x;
      for(let i=0;i<5;i++){
        const x0=20+i*105,top=40+i*26,bot=hz+ (4-i)*14;
        s+='<polygon points="'+X(x0)+','+top+' '+X(x0+78)+','+(top+34)+' '+X(x0+78)+','+(bot-30)+' '+X(x0)+','+bot+'" fill="#0d0b33" stroke="#3a2c8c" stroke-width="2"/>'+
           '<polygon points="'+X(x0+78)+','+(top+34)+' '+X(x0+100)+','+(top+44)+' '+X(x0+100)+','+(bot-40)+' '+X(x0+78)+','+(bot-30)+'" fill="#1a1560" stroke="#4b3bb0" stroke-width="1.5"/>'+
           '<line x1="'+X(x0+14)+'" y1="'+(top+60)+'" x2="'+X(x0+14)+'" y2="'+(bot-70)+'" stroke="#6a4fd6" stroke-width="2" opacity=".55"/>'+
           '<line x1="'+X(x0+40)+'" y1="'+(top+90)+'" x2="'+X(x0+64)+'" y2="'+(top+120)+'" stroke="#c9963a" stroke-width="1.5" opacity=".5"/>'+
           '<rect x="'+(X(x0+30)-4)+'" y="'+(top+200+i*20)+'" width="8" height="4" fill="#59e3ff" opacity=".7"/>';
      }
    }
    // ceiling beam
    s+='<polygon points="0,0 '+W+',0 '+W+',34 1180,64 420,64 0,34" fill="#070620" stroke="#2c2478" stroke-width="2"/>';
    // floor
    s+='<rect x="0" y="'+hz+'" width="'+W+'" height="'+(H-hz)+'" fill="url(#floor)"/>';
    for(let i=-14;i<=14;i++){const xb=cx+i*150;const xt=cx+i*58;s+='<line x1="'+xt+'" y1="'+hz+'" x2="'+xb+'" y2="'+H+'" stroke="#3b2fa0" stroke-width="1.2" opacity=".55"/>';}
    [0,26,62,112,182].forEach((d,k)=>{const y=hz+d;const hot=k<2;
      s+=(hot?'<line x1="0" y1="'+y+'" x2="'+W+'" y2="'+y+'" stroke="#e24dff" stroke-width="7" filter="url(#glow)" opacity=".9"/>':'')+
         '<line x1="0" y1="'+y+'" x2="'+W+'" y2="'+y+'" stroke="'+(hot?'#f39bff':'#3b2fa0')+'" stroke-width="'+(hot?2.2:1.4)+'" opacity="'+(hot?1:.6)+'"/>';});
    for(let i=-7;i<=7;i++){const xt=cx+i*58*2,xb=cx+i*66*2;s+='<line x1="'+xt+'" y1="'+hz+'" x2="'+xb+'" y2="'+(hz+26)+'" stroke="#f39bff" stroke-width="1.6" opacity=".8"/>';}
    // floor light bars
    for(let i=0;i<8;i++){const x=22+i*200;s+='<rect x="'+x+'" y="832" width="150" height="9" rx="4" fill="#3fb6ff" filter="url(#glow)"/><rect x="'+x+'" y="833" width="150" height="6" rx="3" fill="#bfeaff"/>';}
    // command chair silhouette
    s+='<g fill="#120e3e" stroke="#3a2c8c" stroke-width="2"><polygon points="742,640 730,500 760,470 778,430 822,430 840,470 870,500 858,640"/><polygon points="700,650 716,560 742,560 742,650"/><polygon points="900,650 884,560 858,560 858,650"/><polygon points="690,690 716,640 884,640 910,690"/></g>'+
       '<polygon points="770,500 800,452 830,500 822,610 778,610" fill="#1d1766" stroke="#5a46c8" stroke-width="1.5"/>';
    return s+'</svg>';
  }

  /* ---------- left consoles ---------- */
  function pairs(){return pairUniverse.map(([a,b])=>({a,b,p:pair(a,b)})).filter(r=>r.p&&Number.isFinite(r.p.z));}
  const short=id=>String(id).replace(/USDT$/,'').replace('DCOILWTICO','WTI').replace('DEXUSEU','EURUSD');
  /* One shape for both sources: live Hyperliquid crypto pairs when loaded, else the archived daily ratios. */
  function deckPairs(){
    const sm=window.sectorMatrix;
    if(state.live&&sm){sm.start();const live=sm.deckPairs('1H');if(live.length>=3)return {src:'HL crypto · 1H',list:live.map(p=>({a:p.a,b:p.b,p:{z:p.z,rank:null,date:new Date(p.asOf).toISOString().slice(0,16).replace('T',' ')+'Z',bond:p.bond,swing:p.swing}}))};}
    return {src:'252 obs',list:pairs()};
  }
  function pairMap(){
    const {src,list}=deckPairs();
    if(!list.length)return box('Pair map · no data','<div class="sub">No aligned pairs at this date.</div>','c-plain');
    const top=[...list].sort((x,y)=>Math.abs(y.p.z)-Math.abs(x.p.z)).slice(0,7),ext=top[0],zmax=Math.abs(ext.p.z)||1;
    let g='';
    for(let i=0;i<70;i++){const a=i*2.399,r=12+((i*37)%55);g+='<rect x="'+(100+r*1.5*Math.cos(a)).toFixed(0)+'" y="'+(62+r*.5*Math.sin(a)).toFixed(0)+'" width="3" height="3" fill="#5f6fb8" opacity="'+(.25+((i*13)%10)/22).toFixed(2)+'"/>';}
    top.forEach((r,i)=>{
      const a=Math.PI*(.9+i*.62),rad=30+45*Math.abs(r.p.z)/zmax,x=100+rad*1.35*Math.cos(a),y=62+rad*.62*Math.sin(a),c=r.p.z<0?'#39ff7a':'#ff3b4a';
      g+='<line x1="100" y1="62" x2="'+x.toFixed(1)+'" y2="'+y.toFixed(1)+'" stroke="'+c+'" stroke-width="'+(i?1.2:2.5)+'" opacity="'+(i?.45:.85)+'"/>'+
         '<rect x="'+(x-5).toFixed(1)+'" y="'+(y-5).toFixed(1)+'" width="10" height="10" fill="'+c+'"/><rect x="'+(x-1.5).toFixed(1)+'" y="'+(y-1.5).toFixed(1)+'" width="3" height="3" fill="#fff"/>'+
         (i<4?'<text x="'+(x+7).toFixed(1)+'" y="'+(y-6).toFixed(1)+'" font-size="7.5" font-weight="800" fill="'+c+'" font-family="Jost,sans-serif">'+safe(short(r.a))+'</text>':'');
    });
    g+='<rect x="93" y="55" width="14" height="14" fill="#2f9bff"/><rect x="98" y="60" width="4" height="4" fill="#fff"/>';
    const side=ext.p.z<0?'low':'high';
    return box('● Ratio map · '+src,'<svg viewBox="0 0 200 124" role="img" aria-label="Pair ratio map">'+g+'</svg>'+
      '<div class="sub" style="text-align:left">'+safe(short(ext.a)+'/'+short(ext.b))+' '+side+' · z '+fmt(ext.p.z,2)+'</div>','c-plain','Deep Cheap');
  }
  function bond(){
    const {src,list}=deckPairs();
    if(list.length&&list[0].p.rank===null){
      const r=[...list].sort((x,y)=>Math.abs(y.p.z)-Math.abs(x.p.z))[0],z=r.p.z;
      const call=z<=-2?'Deep low':z<=-1?'Low':z>=2?'Deep high':z>=1?'High':'In range';
      return box('The read · widest gap','<div class="bond"><div class="slot">'+safe(short(r.a)+' / '+short(r.b))+'</div><div class="call'+(z>=1?' hot':'')+'">'+call+'</div>'+
        '<div class="slot">Z '+fmt(z,2)+' · '+safe(r.p.swing.toLowerCase())+'</div><div class="chip">'+safe(r.p.bond)+'</div><div class="sub">'+safe(src)+' · low ≠ cheap</div></div>','c-yellow','Sector Matrix');
    }
    if(!list.length)return box('The read · widest gap','<div class="sub">No aligned pairs at this date.</div>','c-yellow');
    const r=[...list].sort((x,y)=>Math.abs(y.p.rank-50)-Math.abs(x.p.rank-50))[0],k=r.p.rank;
    const call=k<=10?'Deep low':k<=30?'Low':k>=90?'Deep high':k>=70?'High':'Mid range';
    const hold=Math.abs(r.p.z)>=2?'Stretched':Math.abs(r.p.z)>=1?'Loose':'Tight';
    return box('The read · widest gap','<div class="bond"><div class="slot">'+safe(short(r.a)+' / '+short(r.b))+'</div><div class="call'+(k>=70?' hot':'')+'">'+call+'</div>'+
      '<div class="slot">PCTL '+fmt(k,0)+' · Z '+fmt(r.p.z,2)+'</div><div class="chip">'+hold+'</div><div class="sub">low percentile ≠ cheap · '+safe(r.p.date)+'</div></div>','c-yellow','Deep Cheap');
  }
  const NY=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour12:false,weekday:'short',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  function ny(now){const o={};for(const p of NY.formatToParts(new Date(now)))o[p.type]=p.value;if(o.hour==='24')o.hour='00';return o;}
  function session(o){
    const h=+o.hour+ +o.minute/60;
    if(o.weekday==='Sat'||o.weekday==='Sun')return 'Weekend · crypto never closes';
    if(h>=9.5&&h<16)return 'US cash session';
    if(h>=4&&h<9.5)return 'US pre-market';
    if(h>=16&&h<20)return 'US after hours';
    return 'Overnight · crypto never closes';
  }
  function clock(){
    const o=ny(Date.now());
    return box('The clock · New York','<div class="clockface"><div class="t"><span id="console-clock">'+o.hour+':'+o.minute+'</span><sup id="console-sec">'+o.second+'</sup></div>'+
      '<div class="d">'+safe(o.weekday+', '+o.month+' '+o.day)+'</div><div class="s">'+safe(session(o))+'</div>'+
      '<div class="evt"><i></i><div><b>'+(state.live?'Live view':'Replay view')+'</b><em>'+(state.live?'public feeds · no keys':'as of '+safe(state.date))+'</em></div></div></div>','c-cyan');
  }

  /* ---------- right consoles ---------- */
  function scope(){
    let arc='';
    const sm=window.sectorMatrix,t=state.live&&sm?sm.deckTide('1D'):null;
    for(let i=0;i<27;i++){const a=Math.PI*(1-i/26),t=i/26,c=t<.42?'#ff5b6e':t<.5?'#ffa24a':t<.58?'#ffe81a':t<.68?'#b6e85a':'#27d6b4';
      arc+='<rect x="'+(100+78*Math.cos(a)-3).toFixed(1)+'" y="'+(92-78*Math.sin(a)-3).toFixed(1)+'" width="6" height="6" fill="'+c+'"/>';}
    if(t){
      const ang=Math.PI*(1-(t.balance+1)/2),x=100+66*Math.cos(ang),y=92-66*Math.sin(ang); // more hot swings left, more dead swings right
      return box('Tide scope · macro','<div class="scope"><svg viewBox="0 0 200 100" role="img" aria-label="'+t.hot+' hot, '+t.dead+' dead of '+t.n+'">'+arc+'<line x1="100" y1="92" x2="'+(200-x).toFixed(1)+'" y2="'+y.toFixed(1)+'" stroke="#fff" stroke-width="4" stroke-linecap="round"/><rect x="95" y="87" width="10" height="10" rx="2" fill="#fff"/></svg>'+
        '<div class="big">'+t.label+'</div><div class="lead">Leads · '+safe(t.lead)+'</div><div class="foot"><span>'+t.hot+' hot</span><span>'+t.n+' names · 1D</span><span>'+t.dead+' dead</span></div></div>','','Sector Matrix');
    }
    const r=risk();
    if(!r)return box('Risk scope · macro','<div class="scope"><svg viewBox="0 0 200 100">'+arc+'</svg><div class="lead">No reading</div><div class="sub">Needs VIX, S&amp;P 500 and US 10Y at this date.</div></div>');
    const names=['','Tide calm','Tide mixed','Tide rough','Tide stress'];
    const ang=Math.PI*(r.level-.5)/4, x=100-66*Math.cos(ang), y=92-66*Math.sin(ang); // stress swings left, calm right
    const hot=r.flags.filter(Boolean).length;
    const svg='<svg viewBox="0 0 200 100" role="img" aria-label="Risk level '+r.level+' of 4">'+arc+'<line x1="100" y1="92" x2="'+(200-x).toFixed(1)+'" y2="'+y.toFixed(1)+'" stroke="#fff" stroke-width="4" stroke-linecap="round"/><rect x="95" y="87" width="10" height="10" rx="2" fill="#fff"/></svg>';
    return box('Risk scope · macro','<div class="scope">'+svg+'<div class="big">'+names[r.level]+'</div><div class="lead">Level '+r.level+' / 4</div>'+
      '<div class="foot"><span>'+hot+' hot</span><span>3 inputs · 1D</span><span>'+(3-hot)+' quiet</span></div></div>','','DEFCON');
  }
  function ledger(){
    const all=data.forecasts.filter(f=>f.date<=state.date).sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:a.symbol.localeCompare(b.symbol));
    const rows=all.slice(0,4).map(f=>{
      const o=outcome(f),cl=o==='Upper first'?'up':o==='Lower first'?'':'flat';
      return '<div class="led-row '+cl+'"><i></i><div><em>'+safe(marketNames[f.symbol])+' · '+safe(f.date)+'</em><b>'+safe(o)+'</b></div></div>';
    }).join('');
    return box('The ledger · '+all.length+' on · 0 live',(rows||'<div class="sub">No archived forecasts at this date.</div>')+'<div class="grade">model rejected · research only</div>','','Truth Ledger');
  }
  function orbit(){
    let feeds='<span>Replay · streams stopped</span>';
    if(state.live)feeds=['Binance','Hyperliquid','Coinbase','Deribit'].map(n=>{
      const h=marketsLive.health.get(n)??'Awaiting data',ok=/live|ok|connected|open|stream/i.test(h),bad=/unavail|error|closed|fail|block/i.test(h);
      return '<span title="'+safe(h)+'"><i class="led '+(ok?'ok':bad?'bad':'wait')+'"></i>'+safe(n)+'</span>';}).join('');
    return box('Orbit · feeds','<div class="orbit"><div class="feeds">'+feeds+'</div></div>','c-plain');
  }

  /* ---------- wires ---------- */
  const putWire=(sel,html)=>put(sel,html+html); // doubled so the loop is seamless
  function wires(){
    const o=ny(Date.now());
    const q=Object.keys(M).map(id=>{const x=quote(id);return '<span><b>'+safe(marketNames[id])+'</b> '+fmt(x.value,id==='DEXUSEU'?4:2)+' <i class="'+tone(x.change)+'">'+pct(x.change)+'</i> <span class="tag">'+safe(x.date??'n/a')+'</span></span>';}).join('');
    putWire('#wire-top .wire-track','<span class="hl">Deck news · '+o.hour+':'+o.minute+' ET · '+safe(session(o))+'</span><span>'+(state.live?'Live mode · crypto streams':'Historical replay · '+safe(state.date))+'</span>'+q+'<span>Macro series are dated observations, not streaming prices</span>');
    const count=(arr,key)=>arr.reduce((m,r)=>(m[r[key]]=(m[r[key]]||0)+1,m),{});
    const reg=Object.entries(count(data.registry,'status')).map(([k,v])=>k+' '+v).join(' · ');
    const aud=Object.entries(count(data.audit,'result')).map(([k,v])=>k.replace(/_/g,' ')+' '+v).join(' · ');
    putWire('#wire-bottom .wire-track','<span>Research wire</span><span>Protocol registry · <b>'+safe(reg)+'</b></span><span>Public call audit · '+data.audit.length+' records · <b>'+safe(aud)+'</b></span>'+
      '<span>No model approved · probabilities shown are archived research, not signals</span><span>Clean-room reconstruction from public observations · proprietary methods not recovered</span><span>Order routing disabled</span>');
  }

  let lastPage=null;
  function renderBridge(){
    try{
      put('#console-left',pairMap()+bond()+clock());
      put('#console-right',scope()+ledger()+orbit());
      wires();
      const o=ny(Date.now()),line='ET · '+session(o)+' · '+(state.live?'live':'replay');
      const dl=$('#deck-line');if(dl&&dl.textContent!==line)dl.textContent=line;
      if(lastPage!==state.page){lastPage=state.page;const act=$('#navigation .nav-btn.active');if(act&&act.scrollIntoView)act.scrollIntoView({inline:'center',block:'nearest'});const ws=$('#workspace');if(ws)ws.scrollTop=0;const st=$('.bridge-stage');if(st)st.scrollTop=0;}
      const lm=$('#live-mode'),label=state.live?'LIVE · ON':'LIVE · OFF';if(lm&&lm.textContent!==label)lm.textContent=label;
    }catch(err){console.error('bridge',err);}
  }
  $('#scene').innerHTML=scene();
  const baseRender=render;
  render=function(){baseRender();renderBridge();};
  function walk(on){document.body.classList.toggle('walked',on);$('#walk-up').setAttribute('aria-pressed',String(on));}
  $('#walk-up').addEventListener('click',()=>walk(!document.body.classList.contains('walked')));
  $('.viewscreen-head').addEventListener('dblclick',()=>walk(!document.body.classList.contains('walked')));
  document.addEventListener('keydown',e=>{if(e.key==='Escape')walk(false);});
  document.addEventListener('click',e=>{const c=e.target.closest('.console[data-page]');if(c&&!e.target.closest('button'))changePage(c.dataset.page);});
  $('#full-screen').addEventListener('click',()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.().catch(()=>{});});
  setInterval(()=>{
    const o=ny(Date.now()),a=$('#deck-clock'),b=$('#console-clock'),c=$('#console-sec');
    if(a)a.textContent=o.hour+':'+o.minute+':'+o.second;if(b)b.textContent=o.hour+':'+o.minute;if(c)c.textContent=o.second;
  },1000);
  setInterval(()=>{if(state.live)renderBridge();},5000);
  renderBridge();
})();
