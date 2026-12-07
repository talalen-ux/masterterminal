const liveStructureCache=new Map();
function liveResearch(id){
  const archive=data.research[id];
  if(!state.live||!archive)return archive;
  const rows=marketsLive.bars(id,state.date,M[id].bars,true);
  const tail=rows.at(-1);
  if(!tail||tail[0]<=M[id].bars.at(-1)[0])return archive;
  const key=JSON.stringify(tail)+':'+rows.length;
  if(liveStructureCache.get(id)?.key!==key){
    const structure=liveSwingFeatures(rows,archive.columns);
    const prior=archive.features.at(-1);
    const indexAtom=archive.columns.indexOf('atom')+1;
    const indexDna=archive.columns.indexOf('dna')+1;
    // Keep archived research as a separate snapshot. Recently recomputed pivots
    // use Binance closes only and never silently reuse stale on-chain features.
    liveStructureCache.set(id,{key,structure,prior,atom:prior?.[indexAtom],dna:prior?.[indexDna],featureDate:prior?.[0]});
  }
  return liveStructureCache.get(id).structure;
}
function liveContexts(){
  const {dominance,stable}=marketsLive.context();
  const rows=[...marketsLive.quotes.values()].sort((a,b)=>(a.coin+' '+a.provider).localeCompare(b.coin+' '+b.provider));
  const body=grid(['Asset','Source / instrument','Price','Feed','Source time UTC'],rows.map(q=>[
    safe(q.coin),safe(q.provider+' · '+q.kind),fmt(q.p,2),
    '<span class="pill '+(marketsLive.current(q)?'':'warn')+'">'+(marketsLive.current(q)?safe(q.transport):'STALE')+'</span>',
    new Date(q.t).toISOString().replace('T',' ').slice(0,19)
  ]));
  const providers=['Binance','Binance backfill','Hyperliquid','Coinbase','Deribit','CoinGecko','DefiLlama'];
  return '<div class="panel-body provider-strip">'+providers.map(name=>'<span class="pill">'+safe(name)+' · '+safe(marketsLive.health.get(name)??'Awaiting data')+'</span>').join('')+'</div>'+body+
    '<div class="panel-body">'+line('BTC market-cap dominance · CoinGecko',dominance?fmt(dominance.p)+'% · '+ymd(dominance.t):'Unavailable')+
    line('USD stablecoin supply · DefiLlama',stable?fmt(stable.p/1e9,2)+' bn · '+ymd(stable.t):'Unavailable')+
    text('Instrument types and quote currencies differ. The chart uses Binance USD-M candles. Source time is shown unless the row specifies receipt time.')+'</div>';
}
function liveScan(){
  const entries=Object.keys(data.research).flatMap(symbol=>{
    const q=marketsLive.quote('Binance',symbol.slice(0,-4)), result=liveResearch(symbol);
    if(!marketsLive.current(q)||!result?.pivots.length)return [];
    const p=result.pivots.filter(r=>r[0]===3);
    const hi=p.filter(r=>r[4]>0).at(-1),lo=p.filter(r=>r[4]<0).at(-1);
    if(!lo||!hi||lo[3]>=hi[3])return [];
    const dl=100*(q.p/lo[3]-1),du=100*(hi[3]/q.p-1);
    const dist=Math.abs(Math.min(Math.abs(dl),Math.abs(du)));
    return [{symbol,q,lo,hi,dl,du,dist}];
  }).sort((a,b)=>a.dist-b.dist);
  return grid(['Market','Live quote','Confirmed low','Confirmed high','Above low','Below high'],entries.map(x=>[assetButton(x.symbol),fmt(x.q.p),fmt(x.lo[3]),fmt(x.hi[3]),pct(x.dl),pct(x.du)]))+
    '<div class="panel-body">'+text('Ranked by distance to the nearest confirmed 3σ swing boundary. Prices update from Binance. Structural levels use closed daily bars. No live probability or expected-return claim.')+'</div>';
}
function setLive(enabled){
  state.live=enabled;
  state.cross=null;
  if(enabled){
    state.date=ymd(Date.now());
    $('#asof').max=state.date;
    $('#asof').value=state.date;
    marketsLive.start(updateLiveView);
  }else{
    marketsLive.stop();
  }
  render();
}
function updateLiveView(){
  if(!state.live)return;
  const today=ymd(Date.now());
  if(state.date!==today){state.date=today;$('#asof').max=today;$('#asof').value=today;render();return;}
  for(const node of all('[data-ticker]')){
    const id=node.dataset.ticker,q=quote(id);
    const value=node.querySelector('strong'), delta=node.querySelector('span:last-child');
    value.textContent=fmt(q.value,id==='DEXUSEU'?4:2);
    delta.textContent=pct(q.change);
    delta.className='quote '+tone(q.change);
    node.title=quoteLabel(id);
  }
  const summary=$('#live-summary');if(summary)summary.innerHTML=liveContexts();
  const scan=$('#live-scan');if(scan)scan.innerHTML=liveScan();
  const analytics=$('#live-analytics');if(analytics&&!analytics.contains(document.activeElement))analytics.innerHTML=clockBody(layouts[state.page]);
  const astro=$('#obs-clock');if(astro)astro.innerHTML=clockBody('clock');
  const trade=$('#active-price');
  if(trade){
    const q=quote(state.market);
    trade.textContent=fmt(q.value,state.market==='DEXUSEU'?4:2);
    const change=$('#active-change');change.textContent=pct(q.change);change.className='quote '+tone(q.change);
    $('#active-date').textContent=quoteLabel(state.market);
  }
  const r=quote(state.market);
  if($('#hero-stat'))$('#hero-stat').innerHTML=stat(M[state.market].label,fmt(r.value),quoteLabel(state.market));
  if($('#pairs-live')){
    const table=$('#pairs-live');
    if(!table.contains(document.activeElement))table.innerHTML=pairTable(state.page==='Deep Cheap');
  }
  const pairMetrics=$('#pair-metrics');
  if(pairMetrics)pairMetrics.innerHTML=pairMetricHtml(pair(state.pairA,state.pairB));
  redraw();
}
function quoteLabel(id){
  const q=quote(id);
  if(!state.live)return q.date??'Unavailable';
  if(id==='VIX'||['SP500','NASDAQCOM','DCOILWTICO','DEXUSEU','DGS10','DOM','STABLE'].includes(id))return q.date?'Published '+q.date:'Unavailable';
  const t=marketsLive.quote('Binance',id.slice(0,-4));
  if(marketsLive.current(t))return (t.transport==='REST'?'REST receipt ':'Live ')+new Date(t.t).toISOString().slice(11,19)+' UTC';
  return q.date?'Archive '+q.date+' · live unavailable':'Unavailable';
}
function pairMetricHtml(p){
  return p?stat('Ratio',fmt(p.current,5),p.date)+stat('Trailing percentile',fmt(p.rank,1)+'%',p.n+' aligned observations')+stat('Return correlation',fmt(p.rho),'Matched log returns')+stat('Relative change',pct(p.move),'20 matched intervals'):'';
}
