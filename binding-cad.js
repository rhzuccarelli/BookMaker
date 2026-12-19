/*
 * Binding tab — CAD worker bridge.
 *
 * OpenCascade is ~10 MB, so nothing loads until the user asks for the tools.
 * Both vendor files are plain <script>s and the worker is built from their
 * source, so it works from file:// exactly as it does on GitHub Pages.
 *
 * Exposes window.BM_CAD.call(type, payload) -> Promise.
 */
(function () {
  'use strict';

  /* Runs inside the worker. Receives its dependencies as factories. */
  function workerMain(cadFactory, coreFactory, partsFactory) {
    /*
     * The exporters return Blobs, which Safari cannot read here on a file:// page.
     * Inside this worker a Blob is therefore just its bytes.
     */
    self.Blob = function (chunks, options) {
      var list = (chunks || []).map(function (c) {
        if (typeof c === 'string') return new TextEncoder().encode(c);
        if (c instanceof ArrayBuffer) return new Uint8Array(c);
        return new Uint8Array(c.buffer, c.byteOffset, c.byteLength);
      });
      var out = new Uint8Array(list.reduce(function (n, c) { return n + c.length; }, 0));
      list.reduce(function (at, c) { out.set(c, at); return at + c.length; }, 0);
      this.size = out.length;
      this.type = (options && options.type) || '';
      this.arrayBuffer = function () { return Promise.resolve(out.buffer); };
    };

    var cad = cadFactory();
    var core = coreFactory();
    var parts = null;
    var cache = { key: null, solids: {} };

    function solids(p, tool) {
      var key = JSON.stringify(p);
      if (cache.key !== key) cache = { key: key, solids: {} };
      if (!cache.solids[tool]) cache.solids[tool] = parts.build(p, tool);
      return cache.solids[tool];
    }

    function tessellate(shape) {
      var m = shape.mesh({ tolerance: 0.05, angularTolerance: 0.3 });
      var e = shape.meshEdges({ tolerance: 0.05, angularTolerance: 0.3 });
      return { v: new Float32Array(m.vertices), n: new Float32Array(m.normals), t: new Uint32Array(m.triangles), e: new Float32Array(e.lines) };
    }

    var api = {
      init: async function (d) {
        var bin = atob(d.wasm);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        // Feed the bytes in directly: Safari cannot read a Blob in a worker on a file:// page.
        var gunzip = new DecompressionStream('gzip');
        var writer = gunzip.writable.getWriter();
        writer.write(bytes).catch(function () {}); // a failure also surfaces on the reading side
        writer.close().catch(function () {});
        var wasm = await new Response(gunzip.readable).arrayBuffer();
        var oc = await new Promise(function (resolve, reject) {
          cad.init({
            print: function () {}, // the STEP writer is chatty
            instantiateWasm: function (imports, done) {
              WebAssembly.instantiate(wasm, imports).then(function (r) { done(r.instance, r.module); }, reject);
              return {};
            },
          }).then(resolve, reject);
        });
        cad.setOC(oc);
        parts = partsFactory(cad, core);
      },

      scene: function (d) {
        var q = core.derive(d.p);
        if (q.errors.length) throw new Error(q.errors[0]);
        var out = [];
        var list = [];
        parts.scene(q, d.name, function (tool) { return solids(d.p, tool); }).forEach(function (g) {
          g.shapes.forEach(function (s, i) {
            out.push({ tool: g.tool, kind: g.kind, side: g.side || 0, index: i, count: g.shapes.length, mesh: tessellate(s) });
          });
        });
        (d.name === 'punch' ? ['cradle', 'rule', 'awl'] : ['jaw', 'spacer']).forEach(function (tool) {
          solids(d.p, tool).forEach(function (s, i, all) {
            var b = parts.toBed(tool, s, i, q).boundingBox;
            list.push({ tool: tool, index: i, count: all.length, size: [b.width, b.height, b.depth], volume: cad.measureVolume(s) });
          });
        });
        return { meshes: out, list: list };
      },

      // One module, lying on the bed the way it should be printed.
      file: async function (d) {
        var s = parts.toBed(d.tool, solids(d.p, d.tool)[d.index], d.index, core.derive(d.p));
        var blob = d.format === 'step'
          ? cad.exportSTEP([{ shape: s, name: d.name }])
          : s.blobSTL({ tolerance: 0.01, angularTolerance: 0.1, binary: true });
        return new Uint8Array(await blob.arrayBuffer());
      },

      // Every printed part of a scene in working position, as one STEP with named bodies.
      assembly: async function (d) {
        var q = core.derive(d.p);
        var shapes = [];
        parts.scene(q, d.name, function (tool) { return solids(d.p, tool); }).forEach(function (g) {
          if (g.kind !== 'part') return;
          g.shapes.forEach(function (s, i) {
            var side = g.side ? (g.side > 0 ? '-a' : '-b') : '';
            shapes.push({ shape: s, name: g.tool + side + (g.shapes.length > 1 ? '-' + (i + 1) : '') });
          });
        });
        return new Uint8Array(await cad.exportSTEP(shapes).arrayBuffer());
      },
    };

    self.onmessage = async function (ev) {
      var m = ev.data;
      try {
        self.postMessage({ id: m.id, ok: true, result: await api[m.type](m.data) });
      } catch (err) {
        self.postMessage({ id: m.id, ok: false, error: String((err && err.message) || err) });
      }
    };
  }

  function script(src) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement('script');
      el.src = src;
      el.onload = resolve;
      el.onerror = function () { reject(new Error('Could not load ' + src)); };
      document.head.appendChild(el);
    });
  }

  var worker = null;
  var ready = null;
  var pending = {};
  var next = 1;

  function post(type, data) {
    return new Promise(function (resolve, reject) {
      var id = next++;
      pending[id] = { resolve: resolve, reject: reject };
      worker.postMessage({ id: id, type: type, data: data });
    });
  }

  function start() {
    if (ready) return ready;
    ready = Promise.all([script('vendor/occt-glue.js'), script('vendor/occt-wasm.js')]).then(function () {
      var src = '(' + workerMain + ')(' + [window.BM_CAD_FACTORY, window.BM_CORE_FACTORY, window.BM_PARTS_FACTORY].join(',\n') + ');';
      worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      worker.onmessage = function (ev) {
        var p = pending[ev.data.id];
        delete pending[ev.data.id];
        if (ev.data.ok) p.resolve(ev.data.result);
        else p.reject(new Error(ev.data.error));
      };
      worker.onerror = function (ev) {
        Object.keys(pending).forEach(function (id) { pending[id].reject(new Error(ev.message || 'CAD worker failed')); });
        pending = {};
      };
      var wasm = window.BM_CAD_WASM_GZ;
      window.BM_CAD_WASM_GZ = null;
      return post('init', { wasm: wasm });
    });
    ready.catch(function () { ready = null; });
    return ready;
  }

  window.BM_CAD = {
    call: function (type, data) { return start().then(function () { return post(type, data); }); },
  };
})();
