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
