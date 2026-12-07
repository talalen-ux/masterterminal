/* Read-only public market streams. Provider instruments remain separate. */
const marketsLive = (() => {
  const symbols=['BTCUSDT','ETHUSDT','LTCUSDT'];
  const coins=['BTC','ETH','LTC'];
  const series=new Map(), quotes=new Map(), health=new Map(), attempts=new Map();
  const CACHE='fractal:binance-daily:v2';
  const DAY=86400000, fresh=45000;
  let active=false, generation=0, sockets=[], timers=[], refreshHandle, update=()=>{}, nextPaint=0;
  let dominance=null, stable=null;
  const date=t=>new Date(t).toISOString().slice(0,10);
  const validTime=t=>Number.isFinite(t)&&t>0&&t<Date.now()+120000;
  function verifiedBar(t,o,h,l,c,event,closed){
    const numbers=[o,h,l,c].map(Number);
    const [open,high,low,close]=numbers;
    if(!validTime(t)||!validTime(event)||t%DAY!==0||!numbers.every(n=>Number.isFinite(n)&&n>0)||high<Math.max(open,low,close)||low>Math.min(open,close))return null;
    return {t,event,closed,row:[date(t),...numbers]};
  }
  function merge(symbol,bar){
    if(!symbols.includes(symbol)||!bar)return;
    if(!series.has(symbol))series.set(symbol,new Map());
    const book=series.get(symbol), old=book.get(bar.t);
    if(old&&(old.event>bar.event||(old.closed&&!bar.closed)))return;
    book.set(bar.t,bar);
  }
  function paint(){
    if(!active||nextPaint)return;
    nextPaint=setTimeout(()=>{nextPaint=0;if(active)update();},380);
  }
  function feed(name,status){
    if(health.get(name)!==status){health.set(name,status);paint();}
  }
  function tick(provider,coin,price,t,kind,transport){
    const p=Number(price);
    if(!coins.includes(coin)||!Number.isFinite(p)||p<=0||!validTime(t))return;
    const id=provider+':'+coin, previous=quotes.get(id);
    if(previous&&t<previous.t)return;
    quotes.set(id,{provider,coin,p,t,kind,transport});
    paint();
  }
  function connect(name,url,subscribe,receive){
    const token=generation;
    let failures=0, current=null, lastMessage=0;
    const end=()=>!active||generation!==token;
    function wire(){
      if(end())return;
      feed(name,'Connecting');
      let ws;
      try{ws=new WebSocket(url);}catch{retry();return;}
      current=ws;
      sockets.push(ws);
      lastMessage=Date.now();
      ws.onopen=()=>{if(end()){ws.close();return;}if(subscribe)subscribe(ws);feed(name,'Connected · awaiting data');};
      ws.onmessage=e=>{
        if(end())return;
        try{
          if(receive(JSON.parse(e.data))){lastMessage=Date.now();failures=0;feed(name,'Streaming');}
        }catch{/* Ignore invalid individual frames. */}
      };
      ws.onerror=()=>{if(!end())feed(name,'Connection error');};
      ws.onclose=()=>{
        sockets=sockets.filter(s=>s!==ws);
        if(current===ws)current=null;
        if(!end())retry();
      };
    }
    function retry(){
      if(end())return;
      failures++;
      feed(name,'Reconnecting');
      const delay=Math.min(60000,1000*2**Math.min(failures,6))+Math.random()*1200;
      later(wire,delay);
    }
    const watchdog=setInterval(()=>{
      if(end()||!current)return;
      if(Date.now()-lastMessage>55000){current.close();return;}
      if(name==='Hyperliquid'&&current.readyState===1)current.send('{"method":"ping"}');
    },20000);
    timers.push(watchdog);
    wire();
  }
  function later(fn,ms){
    const id=setTimeout(()=>{timers=timers.filter(x=>x!==id);fn();},ms);
    timers.push(id);
  }
  async function request(key,url,opts={},minimum=30000){
    const time=Date.now();
    if(time-(attempts.get(key)??0)<minimum)return null;
    attempts.set(key,time);
    const response=await fetch(url,{...opts,signal:AbortSignal.timeout(10000),cache:'no-store'});
    if(!response.ok){
      const retry=Number(response.headers.get('retry-after'));
      if(response.status===429||response.status===418)attempts.set(key,time+Math.max(60000,Number.isFinite(retry)?retry*1000:0));
      throw new Error('HTTP '+response.status);
    }
    return response.json();
  }
  async function binanceBackfill(snapshot){
    const jobs=symbols.map(async symbol=>{
      const raw=await request(symbol,'https://fapi.binance.com/fapi/v1/klines?symbol='+symbol+'&interval=1d&limit=180',{},30000);
      if(!raw||!active||snapshot!==generation||!Array.isArray(raw))return 0;
      const received=Date.now();
      let n=0;
      for(const r of raw){
        const closed=Number(r[6])<received;
        const bar=verifiedBar(Number(r[0]),r[1],r[2],r[3],r[4],closed?Number(r[6]):received,closed);
        if(bar){merge(symbol,bar);n++;}
      }
      const daily=[...series.get(symbol)?.values()??[]].sort((a,b)=>a.t-b.t);
      // A daily REST candle has no trade-event timestamp for its current close.
      // Show its source separately from timestamped WebSocket trades.
      if(n&&daily.length&&Date.now()-daily.at(-1).t<DAY){
        const ws=quotes.get('Binance:'+symbol.slice(0,-4));
        if(!ws||received-ws.t>fresh)tick('Binance',symbol.slice(0,-4),daily.at(-1).row[4],received,'USD-M perp · receipt time','REST');
      }
      return n;
    });
    const results=await Promise.allSettled(jobs);
    if(snapshot!==generation||!active)return;
    if(results.some(r=>r.status==='fulfilled'&&r.value)){
      try{sessionStorage.setItem(CACHE,JSON.stringify([...series].map(([s,b])=>[s,[...b.values()].filter(x=>x.closed).slice(-180)])));}catch{/* Storage is optional. */}
      health.set('Binance backfill','REST · daily bars');
    }else if(results.some(r=>r.status==='rejected'))health.set('Binance backfill','REST unavailable');
    paint();
  }
  async function restContext(snapshot){
    const usable=()=>active&&snapshot===generation;
    const jobs=[
      request('global','https://api.coingecko.com/api/v3/global',{},120000).then(x=>{
        const t=Number(x?.data?.updated_at)*1000;
        const p=x?.data?.market_cap_percentage?.btc;
        if(usable()&&validTime(t)&&typeof p==='number'&&p>0&&p<=100){dominance={p,t};feed('CoinGecko','Provider snapshot');}
      }).catch(()=>usable()&&feed('CoinGecko','Unavailable or rate limited')),
      request('stable','https://stablecoins.llama.fi/stablecoincharts/all',{},300000).then(x=>{
        if(!usable()||!Array.isArray(x))return;
        const row=x.filter(r=>validTime(Number(r.date)*1000)&&Number(r.totalCirculatingUSD?.peggedUSD)>0).sort((a,b)=>Number(a.date)-Number(b.date)).at(-1);
        if(row){stable={t:Number(row.date)*1000,p:Number(row.totalCirculatingUSD.peggedUSD)};feed('DefiLlama','Published daily');}
      }).catch(()=>usable()&&feed('DefiLlama','Unavailable')),
      request('deribit','https://www.deribit.com/api/v2/public/ticker?instrument_name=BTC-PERPETUAL',{},30000).then(x=>{
        const r=x?.result;if(usable()&&r)tick('Deribit','BTC',r.last_price,Number(r.timestamp),'Inverse USD perp','REST');
      }).catch(()=>{}),
      request('hl','https://api.hyperliquid.xyz/info',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"type":"allMids"}'},30000).then(x=>{
        if(usable()&&x)for(const coin of coins){const prior=quotes.get('Hyperliquid:'+coin);if(!prior||Date.now()-prior.t>fresh)tick('Hyperliquid',coin,x[coin],Date.now(),'Perp mid · receipt time','REST');}
      }).catch(()=>{})
    ];
    await Promise.allSettled(jobs);
    if(usable())paint();
  }
  function start(handler){
    update=handler;
    if(active)return;
    active=true;
    const token=++generation;
    try{
      for(const [symbol,bars] of JSON.parse(sessionStorage.getItem(CACHE)??'[]')){
        for(const bar of bars)merge(symbol,verifiedBar(bar.t,...bar.row.slice(1),bar.event,true));
      }
    }catch{/* Invalid cached data is ignored. */}
    const streams=symbols.map(s=>s.toLowerCase()+'@kline_1d').join('/');
    connect('Binance','wss://fstream.binance.com/market/stream?streams='+streams,null,msg=>{
      const d=msg.data??msg,k=d.k;
      if(d.e!=='kline'||k?.i!=='1d'||!symbols.includes(k.s))return false;
      const bar=verifiedBar(Number(k.t),k.o,k.h,k.l,k.c,Number(d.E),k.x===true);
      if(!bar)return false;
      merge(k.s,bar);
      tick('Binance',k.s.slice(0,-4),k.c,Number(d.E),'USD-M perp','WebSocket');
      return true;
    });
    connect('Hyperliquid','wss://api.hyperliquid.xyz/ws',ws=>{
      for(const coin of coins)ws.send(JSON.stringify({method:'subscribe',subscription:{type:'trades',coin}}));
    },msg=>{
      if(msg.channel!=='trades'||!Array.isArray(msg.data))return false;
      let seen=false;
      for(const r of msg.data)if(coins.includes(r.coin)){tick('Hyperliquid',r.coin,r.px,Number(r.time),'Perp last · USD','WebSocket');seen=true;}
      return seen;
    });
    connect('Coinbase','wss://ws-feed.exchange.coinbase.com',ws=>ws.send(JSON.stringify({type:'subscribe',product_ids:coins.map(c=>c+'-USD'),channels:['ticker']})),r=>{
      if(r.type!=='ticker'||typeof r.product_id!=='string')return false;
      tick('Coinbase',r.product_id.split('-')[0],r.price,Date.parse(r.time),'Spot USD','WebSocket');return true;
    });
    connect('Deribit','wss://www.deribit.com/ws/api/v2',ws=>ws.send(JSON.stringify({jsonrpc:'2.0',id:1,method:'public/subscribe',params:{channels:['ticker.BTC-PERPETUAL.100ms','ticker.ETH-PERPETUAL.100ms']}})),msg=>{
      const r=msg.params?.data;
      if(msg.method!=='subscription'||!r?.instrument_name)return false;
      tick('Deribit',r.instrument_name.split('-')[0],r.last_price,Number(r.timestamp),'Inverse USD perp','WebSocket');return true;
    });
    binanceBackfill(token);restContext(token);
    refreshHandle=setInterval(()=>{
      if(!document.hidden){binanceBackfill(token);restContext(token);}
      paint();
    },60000);
    timers.push(setInterval(paint,5000));
    paint();
  }
  function stop(){
    active=false;generation++;
    clearInterval(refreshHandle);
    clearTimeout(nextPaint);nextPaint=0;
    timers.forEach(clearTimeout);timers=[];
    for(const socket of sockets){socket.onclose=null;socket.close();}
    sockets=[];
    for(const name of ['Binance','Hyperliquid','Coinbase','Deribit'])health.set(name,'Paused');
  }
  function bars(symbol,at,archive,closed=false){
    const rows=new Map(archive.filter(r=>r[0]<=at).map(r=>[r[0],r]));
    for(const r of series.get(symbol)?.values()??[]){if(r.row[0]<=at&&(!closed||r.closed))rows.set(r.row[0],r.row);}
    return [...rows.values()].sort((a,b)=>a[0].localeCompare(b[0]));
  }
  const current=q=>!!q&&Date.now()-q.t<fresh;
  return {start,stop,bars,health,current,quote:(name,coin)=>quotes.get(name+':'+coin),quotes,
          context:()=>({dominance,stable})};
})();
