'use strict';
/* Sector Matrix core: pure functions, no DOM and no network.
   Universe = markets listed on Hyperliquid (main exchange + builder exchanges).
   All definitions here are this project's own; they are screening labels, not validated signals.

   Rungs. Hyperliquid serves 1h and 1d candles (among others). Other rungs are aggregated
   from CLOSED bars: 2H/3H/4H/6H/12H from 1h, 2D/3D from 1d. Buckets are anchored to the
   UTC epoch so a rung bar is the same for every market.

   Momentum state per rung, from closed rung bars c[0..n]:
     r_i   = ln(c_i / c_{i-1})
     sigma = stdev(r) over the last 50 bars (needs at least 20)
     m     = (r_n + r_{n-1} + r_{n-2}) / (sigma * sqrt(3))      3-bar move in volatility units
     a     = m - m computed 3 bars earlier                       change in that move
   States:  SURGING m >= 1.5 | BUILDING 0.5 <= m < 1.5 | QUIET |m| < 0.5 | FADING -1.5 < m <= -0.5 | BREAKING m <= -1.5
   Arrow:   up if a > 0.25, down if a < -0.25, flat otherwise.

   Engines (labels only):
     TREND     state SURGING/BUILDING with close > EMA20 > EMA50  (long side), mirrored for short
     BREAKOUT  close at a new 55-bar closing high (long) / 55-bar low (short)
     REVERSAL  state BREAKING with RSI14 < 30 (long idea) / SURGING with RSI14 > 70 (short idea)
*/
const MatrixCore=(function(){
  const HOUR=3600000, DAY=86400000;
  const RUNGS=[
    {id:'1H',base:'1h',ms:HOUR},{id:'2H',base:'1h',ms:2*HOUR},{id:'3H',base:'1h',ms:3*HOUR},{id:'4H',base:'1h',ms:4*HOUR},
    {id:'6H',base:'1h',ms:6*HOUR},{id:'12H',base:'1h',ms:12*HOUR},{id:'1D',base:'1d',ms:DAY},{id:'2D',base:'1d',ms:2*DAY},{id:'3D',base:'1d',ms:3*DAY}
  ];
  const STATES=['SURGING','BUILDING','QUIET','FADING','BREAKING'];

  // ---- classification of Hyperliquid symbols (own grouping; unknown names fall into an explicit "other" bucket)
  const SETS={
    'Mega Tech':['AAPL','MSFT','GOOGL','GOOG','AMZN','META','NVDA','TSLA','NFLX'],
    'Semiconductors':['AMD','INTC','MU','TSM','AVGO','QCOM','ARM','ASML','SMCI','MRVL'],
    'Crypto equities':['COIN','MSTR','HOOD','CRCL','MARA','RIOT','GLXY','SBET','BMNR'],
    'Software & AI':['PLTR','ORCL','CRM','ADBE','SNOW','NOW','UBER','SHOP','RDDT','APP','CRWV','IBM'],
    'Finance & other':['JPM','BAC','GS','V','MA','BRK','WMT','COST','DIS','BA','XOM','LLY','UNH','BABA','NKE','GME','PYPL'],
    'Indices':['XYZ100','SPX','SP500','US500','US100','NDX','NAS100','USTECH','DJI','US30','RUT','US2000','VIX','DXY','JP225','GER40','UK100','HK50','KR200','USA500','MAG7','SEMIS'],
    'Commodities':['GOLD','XAU','SILVER','XAG','PLATINUM','XPT','PALLADIUM','XPD','COPPER','OIL','WTI','CL','BRENT','BRENTOIL','NATGAS','NG','URANIUM','WHEAT','CORN','PAXG'],
    'FX':['EUR','GBP','JPY','CHF','AUD','CAD','NZD','CNH','MXN','EURUSD','GBPUSD','USDJPY','USDCHF','AUDUSD','USDCAD','NZDUSD','USDCNH','USDMXN','USDKRW','USDTRY','USDBRL','USDINR'],
    'Crypto majors':['BTC','ETH','SOL','BNB','XRP'],
    'Layer 1 & 2':['ADA','AVAX','SUI','APT','NEAR','TON','TRX','DOT','ATOM','SEI','TIA','INJ','ARB','OP','POL','MATIC','STRK','ZK','BERA','MON','HBAR','ALGO','ICP','KAS','LTC','BCH','ETC','XLM','ZEC','XMR','S','MNT','SONIC'],
    'DeFi':['HYPE','UNI','AAVE','LINK','MKR','CRV','LDO','PENDLE','ENA','JUP','DYDX','GMX','SNX','COMP','ONDO','MORPHO','ETHFI','EIGEN','RAY','JTO','PUMP','ASTER','LIT','SKY','SYRUP'],
    'AI & data':['TAO','FET','RENDER','RNDR','WLD','VIRTUAL','AI16Z','GRASS','IO','AIXBT','KAITO','ARKM','ZRO','PYTH','FIL','AR','GRT'],
    'Memes':['DOGE','SHIB','PEPE','WIF','BONK','FLOKI','FARTCOIN','POPCAT','TRUMP','MELANIA','PENGU','MOODENG','BRETT','SPX6900','PNUT','GOAT','TURBO','NEIRO','MEW','BOME','kPEPE','kSHIB','kBONK','kFLOKI','kNEIRO','HPOS','PURR','CHILLGUY','USELESS']
  };
  const CLASS_OF={'Mega Tech':'Stocks','Semiconductors':'Stocks','Crypto equities':'Stocks','Software & AI':'Stocks','Finance & other':'Stocks','Other listed':'Stocks',
    'Indices':'Indices','Commodities':'Commodities','FX':'FX','Crypto majors':'Crypto','Layer 1 & 2':'Crypto','DeFi':'Crypto','AI & data':'Crypto','Memes':'Crypto','Other crypto':'Crypto'};
  const LOOKUP=new Map();
  for(const [group,names] of Object.entries(SETS))for(const n of names)LOOKUP.set(n.toUpperCase(),group);

  /** coin is the Hyperliquid name: "BTC" on the main exchange, "dex:NAME" on a builder exchange. */
  function classify(coin){
    const parts=String(coin).split(':'), dex=parts.length>1?parts[0]:'', bare=(parts.at(-1)||'').replace(/-?(USD[TC]?|PERP)$/i,'')||parts.at(-1);
    const group=LOOKUP.get(bare.toUpperCase())||LOOKUP.get(parts.at(-1).toUpperCase())||(dex?'Other listed':'Other crypto');
    return {coin,dex,name:bare,group,assetClass:CLASS_OF[group]};
  }

  // ---- Hyperliquid payloads
  /** metaAndAssetCtxs -> [{coin,mark,prev,change,volume,funding,oi}], delisted and zero-volume rows dropped. */
  function parseUniverse(payload,dex){
    if(!Array.isArray(payload)||!payload[0]?.universe||!Array.isArray(payload[1]))return [];
    const out=[];
    payload[0].universe.forEach((u,i)=>{
      const c=payload[1][i];if(!u?.name||u.isDelisted||!c)return;
      const mark=Number(c.markPx??c.midPx), prev=Number(c.prevDayPx), volume=Number(c.dayNtlVlm);
      if(!(mark>0)||!(volume>0))return;
      const coin=dex&&!u.name.includes(':')?dex+':'+u.name:u.name;
      out.push({coin,mark,prev,change:prev>0?100*(mark/prev-1):null,volume,funding:Number(c.funding),oi:Number(c.openInterest)*mark,maxLeverage:u.maxLeverage??null});
    });
    return out;
  }
  /** candleSnapshot -> [[t,o,h,l,c,v]] ascending, numeric, deduplicated; malformed rows dropped. */
  function parseCandles(payload){
    if(!Array.isArray(payload))return [];
    const m=new Map();
    for(const k of payload){
      const row=[Number(k.t),Number(k.o),Number(k.h),Number(k.l),Number(k.c),Number(k.v)];
      if(row.slice(0,5).every(x=>Number.isFinite(x)&&x>0)&&row[2]>=row[3])m.set(row[0],row);
    }
    return [...m.values()].sort((a,b)=>a[0]-b[0]);
  }
  /** Keep only bars that have fully closed at `now`. */
  const closed=(bars,ms,now)=>bars.filter(b=>b[0]+ms<=now);
  /** Aggregate base bars into `ms` buckets anchored at the UTC epoch; a bucket missing its first or last base bar is dropped. */
  function aggregate(bars,baseMs,ms){
    if(ms===baseMs)return bars;
    const per=ms/baseMs, buckets=new Map();
    for(const b of bars){const k=Math.floor(b[0]/ms)*ms;(buckets.get(k)||buckets.set(k,[]).get(k)).push(b);}
    const out=[];
    for(const [k,g] of buckets){
      if(g.length<per||g[0][0]!==k||g.at(-1)[0]!==k+ms-baseMs)continue; // incomplete bucket: skip rather than guess
      out.push([k,g[0][1],Math.max(...g.map(x=>x[2])),Math.min(...g.map(x=>x[3])),g.at(-1)[4],g.reduce((s,x)=>s+x[5],0)]);
    }
    return out.sort((a,b)=>a[0]-b[0]);
  }

  // ---- statistics
  const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const stdev=a=>{const m=mean(a);return Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(a.length-1));};
  function ema(values,n){const k=2/(n+1);let e=mean(values.slice(0,n));for(let i=n;i<values.length;i++)e=values[i]*k+e*(1-k);return e;}
  function rsi(closes,n=14){
    if(closes.length<n+1)return null;
    let up=0,dn=0;
    for(let i=1;i<=n;i++){const d=closes[i]-closes[i-1];if(d>0)up+=d;else dn-=d;}
    up/=n;dn/=n;
    for(let i=n+1;i<closes.length;i++){const d=closes[i]-closes[i-1];up=(up*(n-1)+Math.max(d,0))/n;dn=(dn*(n-1)+Math.max(-d,0))/n;}
    return dn===0?100:100-100/(1+up/dn);
  }
  function momentumAt(closes,end){
    // uses closes[0..end] only
    if(end<23)return null;
    const r=[];for(let i=Math.max(1,end-49);i<=end;i++)r.push(Math.log(closes[i]/closes[i-1]));
    if(r.length<20)return null;
    const s=stdev(r);if(!(s>0))return null;
    return (r.at(-1)+r.at(-2)+r.at(-3))/(s*Math.sqrt(3));
  }
  const stateOf=m=>m===null?null:m>=1.5?'SURGING':m>=0.5?'BUILDING':m>-0.5?'QUIET':m>-1.5?'FADING':'BREAKING';

  /** Full read of one market at one rung from closed rung bars. Returns null when history is too short. */
  function readRung(bars){
    const c=bars.map(b=>b[4]), n=c.length-1;
    const m=momentumAt(c,n);
    if(m===null)return null;
    const before=momentumAt(c,n-3), a=before===null?null:m-before;
    const state=stateOf(m), arrow=a===null?'flat':a>0.25?'up':a<-0.25?'down':'flat';
    const e20=c.length>=20?ema(c,20):null, e50=c.length>=50?ema(c,50):null, r=rsi(c.slice(-120));
    const engines=[];
    if(e20!==null&&e50!==null){
      if((state==='SURGING'||state==='BUILDING')&&c[n]>e20&&e20>e50)engines.push({engine:'TREND',side:'long'});
      if((state==='BREAKING'||state==='FADING')&&c[n]<e20&&e20<e50)engines.push({engine:'TREND',side:'short'});
    }
    if(c.length>=56){
      const prior=c.slice(-56,-1);
      if(c[n]>Math.max(...prior))engines.push({engine:'BREAKOUT',side:'long'});
      if(c[n]<Math.min(...prior))engines.push({engine:'BREAKOUT',side:'short'});
    }
    if(r!==null){
      if(state==='BREAKING'&&r<30)engines.push({engine:'REVERSAL',side:'long'});
      if(state==='SURGING'&&r>70)engines.push({engine:'REVERSAL',side:'short'});
    }
    return {m,a,state,arrow,rsi:r,engines,barTime:bars[n][0],bars:c.length};
  }

  /** All rungs for one market. candles = {'1h':[...],'1d':[...]} raw parsed candles; now = epoch ms. */
  function readMarket(candles,now){
    const out={};
    for(const rung of RUNGS){
      const baseMs=rung.base==='1h'?HOUR:DAY, base=closed(candles[rung.base]||[],baseMs,now);
      const bars=aggregate(base,baseMs,rung.ms);
      out[rung.id]=bars.length?readRung(bars):null;
    }
    return out;
  }

  /** Equal-weight group read at a rung: median momentum of members that have a read. */
  function groupRead(members,rungId){
    const ms=members.map(x=>x.read?.[rungId]?.m).filter(Number.isFinite).sort((a,b)=>a-b);
    if(!ms.length)return null;
    const m=ms.length%2?ms[(ms.length-1)/2]:(ms[ms.length/2-1]+ms[ms.length/2])/2;
    const as=members.map(x=>x.read?.[rungId]?.a).filter(Number.isFinite), a=as.length?mean(as):0;
    return {m,state:stateOf(m),arrow:a>0.25?'up':a<-0.25?'down':'flat',n:ms.length};
  }

  /** Pair screen on aligned closed bars: z-score of the log ratio (last 100 bars) and return correlation. */
  function pairStat(barsA,barsB){
    const b=new Map(barsB.map(x=>[x[0],x[4]]));
    const al=barsA.filter(x=>b.has(x[0])).map(x=>[x[0],x[4],b.get(x[0])]).slice(-100);
    if(al.length<40)return null;
    const lr=al.map(x=>Math.log(x[1]/x[2])), s=stdev(lr);
    if(!(s>1e-9))return null; // constant ratio: nothing to score
    const ra=[],rb=[];for(let i=1;i<al.length;i++){ra.push(Math.log(al[i][1]/al[i-1][1]));rb.push(Math.log(al[i][2]/al[i-1][2]));}
    const sa=stdev(ra),sb=stdev(rb),ma=mean(ra),mb=mean(rb);
    const rho=sa>0&&sb>0?ra.reduce((t,v,i)=>t+(v-ma)*(rb[i]-mb),0)/((ra.length-1)*sa*sb):null;
    return {z:(lr.at(-1)-mean(lr))/s,rho,n:al.length,asOf:al.at(-1)[0]};
  }

  return {RUNGS,STATES,HOUR,DAY,classify,parseUniverse,parseCandles,closed,aggregate,momentumAt,stateOf,readRung,readMarket,groupRead,pairStat,rsi,ema};
})();
if(typeof module!=='undefined')module.exports=MatrixCore;
