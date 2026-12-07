'use strict';
/* Holder Supply core: pure functions, no DOM and no network.
   Inputs are daily series [[YYYY-MM-DD, value], ...]. Every function takes an `at` date and uses
   only rows on or before it, so replay never sees later data (provider revisions aside). */
const HolderCore=(function(){
  const BANDS=[
    {id:'lt6m',label:'Under 6 months',keys:['hodl_lt_1d_share','hodl_1d_1w_share','hodl_1w_1m_share','hodl_1m_3m_share','hodl_3m_6m_share']},
    {id:'6m1y',label:'6–12 months',keys:['hodl_6m_1y_share']},
    {id:'1y2y',label:'1–2 years',keys:['hodl_1y_2y_share']},
    {id:'2y3y',label:'2–3 years',keys:['hodl_2y_3y_share']},
    {id:'3y5y',label:'3–5 years',keys:['hodl_3y_5y_share']},
    {id:'5yplus',label:'Over 5 years',keys:['hodl_5y_7y_share','hodl_7y_10y_share','hodl_ge_10y_share']}
  ];
  const OLD_1Y=['1y2y','2y3y','3y5y','5yplus'], OLD_2Y=['2y3y','3y5y','5yplus'];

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

  /** Combine provider cohort shares into the six display bands. Shares are converted to percent if given as fractions.
      A date is kept only when every underlying cohort is present, so a band is never understated. */
  function bandSeries(series,at){
    const need=BANDS.flatMap(b=>b.keys);
    if(need.some(k=>!series[k]||!series[k].length))return null;
    const maps=Object.fromEntries(need.map(k=>[k,new Map(upTo(series[k],at))]));
    const dates=[...maps[need[0]].keys()].filter(d=>need.every(k=>maps[k].has(d)));
    if(!dates.length)return null;
    const total=need.reduce((s,k)=>s+maps[k].get(dates[dates.length-1]),0), scale=total<=1.5?100:1; // fractions vs percent
    const rows=dates.map(d=>({date:d,...Object.fromEntries(BANDS.map(b=>[b.id,scale*b.keys.reduce((s,k)=>s+maps[k].get(d),0)]))}));
    const sum=ids=>rows.map(r=>[r.date,ids.reduce((s,id)=>s+r[id],0)]);
    return {rows,held1y:sum(OLD_1Y),held2y:sum(OLD_2Y),checkSum:total*scale};
  }

  /** Exchange-side series from Coin Metrics columns: share of supply on exchanges and rolling net flow (in − out, native units). */
  function exchangeSeries(cm,at){
    const sup=new Map(upTo(cm.SplyCur,at)), ex=upTo(cm.SplyExNtv,at);
    const share=ex.filter(r=>sup.get(r[0])>0).map(r=>[r[0],100*r[1]/sup.get(r[0])]);
    const out=new Map(upTo(cm.FlowOutExNtv,at)), net=upTo(cm.FlowInExNtv,at).filter(r=>out.has(r[0])).map(r=>[r[0],r[1]-out.get(r[0])]);
    const roll=n=>net.map((r,i)=>i<n-1?null:[r[0],net.slice(i-n+1,i+1).reduce((s,x)=>s+x[1],0)]).filter(Boolean);
    return {share,net,net7:roll(7),net30:roll(30)};
  }

  /** Plain-language read of who appears to be moving coins. Each line carries the numbers it rests on. INFERRED, not observed intent. */
  function whoIsMoving({held1y,held2y,lth,sth,exch,soprSth,soprLth,at,unit}){
    const out=[];
    const add=(tone,text)=>out.push({tone,text});
    const f=(v,d=2)=>(v>0?'+':'')+v.toFixed(d);
    const d1=held1y?change(held1y,at,30):null, d2=held2y?change(held2y,at,30):null;
    if(d1!==null){
      if(d1<=-0.3)add('down','Coins older than one year are moving: their share of supply fell '+f(d1)+' points in 30 days. Older holders are spending or reshuffling.');
      else if(d1>=0.3)add('up','Supply is ageing: the share unmoved for over a year rose '+f(d1)+' points in 30 days. Holders from a year ago are mostly sitting tight.');
      else add('flat','The share of supply unmoved for over a year is steady ('+f(d1)+' points in 30 days).');
    }
    if(d2!==null&&d2<=-0.2)add('down','The two-year-plus share also fell ('+f(d2)+' points in 30 days), so some of the movement is from long-dormant coins.');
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

  return {BANDS,parseCsv,upTo,lastOf,ago,change,pctChange,bandSeries,exchangeSeries,whoIsMoving};
})();
if(typeof module!=='undefined')module.exports=HolderCore;
