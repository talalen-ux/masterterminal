/* Daily RFSD swing core for confirmed Binance candles. */
function liveSwingFeatures(rows, columns) {
  const records=[], pivots=[];
  const prices=rows.map(r=>Math.log(r[4]));
  const scales=[1.5,3,6];
  const states=scales.map(()=>({trend:0,start:null,extreme:null,threshold:null,high:null,low:null,events:[]}));
  const alpha=2/31;
  let samples=0, mu=0, varEwm=0, weight2=1;
  for(let t=0;t<rows.length;t++){
    const vol=samples>=30?Math.sqrt(Math.max(0,varEwm)/(1-weight2)):NaN;
    if(t>0){
      const r=prices[t]-prices[t-1];
      if(samples===0)mu=r;
      else{
        const delta=r-mu;
        mu+=alpha*delta;
        varEwm=(1-alpha)*(varEwm+alpha*delta*delta);
        weight2=(1-alpha)**2*weight2+alpha**2;
      }
      samples++;
    }
    if(!Number.isFinite(vol))continue;
    const values={vol};
    const price=prices[t];
    for(let i=0;i<scales.length;i++){
      const mult=scales[i], s=states[i];
      const threshold=Math.max(.005,mult*vol);
      if(s.start===null){s.start=t;s.extreme=t;s.threshold=threshold;}
      if(!s.trend){
        if(Math.abs(price-prices[s.start])>=s.threshold){s.trend=price>prices[s.start]?1:-1;s.extreme=t;}
      }else if(s.trend*(price-prices[s.extreme])>0){s.extreme=t;}
      else if(s.trend*(prices[s.extreme]-price)>=s.threshold){
        const v=prices[s.extreme];
        pivots.push([mult,rows[s.extreme][0],rows[t][0],Math.exp(v),s.trend]);
        s.events.push(t);
        if(s.trend>0)s.high=v;else s.low=v;
        s.trend=-s.trend;s.start=t;s.extreme=t;s.threshold=threshold;
      }
      const width=s.high===null||s.low===null?0:s.high-s.low;
      const intervals=s.events.slice(-13).slice(1).map((v,j)=>v-s.events.slice(-13)[j]).sort((a,b)=>a-b);
      const mid=Math.floor(intervals.length/2);
      const median=intervals.length%2?intervals[mid]:(intervals[mid-1]+intervals[mid])/2;
      values['dsp_'+mult]=width>1e-8?(price-s.low)/width:null;
      values['width_'+mult]=width>1e-8?width:null;
      values['trend_'+mult]=s.trend;
      values['clock_'+mult]=Number.isFinite(median)&&median>0?Math.min(10,(t-s.events.at(-1))/median):null;
    }
    records.push([rows[t][0],...columns.map(c=>values[c]??null)]);
  }
  return {features:records,pivots,columns};
}
