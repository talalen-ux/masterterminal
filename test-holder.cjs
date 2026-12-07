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

// age bands from the five "unmoved at least N years" thresholds (values as verified live: percent)
const ge={supply_share_ge_1y_pct:65.8,supply_share_ge_2y_pct:54,supply_share_ge_3y_pct:44,supply_share_ge_5y_pct:31,supply_share_ge_10y_pct:17};
const series=Object.fromEntries(Object.entries(ge).map(([k,v])=>[k,Array.from({length:40},(_,i)=>[day(i),v])]));
const b=H.bandSeries(series,day(39));
assert.equal(b.rows.length,40);
const lastRow=b.rows.at(-1);
assert(Math.abs(H.BANDS.reduce((t,x)=>t+lastRow[x.id],0)-100)<1e-9);       // bands always sum to 100
assert(Math.abs(lastRow.lt1y-34.2)<1e-9&&Math.abs(lastRow['1y2y']-11.8)<1e-9&&lastRow['10yplus']===17);
assert.equal(b.held1y.at(-1)[1],65.8);
assert.equal(b.held2y.at(-1)[1],54);
assert.equal(H.bandSeries(series,day(5)).rows.length,6);                    // replay cut-off
const partial={...series};delete partial.supply_share_ge_10y_pct;
assert.equal(H.bandSeries(partial,day(39)),null);                           // a missing threshold means no bands
const broken={...series,supply_share_ge_2y_pct:series.supply_share_ge_2y_pct.map((r,i)=>i===39?[r[0],70]:r)};
assert.equal(H.bandSeries(broken,day(39)).rows.length,39);                  // inconsistent day (2y+ above 1y+) is dropped, not shown as a negative band
assert.deepEqual(H.rolling([['a',1],['b',2],['c',3]],2),[['b',3],['c',5]]);

// narrative read is driven by the numbers
const falling=Array.from({length:40},(_,i)=>[day(i),70-i*0.05]);
const lth=Array.from({length:40},(_,i)=>[day(i),14e6-i*5000]), sth=Array.from({length:40},(_,i)=>[day(i),5e6+i*5000]);
const net30=[[day(39),25000]];
const revived=Array.from({length:70},(_,i)=>[day(i-30),i>=40?900:300]);
const top100=Array.from({length:40},(_,i)=>[day(i),15.7+(i>=20?0.3:0)]);
const read=H.whoIsMoving({held1y:falling,held2y:null,lth,sth,exch:{net30},soprSth:[[day(39),0.97]],soprLth:null,revived,top100,at:day(39),unit:'BTC'});
assert(read.some(r=>/Long-dormant coins are waking up: 27,000 BTC.*3\.0×/.test(r.text)));
assert(read.some(r=>/100 largest addresses added 0\.30 points/.test(r.text)));
assert(read.some(r=>/older than one year are moving/.test(r.text)));
assert(read.some(r=>/passing from seasoned holders/.test(r.text)));
assert(read.some(r=>/took in a net 25,000 BTC/.test(r.text)));
assert(read.some(r=>/spending at a loss/.test(r.text)));
assert.deepEqual(H.whoIsMoving({at:day(39),unit:'ETH'}),[]);   // no data, no claims

// server helpers
assert.deepEqual(api.normalize([['2026-01-02T00:00:00Z','2'],['2026-01-01',1],['bad',3],['2026-01-03',null],'x']),[['2026-01-01',1],['2026-01-02',2]]);
assert.deepEqual(api.bgeoSeries([{d:'2026-01-01',unixTs:1,lthSupply:'14000000'},{d:'2026-01-02',unixTs:2,lthSupply:14000100},{unixTs:3}]),[['2026-01-01',14000000],['2026-01-02',14000100]]);
console.log('Passed CSV parsing, replay cut-off, exchange series, age bands, narrative and server-helper checks.');
