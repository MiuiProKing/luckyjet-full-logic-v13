/* Empirical exceedance frequencies, inspired by the published
   CrashGameDataAnalysis prepare_web_data.py; independent implementation.
   A frequency of completed historical rounds is not a forecast or betting advice. */
(function(root){
  'use strict';
  const levels=[10,20,50,100];
  function summarize(rows){
    const values=(Array.isArray(rows)?rows:[]).map(r=>Number(r?.coefficient)).filter(v=>Number.isFinite(v)&&v>=1);
    return {n:values.length,levels:levels.map(level=>{
      // Adapt the author's strict > threshold to the site's existing inclusive ×+ definition.
      const count=values.reduce((n,v)=>n+(v>=level?1:0),0);
      return {level,count,frequency:values.length?count/values.length:null};
    })};
  }
  if(typeof module==='object'&&module.exports){module.exports={summarize};return;}
  const live=root.LIVE_RESEARCH;
  if(!live)return;
  const panel=document.createElement('div');
  panel.className='empirical-thresholds';
  panel.setAttribute('aria-label','Историческая частота коэффициентов среди завершённых раундов');
  const caption=document.createElement('p');
  caption.className='empirical-caption';
  const grid=document.createElement('div');
  grid.className='empirical-grid';
  const cells=levels.map(level=>{
    const cell=document.createElement('div'),name=document.createElement('span'),value=document.createElement('b');
    name.textContent=level+'×+';value.textContent='—';cell.append(name,value);grid.append(cell);
    return {cell,value};
  });
  panel.append(caption,grid);
  let previous=null;
  function update(state){
    const data=state?.all;
    if(data===previous)return;previous=data;
    const stats=summarize(data);
    caption.textContent=stats.n?'История · '+stats.n.toLocaleString('ru-RU')+' раундов':'История · загрузка';
    stats.levels.forEach((x,i)=>{
      cells[i].value.textContent=x.frequency===null?'—':(100*x.frequency).toLocaleString('ru-RU',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';
      cells[i].cell.title=x.frequency===null?'Нет данных':x.count+' из '+stats.n+' завершённых раундов';
    });
  }
  function mount(){
    const content=document.querySelector('#root .inner .content');
    if(content&&panel.parentNode!==content)content.append(panel);
  }
  live.subscribe(state=>{update(state);mount();});
  new MutationObserver(mount).observe(document.getElementById('root'),{childList:true,subtree:true});
  mount();
})(typeof window==='object'?window:globalThis);
