/* Binding tab — UI (plain browser script, no build step). */
(function () {
  'use strict';

  var core = window.BM_CORE;
  var fig = window.BM_FIG;
  function $(sel) {
    var el = document.querySelector(sel);
    if (!el) throw new Error('Missing element: ' + sel);
    return el;
  }

  // --- Tabs (kept in the address, so #bind can be linked) --------------------
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tabs button'));
  function showTab(name) {
    tabs.forEach(function (t) {
      var on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $('#panel-' + t.dataset.tab).hidden = !on;
    });
    document.querySelectorAll('[data-tab-only]').forEach(function (el) { el.hidden = el.dataset.tabOnly !== name; });
    if (viewer) viewer.draw();
  }
  function fromHash() { showTab(location.hash === '#bind' ? 'bind' : 'impose'); }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { location.hash = t.dataset.tab; });
    t.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var other = tabs[(i + 1) % tabs.length];
      other.focus();
      other.click();
    });
  });
  window.addEventListener('hashchange', fromHash);

  // --- Controls -------------------------------------------------------------
  var opt = { stitch: 'link', holes: 3, bed: 180, scene: 'punch' };
  var viewer = null;

  function select(id, value) {
    document.querySelectorAll(id + ' button').forEach(function (b) {
      var on = b.dataset.value === String(value);
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
    });
  }
  function segmented(id, onChange) {
    document.querySelectorAll(id + ' button').forEach(function (b) {
      b.addEventListener('click', function () {
        select(id, b.dataset.value);
        onChange(b.dataset.value);
      });
    });
  }
  function num(id) { return parseFloat(String($(id).value).replace(',', '.')); }
  function whole(id, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(num(id)) || lo)); }

  function params() {
    return {
      spine: num('#bSpine'),
      stitch: opt.stitch,
      count: opt.stitch === 'pamphlet' ? opt.holes : whole('#bCount', 1, 8),
      width: num('#bWidth'),
      kettle: num('#bKettle'),
      custom: opt.stitch === 'custom' ? $('#bCustom').value.split(/[,;\s]+/).filter(Boolean).map(Number) : [],
      needle: num('#bNeedle'),
      needleLength: num('#bNeedleLen'),
      pliegos: opt.stitch === 'pamphlet' ? 1 : whole('#bPliegos', 1, 60),
      sheets: whole('#bSheets', 1, 8),
      block: num('#bBlock') || 0, // 0 = estimate from the paper
      bed: opt.bed,
      clearance: Math.max(0, Math.min(0.6, num('#bClear') || 0)),
    };
  }

  var NOTES = {
    pamphlet: 'For a single pliego: a zine, a notebook. No glue and no press needed.',
    link: 'The two end holes are for kettle stitches, which chain the pliegos together. Between them, holes go in pairs: each pair is one outside stitch that hooks the pliego below.',
    tapes: 'The two end holes are for kettle stitches. Each pair straddles a cotton tape. Set the width to your tape plus 1 mm. The tape ends are glued to the boards later, which makes the strongest joint.',
    custom: 'Type any positions, measured from the head. To sew several pliegos, use an even number, so the thread always ends outside the last hole.',
  };

  // --- Guide ----------------------------------------------------------------
  var sewStep = 0;
  var sewSteps = null;
  var q = null;

  function drawSew() {
    var has = !!sewSteps;
    $('#figSew').innerHTML = has ? sewSteps[sewStep].svg : '';
    $('#sewCount').textContent = has ? sewStep + 1 + '/' + sewSteps.length : '';
    $('#sewTitle').textContent = has ? sewSteps[sewStep].title : '';
    $('#sewText').textContent = has ? sewSteps[sewStep].text : 'No sewing diagram for this pattern. Use an even number of holes, four or more, to sew several pliegos together.';
    $('#sewPrev').disabled = !has || sewStep === 0;
    $('#sewNext').disabled = !has || sewStep === sewSteps.length - 1;
  }
  $('#sewPrev').addEventListener('click', function () { sewStep--; drawSew(); });
  $('#sewNext').addEventListener('click', function () { sewStep++; drawSew(); });

  function update() {
    var p = params();
    var pam = p.stitch === 'pamphlet';
    var own = p.stitch === 'custom';
    $('#bStitchFields').hidden = own;
    $('#bCount').closest('label').hidden = pam;
    $('#bWidth').closest('label').hidden = pam;
    $('#bHolesWrap').hidden = !pam;
    $('#bCustomWrap').hidden = !own;
    $('#bCount').previousElementSibling.textContent = p.stitch === 'tapes' ? 'tapes' : 'links';
    $('#bStitchNote').textContent = NOTES[p.stitch];
    select('#bSize', p.spine);

    q = core.derive(p);
    var bad = q.errors.length > 0;
    $('#bBuild').disabled = bad || busy;
    setStatus('#bStatus', bad ? q.errors[0] : '', 'error');
    $('#figFold').innerHTML = fig.fold(p.sheets);
    $('#needleNote').textContent = 'the awl leaves ' + q.exposed + ' mm of needle showing; the other ' + q.embed + ' mm is glued into the handle';
    if (bad) {
      // Keep the last good drawings, but say what is wrong right under them.
      $('#bStitchNote').textContent = q.errors[0];
      stale();
      return;
    }
    $('#figRuler').innerHTML = fig.ruler(q);
    $('#figPunch').innerHTML = fig.punch(q);
    $('#figPress').innerHTML = fig.press();
    $('#bBlock').placeholder = '≈ ' + q.estimate;
    $('#blockNote').textContent = 'press jaws sized for ' + q.block + ' mm: they clamp blocks from ' + q.range[0] + ' to ' + q.range[1] + ' mm. Measure your sewn block, pressed flat, before printing them';
    sewSteps = fig.sew(q);
    if (sewSteps) sewStep = Math.min(sewStep, sewSteps.length - 1);
    drawSew();
    $('#sewThread').textContent = 'about ' + q.thread + ' m of thread';
    var n = (q.cradleCuts.length - 1) + (q.ruleCuts.length - 1) + 1 + 2 * (q.jawCuts.length - 1);
    $('#bedNote').textContent = n + ' prints in all; parts longer than the bed are split and slide together with dovetails';
    stale();
  }

  function setStatus(id, msg, kind) {
    $(id).textContent = msg;
    $(id).className = 'status' + (msg ? ' ' + (kind || 'info') : '');
  }

  // --- Build ----------------------------------------------------------------
  var busy = false;
  var built = null; // { key, p, q, scenes: { punch, press } }
  var LABEL = { cradle: 'punching cradle', rule: 'hole rule', awl: 'awl handle', jaw: 'press jaw' };
  var ORIENT = { cradle: 'base down', rule: 'numbers down', awl: 'nose up', jaw: 'outer face down' };

  // The 3D view belongs to the settings it was built from; say so when they move on.
  function stale() {
    if (busy || !built) return;
    var same = built.key === JSON.stringify(params());
    $('#bResult').hidden = !same;
    $('#bBuild').textContent = same ? 'built ✓' : 'rebuild the tools ↓';
    if (same && viewer) viewer.draw();
  }

  async function build() {
    var p = params();
    busy = true;
    $('#bBuild').disabled = true;
    setStatus('#bStatus', window.BM_CAD.loaded ? 'modelling…' : 'loading the CAD kernel (about 7 MB, first time only)…', 'busy');
    try {
      var punch = await window.BM_CAD.call('scene', { p: p, name: 'punch' });
      window.BM_CAD.loaded = true;
      setStatus('#bStatus', 'modelling…', 'busy');
      var press = await window.BM_CAD.call('scene', { p: p, name: 'press' });
      built = { key: JSON.stringify(p), p: p, q: core.derive(p), scenes: { punch: punch, press: press } };
      setStatus('#bStatus', '');
      $('#bResult').hidden = false;
      if (!viewer) viewer = window.BM_VIEWER($('#bCanvas'));
      showScene();
      showBuy();
      $('#bResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      console.error(err);
      setStatus('#bStatus', 'Could not build the tools: ' + err.message, 'error');
    } finally {
      busy = false;
      $('#bBuild').disabled = false;
      stale();
    }
  }
  $('#bBuild').addEventListener('click', build);

  function offset(m) {
    var h = built.p.spine;
    return function (e) {
      if (m.kind === 'book') return [0, 0, 0];
      var dx = e * 30 * (m.index - (m.count - 1) / 2);
      if (m.kind === 'buy' && m.tool === 'jaw') return [0, 0, 0];
      if (m.side < 0) dx = -dx; // the second jaw is turned around
      var y = m.side ? m.side * e * 45 : 0;
      var z = m.tool === 'rule' ? e * 45 : m.tool === 'awl' ? e * 80 : m.tool === 'cradle' ? -e * 15 : 0;
      return [h ? dx : 0, y, z];
    };
  }

  function fileName(tool, i, n) {
    return 'bookmaker-' + core.round(built.p.spine) + '-' + tool + (tool === 'jaw' ? '-block' + built.q.block : '') + (n > 1 ? '-' + (i + 1) + 'of' + n : '');
  }

  function showScene() {
    var s = built.scenes[opt.scene];
    if (viewer) viewer.load(s.meshes.map(function (m) {
      return { mesh: m.mesh, kind: m.kind, id: m.kind === 'part' ? m.tool + m.index : null, offset: offset(m) };
    }));
    var box = $('#bParts');
    box.innerHTML = '';
    s.list.forEach(function (it) {
      var el = document.createElement('div');
      el.className = 'part';
      var name = LABEL[it.tool] + (it.count > 1 ? ' ' + (it.index + 1) + '/' + it.count : '') + (it.tool === 'jaw' ? ' · print 2' : '');
      el.innerHTML = '<span>' + name + '</span><span class="part-dim">' + it.size.map(function (v) { return Math.round(v); }).join(' × ') + ' mm</span>' +
        '<span class="part-btns"><button type="button" class="btn">step</button><button type="button" class="btn">stl</button></span>';
      el.addEventListener('pointerenter', function () { if (viewer) viewer.highlight(it.tool + it.index); });
      el.addEventListener('pointerleave', function () { if (viewer) viewer.highlight(null); });
      var btns = el.querySelectorAll('button');
      ['step', 'stl'].forEach(function (ext, k) {
        btns[k].setAttribute('aria-label', 'Download ' + name + ' as ' + ext.toUpperCase());
        btns[k].addEventListener('click', async function () {
          btns[k].disabled = true;
          try {
            var fn = fileName(it.tool, it.index, it.count);
            save(await window.BM_CAD.call('file', { p: built.p, tool: it.tool, index: it.index, format: ext, name: fn }), fn + '.' + ext);
          } catch (err) {
            setStatus('#bZipStatus', 'Export failed: ' + err.message, 'error');
          }
          btns[k].disabled = false;
        });
      });
      box.appendChild(el);
    });
  }

  function shopping(b) {
    var rows = [['sewing needle', 'Ø ' + b.p.needle + ' × ' + b.p.needleLength + ' mm, and a drop of superglue']];
    rows.push(['clamp screws', '2 × M4 × ' + core.D.m4.length + ' DIN 965'], ['clamp nuts', '2 × M4']);
    if (b.q.rod) rows.push(['tie rods', '2 × M4 threaded rod, ' + b.q.rod + ' mm'], ['rod ends', '4 × M4 nut, 2 × M4 washer']);
    rows.push(['to tighten', 'cross-head driver, size 2' + (b.q.rod ? ', 7 mm socket' : '')]);
    return rows;
  }
  function showBuy() {
    $('#bBuy').innerHTML = '<p class="out-id">TO BUY</p>' + shopping(built).map(function (r) {
      return '<div class="m-row"><span>' + r[0] + '</span><span>' + r[1] + '</span></div>';
    }).join('') + '<p class="row-note">' + (built.q.rod
      ? 'One tie rod runs the length of each jaw and squeezes its modules together. Tighten it before clamping a book; the joints open under load without it.'
      : 'Each jaw prints in one piece on this bed, so it needs no tie rod.') + ' The nut pockets are closed by one thin printed layer: push the nut to the bottom, then drive the screw through it.</p>';
  }

  segmented('#bScene', function (v) { opt.scene = v; showScene(); });
  $('#bExplode').addEventListener('input', function () { if (viewer) viewer.explode(Number(this.value)); });
  $('#bZoomIn').addEventListener('click', function () { if (viewer) viewer.zoom(1.3); });
  $('#bZoomOut').addEventListener('click', function () { if (viewer) viewer.zoom(1 / 1.3); });

  // --- Files ----------------------------------------------------------------
  function save(bytes, name) {
    var url = URL.createObjectURL(new Blob([bytes]));
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  // Minimal .zip writer (stored, no compression).
  var CRC = [];
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var b = 0; b < 8; b++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC[n] = c >>> 0;
  }
  function zip(files) {
    var chunks = [], dir = [], at = 0, dirSize = 0;
    files.forEach(function (f) {
      var name = new TextEncoder().encode(f.name);
      var crc = 0xffffffff;
      for (var i = 0; i < f.data.length; i++) crc = CRC[(crc ^ f.data[i]) & 255] ^ (crc >>> 8);
      crc = (crc ^ 0xffffffff) >>> 0;
      function head(central) {
        var v = new DataView(new ArrayBuffer(central ? 46 : 30));
        var o = central ? 2 : 0;
        v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
        if (central) v.setUint16(4, 20, true);
        v.setUint16(4 + o, 20, true);
        v.setUint16(12 + o, 33, true); // 1980-01-01
        v.setUint32(14 + o, crc, true);
        v.setUint32(18 + o, f.data.length, true);
        v.setUint32(22 + o, f.data.length, true);
        v.setUint16(26 + o, name.length, true);
        if (central) v.setUint32(42, at, true);
        return new Uint8Array(v.buffer);
      }
      dir.push(head(true), name);
      dirSize += 46 + name.length;
      chunks.push(head(false), name, f.data);
      at += 30 + name.length + f.data.length;
    });
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, files.length, true);
    e.setUint16(10, files.length, true);
    e.setUint32(12, dirSize, true);
    e.setUint32(16, at, true);
    return new Blob(chunks.concat(dir, [new Uint8Array(e.buffer)]));
  }

  $('#bZip').addEventListener('click', async function () {
    var btn = this;
    var b = built;
    btn.disabled = true;
    try {
      var files = [];
      var list = b.scenes.punch.list.concat(b.scenes.press.list);
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        var fn = fileName(it.tool, it.index, it.count);
        setStatus('#bZipStatus', 'exporting ' + (i + 1) + ' of ' + list.length + '…', 'busy');
        files.push({ name: 'stl/' + fn + (it.tool === 'jaw' ? '-x2' : '') + '.stl', data: await window.BM_CAD.call('file', { p: b.p, tool: it.tool, index: it.index, format: 'stl', name: fn }) });
        files.push({ name: 'step/' + fn + '.step', data: await window.BM_CAD.call('file', { p: b.p, tool: it.tool, index: it.index, format: 'step', name: fn }) });
      }
      files.push({ name: 'step/assembly-punching-set.step', data: await window.BM_CAD.call('assembly', { p: b.p, name: 'punch' }) });
      files.push({ name: 'step/assembly-gluing-press.step', data: await window.BM_CAD.call('assembly', { p: b.p, name: 'press' }) });
      var notes = ['BookMaker binding tools', '', 'Spine: ' + b.p.spine + ' mm', 'Holes, mm from head: ' + b.q.stations.map(function (s) { return s.x; }).join(', '), '', 'PRINT (already turned the right way, no supports)']
        .concat(list.map(function (it) { return '- ' + fileName(it.tool, it.index, it.count) + ': ' + ORIENT[it.tool] + (it.tool === 'jaw' ? ', print 2, 4 walls, 30 % infill' : ', 3 walls, 15 % infill'); }),
          ['Press jaws fit blocks from ' + b.q.range[0] + ' to ' + b.q.range[1] + ' mm thick.', 'The nut pockets end in one thin layer. Push the nut down to it and drive the screw through.', '', 'BUY'], shopping(b).map(function (r) { return '- ' + r[0] + ': ' + r[1]; }));
      files.push({ name: 'print-notes.txt', data: new TextEncoder().encode(notes.join('\n') + '\n') });
      save(zip(files), 'bookmaker-binding-tools-' + core.round(b.p.spine) + 'mm.zip');
      setStatus('#bZipStatus', '');
    } catch (err) {
      console.error(err);
      setStatus('#bZipStatus', 'Export failed: ' + err.message, 'error');
    }
    btn.disabled = false;
  });

  // --- Wiring ---------------------------------------------------------------
  segmented('#bSize', function (v) { $('#bSpine').value = v; update(); });
  segmented('#bStitch', function (v) { opt.stitch = v; sewStep = 0; update(); });
  segmented('#bHoles', function (v) { opt.holes = Number(v); update(); });
  segmented('#bBed', function (v) { opt.bed = Number(v); update(); });
  ['#bPliegos', '#bSheets', '#bBlock', '#bSpine', '#bCount', '#bWidth', '#bKettle', '#bCustom', '#bNeedle', '#bNeedleLen', '#bClear'].forEach(function (id) {
    $(id).addEventListener('input', update);
  });

  window.BM_BINDING = {
    // Called from the imposition tab with the book that was just made.
    useBook: function (book) {
      $('#bSpine').value = core.round(book.spine);
      $('#bPliegos').value = book.pliegos;
      $('#bSheets').value = book.sheets;
      $('#bBlock').value = '';
      opt.stitch = book.pliegos === 1 ? 'pamphlet' : opt.stitch === 'pamphlet' ? 'link' : opt.stitch;
      select('#bStitch', opt.stitch);
      sewStep = 0;
      update();
      location.hash = 'bind';
      window.scrollTo(0, 0);
    },
  };

  update();
  fromHash();
})();
