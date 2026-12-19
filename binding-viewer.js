/*
 * Binding tab — small WebGL viewer (orthographic, flat-shaded, with CAD edges).
 * viewer.load(items)  items: [{ mesh, kind, offset: fn(explode) -> [x, y, z], id }]
 */
window.BM_VIEWER = function (canvas) {
  'use strict';
  var gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) return null;
  gl.getExtension('OES_element_index_uint');

  function program(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
      var sh = gl.createShader(s[0]);
      gl.shaderSource(sh, s[1]);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    });
    gl.linkProgram(p);
    return p;
  }
  var VS = 'attribute vec3 p;attribute vec3 n;uniform mat3 r;uniform vec3 o,c;uniform vec3 s;uniform float bias;varying vec3 vn;' +
    'void main(){vec3 q=r*(p+o-c);vn=r*n;gl_Position=vec4(q.x*s.x,q.y*s.y,-q.z*s.z-bias,1.);}';
  var FS = 'precision mediump float;uniform vec4 col;uniform float lit;varying vec3 vn;' +
    'void main(){vec3 n=normalize(vn);float d=.62+.30*max(dot(n,normalize(vec3(-.35,.75,.55))),0.)+.10*max(n.z,0.);gl_FragColor=vec4(col.rgb*mix(1.,d,lit)*col.a,col.a);}';
  var prog = program(VS, FS);
  var U = {};
  ['r', 'o', 'c', 's', 'bias', 'col', 'lit'].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
  var aP = gl.getAttribLocation(prog, 'p');
  var aN = gl.getAttribLocation(prog, 'n');

  var COLORS = {
    part: [0.93, 0.92, 0.89, 1], hot: [0.58, 0.69, 0.96, 1], buy: [0.42, 0.42, 0.42, 1], book: [0.13, 0.34, 0.82, 0.1],
  };
  var items = [];
  var view = { yaw: -0.6, pitch: 0.5, zoom: 1, explode: 0, hot: null };
  var fit = { c: [0, 0, 0], r: 100 };
  var queued = false;

  function buf(target, data) {
    var b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }

  function load(list) {
    items.forEach(function (it) { [it.bv, it.bn, it.bt, it.be].forEach(function (b) { gl.deleteBuffer(b); }); });
    items = list.map(function (it) {
      return {
        kind: it.kind, id: it.id, offset: it.offset, v: it.mesh.v, nt: it.mesh.t.length, ne: it.mesh.e.length / 3,
        bv: buf(gl.ARRAY_BUFFER, it.mesh.v), bn: buf(gl.ARRAY_BUFFER, it.mesh.n),
        bt: buf(gl.ELEMENT_ARRAY_BUFFER, it.mesh.t), be: buf(gl.ARRAY_BUFFER, it.mesh.e),
      };
    });
    refit();
  }

  function basis() {
    var cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    // Rows: screen right, screen up, towards the viewer (z-up world).
    return [[cy, sy, 0], [-sy * sp, cy * sp, cp], [sy * cp, -cy * cp, sp]];
  }

  // Fit the parts on screen at the current angle and explosion.
  function refit() {
    var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    items.forEach(function (it) {
      var o = it.offset(view.explode);
      for (var i = 0; i < it.v.length; i++) {
        var x = it.v[i] + o[i % 3];
        if (x < lo[i % 3]) lo[i % 3] = x;
        if (x > hi[i % 3]) hi[i % 3] = x;
      }
    });
    if (!items.length) return;
    fit.lo = lo;
    fit.hi = hi;
    fit.c = [0, 1, 2].map(function (k) { return (lo[k] + hi[k]) / 2; });
    fit.r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    draw();
  }

  function render() {
    queued = false;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!items.length) return;
    var B = basis();
    // Half-extents of the bounding box as seen from here.
    var ext = [0, 1].map(function (row) {
      return [0, 1, 2].reduce(function (s, k) { return s + Math.abs(B[row][k]) * (fit.hi[k] - fit.lo[k]) / 2; }, 0);
    });
    var scale = Math.min(0.9 / ext[0], (0.9 * h) / w / ext[1]) * view.zoom;
    gl.useProgram(prog);
    gl.uniformMatrix3fv(U.r, false, [B[0][0], B[1][0], B[2][0], B[0][1], B[1][1], B[2][1], B[0][2], B[1][2], B[2][2]]);
    gl.uniform3fv(U.c, fit.c);
    gl.uniform3f(U.s, scale, (scale * w) / h, 0.9 / fit.r);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enableVertexAttribArray(aP);

    [false, true].forEach(function (ghost) {
      items.forEach(function (it) {
        if ((it.kind === 'book') !== ghost) return;
        gl.uniform3fv(U.o, it.offset(view.explode));
        var hot = view.hot !== null && it.id === view.hot;
        gl.depthMask(!ghost);
        gl.uniform4fv(U.col, hot ? COLORS.hot : COLORS[it.kind]);
        gl.uniform1f(U.lit, ghost ? 0 : 1);
        gl.uniform1f(U.bias, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, it.bv);
        gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(aN);
        gl.bindBuffer(gl.ARRAY_BUFFER, it.bn);
        gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, it.bt);
        gl.drawElements(gl.TRIANGLES, it.nt, gl.UNSIGNED_INT, 0);
        gl.disableVertexAttribArray(aN);
        gl.vertexAttrib3f(aN, 0, 0, 1);
        gl.uniform1f(U.lit, 0);
        gl.uniform1f(U.bias, 0.002);
        gl.uniform4fv(U.col, ghost ? [0.13, 0.34, 0.82, 0.8] : [0.1, 0.1, 0.1, 1]);
        gl.bindBuffer(gl.ARRAY_BUFFER, it.be);
        gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.LINES, 0, it.ne);
      });
    });
    gl.depthMask(true);
  }
  function draw() {
    if (!queued) { queued = true; requestAnimationFrame(render); }
  }

  function turn(dx, dy) {
    view.yaw -= dx;
    view.pitch = Math.max(-1.5, Math.min(1.5, view.pitch + dy));
    draw();
  }
  var drag = null;
  canvas.addEventListener('pointerdown', function (e) { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', function (e) {
    if (!drag) return;
    turn((e.clientX - drag[0]) * 0.008, (e.clientY - drag[1]) * 0.008);
    drag = [e.clientX, e.clientY];
  });
  ['pointerup', 'pointercancel'].forEach(function (t) { canvas.addEventListener(t, function () { drag = null; }); });
  canvas.addEventListener('keydown', function (e) {
    var k = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key];
    if (k) { e.preventDefault(); turn(k[0], k[1]); }
  });
  window.addEventListener('resize', draw);

  return {
    load: load,
    draw: draw,
    explode: function (v) { view.explode = v; refit(); },
    zoom: function (f) { view.zoom = Math.max(0.6, Math.min(8, view.zoom * f)); draw(); },
    highlight: function (id) { view.hot = id; draw(); },
  };
};
