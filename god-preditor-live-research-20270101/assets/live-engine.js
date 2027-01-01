/* Local prospective research only; no wagers, no database writes. */
(() => {
'use strict';
const API='https://stzrirukuxcyalrsstxx.supabase.co/rest/v1/luckyjet_rounds';
const KEY='sb_publishable_ZhoUzbPBM33K3qoL-HY20Q_oVU4ebc7';
const LIMIT=2000,MAX_GAP=180000,FRESH=90000,WINDOW=180000;
const STORE='gp-local-prospective-v1'; 
const initial={recent:[],all:[],window:null,result:null,records:[],phase:'waiting',connection:false,message:'Загрузка истории Supabase…',sample:0,now:Date.now(),loading:true,error:false,last:null,roundClock:null,issuedCount:0};
let state={...initial},listeners=new Set(),active=null,latestSeen=null,lastAnchor=null,busy=false,models=null,recordPause=false,resultUntil=0,lastSuccess=0,rows=[],nextPoll=0,errorStreak=0,olderDone=false;
function restore(){try{const v=JSON.parse(localStorage.getItem(STORE)||'{}');state.records=Array.isArray(v.records)?v.records.slice(0,1000):[];if(v.active&&v.active.version===MODEL_INFO.model_version&&Number.isFinite(v.active.start)&&Date.now()-v.active.start<86400000&&v.active.probs)active=v.active;lastAnchor=v.lastAnchor||null}catch{}}
function persist(){try{localStorage.setItem(STORE,JSON.stringify({active,lastAnchor,records:state.records}))}catch{}}
function emit(patch={}){state={...state,...patch};listeners.forEach(fn=>fn(state));}
function valid(r){const timestamp=Date.parse(r.round_timestamp),coefficient=Number(r.coefficient);return r.completed===true&&r.estimated===false&&r.origin==='live'&&typeof r.id==='string'&&Number.isFinite(timestamp)&&timestamp<=Date.now()+5000&&Number.isFinite(coefficient)&&coefficient>=1?{id:r.id,timestamp,coefficient,completed:true,estimated:false}:null}
function merge(newRows){const byId=new Map(rows.map(r=>[r.id,r]));newRows.forEach(r=>{if(r)byId.set(r.id,r)});const timeSet=new Set();rows=[...byId.values()].sort((a,b)=>a.timestamp-b.timestamp||a.id.localeCompare(b.id)).filter(r=>{if(timeSet.has(r.timestamp))return false;timeSet.add(r.timestamp);return true}).slice(-5000);}
async function fetchPage(extra={}){const q=new URLSearchParams({select:'id,coefficient,round_timestamp,completed,estimated,origin',completed:'eq.true',estimated:'eq.false',origin:'eq.live',order:'round_timestamp.desc',limit:'250',...extra});const res=await fetch(API+'?'+q,{headers:{apikey:KEY,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(30000)});if(!res.ok)throw Error('Supabase HTTP '+res.status);const data=await res.json();if(!Array.isArray(data))throw Error('Неверный ответ');return data.map(valid).filter(Boolean);}
async function bootstrap(){const a=await fetchPage();merge(a);olderDone=a.length<250;}
async function loadOlder(){if(olderDone||rows.length>=LIMIT||!rows.length)return;const a=await fetchPage({round_timestamp:'lt.'+new Date(rows[0].timestamp).toISOString()});merge(a);olderDone=a.length<250;}
async function pollNew(){const newest=rows.at(-1)?.timestamp;if(!newest){await bootstrap();return}const a=await fetchPage({round_timestamp:'gte.'+new Date(newest-1000).toISOString(),limit:'1000'});if(a.length===1000){await bootstrap();return}merge(a)}
async function getModels(){if(!models){const runtime=window.ort;if(!runtime)throw Error('Среда ONNX не загружена');runtime.env.wasm.wasmPaths=new URL('./assets/ort/',location.href).href;runtime.env.wasm.numThreads=1;runtime.env.wasm.proxy=false;models=(async()=>{const files=["runtime-part-00", "runtime-part-01", "runtime-part-02", "runtime-part-03", "runtime-part-04"];const chunks=await Promise.all(files.map(async n=>{const r=await fetch('./assets/ort/'+n);if(!r.ok)throw Error('ORT runtime HTTP '+r.status);return r.arrayBuffer()}));runtime.env.wasm.wasmBinary=new Uint8Array(await new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());return Promise.all([runtime.InferenceSession.create('./assets/surf.onnx',{executionProviders:['wasm']}),runtime.InferenceSession.create('./assets/everest.onnx',{executionProviders:['wasm']})])})().catch(e=>{models=null;throw e})}return models}
function continuous(context){return context.every((r,i)=>!i||r.timestamp-context[i-1].timestamp<=MAX_GAP)}
function makeInputs(anchor,history){const recent=history.filter(r=>r.timestamp<=anchor.timestamp);const allHigh=recent.filter(r=>r.coefficient>=10);const high=allHigh.slice(-17),last=recent.slice(-32);if(high.length<17||last.length<32||high.at(-1)?.id!==anchor.id)return null;const start=Math.min(high[0].timestamp,last[0].timestamp);if(!continuous(recent.filter(r=>r.timestamp>=start)))return null;
 const times=new Float32Array(18),gaps=new Float32Array(18),types=new BigInt64Array(18);high.forEach((r,i)=>{times[i+1]=(r.timestamp-high[0].timestamp)/60000+.05;gaps[i+1]=i?times[i+1]-times[i]:.05;types[i+1]=BigInt(r.coefficient>=100?4:r.coefficient>=50?3:r.coefficient>=20?2:1)});
 const features=new Float32Array(128);last.forEach((r,i)=>{const l=Math.log(r.coefficient),prev=i?last[i-1]:r;features[i*4]=l;features[i*4+1]=Math.log1p((r.timestamp-prev.timestamp)/1000);features[i*4+2]=i?l-Math.log(prev.coefficient):0;features[i*4+3]=r.coefficient>=10?1:0});
 return {times,gaps,types,features}}
async function infer(anchor,history){const x=makeInputs(anchor,history);if(!x)return null;const [surf,ever]=await getModels(),T=ort.Tensor;
 const [s,e]=await Promise.all([surf.run({times:new T('float32',x.times,[1,18]),gaps:new T('float32',x.gaps,[1,18]),types:new T('int64',x.types,[1,18])}),ever.run({features:new T('float32',x.features,[1,32,4])})]);const p={surf:Number(s.probability.data[0]),everest:Number(e.probability.data[0]),baseline:MODEL_INFO.baseline};return Object.values(p).every(x=>Number.isFinite(x)&&x>=0&&x<=1)?p:null}
function adjudicate(w,history){const after=history.filter(r=>r.timestamp>w.start&&r.timestamp<=w.end);const hit=after.find(r=>r.coefficient>=10);const max=after.length?Math.max(...after.map(r=>r.coefficient)):null;const following=history.find(r=>r.timestamp>w.end);
 if(hit)return hit.timestamp<=w.issuedAt?{outcome:'unknown',actual:max,reason:'Результат до публикации окна'}:{outcome:'hit',actual:hit.coefficient,hitAt:hit.timestamp};
 if(!following)return null;
 const ordered=[{timestamp:w.start},...after,following];return continuous(ordered)?{outcome:'miss',actual:max}:{outcome:'unknown',actual:max,reason:'Неполный поток'}
}
function finish(w,r){const old=state.records.filter(z=>z.anchor!==w.anchor);const records=Object.entries(w.probs).map(([model,probability])=>({id:w.anchor+'-'+model,anchor:w.anchor,model,start:w.start,end:w.end,issuedAt:w.issuedAt,level:10,probability,outcome:r.outcome,actual:r.actual??null,hitAt:r.hitAt??null,closedAt:Date.now(),reason:r.reason??null}));active=null;resultUntil=Date.now()+8000;emit({phase:'result',window:w,result:{outcome:r.outcome,coefficient:r.actual,hitAt:r.hitAt},records:[...records,...old].slice(0,1000),message:r.reason||'Окно проверено по завершённым раундам'});persist()}
function refreshView(message,patch={}){const newest=rows.at(-1),fresh=!!newest&&Date.now()-newest.timestamp<=FRESH&&Date.now()-lastSuccess<30000;emit({recent:rows.slice(-3).reverse(),all:rows.slice(-LIMIT).reverse(),sample:rows.length,last:newest?.timestamp??null,connection:fresh,roundClock:newest?{timestamp:newest.timestamp,receivedAt:newest.timestamp}:null,loading:false,error:false,message,...patch})}
async function fetchAndRun(){if(busy||Date.now()<nextPoll)return;busy=true;try{
 if(!rows.length)await bootstrap();else await pollNew();lastSuccess=Date.now();errorStreak=0;
 const newest=rows.at(-1);if(!newest){refreshView('История недоступна');return}
 const prev=latestSeen;latestSeen=newest.id;const fresh=Date.now()-newest.timestamp<=FRESH;
 if(!active&&!olderDone&&rows.length<LIMIT&&(!prev||prev===newest.id||newest.coefficient<10)){refreshView('История загружается постепенно…');try{await loadOlder()}catch{} }
 if(active){const resolved=adjudicate(active,rows);if(resolved){finish(active,resolved);refreshView(state.message);return}refreshView(!fresh?'Поток задерживается · результат ожидается':Date.now()>active.end?'Ожидаем завершение следующего раунда':'LIVE TEST · наблюдение',{phase:'monitor',window:active,result:null});return}
 if(state.phase==='result'&&Date.now()<resultUntil){refreshView(state.message);return}
 if(!fresh){refreshView('Поток задерживается · новые прогнозы приостановлены',{phase:'waiting',window:null,result:null});return}
 if(recordPause){refreshView('Тест на паузе',{phase:'waiting',window:null,result:null});return}
 if(!prev||prev===newest.id||newest.id===lastAnchor||newest.coefficient<10){refreshView('Ожидание нового подтверждённого 10×+',{phase:'waiting',window:null,result:null});return}
 lastAnchor=newest.id;persist();
 const context=rows.slice();refreshView('Расчёт моделей…',{phase:'analysis',window:null,result:null});let probs=null;try{probs=await infer(newest,context)}catch(e){refreshView('Модель недоступна: '+e.message,{phase:'waiting',window:null,result:null,error:true});return}
 const issuedAt=Date.now();if(!probs||issuedAt-newest.timestamp>FRESH){refreshView('Недостаточно непрерывной истории для расчёта',{phase:'waiting',window:null,result:null});return}
 active={version:MODEL_INFO.model_version,anchor:newest.id,start:newest.timestamp,end:newest.timestamp+WINDOW,issuedAt,level:10,minutes:3,probs};persist();refreshView('LIVE TEST · экспериментальная оценка',{phase:'monitor',window:active,result:null});
 }catch(e){errorStreak++;nextPoll=Date.now()+Math.min(60000,15000*errorStreak);emit({connection:false,error:true,loading:false,message:'Нет связи с Supabase · '+e.message})}finally{busy=false}}
restore();
window.LIVE_RESEARCH={subscribe(fn){listeners.add(fn);fn(state);return()=>listeners.delete(fn)},state:()=>state,pause(v){recordPause=!!v},infer,makeInputs,adjudicate,merge,valid,getModels,bootstrap:()=>bootstrap().then(()=>rows.slice()),tick:fetchAndRun};
fetchAndRun();setInterval(()=>{if(document.visibilityState!=='hidden')fetchAndRun()},5500);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')fetchAndRun()});
})();
