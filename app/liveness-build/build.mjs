import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const path=s=>fileURLToPath(new URL(s,import.meta.url));
await build({
  entryPoints:[path('../public/utils/camera/liveness-camera.jsx')],
  outfile:path('../public/utils/camera/dist/liveness-camera.js'),
  bundle:true,format:'esm',platform:'browser',target:['chrome100','safari16'],
  minify:true,nodePaths:[path('./node_modules')],define:{'process.env.NODE_ENV':'"production"'},
  legalComments:'linked'
});
await build({
  entryPoints:[path('../public/utils/video/profile-video-editor.js')],
  outfile:path('../public/utils/video/dist/profile-video-editor.js'),
  bundle:true,format:'esm',platform:'browser',target:['chrome100','safari16'],
  minify:true,nodePaths:[path('./node_modules')],legalComments:'linked'
});
const {writeFile}=await import('node:fs/promises');
await writeFile(path('../public/utils/video/dist/NOTICE.txt'),
  'Dateline uses Mediabunny 1.66.7 under MPL-2.0. Package source: https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.7.tgz\nAAC encoder package and notices: https://registry.npmjs.org/@mediabunny/aac-encoder/-/aac-encoder-1.66.7.tgz\n');
