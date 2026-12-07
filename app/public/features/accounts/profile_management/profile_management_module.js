// Choices match the original Flutter sign-up. Keep stored gender and country codes
// stable because Discovery and Google Places use them.
const profileChoices={
 gender:[['Man','Male'],['Woman','Female']],
 country:[['MY','Malaysia'],['SG','Singapore']],
 education:['PhD','Masters','Bachelors','Others'].map(x=>[x,x]),
 religion:['Buddhist','Christian','Muslim','Hindu','Jewish','Non-religious','Others'].map(x=>[x,x]),
 datingPreference:['Men','Women','Both'].map(x=>[x,x]),
};
function profileSelect(E,name,label,value,optional=false){
 const choices=profileChoices[name];
 const options=value&&name!=='country'&&!choices.some(([key])=>key===value)?
   [...choices,[value,value+' (saved)']]:choices;
 return '<label>'+E(label)+'<select name="'+name+'"><option value="">'+(optional?'Not specified':'Select '+label.toLowerCase())+'</option>'+
  options.map(([key,text])=>'<option value="'+E(key)+'"'+(key===value?' selected':'')+'>'+E(text)+'</option>').join('')+'</select></label>';
}
export function renderProfile({state,user,ui}){
 const {E,form,fields,inpt,btn}=ui;
 const pick=(name,label,optional=false)=>profileSelect(E,name,label,p[name],optional);
 let p=state.draft||{};
 return '<h1>Profile</h1><p class="fine">Your invite ID: '+E(user.uid)+'</p>'+form('age',fields(inpt('birthYear','Private birth year',state.birthYear??'','type="number" required min="1900"'))+(state.eligible?'':'<p>Choose a birth year to check eligibility. You must turn 19 or older this calendar year.</p>'),state.registered?'Update birth year':'Finish registration')+
 (state.eligible?form('profile',fields(inpt('fullName','Full name (private)',p.fullName)+inpt('displayName','Display name',p.displayName)+pick('gender','Gender')+pick('country','Country')+inpt('city','City',p.city)+inpt('height','Height (cm)',p.height??'','type="number"')+
 pick('education','Education',true)+inpt('occupation','Occupation',p.occupation)+pick('religion','Religion',true)+pick('datingPreference','Dating preference',true)+inpt('aboutMe','About me',p.aboutMe))+
 '<div class="actions">'+btn('locateProfile','Use my location')+'<button type="button" data-action="useProfileLocation" hidden>Use suggested location</button></div><p class="fine">If you allow it, an approximate location is sent to Google to suggest your city and country. Coordinates aren’t saved.</p><p id="profileLocationStatus" role="status"></p><p class="fine">Other eligible members can see the optional dating details you fill in. Your full name and birth year are private.</p><div class="fields">'+[0,1,2].map(i=>'<label>'+ (i?'Photo '+(i+1):'Main photo')+' '+(p.photos?.[i]?'(saved)':'')+'<input type="file" name="photo'+i+'" accept="image/jpeg,image/png,image/webp"></label>').join('')+'</div>',
 state.complete?'Save profile':'Save profile draft')+
 (!state.complete?btn('complete','Complete profile','class="primary"'):''):'')+
 (state.registered?'<section class="panel"><h2>Account deletion</h2>'+btn('deletePreview','Review account deletion')+'</section>':'');
}

export async function renderDeletion({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const p=await call('previewDeleteAccount');
   html='<h1>Delete account?</h1><p>'+p.dates.length+' confirmed date(s) will be cancelled and '+p.tokenBalance+' unused tokens will be lost. Your dating profile disappears.</p><p>Sign in again first if your session is more than five minutes old.</p>'+btn('confirmDelete','Permanently delete account');

 return html;
}

const locationSuggestions=new WeakMap();
const countries={MY:'Malaysia',SG:'Singapore'};
export async function handleProfileLocation(button,call,geolocation=globalThis.navigator?.geolocation){
 const f=button.closest('form');
 if(f?.id!=='profile')return;
 const status=f.querySelector('#profileLocationStatus'),apply=f.querySelector('[data-action="useProfileLocation"]');
 if(button===apply){
  const suggestion=locationSuggestions.get(f);
  if(!suggestion)return;
  f.elements.country.value=suggestion.country;
  f.elements.city.value=suggestion.city;
  locationSuggestions.delete(f);
  apply.hidden=true;
  status.textContent='Added to the form. Review it before saving.';
  return;
 }
 if(button.disabled)return;
 apply.hidden=true;
 locationSuggestions.delete(f);
 if(!geolocation){status.textContent='Location isn’t available in this browser. Enter your country and city manually.';return;}
 button.disabled=true;
 status.textContent='Finding your approximate location…';
 try {
  const {coords}=await new Promise((resolve,reject)=>geolocation.getCurrentPosition(resolve,reject,{
   enableHighAccuracy:false,timeout:10000,maximumAge:60000
  }));
  if(!f.isConnected)return;
  const r=await call('suggestProfileLocation',{
   latitude:Number(coords.latitude.toFixed(3)),longitude:Number(coords.longitude.toFixed(3))
  });
  if(!f.isConnected)return;
  if(r.status==='found'&&Object.hasOwn(countries,r.country)&&typeof r.city==='string'&&r.city.trim()){
   locationSuggestions.set(f,r);
   apply.hidden=false;
   status.textContent='Suggested location: '+r.city+', '+countries[r.country]+'.';
  }else{
   status.textContent=r.status==='unsupported'?'Location is outside Malaysia and Singapore. Choose an eligible country and enter your city manually.':'We couldn’t determine your city. Enter it manually.';
  }
 } catch (e){
  status.textContent=e?.code===1?'Location access was denied. Enter your country and city manually.':'Location lookup isn’t available. Enter your country and city manually.';
 } finally {button.disabled=false;}
}
