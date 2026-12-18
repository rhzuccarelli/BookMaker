/*
 * Binding tab — shared maths (plain script, no build step).
 *
 * Everything here is pure: sewing stations, tool dimensions, module splits.
 * The same function runs on the page (guide drawings, hardware list) and inside
 * the CAD worker (solids), so a drawing can never disagree with a printed part.
 *
 * Axes: x runs along the spine, x = 0 is the HEAD of the book. z is up.
 * All lengths in mm.
 */
window.BM_CORE_FACTORY = function () {
  'use strict';

  /* Fixed proportions of the tools. Change them here and every part follows. */
  var D = {
    cradle: { apex: 11, floor: 3, reach: 22, arm: 3.5, base: 20, stem: 6, fence: 4, neck: 14, head: 18 },
    rule: { height: 8, flat: 0.5, handle: 12, lead: 4, neck: 7, head: 10 },
    awl: { body: 16, nose: 7, length: 64, travel: 4 },
    jaw: { thick: 20, height: 28, chamfer: 4, end: 20, setback: 3, boltX: 10, boltZ: 19, wall: 5.5, arm: 14, seat: 3, squeeze: 1.5, rodY: 12, rodZ: 7.5, cbore: 6, neck: 8, head: 12 },
    // M4 × 16 DIN 965 (90° countersunk; length includes the head), DIN 934 nut. `bore` is the driver access.
    m4: { hole: 4.5, length: 16, head: 7.5, rim: 0.45, bore: 9, nut: 7, nutH: 3.2 },
    tab: 6, // length of the dovetail that joins two modules
    bedMargin: 6,
    paper: 1, // thickness allowed for a folded pliego at the spine
  };

  function round(v, d) {
    var k = Math.pow(10, d === undefined ? 1 : d);
    return Math.round(v * k) / k;
  }

  /*
   * Sewing stations for a spine of height h.
   *  pamphlet: one pliego, 3 or 5 holes, no kettles.
   *  link / tapes: two kettles plus `count` pairs, each pair `width` apart.
   *  custom: whatever the user typed.
   */
  function stations(p) {
    var h = p.spine;
    var k = p.kettle;
    var out = [];
    var i;
    if (p.stitch === 'custom') {
      return p.custom
        .slice()
        .sort(function (a, b) { return a - b; })
        .map(function (x) { return { x: round(x), kind: 'hole' }; });
    }
    if (p.stitch === 'pamphlet') {
      var n = p.count;
      for (i = 0; i < n; i++) out.push({ x: round(k + ((h - 2 * k) * i) / (n - 1)), kind: 'hole' });
      return out;
    }
    out.push({ x: round(k), kind: 'kettle' });
    for (i = 0; i < p.count; i++) {
      var c = k + ((h - 2 * k) * (i + 1)) / (p.count + 1);
      out.push({ x: round(c - p.width / 2), kind: 'pair' });
      out.push({ x: round(c + p.width / 2), kind: 'pair' });
    }
    out.push({ x: round(h - k), kind: 'kettle' });
    return out;
  }

  /*
   * Cut [a, b] into modules that fit the bed. Each joint carries a dovetail
   * that reaches D.tab into the next module, so no hole may sit near it.
   */
  function split(a, b, bed, keepOut) {
    var max = bed - D.bedMargin;
    var len = b - a;
    if (len <= max) return [a, b];
    for (var n = Math.ceil(len / (max - D.tab)); n < 40; n++) {
      var cuts = [a];
      var ok = true;
      for (var i = 1; i < n && ok; i++) {
        var ideal = a + (len * i) / n;
        var prev = cuts[i - 1];
        var best = null;
        for (var d = 0; d <= len / n / 2 && best === null; d += 0.5) {
          [ideal - d, ideal + d].forEach(function (x) {
            if (best !== null) return;
            var fits = x - prev >= 25 && x + D.tab - prev <= max && (i < n - 1 || (b - x <= max && b - x >= 25));
            var clear = keepOut.every(function (s) { return s < x - 4 || s > x + D.tab + 4; });
            if (fits && clear) best = x;
          });
        }
        if (best === null) ok = false;
        else cuts.push(best);
      }
      if (ok) return cuts.concat([b]);
    }
    return null;
  }

  /* Turn raw options into everything the parts and the page need. */
  function derive(p) {
    var st = stations(p);
    var xs = st.map(function (s) { return s.x; });
    var errors = [];
    var h = p.spine;

    if (!(h >= 60 && h <= 450)) errors.push('Spine height must be between 60 and 450 mm.');
    if (!xs.length) errors.push('Add at least one hole position.');
    if (xs.some(function (x) { return !(x >= 9 && x <= h - 9); }))
      errors.push('Every hole must sit at least 9 mm inside the head and the tail, so the awl clears the fence.');
    for (var i = 1; i < xs.length; i++) {
      if (xs[i] - xs[i - 1] < D.rule.lead + 0.5) {
        errors.push('Holes at ' + xs[i - 1] + ' and ' + xs[i] + ' mm are too close; leave at least ' + (D.rule.lead + 0.5) + ' mm.');
        break;
      }
    }
    if (!(p.needle >= 0.5 && p.needle <= 3)) errors.push('Needle diameter must be between 0.5 and 3 mm.');

    if (p.block && !(p.block >= 0.5 && p.block <= 120)) errors.push('Block thickness must be between 0.5 and 120 mm.');

    var exposed = round(D.rule.height + D.rule.flat + D.paper * Math.SQRT2 + D.awl.travel);
    var embed = round(p.needleLength - exposed);
    if (!(embed >= 12 && embed <= D.awl.length - 6))
      errors.push('Needle length must be between ' + (Math.ceil(exposed) + 12) + ' and ' + Math.floor(exposed + D.awl.length - 6) + ' mm.');

    var E = D.jaw.end;
    var out = {
      p: p, stations: st, errors: errors, exposed: exposed, embed: embed,
      cradleCuts: null, ruleCuts: null, jawCuts: null,
    };
    if (errors.length) return out;

    out.cradleCuts = split(-D.cradle.fence, h, p.bed, []);
    out.ruleCuts = split(0, h + D.rule.handle, p.bed, xs);
    out.jawCuts = split(-E, h + E, p.bed, []);
    if (!out.ruleCuts) {
      errors.push('No room for a joint in the rule between these holes. Use fewer holes or a larger bed.');
      return out;
    }

    var est = p.pliegos * p.sheets * 2 * 0.1 + p.pliegos * 0.25; // 80–90 g paper + thread swell
    var block = p.block || est;
    out.estimate = round(est);
    out.block = round(block);
    /*
     * The clamp screw is short, so it never spans the book. Beside the paper, an
     * arm on the nut end of each jaw reaches across and brings the nut to it.
     * `arm` stops `squeeze` short of the other jaw, so the book always closes first.
     */
    var m4 = D.m4;
    out.headTop = D.jaw.wall - (m4.bore - m4.head) / 2 + m4.rim; // screw head, above the inner face
    out.arm = round(Math.max(0, block - D.jaw.squeeze));
    var travel = m4.length - out.headTop - D.jaw.seat - m4.nutH; // widest arm-to-jaw gap with the nut fully on
    out.range = [round(Math.max(0.5, out.arm + 0.3)), Math.floor((out.arm + travel - 1) * 10) / 10]; // 1 mm to slip the book in
    out.rod = out.jawCuts.length > 2 ? Math.round(h + 2 * E - 3) : 0;
    var m = p.stitch === 'pamphlet' ? (2 * (h - 2 * p.kettle) + 150) / 1000 : (p.pliegos * h * 1.1 + 300) / 1000;
    out.thread = Math.ceil(m * 10) / 10;
    return out;
  }

  return { D: D, stations: stations, split: split, derive: derive, round: round };
};
window.BM_CORE = window.BM_CORE_FACTORY();
