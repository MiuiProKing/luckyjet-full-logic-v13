const testUI=window.RESEARCH_UI={model:'surf',paused:false};
const model=document.getElementById('model');
model.addEventListener('change',()=>{testUI.model=model.value;window.dispatchEvent(new Event('research-model-change'))});
const pause=document.getElementById('pause');
pause.addEventListener('click',()=>{testUI.paused=!testUI.paused;pause.textContent=testUI.paused?'Продолжить':'Пауза';window.LIVE_RESEARCH.pause(testUI.paused)});
function clock(){document.getElementById('clock').textContent=new Date().toLocaleTimeString('ru-RU',{hour12:false})}
clock();setInterval(clock,1000)
