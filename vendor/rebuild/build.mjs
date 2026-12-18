import { buildSync } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const r = buildSync({ entryPoints: ['entry.js'], bundle: true, minify: true, format: 'iife', globalName: 'BMCAD',
  target: 'es2022', write: false, external: ['node:*'], define: { 'import.meta.url': '"https://localhost/"' }, legalComments: 'none' });
const js = r.outputFiles[0].text;
writeFileSync(out + '/occt-glue.js',
`/* replicad 1.2.2 (MIT) + replicad-opencascadejs 1.2.1 (LGPL-2.1), bundled. See vendor/README.md */
window.BM_CAD_FACTORY = function () {
${js}
return BMCAD;
};
`);
const gz = gzipSync(readFileSync('node_modules/replicad-opencascadejs/dist/replicad_single.wasm'), { level: 9 });
writeFileSync(out + '/occt-wasm.js',
`/* OpenCascade (LGPL-2.1) as gzip + base64, so it loads from file:// too. See vendor/README.md */
window.BM_CAD_WASM_GZ = "${gz.toString('base64')}";
`);
