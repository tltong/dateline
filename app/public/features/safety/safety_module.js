export async function renderBlock({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const p=await call('previewBlock',{targetUid:ctx.targetUid});
   html='<h1>Block this person?</h1><p>You won’t be able to contact each other. '+p.dates.length+' upcoming confirmed date(s) will be cancelled for both of you; only the other participant gets a token back.</p><p>If they’re in Favorites, they’ll be removed. They won’t be notified that you blocked them.</p><div class="actions">'+btn('cancelBlock','Cancel')+btn('confirmBlock','Confirm block')+'</div>';

 return html;
}

export async function renderAdmin({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const r=await call('listReports'),p=await call('listTokenPacks');
   html='<h1>Admin</h1><h2>Token packs</h2>'+form('packs','<label>Pack JSON<textarea name="packs" rows="8">'+E(JSON.stringify(p,null,2))+'</textarea></label>','Save pack defaults')+
    '<h2>Reports</h2>'+r.map(x=>'<article class="card"><p>'+E(x.data.kind)+' · '+E(x.data.reason)+' · '+E(x.data.status)+'</p><p>'+E(x.data.description||x.data.source?.text||'')+'</p>'+['dismiss','hide','suspend'].map(a=>btn('moderate',a,'data-id="'+E(x.id)+'" data-kind="'+a+'"')).join(' ')+'</article>').join('');
   if(useEmulators)html+=btn('tick','Process due dates now');

 return html;
}
