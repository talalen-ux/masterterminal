'use strict';
/* Holder Supply core: pure functions, no DOM and no network.
   Inputs are daily series [[YYYY-MM-DD, value], ...]. Every function takes an `at` date and uses
   only rows on or before it, so replay never sees later data (provider revisions aside). */
const HolderCore=(function(){
  // Bands are differences of the provider's "unmoved for at least N years" thresholds.
  const GE=['supply_share_ge_1y_pct','supply_share_ge_2y_pct','supply_share_ge_3y_pct','supply_share_ge_5y_pct','supply_share_ge_10y_pct'];
  const BANDS=[{id:'lt1y',label:'Under 1 year'},{id:'1y2y',label:'1–2 years'},{id:'2y3y',label:'2–3 years'},{id:'3y5y',label:'3–5 years'},{id:'5y10y',label:'5–10 years'},{id:'10yplus',label:'Over 10 years'}];

  /** Parse a Coin Metrics community CSV, keeping only the named columns. Empty cells become null. */
  function parseCsv(text,columns){
    const lines=text.split(/\r?\n/), header=lines[0].split(','), idx=columns.map(c=>header.indexOf(c)), t=header.indexOf('time');
    if(t<0)throw new Error('CSV has no time column');
    const out=Object.fromEntries(columns.map(c=>[c,[]]));
    for(let i=1;i<lines.length;i++){
      if(!lines[i])continue;
      const cells=lines[i].split(','), date=cells[t]?.slice(0,10);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))continue;
      columns.forEach((c,k)=>{if(idx[k]<0)return;const raw=cells[idx[k]];if(raw===''||raw===undefined)return;const v=Number(raw);if(Number.isFinite(v))out[c].push([date,v]);});
    }
    return out;
  }
  const upTo=(series,at)=>{if(!series)return [];let hi=series.length;while(hi>0&&series[hi-1][0]>at)hi--;return hi===series.length?series:series.slice(0,hi);};
  const lastOf=(series,at)=>{const s=upTo(series,at);return s.length?s[s.length-1]:null;};
  /** Value `days` calendar days before the series' last row at `at` (nearest earlier row). */
  function ago(series,at,days){
    const s=upTo(series,at);if(!s.length)return null;
    const target=new Date(Date.parse(s[s.length-1][0]+'T00:00:00Z')-days*86400000).toISOString().slice(0,10);
    for(let i=s.length-1;i>=0;i--)if(s[i][0]<=target)return s[i];
    return null;
  }
  const change=(series,at,days)=>{const a=lastOf(series,at),b=ago(series,at,days);return a&&b?a[1]-b[1]:null;};
  const pctChange=(series,at,days)=>{const a=lastOf(series,at),b=ago(series,at,days);return a&&b&&b[1]!==0?100*(a[1]/b[1]-1):null;};

  /** Age bands from the five thresholds. A date is kept only when all five are present and non-increasing
      (1y+ >= 2y+ >= ... >= 10y+), so a band is never negative or understated. Values are percent of supply. */
  function bandSeries(series,at){
    if(GE.some(k=>!series[k]||!series[k].length))return null;
    const maps=GE.map(k=>new Map(upTo(series[k],at)));
    const rows=[];
    for(const d of maps[0].keys()){
      if(!maps.every(m=>m.has(d)))continue;
      const g=maps.map(m=>m.get(d));
      if(g[0]>100||g[4]<0||g.some((v,i)=>i&&v>g[i-1]+1e-9))continue;
      rows.push({date:d,lt1y:100-g[0],'1y2y':g[0]-g[1],'2y3y':g[1]-g[2],'3y5y':g[2]-g[3],'5y10y':g[3]-g[4],'10yplus':g[4]});
    }
    if(!rows.length)return null;
    return {rows,held1y:upTo(series[GE[0]],at),held2y:upTo(series[GE[1]],at)};
  }
  /** Rolling sum over the last n rows. */
  const rolling=(series,n)=>series.map((r,i)=>i<n-1?null:[r[0],series.slice(i-n+1,i+1).reduce((s,x)=>s+x[1],0)]).filter(Boolean);

  /** Exchange-side series from Coin Metrics columns: share of supply on exchanges and rolling net flow (in − out, native units). */
  function exchangeSeries(cm,at){
    const sup=new Map(upTo(cm.SplyCur,at)), ex=upTo(cm.SplyExNtv,at);
    const share=ex.filter(r=>sup.get(r[0])>0).map(r=>[r[0],100*r[1]/sup.get(r[0])]);
    const out=new Map(upTo(cm.FlowOutExNtv,at)), net=upTo(cm.FlowInExNtv,at).filter(r=>out.has(r[0])).map(r=>[r[0],r[1]-out.get(r[0])]);
    const roll=n=>net.map((r,i)=>i<n-1?null:[r[0],net.slice(i-n+1,i+1).reduce((s,x)=>s+x[1],0)]).filter(Boolean);
    return {share,net,net7:roll(7),net30:roll(30)};
  }

  /** Plain-language read of who appears to be moving coins. Each line carries the numbers it rests on. INFERRED, not observed intent. */
  function whoIsMoving({held1y,held2y,lth,sth,exch,soprSth,soprLth,revived,top100,at,unit}){
    const out=[];
    const add=(tone,text)=>out.push({tone,text});
    const f=(v,d=2)=>(v>0?'+':'')+v.toFixed(d);
    const d1=held1y?change(held1y,at,30):null, d2=held2y?change(held2y,at,30):null;
    if(d1!==null){
      if(d1<=-0.3)add('down','Coins older than one year are moving: their share of supply fell '+f(d1)+' points in 30 days. Older holders are spending or reshuffling.');
      else if(d1>=0.3)add('up','Supply is ageing: the share unmoved for over a year rose '+f(d1)+' points in 30 days. Holders from a year ago are mostly sitting tight.');
      else add('flat','The share of supply unmoved for over a year is steady ('+f(d1)+' points in 30 days).');
    }
    if(d2!==null&&d2<=-0.2)add('down',(d1!==null&&d1<=-0.3?'The two-year-plus share also fell':'The two-year-plus share fell')+' ('+f(d2)+' points in 30 days), so long-dormant coins are among those moving.');
    if(revived){
      // revived = coins dormant 2+ years that moved, in BTC per day
      const r=upTo(revived,at);
      if(r.length>=60){
        const now30=r.slice(-30).reduce((s,x)=>s+x[1],0), prev30=r.slice(-60,-30).reduce((s,x)=>s+x[1],0);
        const n=now30.toLocaleString('en-US',{maximumFractionDigits:0});
        if(prev30>0&&now30>prev30*1.5)add('down','Long-dormant coins are waking up: '+n+' '+unit+' unmoved for 2+ years were spent in the last 30 days, '+(now30/prev30).toFixed(1)+'× the 30 days before.');
        else if(prev30>0&&now30<prev30*0.67)add('up','Spending of long-dormant coins has slowed: '+n+' '+unit+' unmoved for 2+ years moved in 30 days, down from '+prev30.toLocaleString('en-US',{maximumFractionDigits:0})+'.');
        else add('flat',n+' '+unit+' unmoved for 2+ years were spent in the last 30 days, in line with the previous 30.');
      }
    }
    const dt=top100?change(top100,at,30):null;
    if(dt!==null&&Math.abs(dt)>=0.1)add(dt>0?'up':'down','The 100 largest addresses '+(dt>0?'added':'shed')+' '+Math.abs(dt).toFixed(2)+' points of supply share in 30 days. Large addresses include exchanges and custodians, so this is not necessarily one investor acting.');
    const dl=lth?change(lth,at,30):null, ds=sth?change(sth,at,30):null;
    if(dl!==null&&ds!==null){
      if(dl<0&&ds>0)add('down','Long-term holder supply fell by '+Math.abs(dl).toLocaleString('en-US',{maximumFractionDigits:0})+' '+unit+' in 30 days while short-term supply rose: coins are passing from seasoned holders to recent buyers.');
      else if(dl>0&&ds<0)add('up','Long-term holder supply rose by '+dl.toLocaleString('en-US',{maximumFractionDigits:0})+' '+unit+' in 30 days while short-term supply fell: recent buyers are holding long enough to become long-term holders.');
    }
    const n30=exch?.net30?.length?exch.net30[exch.net30.length-1][1]:null;
    if(n30!==null){
      const big=Math.abs(n30).toLocaleString('en-US',{maximumFractionDigits:0});
      if(n30>0)add('down','Exchanges took in a net '+big+' '+unit+' over 30 days. Deposits can precede selling, but also include internal transfers.');
      else if(n30<0)add('up','Exchanges saw a net '+big+' '+unit+' withdrawn over 30 days, which reduces the supply readily available to sell.');
    }
    const ss=soprSth?lastOf(soprSth,at):null;
    if(ss){
      if(ss[1]<0.99)add('down','Short-term holders are, on average, spending at a loss (STH SOPR '+ss[1].toFixed(3)+').');
      else if(ss[1]>1.01)add('up','Short-term holders are, on average, spending at a profit (STH SOPR '+ss[1].toFixed(3)+').');
    }
    const sl=soprLth?change(soprLth,at,30):null;
    if(sl!==null&&Math.abs(sl)>0.2)add('flat','Long-term holder profit-taking is '+(sl>0?'rising':'easing')+' (LTH SOPR '+f(sl)+' over 30 days; direction only).');
    return out;
  }

  return {BANDS,GE,parseCsv,upTo,lastOf,ago,change,pctChange,bandSeries,exchangeSeries,rolling,whoIsMoving};
})();
if(typeof module!=='undefined')module.exports=HolderCore;
