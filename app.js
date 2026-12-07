'use strict';
const data=JSON.parse(document.querySelector('#dataset').textContent);
const M=data.markets;
const $=q=>document.querySelector(q);
const all=q=>[...document.querySelectorAll(q)];
const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,n=2)=>Number.isFinite(v)?Number(v).toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const pct=v=>Number.isFinite(v)?(v>0?'+':'')+fmt(v)+'%':'—';
const tone=v=>v>0?'up':v<0?'down':'flat';
const last=a=>a.at(-1);
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const sd=a=>Math.sqrt(mean(a.map(v=>(v-mean(a))**2)));
const day=86400000, epoch=d=>Date.parse(d+'T00:00:00Z'), ymd=t=>new Date(t).toISOString().slice(0,10);
const close=r=>r?.at(-1);
const available=(id,at)=>{
  const archive=M[id]?.bars??[];
  if(state.live&&at===state.date&&data.research[id])return marketsLive.bars(id,at,archive);
  return archive.filter(r=>r[0]<=at);
};
const marketNames={BTCUSDT:'BTC',ETHUSDT:'ETH',LTCUSDT:'LTC',SP500:'SPX',NASDAQCOM:'NASDAQ',DCOILWTICO:'WTI',DEXUSEU:'EUR/USD',DGS10:'US10Y',VIX:'VIX',STABLE:'STABLE',DOM:'DOM*'};
const groups=[
 ['Market',['Global Observatory','Sector Matrix','DEFCON','Deep Cheap','Pairs Matrix']],
 ['Research',['Holder Supply','Fractal DNA','Market Clock','Dynamic Stochastic','Market Memory','Atom Valuation']],
 ['Review',['Conditional Scenarios','Asymmetry Scanner','Truth Ledger']]
];
const icons=['◫','▦','◈','◒','⋮','⛁','◇','◷','∿','▤','⊙','⑂','⇅','≡'];
const pageMeta={
 'Global Observatory':['MARKET WORKSPACE','Cross-asset structure and historical replay'],
 'Sector Matrix':['HYPERLIQUID MARKETS','Momentum state per timeframe for every listed sector, with engine labels and pairs'],
 'Holder Supply':['ON-CHAIN SUPPLY','How long coins have sat unmoved, long- vs short-term holders, and exchange balances'],
 'DEFCON':['MACRO RISK','Volatility, equity momentum and rate pressure'],
 'Deep Cheap':['RELATIVE VALUATION','Historical percentiles for aligned price ratios'],
 'Pairs Matrix':['RELATIVE MARKETS','Common-date ratios and return correlations'],
 'Fractal DNA':['PATTERN RESEARCH','Prior analogs from RFSD multiscale features'],
 'Market Clock':['STRUCTURE','Age of the latest confirmed swing at each scale'],
 'Dynamic Stochastic':['STRUCTURE','Price relative to the most recent confirmed swing range'],
 'Market Memory':['CONFIRMED LEVELS','Prior swing reactions near the selected price'],
 'Atom Valuation':['NETWORK ECONOMICS','Transaction activity relative to circulating supply'],
 'Conditional Scenarios':['RESEARCH OUTPUT','Archived RFSD probabilities and price barriers'],
 'Asymmetry Scanner':['RESEARCH RANKING','Historical probability-weighted barrier payoff'],
 'Truth Ledger':['FORECAST AUDIT','RFSD replay outcomes, registry verdicts and public-call evidence']
};
const maxDate=Object.values(M).map(a=>last(a.bars)[0]).sort().at(-1);
const state={live:false,page:'Global Observatory',market:'BTCUSDT',compare:'VIX',date:last(M.BTCUSDT.bars)[0],range:90,interval:'1D',cross:null,pairA:'ETHUSDT',pairB:'BTCUSDT',ledger:'RFSD',sort:'percentile',filter:''};
$('#asof').value=state.date;
$('#asof').max=maxDate;
const extraPages={}; // workspaces registered by later scripts: page name -> function returning body HTML
const layouts={
 'Market Clock':'clock','Dynamic Stochastic':'dsp','Market Memory':'memory',
 'Atom Valuation':'atom','Fractal DNA':'dna','Conditional Scenarios':'scenarios'
};

function panel(title,body,extra=''){
  return '<section class="panel"><div class="panel-head"><h2>'+safe(title)+'</h2>'+extra+'</div>'+body+'</section>';
}
function grid(headers,rows){
  if(!rows.length)return '<div class="empty">No observations available for this selection.</div>';
  return '<div class="table-wrap"><table class="data-table"><thead><tr>'+headers.map(t=>'<th scope="col">'+safe(t)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const stat=(name,value,sub,cl='')=>'<div class="metric-box"><label>'+safe(name)+'</label><div class="metric '+cl+'">'+safe(value)+'</div><small>'+safe(sub)+'</small></div>';
const line=(name,value)=>'<div class="line"><span>'+safe(name)+'</span><strong class="mono">'+safe(value)+'</strong></div>';
const empty=message=>'<div class="empty">'+safe(message)+'</div>';
const text=content=>'<p class="subtext">'+safe(content)+'</p>';
const assetButton=id=>'<button class="asset-btn" data-asset="'+id+'">'+safe(marketNames[id])+'</button>';
const options=selected=>Object.entries(M).map(([id,m])=>'<option value="'+id+'" '+(id===selected?'selected':'')+'>'+safe(m.label)+'</option>').join('');
function quote(id,at=state.date){
  const series=available(id,at), row=last(series), prev=series.at(-2);
  const t=state.live&&at===state.date&&data.research[id]?marketsLive.quote('Binance',id.slice(0,-4)):null;
  const value=marketsLive.current(t)?t.p:close(row);
  return {row,date:row?.[0],value,change:prev?100*(value/close(prev)-1):null};
}
function risk(){
  const vx=available('VIX',state.date).slice(-252),eq=available('SP500',state.date),rates=available('DGS10',state.date);
  if(vx.length<60||eq.length<21||rates.length<21) return null;
  const value=close(last(vx)), vp=100*mean(vx.map(r=>Number(close(r)<=value)));
  const e=100*(close(last(eq))/close(eq.at(-21))-1), dr=100*(close(last(rates))-close(rates.at(-21)));
  const flags=[vp>=80,e<=-3,dr>=30];
  return {vp,e,dr,flags,level:1+flags.filter(Boolean).length,vixDate:last(vx)[0],eqDate:last(eq)[0],ratesDate:last(rates)[0]};
}
function forecast(id){
  return last(data.forecasts.filter(r=>r.symbol===id&&r.date<=state.date));
}
function asOfFeatures(id){
  const research=liveResearch(id);
  const row=research&&last(research.features.filter(r=>r[0]<=state.date));
  return row&&{date:row[0],get:key=>row[research.columns.indexOf(key)+1]};
}
function scenarioBody(id,full=false){
  const f=forecast(id);
  if(!f)return empty('RFSD scenario unavailable for this market or date.');
  const rows=[['Upper first',f.p_up,'up'],['Lower first',f.p_down,'down'],['Timeout',f.p_timeout,'flat'],['Ambiguous daily bar',f.p_ambiguous,'warn']];
  return '<div class="panel-body"><span class="pill warn">RFSD V2 · REJECTED</span>'+
  rows.map(([label,v,cl])=>line(label,fmt(v*100,1)+'%')+'<div class="bar"><i class="'+cl+'" style="width:'+Math.max(0,Math.min(100,v*100))+'%"></i></div>').join('')+
  '<div class="divider"></div>'+line('Upper barrier',fmt(f.upper))+line('Lower barrier',fmt(f.lower))+line('Decision date',f.date)+
  (full?line('Evaluation outcome',outcome(f)):'')+text('Archived five-day research forecast. Order routing disabled.')+'</div>';
}
function outcome(f){
  const closed=ymd(epoch(f.exit_date)+day);
  return closed<=state.date?({'-1':'Lower first','0':'Timeout','1':'Upper first','2':'Ambiguous'}[f.realized_class]??'—'):'Pending at replay cutoff';
}
function pair(a,b){
  if(a===b)return null;
  const bmap=new Map(available(b,state.date).map(r=>[r[0],close(r)]));
  const aligned=available(a,state.date).flatMap(r=>bmap.has(r[0])&&close(r)>0&&bmap.get(r[0])>0?[[r[0],close(r),bmap.get(r[0])]]:[]).slice(-252);
  if(aligned.length<25)return null;
  const values=aligned.map(r=>r[1]/r[2]), current=last(values);
  const rx=aligned.slice(1).map((r,i)=>Math.log(r[1]/aligned[i][1])),ry=aligned.slice(1).map((r,i)=>Math.log(r[2]/aligned[i][2]));
  const divisor=sd(rx)*sd(ry);
  return {date:last(aligned)[0],n:aligned.length,current,rank:100*mean(values.map(v=>Number(v<=current))),z:sd(values)?(current-mean(values))/sd(values):0,
          rho:divisor?mean(rx.map((v,i)=>(v-mean(rx))*(ry[i]-mean(ry))))/divisor:null,move:100*(current/values.at(-21)-1),series:aligned.map((r,i)=>[r[0],values[i]])};
}
const pairUniverse=[['ETHUSDT','BTCUSDT'],['LTCUSDT','BTCUSDT'],['LTCUSDT','ETHUSDT'],['NASDAQCOM','SP500'],['BTCUSDT','SP500'],['DCOILWTICO','SP500'],['SP500','VIX'],['BTCUSDT','VIX']];
function pairTable(cheap=false){
  const list=pairUniverse.map(([a,b])=>({a,b,p:pair(a,b)})).filter(r=>r.p);
  if(cheap)list.sort((a,b)=>a.p.rank-b.p.rank);
  return grid(['Pair','Ratio','20 matched obs.','Percentile','Z-score','ρ returns','As of'],list.map(({a,b,p})=>[
    '<button data-pair="'+a+':'+b+'">'+safe(marketNames[a]+' / '+marketNames[b])+'</button>',
    fmt(p.current,5),'<span class="'+tone(p.move)+'">'+pct(p.move)+'</span>',fmt(p.rank,1)+'%',fmt(p.z,2),fmt(p.rho),p.date]));
}
function sources(){
  return grid(['Market','Group','Latest at replay date','Data type','Source'],Object.entries(M).map(([id,m])=>{
    const q=quote(id);
    return [assetButton(id)+' '+safe(m.label),safe(m.group),q.date??'Unavailable',(m.candles?'Historical OHLC':'Historical close / observation')+(q.date&&epoch(state.date)-epoch(q.date)>7*day?' · stale at cutoff':''),'<a href="'+safe(m.url)+'" target="_blank" rel="noreferrer">'+safe(m.source)+'</a>'];
  }));
}
function chartPanel(){
  const q=quote(state.market);
  const f=forecast(state.market);
  const m=M[state.market];
  return panel('Price & structure',
    '<div class="asset-line"><strong class="price" id="active-price">'+fmt(q.value,state.market==='DEXUSEU'?4:2)+'</strong><span class="muted">'+safe(m.unit)+'</span><span id="active-change" class="quote '+tone(q.change)+'">'+pct(q.change)+'</span><span class="pill">'+(m.candles?'DAILY OHLC':'CLOSE ONLY')+'</span><span class="muted" id="active-date">'+safe(quoteLabel(state.market))+'</span></div>'+
    '<div id="chart-info" class="chart-info" aria-live="off"></div><div class="chart-wrap"><canvas id="primaryChart" aria-label="Market chart. Use arrow keys to inspect observations" tabindex="0"></canvas></div>'+
    '<div class="chart-controls">'+(f?'<div class="legend"><span>RFSD upper barrier</span><span>RFSD lower barrier</span></div>':'')+'<label>Compare <select id="comparison">'+options(state.compare)+'</select></label><span>Shared date cursor</span></div>'+
    '<div class="chart-wrap comparison"><canvas id="compareChart" aria-label="Comparison chart" tabindex="0"></canvas></div>',
    '<div class="toolbox"><select id="market" aria-label="Market">'+options(state.market)+'</select>'+
    ['1D','1W'].map(i=>'<button data-interval="'+i+'" class="'+(state.interval===i?'active':'')+'">'+i+'</button>').join('')+
    [30,90,180,365].map(i=>'<button data-range="'+i+'" class="'+(state.range===i?'active':'')+'">'+i+'D</button>').join('')+'</div>');
}
function clockBody(kind){
  const feature=asOfFeatures(state.market);
  const history=liveResearch(state.market);
  if(!feature)return empty('RFSD data is available for BTC, ETH and LTC perpetuals.');
  const scales=[1.5,3,6];
  if(kind==='memory'){
    const price=quote(state.market).value;
    const levels=history.pivots.filter(r=>r[2]<=state.date).map(r=>[r,100*(r[3]/price-1)]).sort((a,b)=>Math.abs(a[1])-Math.abs(b[1])).slice(0,18);
    return grid(['Scale','Level','Distance','Reaction','Extreme date','Confirmed'],levels.map(([r,d])=>[r[0]+'σ',fmt(r[3]),pct(d),r[4]>0?'Swing high':'Swing low',r[1],r[2]]))+
      '<div class="panel-body">'+text('Price reaction memory is derived from confirmed RFSD pivots. Historical sentiment is unavailable in this snapshot.')+'</div>';
  }
  if(kind==='atom'){
    const archived=last(data.research[state.market].features.filter(r=>r[0]<=state.date));
    const value=archived?.[data.research[state.market].columns.indexOf('atom')+1];
    return '<div class="panel-body">'+line('90-day log change',fmt(value,4))+line('Observed feature date',archived?.[0]??'Unavailable')+text('RFSD activity-per-supply proxy. Uses lagged Coin Metrics transaction counts and circulating supply. This feature has no fair value interpretation or accepted trading signal.')+'</div>';
  }
  if(kind==='dna'){
    const current=last(history.features.filter(r=>r[0]<=state.date));
    const selected=history.columns.map((c,i)=>[c,i+1]).filter(([c])=>/^(dsp|width|trend|clock)_/.test(c));
    const candidate=history.features.filter(r=>epoch(current[0])-epoch(r[0])>=10*day&&epoch(current[0])-epoch(r[0])<=730*day&&selected.every(([,i])=>r[i]!==null&&current[i]!==null));
    const scale=selected.map(([,i])=>{const d=candidate.map(r=>Math.abs(r[i]-current[i])).sort((a,b)=>a-b);return Math.max(.05,d[Math.floor(d.length/2)]??.05)});
    const ranked=candidate.map(r=>[r[0],mean(selected.map(([,i],j)=>Math.min(100,((r[i]-current[i])/scale[j])**2)))]).sort((a,b)=>a[1]-b[1]);
    const picks=[];
    for(const match of ranked){if(picks.every(r=>Math.abs(epoch(r[0])-epoch(match[0]))>=10*day))picks.push(match);if(picks.length===12)break;}
    return '<div class="panel-body">'+line('RFSD analog direction vote',fmt(last(data.research[state.market].features.filter(r=>r[0]<=state.date))?.[data.research[state.market].columns.indexOf('dna')+1],4))+text('The rows below show structural neighbors. Select a date to inspect it in replay. The archived RFSD vote is displayed separately.')+'</div>'+
     grid(['Historical date','Distance'],picks.map(([d,v])=>['<button data-replay="'+d+'">'+d+'</button>',fmt(v,4)]));
  }
  return grid(['Scale','Direction','DSP','Cycle age','Latest confirmation'],scales.map(scale=>{
    const event=last(history.pivots.filter(r=>r[0]===scale&&r[2]<=state.date));
    const trend=feature.get('trend_'+scale);
    return [scale+'σ',trend===1?'Up leg':trend===-1?'Down leg':'—',fmt(feature.get('dsp_'+scale)),fmt(feature.get('clock_'+scale)),event?.[2]??'—'];
  }))+'<div class="panel-body">'+text(kind==='clock'?'Cycle age uses elapsed time divided by recent median inter-confirmation time.':'DSP can extend outside 0–1 after a break of the confirmed swing range.')+'</div>';
}
function dashboard(){
  const b=quote(state.market),v=quote('VIX'),dom=quote('DOM'),r=risk();
  const st=quote('STABLE');
  return '<div class="metrics"><div id="hero-stat">'+stat(M[state.market].label,fmt(b.value),quoteLabel(state.market))+'</div>'+
    stat('Macro DEFCON',r?'Level '+r.level:'Unavailable',r?r.flags.filter(Boolean).length+' / 3 stress conditions':'Daily macro archive',r?.level>2?'warn':'')+
    stat('Cboe VIX',fmt(v.value),v.date??'Unavailable')+
    stat('USD stablecoin supply',fmt(st.value,1)+' bn','Share proxy '+fmt(dom.value,1)+'% · '+(dom.date??'Unavailable'))+
    '</div><div class="grid-main">'+chartPanel()+'<div class="stack">'+panel('Conditional scenarios',scenarioBody(state.market))+
    panel('Structural clock','<div id="obs-clock">'+clockBody('clock')+'</div>')+'</div></div><div class="tables">'+
    panel('Relative value',pairTable(true))+
    panel('Research registry',grid(['Model','Verdict'],data.registry.slice(0,8).map(r=>[safe(r.version),'<span class="pill warn">'+safe(r.status)+'</span>'])))+
    '</div>'+(state.live?'<div class="full-panel">'+panel('Live exchange prices','<div id="live-summary">'+liveContexts()+'</div>')+'</div>':'')+'<div class="full-panel">'+panel('Data provenance',sources())+'</div>';
}
function defcon(){
  const r=risk();
  const conditions=r?grid(['Input','Observation','Stress condition','Status','Source date'],[
    ['VIX','Percentile '+fmt(r.vp,1),'≥ 80th percentile',r.flags[0]?'Triggered':'Clear',r.vixDate],
    ['S&P 500','20-session '+pct(r.e),'≤ −3%',r.flags[1]?'Triggered':'Clear',r.eqDate],
    ['US 10-year yield',fmt(r.dr,0)+' bps over 20 sessions','≥ +30 bps',r.flags[2]?'Triggered':'Clear',r.ratesDate]
  ]):empty('Macro inputs unavailable for this date.');
  return '<div class="metrics">'+stat('DEFCON index',r?'Level '+r.level:'—','Level 1 is lowest stress')+stat('VIX percentile',fmt(r?.vp,1),'Trailing 252 observations')+stat('Equity momentum',pct(r?.e),'S&P 500 · 20 sessions')+stat('Rate pressure',fmt(r?.dr,0)+' bps','10Y yield · 20 sessions')+
   '</div>'+panel('Macro risk inputs',conditions+'<div class="panel-body">'+text('This dashboard uses a three-condition research heuristic. The inputs are sampled independently at the replay cutoff.')+'</div>')+
   '<div class="full-panel">'+chartPanel()+'</div>';
}
function pairs(cheap){
  const p=pair(state.pairA,state.pairB);
  return panel('Ratio inspector','<div class="panel-body"><div class="toolbox"><label>Numerator <select id="pairA">'+options(state.pairA)+'</select></label><label>Denominator <select id="pairB">'+options(state.pairB)+'</select></label></div>'+
   (p?'<div class="metrics full-panel" id="pair-metrics">'+pairMetricHtml(p)+
    '</div><div class="chart-wrap comparison"><canvas id="ratioChart" aria-label="Historical aligned ratio" tabindex="0"></canvas></div>':empty('Choose a distinct pair with enough common observations.'))+
   text('Ratios are based on matching UTC dates. Different market closing times can create lead or lag effects. Low percentile measures relative price weakness.')+'</div>')+
   '<div class="full-panel">'+panel(cheap?'Lowest historical percentiles':'Cross-asset pairs','<div id="pairs-live">'+pairTable(cheap)+'</div>')+'</div>';
}
function asymmetry(){
  if(state.live)return panel('Live structural distance','<div id="live-scan">'+liveScan()+'</div>');
  const entries=Object.keys(data.research).map(id=>{
    const f=forecast(id);
    const anchor=f&&close(last(available(id,f.date)));
    if(!f||!anchor)return null;
    const u=(f.upper-anchor)/anchor,l=(anchor-f.lower)/anchor;
    const value=f.p_up*u-f.p_down*l;
    return {id,f,value,u,l};
  }).filter(Boolean).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value));
  return panel('Archived scenario ranking',grid(['Market','Decision date','Upper distance','Lower distance','Signed score','Model'],entries.map(({id,f,u,l,value})=>[assetButton(id),f.date,pct(u*100),fmt(l*100)+'%',pct(value*100),'<span class="pill warn">REJECTED</span>']))+
    '<div class="panel-body">'+text('Score equals upside distance times upper-first probability minus downside distance times lower-first probability. It is measured from the decision close. Timeout and ambiguous outcomes contribute zero. Fees, funding and execution are excluded from this descriptive ranking.')+'</div>');
}
function ledger(){
  const model=data.results.filter(r=>String(r.year)==='2026').sort((a,b)=>a.brier-b.brier);
  const query=state.filter.toLowerCase().trim();
  const matches=(...v)=>!query||v.join(' ').toLowerCase().includes(query);
  let table;
  if(state.ledger==='RFSD'){
    const rows=data.forecasts.filter(f=>f.date<=state.date&&matches(f.date,f.symbol,outcome(f))).sort((a,b)=>b.date.localeCompare(a.date)||a.symbol.localeCompare(b.symbol)).slice(0,100);
    table=grid(['Date','Market','Upper','Lower','Result','Model'],rows.map(f=>[f.date,assetButton(f.symbol),fmt(f.p_up*100,1)+'%',fmt(f.p_down*100,1)+'%',outcome(f),'<span class="pill warn">REJECTED</span>']));
  }else if(state.ledger==='Public audit'){
    table=grid(['Published','Market','Claim','Evidence status','Source'],data.audit.filter(r=>(!r.published||r.published.slice(0,10)<=state.date)&&matches(r.market,r.claim,r.result)).map(r=>[safe(r.published||'Undated'),safe(r.market),safe(r.claim),safe(r.result),'<a href="'+safe(r.source)+'" target="_blank" rel="noreferrer">Open source</a>']));
  }else{
    table=grid(['Configuration','Verdict'],data.registry.filter(r=>matches(r.version,r.status)).map(r=>[safe(r.version),'<span class="pill warn">'+safe(r.status)+'</span>']));
  }
  return panel('Forecast audit',table,'<div class="toolbox">'+['RFSD','Public audit','Registry'].map(t=>'<button data-ledger="'+t+'" class="'+(state.ledger===t?'active':'')+'">'+t+'</button>').join('')+
    '<input id="ledger-filter" type="search" placeholder="Filter records" aria-label="Filter records" value="'+safe(state.filter)+'"></div>')+
    '<div class="full-panel">'+panel('2026 validation summary',grid(['Model','Brier loss','Net at 10 bps / side','Trades'],model.map(r=>[safe(r.model),fmt(r.brier,4),pct(r.return_10*100),r.trades])))+'</div>';
}
function render(){
  $('#crumb').textContent=state.page;
  $('#mode-status').textContent=state.live?'LIVE MODE':'HISTORICAL REPLAY';
  $('#live-mode').setAttribute('aria-pressed',String(state.live));
  $('#live-mode').classList.toggle('active',state.live);
  let i=0;
  $('#navigation').innerHTML=groups.map(([heading,pages])=>'<div class="nav-group">'+heading+'</div>'+pages.map(page=>'<button class="nav-btn '+(state.page===page?'active':'')+'" data-page="'+page+'" '+(state.page===page?'aria-current="page"':'')+'><span class="glyph" aria-hidden="true">'+icons[i++]+'</span>'+page+'</button>').join('')).join('');
  $('#ticker').innerHTML=['BTCUSDT','ETHUSDT','LTCUSDT','SP500','VIX','DCOILWTICO','DEXUSEU','DOM'].map(id=>{
    const q=quote(id);
    return '<button data-ticker="'+id+'" class="'+(state.market===id?'active':'')+'"><span>'+marketNames[id]+'</span><strong class="quote">'+fmt(q.value,id==='DEXUSEU'?4:2)+'</strong><span class="quote '+tone(q.change)+'">'+pct(q.change)+'</span></button>';
  }).join('');
  const [kicker,summary]=pageMeta[state.page];
  let body;
  if(state.page==='Global Observatory')body=dashboard();
  else if(state.page==='DEFCON')body=defcon();
  else if(state.page==='Deep Cheap'||state.page==='Pairs Matrix')body=pairs(state.page==='Deep Cheap');
  else if(state.page==='Asymmetry Scanner')body=asymmetry();
  else if(state.page==='Truth Ledger')body=ledger();
  else if(state.page in extraPages)body=extraPages[state.page]();
  else if(!(state.page in layouts))body=panel(state.page,empty('Workspace is loading.'));
  else{
    const kind=layouts[state.page];
    body=panel(state.page,kind==='scenarios'?scenarioBody(state.market,true):'<div id="live-analytics">'+clockBody(kind)+'</div>',
      '<select id="market" aria-label="Market">'+options(state.market)+'</select>');
  }
  $('#workspace').innerHTML='<div class="title-row"><div><div class="eyebrow">'+kicker+'</div><h1>'+state.page+'</h1><p>'+summary+'</p></div><span class="pill">'+(state.live?'LIVE MODE':'REPLAY')+' · '+state.date+' UTC</span></div>'+body;
  redraw();
}

function aggregate(rows,period,candles){
  if(period==='1D')return rows;
  const periods=new Map();
  for(const row of rows){
    const time=epoch(row[0]), weekday=new Date(time).getUTCDay(), key=ymd(time-((weekday+6)%7)*day);
    const current=periods.get(key);
    if(candles&&current)periods.set(key,[row[0],current[1],Math.max(row[2],current[2]),Math.min(row[3],current[3]),row[4]]);
    else periods.set(key,[...row]);
  }
  return [...periods.values()];
}
function chart(el,series,settings){
  const {candles,start,end,f,small=false,unit='',label}=settings;
  const rect=el.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2),width=rect.width,height=rect.height;
  if(width<10||!height)return;
  if(el.width!==Math.round(width*dpr)||el.height!==Math.round(height*dpr)){
    el.width=Math.round(width*dpr);el.height=Math.round(height*dpr);
  }
  const c=el.getContext('2d');
  c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,width,height);
  const left=6,right=width-(width<500?54:68),top=13,bottom=height-28;
  c.font='10px ui-monospace, monospace';
  if(!series.length){c.fillStyle='#9ba7b5';c.fillText('No observations in this window',15,25);return;}
  const values=series.flatMap(r=>r.slice(1));
  if(f&&f.date>=ymd(start))values.push(f.lower,f.upper);
  const min=Math.min(...values),max=Math.max(...values),pad=(max-min||max*.02||1)*.07;
  const lo=min-pad,hi=max+pad, x=t=>left+(t-start)/(end-start)*(right-left), y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top);
  const lines=small?3:5;
  c.lineWidth=1;
  for(let j=0;j<lines;j++){
    const v=lo+(hi-lo)*j/(lines-1), yy=y(v);
    c.strokeStyle='#252c34'; c.beginPath();c.moveTo(left,yy);c.lineTo(right,yy);c.stroke();
    c.fillStyle='#9ba7b5';c.fillText(fmt(v,v<10?3:v<150?1:0),right+5,yy+3,width-right-5);
  }
  for(let i=0;i<=4;i++){
    const t=start+(end-start)*i/4, xx=x(t);
    c.strokeStyle='#20262d';c.beginPath();c.moveTo(xx,top);c.lineTo(xx,bottom);c.stroke();
    c.fillStyle='#99a5b0';c.textAlign=i===4?'right':i===0?'left':'center';c.fillText(ymd(t).slice(5),xx,height-8);
  }
  c.textAlign='left';
  if(f&&f.date>=ymd(start)){
    for(const [v,color] of [[f.upper,'#ebbd84'],[f.lower,'#9daefb']]){
      const xx=x(epoch(f.date));
      c.strokeStyle=color;c.setLineDash([4,4]);c.beginPath();c.moveTo(xx,y(v));c.lineTo(right,y(v));c.stroke();c.setLineDash([]);
    }
  }
  if(candles){
    const bar=Math.min(11,Math.max(1.4,(right-left)/series.length*.66));
    for(const [date,o,h,l,cl] of series){
      const xx=x(epoch(date));
      c.fillStyle=c.strokeStyle=cl>=o?'#8ed3ad':'#e18c90';
      c.beginPath();c.moveTo(xx,y(h));c.lineTo(xx,y(l));c.stroke();
      c.fillRect(xx-bar/2,Math.min(y(o),y(cl)),bar,Math.max(1,Math.abs(y(o)-y(cl))));
    }
  }else{
    c.strokeStyle='#a1ccec';c.lineWidth=1.6;c.beginPath();
    series.forEach((row,i)=>{const xy=[x(epoch(row[0])),y(close(row))];if(i)c.lineTo(...xy);else c.moveTo(...xy)});
    c.stroke();
  }
  if(state.cross!==null&&state.cross>=start&&state.cross<=end){
    const xx=x(state.cross);
    c.strokeStyle='#81909d';c.setLineDash([3,4]);c.beginPath();c.moveTo(xx,top);c.lineTo(xx,bottom);c.stroke();c.setLineDash([]);
    const point=series.reduce((best,r)=>Math.abs(epoch(r[0])-state.cross)<Math.abs(epoch(best[0])-state.cross)?r:best,series[0]);
    const msg=point[0]+'  '+fmt(close(point),unit==='USD'&&close(point)<5?4:2);
    c.fillStyle='#171d23';c.fillRect(left+4,top+3,Math.min(168,width-20),19);
    c.fillStyle='#edf0f3';c.fillText(msg,left+8,top+16);
    if(el.id==='primaryChart'){
      $('#chart-info').textContent=candles?point[0]+'  O '+fmt(point[1])+'  H '+fmt(point[2])+'  L '+fmt(point[3])+'  C '+fmt(point[4]):point[0]+'  '+label+' '+fmt(close(point),2);
    }
  }
}
function redraw(){
  const primary=$('#primaryChart'), ratio=$('#ratioChart');
  const end=epoch(state.date),start=end-state.range*day;
  if(primary){
    for(const [id,key,small] of [['primaryChart',state.market,false],['compareChart',state.compare,true]]){
      const el=$('#'+id), m=M[key], series=aggregate(available(key,state.date),state.interval,m.candles).filter(r=>epoch(r[0])>=start);
      chart(el,series,{start,end,candles:m.candles,f:small?null:forecast(key),small,unit:m.unit,label:m.label});
      el.onpointermove=event=>{
        const box=el.getBoundingClientRect(), right=box.width-(box.width<500?54:68);
        state.cross=start+Math.max(0,Math.min(1,(event.clientX-box.left-6)/(right-6)))*(end-start);
        redraw();
      };
      el.onpointerleave=()=>{state.cross=null;$('#chart-info').textContent='';redraw();};
      el.onkeydown=e=>{
        if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
        e.preventDefault();state.cross=Math.max(start,Math.min(end,(state.cross??end)+(e.key==='ArrowLeft'?-day:day)));redraw();
      };
    }
  }
  if(ratio){
    const p=pair(state.pairA,state.pairB), series=p?.series??[];
    if(series.length)chart(ratio,series,{start:epoch(series[0][0]),end:epoch(last(series)[0]),candles:false,small:true,label:'Ratio'});
  }
}
function changePage(page){
  state.page=page;state.filter='';state.cross=null;render();
}
document.addEventListener('click',e=>{
  const button=e.target.closest('button');if(!button)return;
  const d=button.dataset;
  if(d.page)changePage(d.page);
  else if(d.ticker||d.asset){state.market=d.ticker||d.asset;changePage('Global Observatory');}
  else if(d.range){state.range=Number(d.range);state.cross=null;render();}
  else if(d.interval){state.interval=d.interval;state.cross=null;render();}
  else if(d.ledger){state.ledger=d.ledger;state.filter='';render();}
  else if(d.pair){[state.pairA,state.pairB]=d.pair.split(':');if(state.page==='Global Observatory')state.page='Pairs Matrix';render();}
  else if(d.replay){state.live=false;marketsLive.stop();state.date=d.replay;$('#asof').min='2021-01-01';$('#asof').value=state.date;changePage('Global Observatory');}
  else if(button.id==='live-mode'){setLive(!state.live);}
  else if(button.id==='reset'){state.live=false;marketsLive.stop();state.date=maxDate;$('#asof').value=state.date;state.cross=null;render();}
});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='asof'&&el.value&&el.checkValidity()){state.live=false;marketsLive.stop();state.date=el.value;state.cross=null;render();}
  else if(el.id==='market'){state.market=el.value;state.cross=null;render();}
  else if(el.id==='comparison'){state.compare=el.value;state.cross=null;render();}
  else if(['pairA','pairB'].includes(el.id)){state[el.id]=el.value;render();}
});
document.addEventListener('input',e=>{
  if(e.target.id!=='ledger-filter')return;
  const {value,selectionStart}=e.target;
  state.filter=value;render();
  const current=$('#ledger-filter');current.focus();current.setSelectionRange(selectionStart,selectionStart);
});
window.addEventListener('resize',redraw);
window.addEventListener('pagehide',()=>marketsLive.stop());
window.addEventListener('pageshow',e=>{if(e.persisted&&state.live)setLive(true);});
setLive(true);
