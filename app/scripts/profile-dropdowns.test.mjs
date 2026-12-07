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
 for(const n of ['city','height','occupation','aboutMe'])assert.match(html,new RegExp('<input name="'+n+'"'));
});
test('editing keeps legacy selections but asks users to replace unsupported countries',()=>{
 const html=profile({gender:'Other',country:'TH',education:'Diploma'});
 assert.match(list(html,'gender'),/value="Other" selected>Other \(saved\)/);
 assert.match(list(html,'education'),/value="Diploma" selected>Diploma \(saved\)/);
 assert.doesNotMatch(list(html,'country'),/TH| selected/);
});
