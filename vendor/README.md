# Vendored libraries

- `pdf-lib.min.js` — [pdf-lib](https://pdflib.js.org/), MIT.
- `occt-glue.js` — [replicad](https://replicad.xyz) 1.2.2 (MIT) and the loader of
  replicad-opencascadejs 1.2.1 (LGPL-2.1), bundled into one plain script.
- `occt-wasm.js` — the unmodified `replicad_single.wasm` from
  replicad-opencascadejs 1.2.1, gzipped and base64-encoded so it also loads from
  `file://`. Licence text in `LICENSE-opencascade.txt`.

## Rebuilding the CAD files

Only needed to update the kernel; the site itself has no build step.

```bash
cd vendor/rebuild
npm install replicad@1.2.2 replicad-opencascadejs@1.2.1 esbuild
node build.mjs ..
```
