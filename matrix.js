'use strict';
/* Sector Matrix workspace: Hyperliquid-listed markets grouped by sector, with a momentum state
   per timeframe rung, engine labels and a within-group pair screen. Live data only (public
   Hyperliquid info API, no key). Definitions are in matrix-core.js. Screening labels, not signals. */
(function(){
  const C=MatrixCore, API='https://api.hyperliquid.xyz/info';
  const MAX_CRYPTO=30, MAX_TOTAL=72, MIN_LISTED_VOLUME=100000, SPACING=1400, CANDLE_TTL=30*60000;
  const mx={status:'idle',error:'',universe:[],reads:new Map(),candles:new Map(),done:0,total:0,loadedAt:0,
            cls:'All',rung:'1H',engine:'All',liquid:false,open:null,started:false,timer:null,gen:0,pairKey:'',pairs:[]};
  const classes=['All','Stocks','Indices','Commodities','FX','Crypto'];
  const tones={SURGING:'s2',BUILDING:'s1',QUIET:'s0',FADING:'sm1',BREAKING:'sm2'};
  const arrows={up:'▲',down:'▼',flat:'·'};
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));

  async function info(body){
    const response=await fetch(API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
    if(response.status===429){await sleep(30000);throw new Error('rate limited');}
    if(!response.ok)throw new Error('HTTP '+response.status);
    return response.json();
  }

  async function loadUniverse(){
    const dexes=[''];
    try{const list=await info({type:'perpDexs'});for(const d of list||[])if(d&&d.name)dexes.push(d.name);}catch{/* builder exchanges unavailable: main exchange only */}
    const rows=[];
    for(const dex of dexes){
      try{rows.push(...C.parseUniverse(await info(dex?{type:'metaAndAssetCtxs',dex}:{type:'metaAndAssetCtxs'}),dex));}
      catch(err){if(!dex)throw err;}
    }
    const tagged=rows.map(r=>({...r,...C.classify(r.coin)}));
    const listed=tagged.filter(r=>r.assetClass!=='Crypto'&&r.volume>=MIN_LISTED_VOLUME).sort((a,b)=>b.volume-a.volume);
    const crypto=tagged.filter(r=>r.assetClass==='Crypto').sort((a,b)=>b.volume-a.volume).slice(0,MAX_CRYPTO);
    return [...listed.slice(0,MAX_TOTAL-crypto.length),...crypto];
  }

  function cached(coin){
    try{const raw=sessionStorage.getItem('mx:'+coin);if(!raw)return null;const v=JSON.parse(raw);return Date.now()-v.at<CANDLE_TTL?v:null;}catch{return null;}
  }
  function store(coin,value){try{sessionStorage.setItem('mx:'+coin,JSON.stringify(value));}catch{/* storage full or blocked */}}

  async function loadCandles(coin){
    const hit=cached(coin);
    if(hit)return hit;
    const now=Date.now(), out={at:now};
    for(const [interval,span] of [['1h',30*C.DAY],['1d',260*C.DAY]]){
      out[interval]=C.parseCandles(await info({type:'candleSnapshot',req:{coin,interval,startTime:now-span,endTime:now}}));
      await sleep(SPACING);
    }
    store(coin,out);
    return out;
  }

  async function run(){
    const gen=++mx.gen;
    mx.status='loading';mx.error='';refresh();
    try{
      const universe=await loadUniverse();
      if(gen!==mx.gen)return;
      if(!universe.length)throw new Error('Hyperliquid returned no markets');
      mx.universe=universe;mx.total=universe.length;mx.done=0;refresh();
      for(const market of universe){
        if(gen!==mx.gen||!state.live)return;
        try{
          const candles=await loadCandles(market.coin);
          mx.candles.set(market.coin,candles);
          mx.reads.set(market.coin,C.readMarket(candles,Date.now()));
        }catch{mx.reads.set(market.coin,null);}
        mx.done++;mx.pairKey='';refresh();
      }
      mx.status='ready';mx.loadedAt=Date.now();refresh();
    }catch(err){
      if(gen!==mx.gen)return;
      mx.status='error';mx.error=String(err&&err.message||err);refresh();
    }
  }
  function refresh(){if(state.page==='Sector Matrix')render();}
  /** Console feeds: pairs among the ten most-traded crypto perps, and macro breadth, both from loaded candles. */
  let deckKey='',deckPairs=[];
  mx.deckPairs=function(rung){
    const key=rung+':'+mx.done;if(key===deckKey)return deckPairs;
    const def=C.RUNGS.find(r=>r.id===rung), baseMs=def.base==='1h'?C.HOUR:C.DAY, now=Date.now();
    const top=mx.universe.filter(u=>u.assetClass==='Crypto'&&mx.candles.has(u.coin)).slice(0,10).map(u=>({u,bars:C.aggregate(C.closed(mx.candles.get(u.coin)[def.base]||[],baseMs,now),baseMs,def.ms)}));
    const out=[];
    for(let i=0;i<top.length;i++)for(let j=i+1;j<top.length;j++){const p=C.pairStat(top[i].bars,top[j].bars);if(p&&p.rho!==null&&p.rho>=0.5)out.push({a:top[i].u.name,b:top[j].u.name,...p});}
    deckKey=key;deckPairs=out.sort((x,y)=>Math.abs(y.z)-Math.abs(x.z));
    return deckPairs;
  };
  mx.deckTide=function(rung){
    return C.tide(mx.universe.filter(u=>['Indices','Commodities','FX'].includes(u.assetClass)).map(u=>({name:u.name,read:mx.reads.get(u.coin)})),rung);
  };
  function ensure(){
    if(!state.live||mx.started)return;
    mx.started=true;setTimeout(run,0);
    mx.timer=setInterval(()=>{if(state.live&&!document.hidden&&mx.status!=='loading'&&Date.now()-mx.loadedAt>CANDLE_TTL)run();},60000);
  }

  // ---- view
  const rows=()=>mx.universe.map(u=>({...u,read:mx.reads.get(u.coin)}));
  const cell=r=>r?'<td class="mx-cell '+tones[r.state]+'" title="'+r.state+' · move '+fmt(r.m,2)+'σ · '+r.bars+' bars">'+arrows[r.arrow]+'</td>':'<td class="mx-cell na" title="Not enough closed bars">–</td>';
  const chip=(label,r)=>'<span class="mx-chip '+(r?tones[r.state]:'na')+'">'+label+' '+(r?arrows[r.arrow]+' '+r.state:'–')+'</span>';
  const tab=(attr,value,label,active)=>'<button data-mx-'+attr+'="'+safe(value)+'" class="'+(active?'active':'')+'">'+label+'</button>';
  const align=read=>{const a=C.alignment(read);return a?'<td class="number '+(a.up===a.n?'up':a.up===0?'down':'')+'" title="Rungs whose 3-bar move is positive">'+a.up+' / '+a.n+'</td>':'<td class="muted">—</td>';};
  const hasEngine=(read,rung,engine)=>!!read?.[rung]?.engines.some(e=>engine==='All'||e.engine===engine.toUpperCase());
  const nextRung=id=>{const i=C.RUNGS.findIndex(r=>r.id===id);return C.RUNGS[Math.min(i+2,C.RUNGS.length-1)].id;};

  function pairsFor(list,rung){
    const key=rung+':'+mx.done+':'+mx.cls+':'+(mx.open||'');
    if(key===mx.pairKey)return mx.pairs;
    const def=C.RUNGS.find(r=>r.id===rung), baseMs=def.base==='1h'?C.HOUR:C.DAY, now=Date.now(), bars=new Map();
    for(const m of list){const c=mx.candles.get(m.coin);if(c)bars.set(m.coin,C.aggregate(C.closed(c[def.base]||[],baseMs,now),baseMs,def.ms));}
    const out=[];
    const byGroup=new Map();for(const m of list)(byGroup.get(m.group)||byGroup.set(m.group,[]).get(m.group)).push(m);
    for(const [group,members] of byGroup){
      const top=members.slice(0,8);
      for(let i=0;i<top.length;i++)for(let j=i+1;j<top.length;j++){
        const a=bars.get(top[i].coin),b=bars.get(top[j].coin);if(!a||!b)continue;
        const p=C.pairStat(a,b);if(p&&p.rho!==null&&p.rho>=0.5)out.push({group,a:top[i],b:top[j],...p});
      }
    }
    mx.pairKey=key;mx.pairs=out.sort((x,y)=>Math.abs(y.z)-Math.abs(x.z)).slice(0,14);
    return mx.pairs;
  }

  function body(){
    if(!state.live)return panel('Sector Matrix',empty('This workspace uses live Hyperliquid data only. Switch to Live to load it; replay shows the archived dataset and has no history for these markets.'));
    ensure();
    if(mx.status==='error')return panel('Sector Matrix',empty('Hyperliquid data is unavailable ('+mx.error+'). Nothing is substituted. ')+'<div class="panel-body"><button data-mx-retry="1">Retry</button></div>');
    if(!mx.universe.length)return panel('Sector Matrix',empty('Loading the Hyperliquid market list…'));
    const all=rows(), inClass=all.filter(r=>mx.cls==='All'||r.assetClass===mx.cls);
    const liquid=new Set([...inClass].sort((a,b)=>b.volume-a.volume).slice(0,15).map(r=>r.coin));
    const shown=inClass.filter(r=>(!mx.open||r.group===mx.open)&&(mx.engine==='All'||hasEngine(r.read,mx.rung,mx.engine))&&(!mx.liquid||liquid.has(r.coin)));
    const count=f=>all.filter(f).length;
    const second=nextRung(mx.rung);

    const classTabs=classes.map(c=>tab('class',c,c+' <b>'+count(r=>c==='All'||r.assetClass===c)+'</b>',mx.cls===c)).join('');
    const rungTabs=C.RUNGS.map(r=>tab('rung',r.id,r.id+' <b>'+inClass.filter(x=>x.read?.[r.id]&&x.read[r.id].state!=='QUIET').length+'</b>',mx.rung===r.id)).join('');
    const engineTabs=['All','Trend','Breakout','Reversal','Knife'].map(e=>tab('engine',e,e+(e==='All'?'':' <b>'+inClass.filter(x=>hasEngine(x.read,mx.rung,e)).length+'</b>'),mx.engine===e)).join('')+tab('liquid','1','Liquid 15',mx.liquid);

    const groups=new Map();for(const r of inClass)(groups.get(r.group)||groups.set(r.group,[]).get(r.group)).push(r);
    const cards=[...groups].map(([name,members])=>{
      const g1=C.groupRead(members,mx.rung),g2=C.groupRead(members,second);
      return '<button class="mx-card '+(mx.open===name?'active':'')+'" data-mx-group="'+safe(name)+'"><span class="mx-card-head"><strong>'+safe(name)+'</strong><em>'+members.length+'</em></span>'+
        '<span class="mx-card-states">'+chip(mx.rung,g1)+chip(second,g2)+'</span><span class="mx-card-names">'+safe(members.slice(0,6).map(m=>m.name).join(' · '))+(members.length>6?' …':'')+'</span></button>';
    }).join('');

    const head=['Market','Group','Price','24h','Funding APR',...C.RUNGS.map(r=>r.id),'Scales up','Labels @ '+mx.rung];
    const table='<div class="table-wrap"><table class="data-table mx-table"><thead><tr>'+head.map(h=>'<th scope="col">'+safe(h)+'</th>').join('')+'</tr></thead><tbody>'+
      shown.map(r=>'<tr><td><strong>'+safe(r.name)+'</strong>'+(r.dex?' <span class="muted">'+safe(r.dex)+'</span>':'')+'</td><td class="muted">'+safe(r.group)+'</td><td class="number">'+fmt(r.mark,r.mark<10?4:2)+'</td>'+
        '<td class="number '+tone(r.change)+'">'+pct(r.change)+'</td><td class="number">'+(Number.isFinite(r.funding)?fmt(r.funding*24*365*100,1)+'%':'—')+'</td>'+
        (r.read===undefined?'<td colspan="'+C.RUNGS.length+'" class="muted">queued…</td>':r.read===null?'<td colspan="'+C.RUNGS.length+'" class="muted">candles unavailable</td>':C.RUNGS.map(g=>cell(r.read[g.id])).join(''))+
        align(r.read)+'<td>'+((r.read?.[mx.rung]?.engines||[]).map(e=>'<span class="pill '+(e.side==='long'?'up':'down')+'">'+e.engine+' '+e.side+'</span>').join(' ')||'<span class="muted">—</span>')+'</td></tr>').join('')+
      '</tbody></table></div>';

    const pairs=pairsFor(inClass.filter(r=>!mx.open||r.group===mx.open),mx.rung);
    const pairTable=pairs.length?grid(['Pair','Group','Ratio z-score','ρ returns','Bond','Swing','Half-life','Bars','Read'],pairs.map(p=>[
      '<strong>'+safe(p.a.name+' / '+p.b.name)+'</strong>',safe(p.group),'<span class="'+(p.z>0?'up':'down')+'">'+fmt(p.z,2)+'</span>',fmt(p.rho,2),p.bond,'<span class="'+(p.swing==='OSCILLATING'?'up':'warn')+'">'+p.swing+'</span>',p.halfLife?fmt(p.halfLife,1)+' bars':'—',p.n,
      safe(Math.abs(p.z)<1.5?'inside normal range':p.z>0?p.a.name+' rich vs '+p.b.name:p.a.name+' cheap vs '+p.b.name)])):empty('No correlated pairs with enough aligned bars yet.');

    const progress=mx.status==='loading'?'Loading candles '+mx.done+' / '+mx.total+' (rate-limited to stay inside Hyperliquid limits)':'Loaded '+mx.done+' markets · '+new Date(mx.loadedAt).toISOString().slice(11,16)+' UTC';
    return '<div class="mx-bar"><div class="mx-row"><span class="mx-label">Asset class</span>'+classTabs+'</div><div class="mx-row"><span class="mx-label">Rung</span>'+rungTabs+'</div>'+
      '<div class="mx-row"><span class="mx-label">Engine</span>'+engineTabs+'<span class="pill">'+safe(progress)+'</span></div></div>'+
      '<div class="mx-cards">'+cards+'</div>'+
      panel((mx.open||mx.cls)+' · state matrix',table,'<div class="mx-legend">'+C.STATES.map(s=>'<span class="mx-chip '+tones[s]+'">'+s+'</span>').join('')+'<span class="muted">▲▼ change in the move</span>'+(mx.open?'<button data-mx-group="">Show all groups</button>':'')+'</div>')+
      '<div class="full-panel">'+panel('Pair engine · within group · '+mx.rung,pairTable)+'</div>'+
      '<div class="full-panel">'+panel('Method and limits','<div class="panel-body">'+
        text('Universe: markets listed on Hyperliquid. All listed stock, index, commodity and FX perps above $100k daily volume, plus the 30 most-traded crypto perps. Grouping is this project\'s own symbol map; unrecognised names go to an "Other" group.')+
        text('State per rung: the last three closed bars\' move divided by that rung\'s own volatility (50 bars). SURGING ≥ +1.5σ, BUILDING ≥ +0.5σ, QUIET, FADING ≤ −0.5σ, BREAKING ≤ −1.5σ. The arrow is the change in that move versus three bars earlier. 3H, 6H, 2D and 3D are built from hourly and daily bars.')+
        text('Labels: TREND = state with price above EMA20 above EMA50 (or the mirror). BREAKOUT = new 55-bar closing high or low. REVERSAL = BREAKING with RSI below 30, or SURGING with RSI above 70.')+
        text('KNIFE = a pullback against a larger trend: this rung FADING or BREAKING with RSI below 35 while the rung three steps up is in an uptrend (mirrored for shorts). "Scales up" counts the rungs whose three-bar move is positive, a simple up-or-down vote per timeframe. Liquid 15 keeps the fifteen most-traded markets in the selected class.')+
        text('Pair engine: bond is TIGHT at return correlation ≥ 0.8 and LOOSE at ≥ 0.5. Swing is OSCILLATING when the log ratio crossed its mean at least 8 times in the window with a half-life of 25 bars or less, otherwise DIVERGING. A stretched ratio in a diverging pair is more likely a break than a reversion candidate. Size the two legs to equal notional if you study one.')+
        text('These are screening labels with no measured edge on these markets. In this project\'s own tests on crypto daily data, trend and breakout rules beat holding and dip-buying rules lost to it. Pair z-scores describe the last 100 bars and are not arbitrage signals. Stock and commodity perps trade around the clock and can gap from their underlying markets when those are closed. Order routing is disabled.')+'</div>')+'</div>';
  }

  document.addEventListener('click',e=>{
    const d=e.target.closest('button')?.dataset;if(!d)return;
    if('mxClass' in d){mx.cls=d.mxClass;mx.open=null;}
    else if('mxRung' in d)mx.rung=d.mxRung;
    else if('mxEngine' in d)mx.engine=d.mxEngine;
    else if('mxLiquid' in d)mx.liquid=!mx.liquid;
    else if('mxGroup' in d)mx.open=mx.open===d.mxGroup||!d.mxGroup?null:d.mxGroup;
    else if('mxRetry' in d){mx.started=false;clearInterval(mx.timer);mx.status='idle';}
    else return;
    mx.pairKey='';render();
  });
  extraPages['Sector Matrix']=body;
  mx.start=ensure;
  window.sectorMatrix=mx; // inspection handle for tests and the bridge consoles
})();
