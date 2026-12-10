import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderProfile} from '../public/features/accounts/profile_management/profile_management_module.js';
const escape=v=>String(v??'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const ui={E:escape,form:(id,html)=>html,fields:x=>x,inpt:n=>'<input name="'+n+'">',btn:()=>''};
const profile=draft=>renderProfile({state:{eligible:true,draft},user:{uid:'tester'},ui});
const list=(html,field)=>html.match(new RegExp('<select name="'+field+'">([^]*?)</select>'))[1];
test('profile dropdowns match the original signup and latest country scope',()=>{
 const html=profile({gender:'Man',country:'SG'});
 assert.equal(list(html,'country'),'<option value="">Select country</option><option value="MY">Malaysia</option><option value="SG" selected>Singapore</option>');
 assert.match(list(html,'gender'),/value="Man" selected>Male<.*value="Woman">Female</);
 for(const [field,choices] of Object.entries({education:['PhD','Masters','Bachelors','Others'],religion:['Buddhist','Christian','Muslim','Hindu','Jewish','Non-religious','Others'],datingPreference:['Men','Women','Both']})){
  assert.deepEqual([...list(html,field).matchAll(/<option value="([^"]*)">/g)].map(m=>m[1]),['',...choices]);
 }
 for(const n of ['city','height','occupation'])assert.match(html,new RegExp('<input name="'+n+'"'));
 assert.match(html,/<textarea name="aboutMe"/);
});
test('editing keeps legacy selections but asks users to replace unsupported countries',()=>{
 const html=profile({gender:'Other',country:'TH',education:'Diploma'});
 assert.match(list(html,'gender'),/value="Other" selected>Other \(saved\)/);
 assert.match(list(html,'education'),/value="Diploma" selected>Diploma \(saved\)/);
 assert.doesNotMatch(list(html,'country'),/TH| selected/);
});
test('location suggestion needs an explicit choice and does not save the form',async()=>{
 const {handleProfileLocation}=await import('../public/features/accounts/profile_management/profile_management_module.js');
 const status={},apply={},button={},f={id:'profile',isConnected:true,elements:{country:{value:'SG'},city:{value:'Singapore'}},querySelector:s=>s.startsWith('#')?status:apply};
 button.closest=apply.closest=()=>f;
 const geolocation={getCurrentPosition:ok=>ok({coords:{latitude:3.139045,longitude:101.686854,accuracy:10}})};
 await handleProfileLocation(button,async(n,d)=>{
  assert.equal(n,'suggestProfileLocation');
  assert.deepEqual(d,{latitude:3.139,longitude:101.687});
  return {status:'found',city:'Kuala Lumpur',country:'MY'};
 },geolocation);
 assert.equal(f.elements.country.value,'SG');
 assert.equal(apply.hidden,false);
 await handleProfileLocation(apply,()=>assert.fail('Apply must not make a network request'),geolocation);
 assert.equal(f.elements.country.value,'MY');
 assert.equal(f.elements.city.value,'Kuala Lumpur');
 assert.equal(apply.hidden,true);
 await handleProfileLocation(button,()=>assert.fail('Denied permission must not call the backend'),{getCurrentPosition:(_ok,fail)=>fail({code:1})});
 assert.match(status.textContent,/denied/);
});
