'use strict';
/* Holder Supply workspace: how long coins have sat unmoved, long- vs short-term holder supply,
   and exchange balances and flows, for BTC and ETH. Free sources only:
     - Coin Metrics community CSV (GitHub): supply, exchange supply, exchange flows, MVRV   [BTC, ETH]
     - /api/onchain (server function -> CoreCharts, BGeometrics fallback): age bands, LTH/STH, SOPR   [BTC]
   Respects the replay date. Readings are descriptive; nothing here is a trading signal. */
(function(){
  const H=HolderCore;
  const CM='https://raw.githubusercontent.com/coinmetrics/data/master/csv/';
  const COLS=['PriceUSD','SplyCur','SplyExNtv','FlowInExNtv','FlowOutExNtv','CapMVRVCur'];
  const hs={asset:'BTC',range:365,cm:{},cmState:{},cohorts:null,cohortState:'idle',cohortError:''};
  const colors=['#ff6b8f','#ffc24a','#39f5a2','#3fd8ff','#b267ff','#eef0ff'];

  function loadCm(asset){
    if(hs.cmState[asset])return;
    hs.cmState[asset]='loading';
    fetch(CM+asset.toLowerCase()+'.csv',{signal:AbortSignal.timeout(45000)}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.text();})
      .then(t=>{hs.cm[asset]=H.parseCsv(t,COLS);hs.cmState[asset]='ready';})
      .catch(e=>{hs.cmState[asset]='error: '+(e.message||e);}).finally(redraw);
  }
  function loadCohorts(){
    if(hs.cohortState!=='idle')return;
    hs.cohortState='loading';
    if(location.protocol==='file:'){hs.cohortState='error';hs.cohortError='age-band data is served by the deployed site (/api/onchain); it is not available when the page is opened as a local file';return;}
    fetch('/api/onchain',{signal:AbortSignal.timeout(30000)}).then(async r=>{const j=await r.json().catch(()=>null);if(!r.ok||!j||j.status!=='ok')throw new Error(j?.reason||('HTTP '+r.status));return j;})
      .then(j=>{hs.cohorts=j;hs.cohortState='ready';}).catch(e=>{hs.cohortState='error';hs.cohortError=String(e.message||e);}).finally(redraw);
  }
  function redraw(){if(state.page==='Holder Supply')render();}

  // ---- small SVG charts
  const W=640;
  function window_(series){
    if(!series||!series.length)return [];
    const s=H.upTo(series,state.date);
    if(!hs.range||!s.length)return s;
    const from=new Date(Date.parse(s[s.length-1][0]+'T00:00:00Z')-hs.range*86400000).toISOString().slice(0,10);
    return s.filter(r=>r[0]>=from);
  }
  const thin=(s,max=320)=>{if(s.length<=max)return s;const k=Math.ceil(s.length/max);return s.filter((_,i)=>i%k===0||i===s.length-1);};
  function lines(list,{h=170,zero=false,unit=''}={}){
    const sets=list.map(l=>({...l,data:thin(window_(l.data))})).filter(l=>l.data.length>1);
    if(!sets.length)return empty('No observations in this window.');
    const dates=[...new Set(sets.flatMap(l=>l.data.map(r=>r[0])))].sort(), x0=Date.parse(dates[0]), x1=Date.parse(dates.at(-1));
    let lo=Math.min(...sets.flatMap(l=>l.data.map(r=>r[1]))), hi=Math.max(...sets.flatMap(l=>l.data.map(r=>r[1])));
    if(zero){lo=Math.min(lo,0);hi=Math.max(hi,0);} if(hi===lo){hi+=1;lo-=1;}
    const X=d=>8+((Date.parse(d)-x0)/Math.max(1,x1-x0))*(W-70), Y=v=>h-16-((v-lo)/(hi-lo))*(h-28);
    const tick=v=>Math.abs(v)>=1e6?(v/1e6).toFixed(2)+'M':Math.abs(v)>=1e3?(v/1e3).toFixed(0)+'k':v.toFixed(Math.abs(v)<10?2:1);
    return '<svg class="hs-chart" viewBox="0 0 '+W+' '+h+'" role="img">'+
      (zero?'<line x1="8" x2="'+(W-62)+'" y1="'+Y(0)+'" y2="'+Y(0)+'" stroke="#2d2670"/>':'')+
      sets.map(l=>'<path fill="none" stroke="'+l.color+'" stroke-width="1.6" d="'+l.data.map((r,i)=>(i?'L':'M')+X(r[0]).toFixed(1)+','+Y(r[1]).toFixed(1)).join('')+'"/>').join('')+
      '<text x="'+(W-58)+'" y="12" class="hs-axis">'+tick(hi)+unit+'</text><text x="'+(W-58)+'" y="'+(h-18)+'" class="hs-axis">'+tick(lo)+unit+'</text>'+
      '<text x="8" y="'+(h-2)+'" class="hs-axis">'+dates[0]+'</text><text x="'+(W-62)+'" y="'+(h-2)+'" text-anchor="end" class="hs-axis">'+dates.at(-1)+'</text></svg>'+
      '<div class="hs-legend">'+sets.map(l=>'<span><i style="background:'+l.color+'"></i>'+safe(l.name)+' <b>'+tick(l.data.at(-1)[1])+unit+'</b></span>').join('')+'</div>';
  }
  function stacked(rows,{h=210}={}){
    let r=rows.filter(x=>x.date<=state.date);
    if(hs.range&&r.length){const from=new Date(Date.parse(r.at(-1).date+'T00:00:00Z')-hs.range*86400000).toISOString().slice(0,10);r=r.filter(x=>x.date>=from);}
    r=thin(r);
    if(r.length<2)return empty('No age-band observations in this window.');
    const x0=Date.parse(r[0].date),x1=Date.parse(r.at(-1).date),X=d=>8+((Date.parse(d)-x0)/Math.max(1,x1-x0))*(W-16),Y=v=>h-16-(v/100)*(h-22);
    let base=r.map(()=>0);
    const areas=H.BANDS.map((b,k)=>{
      const top=r.map((row,i)=>base[i]+row[b.id]);
      const d=r.map((row,i)=>(i?'L':'M')+X(row.date).toFixed(1)+','+Y(top[i]).toFixed(1)).join('')+r.map((row,i)=>'L'+X(r[r.length-1-i].date).toFixed(1)+','+Y(base[r.length-1-i]).toFixed(1)).join('')+'Z';
      base=top;return '<path d="'+d+'" fill="'+colors[k]+'" opacity=".78"/>';
    }).join('');
    const lastRow=r.at(-1);
    return '<svg class="hs-chart" viewBox="0 0 '+W+' '+h+'" role="img" aria-label="Share of supply by time since last move">'+areas+
      '<text x="8" y="'+(h-2)+'" class="hs-axis">'+r[0].date+'</text><text x="'+(W-8)+'" y="'+(h-2)+'" text-anchor="end" class="hs-axis">'+lastRow.date+'</text></svg>'+
      '<div class="hs-legend">'+H.BANDS.map((b,k)=>'<span><i style="background:'+colors[k]+'"></i>'+b.label+' <b>'+fmt(lastRow[b.id],1)+'%</b></span>').join('')+'</div>';
  }
  const tile=(name,value,sub,cl='')=>'<div class="metric-box"><label>'+safe(name)+'</label><div class="metric '+cl+'">'+value+'</div><small>'+sub+'</small></div>';
  const signed=(v,d,unit)=>v===null?'—':(v>0?'+':'')+fmt(v,d)+unit;
  const big=v=>v===null?'—':Math.abs(v)>=1e6?fmt(v/1e6,2)+'M':fmt(v,0);

  function body(){
    const asset=hs.asset, at=state.date;
    loadCm(asset); if(asset==='BTC')loadCohorts();
    const cm=hs.cm[asset], cmState=hs.cmState[asset]||'loading';
    const co=asset==='BTC'&&hs.cohortState==='ready'?hs.cohorts:null, S=co?.series||{};
    const bands=co?H.bandSeries(S,at):null;
    const ex=cm?H.exchangeSeries(cm,at):null;
    const held1y=bands?.held1y||(S.supply_share_ge_1y_pct?H.upTo(S.supply_share_ge_1y_pct,at):null), held2y=bands?.held2y||null;
    const lth=S.lth_supply_btc_soft, sth=S.sth_supply_btc_soft;
    const scale=(series,k)=>series?series.map(r=>[r[0],r[1]*k]):null;
    const top100=scale(S.addr_top100_wealth_share,100), top1k=scale(S.addr_top1k_wealth_share,100), top10=scale(S.addr_top10_wealth_share,100);
    const revived=scale(S.revived_ge_2y_sats,1e-8), revived1y=scale(S.revived_ge_1y_sats,1e-8);
    const l=(s)=>s?H.lastOf(s,at):null;
    const controls='<div class="mx-bar"><div class="mx-row"><span class="mx-label">Asset</span>'+['BTC','ETH'].map(a=>'<button data-hs-asset="'+a+'" class="'+(asset===a?'active':'')+'">'+a+'</button>').join('')+
      '<span class="mx-label" style="margin-left:14px;width:auto">Window</span>'+[[90,'90D'],[365,'1Y'],[1095,'3Y'],[0,'All']].map(([d,t])=>'<button data-hs-range="'+d+'" class="'+(hs.range===d?'active':'')+'">'+t+'</button>').join('')+
      '<span class="pill">as of '+safe(at)+(state.live?'':' · replay')+'</span></div></div>';

    const exShare=ex?.share, n30=ex?.net30?.length?ex.net30.at(-1)[1]:null, mv=l(cm?.CapMVRVCur);
    const cohortNote=asset==='ETH'?'no free source':hs.cohortState==='loading'?'loading…':hs.cohortState==='error'?'unavailable':'';
    const tiles='<div class="metrics hs-tiles">'+
      tile('Unmoved 1 year+',l(held1y)?fmt(l(held1y)[1],1)+'%':'—',held1y?signed(H.change(held1y,at,30),2,' pts · 30d'):cohortNote)+
      tile('Unmoved 2 years+',l(held2y)?fmt(l(held2y)[1],1)+'%':'—',held2y?signed(H.change(held2y,at,30),2,' pts · 30d'):cohortNote)+
      tile('Long-term holders',l(lth)?big(l(lth)[1])+' BTC':'—',lth?signed(H.pctChange(lth,at,30),2,'% · 30d'):cohortNote)+
      tile('Short-term holders',l(sth)?big(l(sth)[1])+' BTC':'—',sth?signed(H.pctChange(sth,at,30),2,'% · 30d'):cohortNote)+
      tile('On exchanges',l(exShare)?fmt(l(exShare)[1],2)+'%':'—',exShare?signed(H.change(exShare,at,30),2,' pts · 30d'):safe(cmState))+
      tile('Top 100 addresses',l(top100)?fmt(l(top100)[1],2)+'%':'—',top100?signed(H.change(top100,at,30),2,' pts · 30d'):cohortNote)+
      tile('Net exchange flow 30d',n30===null?'—':signed(n30,0,' '+asset),n30===null?safe(cmState):n30>0?'net deposits':'net withdrawals',n30===null?'':n30>0?'down':'up')+
      tile('MVRV',mv?fmt(mv[1],2):'—',mv?'market value ÷ holders\' cost basis · '+mv[0]:safe(cmState))+'</div>';

    const reads=H.whoIsMoving({held1y,held2y,lth,sth,exch:ex,soprSth:S.sopr_usd_sth,soprLth:S.sopr_usd_lth,revived,top100,at,unit:asset});
    const who=panel('Who appears to be moving coins','<div class="panel-body">'+(reads.length?reads.map(r=>'<div class="hs-read '+r.tone+'"><i></i><span>'+safe(r.text)+'</span></div>').join(''):'<span class="muted">Not enough data loaded for a read.</span>')+
      text('Inferred from coin movements. A coin moving is not a coin sold, wallet groupings are estimates, and none of this has shown trading value in this project\'s tests.')+'</div>','<span class="pill warn">INFERRED</span>');

    const need=(html)=>asset==='ETH'?empty('Holder-age data for ETH is not available from a free source. Ethereum tracks account balances, not individual coins, so age is an estimate that only paid providers publish.'):
      hs.cohortState==='loading'?empty('Loading holder cohorts…'):hs.cohortState==='error'?empty('Holder-cohort data unavailable: '+hs.cohortError+'. Nothing is substituted.'):html;
    const ageChart=panel('Supply by time since last move',need(bands?'<div class="panel-body">'+stacked(bands.rows)+'</div>':empty('The provider returned no age bands.')),'<span class="pill">'+safe(co?.source||'BTC only')+'</span>');
    const oldChart=panel('Share of supply unmoved for 1+ and 2+ years',need('<div class="panel-body">'+lines([{name:'1 year+',color:'#39f5a2',data:held1y||[]},{name:'2 years+',color:'#3fd8ff',data:held2y||[]}],{unit:'%'})+'</div>'));
    const lthChart=panel('Long-term vs short-term holder supply',need('<div class="panel-body">'+lines([{name:'Long-term (BTC)',color:'#b267ff',data:lth||[]},{name:'Short-term (BTC)',color:'#ffc24a',data:sth||[]}])+text('Split at roughly 155 days since the coins last moved (provider definition).')+'</div>'));
    const topChart=panel('Share of supply in the largest addresses',need('<div class="panel-body">'+lines([{name:'Top 1,000',color:'#3fd8ff',data:top1k||[]},{name:'Top 100',color:'#b267ff',data:top100||[]},{name:'Top 10',color:'#ff6b8f',data:top10||[]}],{unit:'%'})+text('Addresses, not owners. Exchanges, custodians and ETFs hold many people\'s coins in a few large addresses, and one owner can use many addresses.')+'</div>'));
    const revivedChart=panel('Old coins being spent, 30-day sum',need('<div class="panel-body">'+lines([{name:'Unmoved 1y+ then spent (BTC)',color:'#ffc24a',data:revived1y?H.rolling(H.upTo(revived1y,at),30):[]},{name:'Unmoved 2y+ then spent (BTC)',color:'#ff6b8f',data:revived?H.rolling(H.upTo(revived,at),30):[]}],{zero:true})+text('The closest free measure of older holders moving coins. Spent is not the same as sold: it includes transfers between a holder\'s own wallets.')+'</div>'));
    const cmBody=html=>cm?html:empty(cmState.startsWith('error')?'Coin Metrics file unavailable ('+cmState+').':'Loading Coin Metrics '+asset+' file (about 2 MB)…');
    const exChart=panel('Supply held on exchanges',cmBody('<div class="panel-body">'+lines([{name:'% of supply on exchanges',color:'#ff6b8f',data:exShare||[]}],{unit:'%'})+'</div>'),'<span class="pill">Coin Metrics community</span>');
    const flowChart=panel('Net exchange flow, 7-day sum',cmBody('<div class="panel-body">'+lines([{name:'Deposits − withdrawals ('+asset+')',color:'#ffc24a',data:ex?.net7||[]}],{zero:true})+text('Above zero = more coins deposited to exchanges than withdrawn. Exchange address labels are estimates and are revised.')+'</div>'));
    const priceChart=panel(asset+' price',cmBody('<div class="panel-body">'+lines([{name:'USD',color:'#eef0ff',data:cm?.PriceUSD||[]}],{h:120})+'</div>'));

    const src=grid(['Data','Source','Latest at this date','Coverage'],[
      ['Exchange supply, flows, MVRV, price','<a href="https://github.com/coinmetrics/data" target="_blank" rel="noreferrer">Coin Metrics community data</a>',safe(l(cm?.SplyExNtv)?.[0]||cmState),'BTC and ETH, daily'],
      ['Age bands, old coins spent, long/short-term holders, largest addresses, SOPR',safe(co?.source||'CoreCharts, BGeometrics fallback'),safe(co?.asOf&&co.asOf<=at?co.asOf:l(held1y)?.[0]||(asset==='ETH'?'not available':hs.cohortState)),'BTC only, daily']]);
    return controls+tiles+who+'<div class="tables">'+ageChart+oldChart+'</div><div class="tables">'+revivedChart+lthChart+'</div><div class="tables">'+topChart+exChart+'</div><div class="tables">'+flowChart+priceChart+'</div>'+
      '<div class="full-panel">'+panel('Sources and limits',src+'<div class="panel-body">'+
        text('What is missing on free data: named entities (which fund, miner or exchange moved coins), balance bands for smaller holders, and any holder-age or large-address data for ETH. Those need a paid provider such as Glassnode, CryptoQuant, Arkham or Nansen.')+
        text('Age bands follow coins, not people: moving coins between your own wallets resets their age. Providers revise history, so replay shows today\'s version of past values.')+'</div>')+'</div>';
  }

  document.addEventListener('click',e=>{
    const d=e.target.closest('button')?.dataset;if(!d)return;
    if('hsAsset' in d)hs.asset=d.hsAsset;else if('hsRange' in d)hs.range=Number(d.hsRange);else return;
    render();
  });
  extraPages['Holder Supply']=body;
  window.holderSupply=hs;
})();
