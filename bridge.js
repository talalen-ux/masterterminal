'use strict';
/* Fractal Bridge: side consoles and status wires around the view screen.
   Everything shown here is derived from the terminal's own dataset and live feeds.
   Nothing is synthetic: when an input is missing the console says so. */
(function(){
  const cache=new Map();
  const put=(sel,html)=>{if(cache.get(sel)!==html){cache.set(sel,html);const el=$(sel);if(el)el.innerHTML=html;}};
  const box=(title,tag,body)=>'<section class="console"><h3><span>'+safe(title)+'</span><em>'+safe(tag)+'</em></h3>'+body+'</section>';
  const row=(a,b,cl='')=>'<div class="row"><span>'+safe(a)+'</span><strong class="'+cl+'">'+safe(b)+'</strong></div>';
  const go=(page,label)=>'<button class="link" data-page="'+safe(page)+'">'+safe(label)+'</button>';

  function relativeValue(){
    const list=pairUniverse.map(([a,b])=>({a,b,p:pair(a,b)})).filter(r=>r.p).sort((x,y)=>x.p.rank-y.p.rank);
    if(!list.length)return box('Relative value','ratios','<div class="sub">No aligned pairs at this date.</div>');
    const lo=list[0],hi=list.at(-1);
    const name=r=>marketNames[r.a]+' / '+marketNames[r.b];
    return box('Relative value','252-obs percentile',
      '<div class="sub">Lowest ratio percentile</div><div class="label-box">'+safe(name(lo))+'</div>'+
      row('Percentile',fmt(lo.p.rank,1)+'%')+row('Z-score',fmt(lo.p.z,2))+row('As of',lo.p.date)+
      '<div class="sub" style="margin-top:8px">Highest ratio percentile</div>'+row(name(hi),fmt(hi.p.rank,1)+'%')+
      '<span class="note-chip">low percentile ≠ cheap</span>'+go('Deep Cheap','Open relative value'));
  }

  function structure(){
    const ids=Object.keys(data.research);
    const rows=ids.map(id=>{
      const f=asOfFeatures(id),cols=data.research[id].columns;
      const dsp=cols.find(c=>c.startsWith('dsp_')),clk=cols.find(c=>c.startsWith('clock_'));
      if(!f)return row(marketNames[id],'unavailable');
      const d=dsp?f.get(dsp):null,c=clk?f.get(clk):null;
      return row(marketNames[id],(Number.isFinite(d)?'DSP '+fmt(d,2):'DSP —')+' · '+(Number.isFinite(c)?'age '+fmt(c,0):'age —'));
    }).join('');
    return box('Swing structure','confirmed pivots',rows+'<div class="sub">Position inside the last confirmed swing range and its age. Structure only — not a forecast.</div>'+go('Dynamic Stochastic','Open structure'));
  }

  function sessions(now){
    const d=new Date(now),wd=d.getUTCDay(),h=d.getUTCHours()+d.getUTCMinutes()/60;
    if(wd===6||(wd===0&&h<22))return ['Weekend','Traditional markets closed · crypto trades 24/7'];
    const open=[];
    if(h>=0&&h<8)open.push('Asia');
    if(h>=7&&h<16.5)open.push('Europe');
    if(h>=13.5&&h<21)open.push('US cash');
    return [open.length?open.join(' + '):'Between sessions','Approximate UTC session hours; holidays not modeled'];
  }
  function clock(){
    const now=Date.now(),[s,note]=sessions(now);
    return box('Deck clock','UTC','<div class="big" id="console-clock">'+new Date(now).toISOString().slice(11,19)+'</div>'+
      '<div class="sub">'+safe(new Date(now).toUTCString().slice(0,16))+'</div>'+row('Session',s)+
      row('View',state.live?'Live':'Replay '+state.date)+'<div class="sub">'+safe(note)+'</div>');
  }

  function gauge(){
    const r=risk();
    if(!r)return box('Risk gauge','macro','<div class="sub">Needs VIX, S&amp;P 500 and US 10Y history at this date.</div>');
    const names=['','Calm','Watch','Elevated','Stress'],colors=['','#39f5a2','#ffc24a','#ff9a4a','#ff6b8f'];
    const ang=Math.PI*(1-(r.level-0.5)/4),x=60+42*Math.cos(ang),y=62-42*Math.sin(ang);
    const arc=(i)=>{const a0=Math.PI*(1-i/4),a1=Math.PI*(1-(i+1)/4);return '<path d="M'+(60+50*Math.cos(a0)).toFixed(1)+' '+(62-50*Math.sin(a0)).toFixed(1)+' A50 50 0 0 1 '+(60+50*Math.cos(a1)).toFixed(1)+' '+(62-50*Math.sin(a1)).toFixed(1)+'" stroke="'+colors[i+1]+'" stroke-width="5" fill="none" opacity="'+(i+1===r.level?1:.35)+'"/>';};
    const svg='<svg class="gauge" viewBox="0 0 120 70" role="img" aria-label="Risk level '+r.level+' of 4">'+[0,1,2,3].map(arc).join('')+
      '<line x1="60" y1="62" x2="'+x.toFixed(1)+'" y2="'+y.toFixed(1)+'" stroke="#eef0ff" stroke-width="2"/><circle cx="60" cy="62" r="3" fill="#eef0ff"/></svg>';
    return box('Risk gauge','level '+r.level+' / 4',svg+'<div class="label-box" style="color:'+colors[r.level]+';border-color:'+colors[r.level]+'">'+names[r.level].toUpperCase()+'</div>'+
      row('VIX percentile',fmt(r.vp,0)+'%',r.flags[0]?'warn':'')+row('S&P 20-obs',pct(r.e),r.flags[1]?'down':'')+row('US10Y 20-obs',(r.dr>0?'+':'')+fmt(r.dr,0)+' bp',r.flags[2]?'warn':'')+
      '<div class="sub">Dated observations: VIX '+safe(r.vixDate)+', S&amp;P '+safe(r.eqDate)+'. Not streaming.</div>'+go('DEFCON','Open risk desk'));
  }

  function ledgerFeed(){
    const rows=data.forecasts.filter(f=>f.date<=state.date).sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:a.symbol.localeCompare(b.symbol)).slice(0,6).map(f=>{
      const o=outcome(f);
      return row(f.date.slice(5)+' '+marketNames[f.symbol],o,o==='Upper first'?'up':o==='Lower first'?'down':'');
    }).join('');
    return box('Truth ledger','archived',(rows||'<div class="sub">No archived forecasts at this date.</div>')+
      '<span class="note-chip">RFSD V2 · model rejected</span>'+go('Truth Ledger','Open ledger'));
  }

  function feeds(){
    if(!state.live)return box('Feeds','replay','<div class="sub">Replay mode: live subscriptions are stopped and the archived dataset is shown.</div>');
    const names=['Binance','Hyperliquid','Coinbase','Deribit','CoinGecko','DefiLlama'];
    return box('Feeds','public · no keys',names.map(n=>{
      const h=marketsLive.health.get(n)??'Awaiting data',ok=/live|ok|connected|open|stream/i.test(h),bad=/unavail|error|closed|fail|block/i.test(h);
      return '<div class="row"><span><i class="led '+(ok?'ok':bad?'bad':'wait')+'"></i>'+safe(n)+'</span><strong>'+safe(h)+'</strong></div>';
    }).join('')+'<div class="sub">Feeds blocked in your region show as unavailable; no substitute data is used.</div>');
  }

  function wires(){
    const q=Object.keys(M).map(id=>{const x=quote(id);return '<span><b>'+safe(marketNames[id])+'</b> '+fmt(x.value,id==='DEXUSEU'?4:2)+' <i class="'+tone(x.change)+'">'+pct(x.change)+'</i> <span class="tag">'+safe(x.date??'n/a')+'</span></span>';}).join('');
    put('#wire-top .wire-track','<span>'+(state.live?'LIVE MODE · crypto streams':'HISTORICAL REPLAY · '+safe(state.date))+'</span>'+q+'<span>Macro series are dated observations, not streaming prices</span>');
    const count=(arr,key)=>arr.reduce((m,r)=>(m[r[key]]=(m[r[key]]||0)+1,m),{});
    const reg=Object.entries(count(data.registry,'status')).map(([k,v])=>k+' '+v).join(' · ');
    const aud=Object.entries(count(data.audit,'result')).map(([k,v])=>k.replace(/_/g,' ')+' '+v).join(' · ');
    put('#wire-bottom .wire-track','<span>Research wire</span><span>Protocol registry: <b>'+safe(reg)+'</b></span><span>Public call audit ('+data.audit.length+' records): <b>'+safe(aud)+'</b></span>'+
      '<span>No model approved · probabilities shown are archived research, not signals</span><span>Clean-room reconstruction from public observations · proprietary methods not recovered</span><span>Order routing disabled</span>');
  }

  function renderBridge(){
    try{
      put('#console-left',relativeValue()+structure()+clock());
      put('#console-right',gauge()+ledgerFeed()+feeds());
      wires();
    }catch(err){console.error('bridge',err);}
  }
  const baseRender=render;
  render=function(){baseRender();renderBridge();};
  setInterval(()=>{
    const t=new Date().toISOString().slice(11,19);
    const a=$('#deck-clock'),b=$('#console-clock');if(a)a.textContent=t+' UTC';if(b)b.textContent=t;
  },1000);
  setInterval(()=>{if(state.live)renderBridge();},5000);
  renderBridge();
})();
