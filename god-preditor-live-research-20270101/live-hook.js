function hW(){
 const [s,set]=Q.useState(window.LIVE_RESEARCH.state()),[clock,setClock]=Q.useState(Date.now()),[model,setModel]=Q.useState(window.RESEARCH_UI.model);
 Q.useEffect(()=>window.LIVE_RESEARCH.subscribe(set),[]);
 Q.useEffect(()=>{const id=setInterval(()=>setClock(Date.now()),250);return()=>clearInterval(id)},[]);
 Q.useEffect(()=>{const cb=()=>setModel(window.RESEARCH_UI.model);window.addEventListener('research-model-change',cb);return()=>window.removeEventListener('research-model-change',cb)},[]);
 const w=s.window,prob=w?.probs?.[model],windowValue=w?{...w,probability:prob}:null,progress=w&&s.phase==='monitor'?Math.max(0,Math.min(1,(w.end-clock)/180000)):0,remaining=Math.ceil(progress*180);
 return {...s,window:windowValue,now:clock,remaining,progress,roundProgress:s.last?Math.min(1,Math.max(0,(clock-s.last)/22000)):0,color:vq(s.phase,progress,s.result?.outcome),checking:s.phase==='monitor'&&!remaining,records:s.records.filter(r=>r.model===model)};
}
