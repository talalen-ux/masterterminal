const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const day=86400000, now=Date.UTC(2026,11,7,12);
class Clock extends Date {static now(){return now;}}
const sockets=[];
class FakeSocket {
  constructor(url){this.url=url;this.readyState=1;sockets.push(this);}
  send(){}
  close(){this.readyState=3;}
  message(data){this.onmessage({data:JSON.stringify(data)});}
}
const env=vm.createContext({Date:Clock,WebSocket:FakeSocket,fetch:async()=>({ok:false,status:503,headers:new Headers()}),setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>2,clearInterval:()=>{},AbortSignal,document:{hidden:false},sessionStorage:{getItem:()=>null,setItem:()=>{}}});
vm.runInContext(fs.readFileSync('live.js','utf8')+'\nthis.feed=marketsLive;',env);
const f=env.feed;
f.start(()=>{});
assert.equal(sockets.length,4);
const binance=sockets.find(s=>s.url.includes('binance.com'));
const packet={data:{e:'kline',E:now,k:{s:'BTCUSDT',i:'1d',t:Date.UTC(2026,11,7),o:'90',h:'110',l:'88',c:'102',x:false}}};
binance.message(packet);
assert.equal(f.quote('Binance','BTC').p,102);
assert.equal(f.bars('BTCUSDT','2026-12-07',[],true).length,0);
assert.equal(f.bars('BTCUSDT','2026-12-06',[]).length,0);
assert.equal(f.bars('BTCUSDT','2026-12-07',[]).at(-1)[4],102);
binance.message({data:{...packet.data,E:now-1,k:{...packet.data.k,c:'99'}}});
assert.equal(f.quote('Binance','BTC').p,102);
binance.message({data:{...packet.data,k:{...packet.data.k,h:'50'}}});
assert.equal(f.bars('BTCUSDT','2026-12-07',[]).at(-1)[2],110);
binance.message({data:{...packet.data,E:now+1,k:{...packet.data.k,x:true}}});
assert.equal(f.bars('BTCUSDT','2026-12-07',[],true).length,1);
f.stop();
assert(sockets.every(s=>s.readyState===3));
const structure=vm.runInNewContext(fs.readFileSync('live-structure.js','utf8')+'\nliveSwingFeatures;');
const sample=Array.from({length:160},(_,i)=>[new Date(now+(i-159)*day).toISOString().slice(0,10),100,100,100,100+12*Math.sin(i*.39)]);
const columns=['dsp_1.5','trend_3','clock_6'];
const left=structure(sample.slice(0,125),columns);
const right=structure(sample,columns);
assert(left.pivots.length>0);
assert.equal(JSON.stringify(left.features),JSON.stringify(right.features.slice(0,left.features.length)));
const html=fs.readFileSync('dist/index.html','utf8');
const embedded=JSON.parse(html.match(/id="dataset" type="application\/json">([^]*?)<\/script>/)[1]);
assert.equal(Object.keys(embedded.markets).length,11);
assert(embedded.forecasts.length>500);
for(const match of html.matchAll(/<script>([^]*?)<\/script>/g))new vm.Script(match[1]);
console.log('Passed quote validation, stale event rejection, replay isolation, candle finality, swing causality and bundle checks.');
