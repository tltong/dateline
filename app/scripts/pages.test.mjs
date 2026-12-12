import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pages,pageHref,readRoute,safeReturnPath} from '../public/utils/navigation/routes.mjs';
const origin='https://instadate.example';
test('each route has one distinct physical feature HTML document',async()=>{
 assert.equal(Object.keys(pages).length,22);
 assert.equal(new Set(Object.values(pages)).size,22);
 for(const [name,path] of Object.entries(pages)){
   assert.equal(readRoute(path).view,name);
   const html=await readFile(new URL('../public'+path,import.meta.url),'utf8');
   assert.match(html,/<!doctype html>/);
   assert.ok(html.includes('data-screen="'+name+'"'),path);
   assert.ok(html.includes('id="page-title"')&&/src="\/app\.js(?:\?[^"]+)?"/.test(html),path);
 }
});
test('a direct date, guest, and chat page can reconstruct the context',()=>{
 assert.deepEqual(readRoute(pageHref('datePreview',{dateId:'d-1'})),{view:'datePreview',ctx:{dateId:'d-1'}});
 assert.deepEqual(readRoute(pageHref('guestProfile',{date:{dateId:'d_1'},guestId:'u_1'})).ctx,{dateId:'d_1',guestId:'u_1'});
 assert.deepEqual(readRoute(pageHref('chat',{dateId:'d_1',guestId:'u_1',before:{id:'msg-2',at:100}})).ctx,
   {dateId:'d_1',guestId:'u_1',before:{id:'msg-2',at:100}});
});
test('city and optional filters are encoded and restored on page reload',()=>{
 const u=pageHref('discover',{filters:{country:'MY',city:'Kuala Lumpur',dateType:'Meal',fromDisplay:'2026-12-08',toDisplay:'2026-12-10'}});
 assert.equal(readRoute(u).ctx.filters.city,'Kuala Lumpur');
 assert.equal(readRoute(u).ctx.filters.from,Date.parse('2026-12-07T15:59:59.999Z'));
 assert.equal(readRoute(u).ctx.filters.to,Date.parse('2026-12-10T15:59:59Z'));
});
test('auth return cannot redirect to an external or arbitrary location',()=>{
 assert.equal(safeReturnPath('https://example.org'+pages.mine,origin),null);
 assert.equal(safeReturnPath('/unknown',origin),null);
 assert.equal(safeReturnPath(pages.login,origin),null);
 assert.equal(safeReturnPath(pages.chat+'?guestId=user&dateId=date&next=https://example.org',origin),pages.chat+'?dateId=date&guestId=user');
});

test('Wallet loads a fresh app entry and checkout module',async()=>{
 const html=await readFile(new URL('../public'+pages.wallet,import.meta.url),'utf8');
 const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
 const version=html.match(/src="\/app\.js\?v=([a-z0-9-]+)"/)?.[1];
 assert.ok(version);
 assert.ok(app.includes('token_wallet_module.js?v='+version+"'"));
});

test('connection pages reconstruct safe, separate profile and date routes',()=>{
 assert.deepEqual(readRoute(pageHref('hostProfile',{dateId:'d-1'})),{view:'hostProfile',ctx:{dateId:'d-1'}});
 assert.deepEqual(readRoute(pageHref('favoriteProfile',{targetUid:'abc'})),{view:'favoriteProfile',ctx:{targetUid:'abc'}});
 assert.deepEqual(readRoute(pageHref('blockedContacts',{before:'abc'})),{view:'blockedContacts',ctx:{before:'abc'}});
});
