// In-app action confirmation; focus and Escape behave like a native dialog.
export function confirmAction({title,message,confirmLabel='Confirm',danger=false}){
 return new Promise(resolve=>{
  const trigger=document.activeElement,dialog=document.createElement('dialog');
  dialog.className='action-confirm-dialog';
  dialog.setAttribute('aria-labelledby','action-confirm-title');
  dialog.setAttribute('aria-describedby','action-confirm-description');
  dialog.innerHTML='<h2 id="action-confirm-title"></h2><p id="action-confirm-description"></p><div class="actions"><button type="button" data-cancel autofocus>Cancel</button><button type="button" data-confirm></button></div>';
  dialog.querySelector('h2').textContent=title;
  dialog.querySelector('p').textContent=message;
  const confirm=dialog.querySelector('[data-confirm]');confirm.textContent=confirmLabel;confirm.className=danger?'danger-confirm':'';
  let yes=false;
  confirm.onclick=()=>{yes=true;dialog.close();};
  dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{dialog.remove();resolve(yes);requestAnimationFrame(()=>{if(trigger?.isConnected&&!trigger.disabled)trigger.focus({preventScroll:true});});},{once:true});
  document.body.append(dialog);dialog.showModal();
 });
}
