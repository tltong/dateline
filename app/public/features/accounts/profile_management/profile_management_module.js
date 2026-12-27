import {profileVideoMarkup} from './components/profile_video_markup.js';
import {currentPosition} from '../../../utils/location/geolocation.js';
import {profileGallery,profileEditorPhotos,profileRows,profileBadge} from './components/photos.js';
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
export function renderProfile({state,user,ui,ctx={}}){
 const {E,form,inpt,btn}=ui;
 const p=state.draft||{}, saved=p.photos??[], editing=!state.complete||ctx.editProfile;
 const pick=(name,label,optional=false)=>profileSelect(E,name,label,p[name],optional);
 const age=form('age',inpt('birthYear','Birth year (private; age shown on your profile)',state.birthYear??'','type="number" required min="1900"')+(state.eligible?'':'<p>Choose a birth year to check eligibility. You must turn 19 or older this calendar year.</p>'),state.registered?'Update birth year':'Finish registration');
 const account=state.registered?'<section class="panel account-actions"><h2>Account &amp; safety</h2>'+btn('deletePreview','Review account deletion')+btn('out','Sign out')+'</section>':age;
 if(!state.eligible)return '<h1>Profile</h1><div class="original-layout">'+age+(state.registered?btn('deletePreview','Review account deletion'):'')+'</div>';
 if(!editing)return '<h1>My Profile</h1><div class="original-layout profile-layout"><section class="panel profile-showcase"><div class="profile-media">'+profileGallery(saved.map((_,i)=>i),()=> 'data-own-photo','Profile',state.photoVerified)+
  (state.photoVerificationAvailable&&saved.some((_,i)=>!state.photoVerified?.[i])?'<button type="button" data-verify-photo>Verify a photo</button>':'')+
  profileVideoMarkup(E,{owner:true})+'</div><div class="profile-info"><h2 class="profile-name">'+E(p.displayName)+'</h2>'+profileBadge(state.profileVerified)+profileRows({...p,age:state.age},E)+'<div class="actions">'+btn('editProfileView','Edit Profile')+'</div></div></section>'+account+'</div>';
 const body='<div class="profile-edit-grid"><div class="profile-media">'+profileEditorPhotos(saved,state.photoVerified,state.photoVerificationAvailable)+profileVideoMarkup(E,{owner:true,editing:true})+'</div><div class="profile-info">'+(Number.isInteger(state.age)?'<p class="fine">Age this year: '+E(state.age)+'</p>':'')+'<div class="stack-fields">'+inpt('birthYear','Birth year (private)',state.birthYear??'','type="number" required min="1900"')+pick('gender','Gender')+
  inpt('height','Height (cm)',p.height??'','type="number"')+inpt('name','Name',p.displayName??'','required maxlength="120"')+
  pick('education','Education',true)+inpt('occupation','Occupation',p.occupation)+pick('religion','Religion',true)+pick('datingPreference','Dating preference',true)+
  '<label>About you<textarea name="aboutMe" rows="3" maxlength="1500">'+E(p.aboutMe)+'</textarea></label><hr><h2>Location</h2>'+
  pick('country','Country')+inpt('city','City',p.city)+'</div>'+
  '<div class="actions">'+btn('locateProfile','Use my location')+'<button type="button" data-action="useProfileLocation" hidden>Use suggested location</button></div>'+
  '<p class="fine">If you allow it, an approximate location is sent to Google to suggest your city and country. Coordinates aren’t saved.</p><p id="profileLocationStatus" role="status"></p>'+
  '<p class="fine">Other eligible members can see the optional dating details you fill in. Your birth year is private; your age this calendar year and name are visible on your profile.</p></div></div>';
 return '<h1>'+(state.complete?'Edit Profile':'Complete your profile')+'</h1><div class="original-layout profile-layout">'+
  form('profile',body,state.complete?'Save profile':'Save profile draft')+
  (state.complete?btn('viewProfile','Back to profile'):btn('complete','Complete profile','class="primary"'))+account+'</div>';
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
  const coords=await currentPosition({provider:geolocation,highAccuracy:false,timeout:10000,maxAge:60000});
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
