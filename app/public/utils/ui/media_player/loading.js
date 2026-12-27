export function createMediaLoading(panel,{retry}={}){
 panel.classList.add('media-loading-panel');
 function clear(){panel.replaceChildren();panel.hidden=true;}
 function loading(message='Loading video…'){
  panel.replaceChildren();
  const text=document.createElement('span');text.textContent=message;
  const progress=document.createElement('progress');progress.setAttribute('aria-label',message);
  panel.append(text,progress);panel.hidden=false;
 }
 function info(message){
  panel.replaceChildren();const text=document.createElement('span');text.textContent=message;panel.append(text);panel.hidden=false;
 }
 function error(message='Video could not load.'){
  info(message);
  if(retry){const button=document.createElement('button');button.type='button';button.textContent='Retry';button.onclick=retry;panel.append(button);}
 }
 clear();
 return {clear,loading,info,error};
}
