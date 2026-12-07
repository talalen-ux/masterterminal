const assert=require('node:assert/strict');
const C=require('./matrix-core.js');
const H=C.HOUR, D=C.DAY;

// classification
assert.deepEqual(C.classify('BTC'),{coin:'BTC',dex:'',name:'BTC',group:'Crypto majors',assetClass:'Crypto'});
assert.equal(C.classify('xyz:NVDA').group,'Mega Tech');
assert.equal(C.classify('xyz:NVDA').assetClass,'Stocks');
assert.equal(C.classify('xyz:GOLD').assetClass,'Commodities');
assert.equal(C.classify('xyz:XYZ100').assetClass,'Indices');
assert.equal(C.classify('kPEPE').group,'Memes');
assert.equal(C.classify('SOMENEWCOIN').group,'Other crypto');          // unknown names are bucketed, not guessed
assert.equal(C.classify('flx:UNKNOWNTICKER').group,'Other listed');

// Hyperliquid payload parsing
const uni=C.parseUniverse([{universe:[{name:'BTC',maxLeverage:40},{name:'OLD',isDelisted:true},{name:'DEAD'}]},
  [{markPx:'100',prevDayPx:'80',dayNtlVlm:'5000000',funding:'0.0000125',openInterest:'10'},{markPx:'1',prevDayPx:'1',dayNtlVlm:'9'},{markPx:'1',prevDayPx:'1',dayNtlVlm:'0'}]]);
assert.equal(uni.length,1);
assert.equal(uni[0].change,25);
assert.equal(uni[0].oi,1000);
assert.equal(C.parseUniverse([{universe:[{name:'NVDA'}]},[{markPx:'10',prevDayPx:'10',dayNtlVlm:'5'}]],'xyz')[0].coin,'xyz:NVDA');
assert.deepEqual(C.parseUniverse({error:'x'}),[]);
const cand=C.parseCandles([{t:2*H,o:'2',h:'3',l:'1',c:'2',v:'5'},{t:H,o:'1',h:'2',l:'1',c:'2',v:'1'},{t:H,o:'1',h:'2',l:'1',c:'1.5',v:'1'},{t:3*H,o:'x',h:'1',l:'1',c:'1',v:'1'},{t:4*H,o:'1',h:'1',l:'2',c:'1',v:'1'}]);
assert.deepEqual(cand.map(r=>r[0]),[H,2*H]);          // sorted, bad rows dropped
assert.equal(cand[0][4],1.5);                         // duplicate timestamp: last wins

// closed-bar filter and aggregation
const hourly=Array.from({length:12},(_,i)=>[i*H,10+i,11+i,9+i,10.5+i,1]);
assert.equal(C.closed(hourly,H,11.5*H).length,11);    // the forming 12th bar is excluded
const h4=C.aggregate(hourly,H,4*H);
assert.deepEqual(h4.map(b=>b[0]),[0,4*H,8*H]);
assert.deepEqual(h4[0],[0,10,14,9,13.5,4]);           // open of first, max high, min low, close of last, summed volume
const gap=hourly.filter((_,i)=>i!==5);
assert.deepEqual(C.aggregate(gap,H,4*H).map(b=>b[0]),[0,8*H]);   // bucket with a missing bar is dropped
assert.equal(C.aggregate(C.closed(hourly,H,11.5*H),H,4*H).length,2); // incomplete last bucket not emitted

// momentum states
const series=(n,f)=>{let p=100;const out=[];for(let i=0;i<n;i++){p*=Math.exp(f(i));out.push([i*H,p,p*1.001,p*0.999,p,1]);}return out;};
const noise=i=>0.002*Math.sin(i*1.7)+0.001*Math.cos(i*0.9);
const up=C.readRung(series(120,i=>noise(i)+(i>=117?0.01:0)));
assert.equal(up.state,'SURGING');
assert.equal(up.arrow,'up');
const down=C.readRung(series(120,i=>noise(i)-(i>=117?0.01:0)));
assert.equal(down.state,'BREAKING');
assert.equal(C.readRung(series(120,noise)).state,'QUIET');
assert.equal(C.readRung(series(15,noise)),null);      // too little history: no read, not a guess
assert.equal(C.stateOf(0.5),'BUILDING');
assert.equal(C.stateOf(-0.5),'FADING');

// causality: appending future bars does not change an earlier read
const long=series(160,i=>noise(i)+(i%37===0?0.006:0));
const early=C.readRung(long.slice(0,120));
const again=C.readRung(long.slice(0,120));
assert.deepEqual(early,again);
assert.equal(C.momentumAt(long.map(b=>b[4]),119),C.momentumAt(long.slice(0,120).map(b=>b[4]),119));

// engines
const trend=C.readRung(series(160,i=>noise(i)+0.0015+(i>=157?0.004:0)));
assert(trend.engines.some(e=>e.engine==='TREND'&&e.side==='long'));
assert(trend.engines.some(e=>e.engine==='BREAKOUT'&&e.side==='long'));
const crash=C.readRung(series(160,i=>noise(i)-(i>=150?0.012:0)));
assert(crash.engines.some(e=>e.engine==='REVERSAL'&&e.side==='long'));
assert(!crash.engines.some(e=>e.engine==='TREND'&&e.side==='long'));

// all rungs for a market, including derived 3H / 6H / 2D
const now=400*H+1;
const read=C.readMarket({'1h':series(400,noise),'1d':series(200,noise).map((b,i)=>[i*D,...b.slice(1)])},200*D+1);
assert(read['1H']&&read['3H']&&read['6H']&&read['1D']&&read['2D']&&read['3D']);
assert.equal(C.readMarket({'1h':[],'1d':[]},now)['1H'],null);

// group read and pairs
const g=C.groupRead([{read:{'1H':{m:2,a:1}}},{read:{'1H':{m:1,a:0}}},{read:{'1H':{m:-3,a:0}}},{read:null}],'1H');
assert.equal(g.m,1);
assert.equal(g.state,'BUILDING');
assert.equal(g.n,3);
assert.equal(C.groupRead([{read:null}],'1H'),null);
const a=series(120,noise), b=a.map(x=>[x[0],x[1]*2,x[2]*2,x[3]*2,x[4]*2,1]);
const same=C.pairStat(a,b);
assert.equal(same,null);                               // constant ratio: no spread to score
const b2=a.map((x,i)=>{const k=2*(i===119?1.05:1+0.002*Math.sin(i));return [x[0],x[1]*k,x[2]*k,x[3]*k,x[4]*k,1];});
const p=C.pairStat(a,b2);
assert(p.z<-3&&p.rho>0.3&&p.n===100);
assert.equal(C.pairStat(a.slice(0,30),b2),null);


// scale alignment: one up-or-down vote per rung with a read
assert.deepEqual(C.alignment({'1H':{m:1},'2H':{m:-0.2},'1D':{m:0.1},'3D':null}),{up:2,down:1,n:3});
assert.equal(C.alignment({}),null);
// tide: breadth of a basket, needs at least three reads
const basket=[['A',2],['B',0.7],['C',-1],['D',0.1]].map(([name,m])=>({name,read:{'1D':{m}}}));
assert.deepEqual(C.tide(basket,'1D'),{hot:2,dead:1,n:4,lead:'A',balance:0.25,label:'TIDE MIXED'});
assert.equal(C.tide(basket.slice(0,2),'1D'),null);
assert.equal(C.tide(basket.map(x=>({name:x.name,read:{'1D':{m:1}}})),'1D').label,'TIDE IN');
// pair swing type: a mean-reverting ratio oscillates, a drifting one diverges
{
  const mk=f=>Array.from({length:100},(_,i)=>[i*H,1,1,1,f(i),1]);
  const base=mk(i=>100*Math.exp(0.01*Math.sin(i*1.7)+0.004*Math.cos(i*0.9)));
  const osc=C.pairStat(mk(i=>100*Math.exp(0.01*Math.sin(i*1.7)+0.004*Math.cos(i*0.9)+0.02*Math.sin(i*0.8))),base);
  assert.equal(osc.swing,'OSCILLATING');assert.ok(osc.crossings>=8&&osc.halfLife<=25);
  const div=C.pairStat(mk(i=>100*Math.exp(0.01*Math.sin(i*1.7)+0.004*Math.cos(i*0.9)+0.003*i)),base);
  assert.equal(div.swing,'DIVERGING');
  assert.ok(['TIGHT','LOOSE','WEAK'].includes(osc.bond));
}
// knife: needs a pullback on the low rung AND an uptrend three rungs up; never appears without the higher trend
{
  const now=400*D, hours=[], days=[];
  for(let i=0;i<24*120;i++){const t=now-(24*120-i)*H, up=100*Math.exp(0.0006*i), drop=i>24*120-8?Math.exp(-0.004*(i-(24*120-8))):1;hours.push([t,1,1e9,0.0001,up*drop*(1+0.002*Math.sin(i)),1]);}
  const r=C.readMarket({'1h':hours,'1d':days},now);
  const knife=r['1H'].engines.some(e=>e.engine==='KNIFE'&&e.side==='long');
  assert.equal(knife,r['1H'].rsi<35&&['FADING','BREAKING'].includes(r['1H'].state)&&r['4H'].trend===1);
  assert.ok(knife,'expected a knife label on a sharp dip inside an hourly uptrend');
  const flat=C.readMarket({'1h':hours.map((b,i)=>[b[0],1,1e9,0.0001,100*(1+0.002*Math.sin(i)),1]),'1d':[]},now);
  assert.ok(!Object.values(flat).some(x=>x&&x.engines.some(e=>e.engine==='KNIFE')));
}
console.log('Passed classification, payload parsing, closed-bar aggregation, momentum states, causality, engines, group, pair, alignment, tide and knife checks.');
