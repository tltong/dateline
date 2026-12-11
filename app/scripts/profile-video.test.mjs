import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {profileVideoMarkup} from '../public/features/accounts/profile_management/components/profile_video_markup.js';
test('profile video playback has no eager source or autoplay and editor is optional',()=>{
 const viewer=profileVideoMarkup(String,{uid:'member'});
 assert.match(viewer,/Play profile video/);
 assert.match(viewer,/preload="none"/);
 assert.doesNotMatch(viewer,/src=|autoplay|type="file"/);
 const editor=profileVideoMarkup(String,{owner:true,editing:true});
 assert.match(editor,/Profile video \(optional\)/);
 assert.match(editor,/type="button" data-video-save/);
 assert.doesNotMatch(editor,/required/);
});
test('the video library loads only for profile video widgets, not ordinary Discovery',async()=>{
 const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(app,/if\(video\)import\(/);
 assert.doesNotMatch(app,/^import.*profile_video_ui/m);
});
