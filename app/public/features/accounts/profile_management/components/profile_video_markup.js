export function profileVideoMarkup(E,{owner=false,editing=false,uid,dateId}={}){
 const source=uid?' data-video-uid="'+E(uid)+'"':dateId?' data-video-date="'+E(dateId)+'"':'';
 if(!owner&&!uid&&!dateId)return '';
 return '<section data-profile-video'+source+' aria-label="Profile video">'+
  '<div data-video-player hidden><h3>Profile video</h3><button type="button" class="video-thumbnail" data-video-play aria-label="Play profile video"><img data-video-poster alt="Still from the profile video"><span aria-hidden="true">▶</span></button><dialog class="video-fullscreen" aria-label="Profile video"><button type="button" data-video-close aria-label="Close video">×</button><video data-video-clip controls playsinline preload="none" hidden></video><div data-video-loading role="status" aria-live="polite" hidden></div></dialog></div>'+
  (editing?'<h3>Profile video (optional)</h3><p class="fine">Add a clip of yourself. Up to 15 seconds and 5 MB. It’s separate from saving the rest of your profile.</p>'+
   '<label class="profile-video-picker">Choose a video <input type="file" accept="video/*,.mov,.mp4" data-video-file></label>'+
   '<video data-video-preview muted playsinline preload="metadata" hidden style="max-width:100%;max-height:300px"></video>'+
   '<label data-video-trim hidden><span data-video-stamp></span><input type="range" min="0" step="0.1" data-video-start></label>'+
   '<div class="actions"><button type="button" data-video-save disabled>Save video</button>'+
   '<button type="button" data-video-remove hidden>Remove video</button></div>':'')+
  '<p class="fine" data-video-status role="status"></p></section>';
}
