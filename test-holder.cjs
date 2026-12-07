const assert=require('node:assert/strict');
const H=require('./holder-core.js');
const api=require('./api/onchain.js');
const day=i=>new Date(Date.UTC(2026,0,1)+i*86400000).toISOString().slice(0,10);

// Coin Metrics CSV parsing: named columns only, blanks skipped, bad rows dropped
const csv='time,AdrActCnt,PriceUSD,SplyCur,SplyExNtv,FlowInExNtv,FlowOutExNtv\n2026-01-01,5,100,1000,100,10,4\n2026-01-02,6,,1000,110,12,2\nnot-a-date,1,1,1,1,1,1\n2026-01-03,7,102,1000,,3,9\n';
const cm=H.parseCsv(csv,['PriceUSD','SplyCur','SplyExNtv','FlowInExNtv','FlowOutExNtv','Missing']);
assert.deepEqual(cm.PriceUSD,[['2026-01-01',100],['2026-01-03',102]]);
assert.equal(cm.SplyExNtv.length,2);
assert.deepEqual(cm.Missing,[]);
assert.throws(()=>H.parseCsv('a,b\n1,2',['a']));

// replay cut-off and look-backs
const s=Array.from({length:60},(_,i)=>[day(i),100+i]);
assert.equal(H.lastOf(s,day(10))[1],110);
assert.equal(H.lastOf(s,'2025-12-31'),null);
assert.equal(H.ago(s,day(40),30)[1],110);
assert.equal(H.change(s,day(40),30),30);
assert.equal(H.change(s,day(10),30),null);            // not enough history: no number
assert.equal(H.upTo(s,day(59)),s);                    // no copy when nothing is cut
assert.deepEqual(H.lastOf(s,day(20)),H.lastOf(s.concat([[day(60),999]]),day(20))); // later rows do not change an earlier read

// exchange share and net flow
const ex=H.exchangeSeries(cm,'2026-01-03');
assert.deepEqual(ex.share,[['2026-01-01',10],['2026-01-02',11]]);
assert.deepEqual(ex.net.map(r=>r[1]),[6,10,-6]);
assert.equal(H.exchangeSeries(cm,'2026-01-01').net.length,1);

// age bands: fractions are converted to percent, bands sum to 100, 1y+ and 2y+ are sums of the right cohorts
const keys=H.BANDS.flatMap(b=>b.keys);
const shares={hodl_1y_2y_share:.12,hodl_2y_3y_share:.10,hodl_3y_5y_share:.14,hodl_5y_7y_share:.08,hodl_7y_10y_share:.07,hodl_ge_10y_share:.17};
const rest=(1-Object.values(shares).reduce((a,b)=>a+b,0))/(keys.length-6);
const series=Object.fromEntries(keys.map(k=>[k,Array.from({length:40},(_,i)=>[day(i),(shares[k]??rest)])]));
const b=H.bandSeries(series,day(39));
assert.equal(b.rows.length,40);
assert(Math.abs(H.BANDS.reduce((t,x)=>t+b.rows.at(-1)[x.id],0)-100)<1e-9);
assert(Math.abs(b.held1y.at(-1)[1]-68)<1e-9);
assert(Math.abs(b.held2y.at(-1)[1]-56)<1e-9);
assert.equal(H.bandSeries(series,day(5)).rows.length,6);
const partial={...series};delete partial.hodl_ge_10y_share;
assert.equal(H.bandSeries(partial,day(39)),null);      // a missing cohort means no bands, not understated ones
const pctSeries=Object.fromEntries(keys.map(k=>[k,series[k].map(r=>[r[0],r[1]*100])]));
assert(Math.abs(H.bandSeries(pctSeries,day(39)).held1y.at(-1)[1]-68)<1e-9);

// narrative read is driven by the numbers
const falling=Array.from({length:40},(_,i)=>[day(i),70-i*0.05]);
const lth=Array.from({length:40},(_,i)=>[day(i),14e6-i*5000]), sth=Array.from({length:40},(_,i)=>[day(i),5e6+i*5000]);
const net30=[[day(39),25000]];
const read=H.whoIsMoving({held1y:falling,held2y:null,lth,sth,exch:{net30},soprSth:[[day(39),0.97]],soprLth:null,at:day(39),unit:'BTC'});
assert(read.some(r=>/older than one year are moving/.test(r.text)));
assert(read.some(r=>/passing from seasoned holders/.test(r.text)));
assert(read.some(r=>/took in a net 25,000 BTC/.test(r.text)));
assert(read.some(r=>/spending at a loss/.test(r.text)));
assert.deepEqual(H.whoIsMoving({at:day(39),unit:'ETH'}),[]);   // no data, no claims

// server helpers
assert.deepEqual(api.normalize([['2026-01-02T00:00:00Z','2'],['2026-01-01',1],['bad',3],['2026-01-03',null],'x']),[['2026-01-01',1],['2026-01-02',2]]);
assert.deepEqual(api.bgeoSeries([{d:'2026-01-01',unixTs:1,lthSupply:'14000000'},{d:'2026-01-02',unixTs:2,lthSupply:14000100},{unixTs:3}]),[['2026-01-01',14000000],['2026-01-02',14000100]]);
console.log('Passed CSV parsing, replay cut-off, exchange series, age bands, narrative and server-helper checks.');
