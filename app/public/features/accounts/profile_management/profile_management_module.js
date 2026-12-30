import {profileVideoMarkup} from './components/profile_video_markup.js';
import {pageHref} from '../../../utils/navigation/routes.mjs';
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
 const signOut='<section class="profile-sign-out" aria-label="Session">'+btn('out','Sign out')+'</section>';
 const account=state.registered?'<section class="panel account-actions"><h2>Account &amp; safety</h2>'+btn('deletePreview','Delete account')+btn('out','Sign out')+'</section>':signOut;
 // Keep the account deletion route accessible even before profile completion, without a
 // destructive button in the registration form or before the final sign-out section.
 const manageAccount=state.registered?'<p class="fine profile-account-link"><a href="'+E(pageHref('deleteConfirm'))+'">Account deletion</a></p>':'';
 if(!state.eligible)return '<h1>Profile</h1><div class="original-layout">'+manageAccount+age+signOut+'</div>';
 if(!editing)return '<h1>My Profile</h1><div class="original-layout profile-layout"><section class="panel profile-showcase"><div class="profile-media">'+profileGallery(saved.map((_,i)=>i),()=> 'data-own-photo','Profile',state.photoVerified)+
  (state.photoVerificationAvailable&&saved.some((_,i)=>!state.photoVerified?.[i])?'<button type="button" data-verify-photo>Verify a photo</button>':'')+
  profileVideoMarkup(E,{owner:true})+'</div><div class="profile-info"><h2 class="profile-name">'+E(p.displayName)+'</h2>'+profileBadge(state.profileVerified)+profileRows({...p,age:state.age},E)+'<div class="actions">'+btn('editProfileView','Edit Profile')+'</div></div></section>'+account+'</div>';
 const body='<div class="profile-edit-grid"><div class="profile-media">'+profileEditorPhotos(saved,state.photoVerified,state.photoVerificationAvailable)+profileVideoMarkup(E,{owner:true,editing:true})+'</div><div class="profile-info">'+(Number.isInteger(state.age)?'<p class="fine">Age this year: '+E(state.age)+'</p>':'')+'<div class="stack-fields">'+inpt('birthYear','Birth year (private)',state.birthYear??'','type="number" required min="1900"')+pick('gender','Gender')+
  inpt('height','Height (cm)',p.height??'','type="number"')+inpt('name','Name',p.displayName??'','required maxlength="120"')+
  pick('education','Education',true)+inpt('occupation','Occupation',p.occupation)+pick('religion','Religion',true)+pick('datingPreference','Dating preference',true)+
  '<label>About you<textarea name="aboutMe" rows="3" maxlength="1500">'+E(p.aboutMe)+'</textarea></label><hr><h2>Location</h2>'+
  pick('country','Country')+'</div>'+
  '<p class="fine">Your country determines which dates you see in Discovery. You can change it in Edit Profile.</p>'+
  '<p class="fine">Other eligible members can see the optional dating details you fill in. Your birth year is private; your age this calendar year and name are visible on your profile.</p></div></div>';
 return '<h1>'+(state.complete?'Edit Profile':'Complete your profile')+'</h1><div class="original-layout profile-layout">'+
  (state.complete?'':manageAccount)+form('profile',body,state.complete?'Save profile':'Save profile draft')+
  (state.complete?btn('viewProfile','Back to profile'):btn('complete','Complete profile','class="primary"'))+(state.complete?account:signOut)+'</div>';
}

export async function renderDeletion({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const p=await call('previewDeleteAccount');
   html='<h1>Delete account?</h1><p>'+p.dates.length+' confirmed date(s) will be cancelled and '+p.tokenBalance+' unused tokens will be lost. Your dating profile disappears.</p><p>Sign in again first if your session is more than five minutes old.</p>'+btn('confirmDelete','Permanently delete account');

 return html;
}
