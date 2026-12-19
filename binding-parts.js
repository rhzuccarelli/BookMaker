/*
 * Binding tab — solids (runs in the CAD worker; OpenCascade through replicad).
 *
 * Each tool is modelled once at full length in its working position, then cut
 * into modules by intersecting it with a plan outline that already contains the
 * dovetail. One boolean per module, and the joint always matches its neighbour.
 */
window.BM_PARTS_FACTORY = function (cad, core) {
  'use strict';
  var D = core.D;

  function poly(points, plane, origin) {
    var pen = cad.draw(points[0]);
    for (var i = 1; i < points.length; i++) pen = pen.lineTo(points[i]);
    return pen.close().sketchOnPlane(plane, origin);
  }
  // Section drawn in (y, z), swept along +x from x0.
  function alongX(points, x0, len) {
    return poly(points, 'YZ', [x0, 0, 0]).extrude(len);
  }
  function box(x0, x1, y0, y1, z0, z1) {
    return cad.makeBaseBox(x1 - x0, y1 - y0, z1 - z0).translate([(x0 + x1) / 2, (y0 + y1) / 2, z0]);
  }
  // Hexagon with a corner pointing up, so the pockets print without sagging.
  function hex(flats, cx, cy) {
    var r = flats / Math.sqrt(3);
    return [0, 1, 2, 3, 4, 5].map(function (i) {
      var t = Math.PI / 2 + (i * Math.PI) / 3;
      return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
    });
  }
  function fuseAll(list) {
    return list.reduce(function (a, b) { return a.fuse(b); });
  }

  /*
   * Plan outline of module i: straight sides, dovetail tab on its far end,
   * matching socket (opened by the clearance) on its near end.
   * (u along the book, v across; c = centre of the dovetail in v)
   */
  function outline(cuts, i, half, c, neck, head, clr) {
    var a = cuts[i];
    var b = cuts[i + 1];
    var t = D.tab;
    var lo = c - half;
    var hi = c + half;
    var pts = [[a, lo], [b, lo]];
    if (i < cuts.length - 2) pts.push([b, c - neck / 2], [b + t, c - head / 2], [b + t, c + head / 2], [b, c + neck / 2]);
    pts.push([b, hi], [a, hi]);
    if (i > 0) pts.push([a, c + neck / 2 + clr], [a + t + clr, c + head / 2 + clr], [a + t + clr, c - head / 2 - clr], [a, c - neck / 2 - clr]);
    return pts;
  }

  function modules(solid, cuts, make) {
    if (cuts.length === 2) return [solid];
    var out = [];
    for (var i = 0; i < cuts.length - 1; i++) out.push(solid.clone().intersect(make(i)));
    return out;
  }

  /* 1 · Punching cradle: a 90° trough with a needle slot under the fold. */
  function cradle(q) {
    var c = D.cradle;
    var h = q.p.spine;
    var g = Math.max(1.2, q.p.needle / 2 + 0.8);
    var drop = c.arm * Math.SQRT2; // arm thickness measured vertically
    var top = c.apex + c.reach;
    var right = [
      [c.base, 0], [c.base, c.floor], [c.stem, c.floor], [c.stem, c.apex + c.stem - drop],
      [c.reach, top - drop], [c.reach, top],
    ];
    var left = right.map(function (pt) { return [-pt[0], pt[1]]; }).reverse();
    var trough = right.concat([[g, c.apex + g], [g, c.floor], [-g, c.floor], [-g, c.apex + g]], left);
    var fence = right.concat(left);
    var solid = alongX(trough, 0, h).fuse(alongX(fence, -c.fence, c.fence));
    return modules(solid, q.cradleCuts, function (i) {
      return poly(outline(q.cradleCuts, i, 60, 0, c.neck, c.head, q.p.clearance), 'XY', [0, 0, -1]).extrude(top + 2);
    });
  }

  /* Seven-segment numerals: no font needed, and they survive a 0.4 nozzle. */
  var SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  function digit(ch, x, y, z0, z1) {
    var w = 2.4, hh = 2.2, s = 0.6; // width, half height, stroke
    var r = {
      a: [0, w, 2 * hh - s, 2 * hh], g: [0, w, hh - s / 2, hh + s / 2], d: [0, w, 0, s],
      f: [0, s, hh - s / 2, 2 * hh], b: [w - s, w, hh - s / 2, 2 * hh],
      e: [0, s, 0, hh + s / 2], c: [w - s, w, 0, hh + s / 2],
    };
    return SEG[ch].split('').map(function (k) {
      var b = r[k];
      return box(x + b[0], x + b[1], y + b[2], y + b[3], z0, z1);
    });
  }

  /* 2 · Hole rule: sits inside the open fold, guides the needle square. */
  function rule(q) {
    var r = D.rule;
    var H = r.height;
    var end = q.p.spine + r.handle;
    var solid = alongX([[-r.flat, 0], [r.flat, 0], [r.flat + H, H], [-r.flat - H, H]], 0, end);
    var dia = q.p.needle + 0.3;
    q.stations.forEach(function (s) {
      solid = solid.cut(cad.makeCylinder(dia / 2, H + 2, [s.x, 0, -1], [0, 0, 1]));
      // Lead-in cone so the needle finds the hole.
      var R = r.lead / 2;
      solid = solid.cut(
        cad.draw([0, H + 0.01]).lineTo([R, H + 0.01]).lineTo([dia / 2, H - 2]).lineTo([0, H - 2]).close()
          .sketchOnPlane('XZ').revolve([0, 0, 1]).translate([s.x, 0, 0])
      );
    });
    // Scale: a tick every 10 mm measured from the head, longer + numbered every 50.
    var marks = [];
    var joints = q.ruleCuts.slice(1, -1);
    for (var x = 10; x <= q.p.spine; x += 10) {
      var big = x % 50 === 0;
      marks.push(box(x - 0.3, x + 0.3, -r.flat - H - 1, -r.flat - H + (big ? 5 : 3), H - 0.6, H + 1));
      var lx = x + 1.2;
      var nearJoint = joints.some(function (j) { return lx < j + D.tab + 1 && lx + 7 > j - 1; });
      if (big && !nearJoint) {
        String(x / 10).split('').forEach(function (ch, n) {
          marks.push(fuseAll(digit(ch, lx + n * 3.4, -r.flat - H + 0.9, H - 0.6, H + 1)));
        });
      }
    }
    solid = solid.cut(cad.makeCompound(marks)); // marks never touch, so one boolean is enough
    // Arrow pointing at the head, on the far edge.
    solid = solid.cut(poly([[3, 5.5], [7, 3.8], [7, 7.2]], 'XY', [0, 0, H - 0.6]).extrude(2));
    return modules(solid, q.ruleCuts, function (i) {
      return poly(outline(q.ruleCuts, i, 30, 0, r.neck, r.head, q.p.clearance), 'XY', [0, 0, -1]).extrude(H + 2);
    });
  }

  /* 3 · Awl: holds a sewing needle; its nose is the depth stop. Nose at z = 0, body up. */
  function awl(q) {
    var a = D.awl;
    var R = a.body / 2;
    var n = a.nose / 2;
    var L = a.length;
    var bore = (q.p.needle + 0.15) / 2;
    var body = cad.draw([0, 0]).lineTo([n, 0]).lineTo([n, 2]).lineTo([R, 14]).lineTo([R, L - 1.5]).lineTo([R - 1.5, L]).lineTo([0, L]).close()
      .sketchOnPlane('XZ').revolve([0, 0, 1]);
    body = body.cut(cad.makeCylinder(bore, q.embed + 1, [0, 0, -1], [0, 0, 1]));
    // One flat so it doesn't roll off the table.
    return [body.cut(box(-20, 20, R - 1.2, 20, -1, L + 1))];
  }

  /* Triangle with each side moved inwards by its own amount; null if nothing is left. */
  function inset(t, w) {
    var c = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3];
    var lines = t.map(function (a, i) {
      var b = t[(i + 1) % 3];
      var l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      var n = [(a[1] - b[1]) / l, (b[0] - a[0]) / l];
      if ((c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1] < 0) n = [-n[0], -n[1]];
      return [n[0], n[1], n[0] * a[0] + n[1] * a[1] + w[i]];
    });
    var out = [0, 1, 2].map(function (i) {
      var a = lines[(i + 2) % 3], b = lines[i], d = a[0] * b[1] - a[1] * b[0];
      return [(a[2] * b[1] - a[1] * b[2]) / d, (a[0] * b[2] - a[2] * b[0]) / d];
    });
    function area(s) { return (s[1][0] - s[0][0]) * (s[2][1] - s[0][1]) - (s[2][0] - s[0][0]) * (s[1][1] - s[0][1]); }
    return area(out) * area(t) > 0 && Math.abs(area(out)) > 24 ? out : null;
  }

  /*
   * 4 · Gluing-press jaw: a truss in plan, book at y = 0, spine at z = 0.
   * It bows towards the book by the amount it bends when clamped. A thin lip
   * at the top lines up the folds; the step below it holds a strip of foam, which
   * keeps the pages flat so the pliegos cannot slip past each other.
   */
  function jaw(q) {
    var j = D.jaw, m = D.m4, t = q.truss, sp = D.spacer;
    var h = q.p.spine, H = j.height, mid = h / 2, zc = -H / 2, ch = 1.2;
    var low = [0, 0, -H - 1];
    var solid = cad.draw([t.a, 0]).lineTo([0, 0]).threePointsArcTo([h, 0], [mid, -t.camber]).lineTo([t.b, 0])
      .lineTo([t.b, j.tip - ch]).lineTo([t.b - ch, core.arch(t, t.b - ch)]).threePointsArcTo([t.a + ch, core.arch(t, t.a + ch)], [mid, t.depth])
      .lineTo([t.a, j.tip - ch]).close().sketchOnPlane('XY', [0, 0, -H]).extrude(H);

    // Windows between the webs, skipping the solid zones where modules overlap.
    var lo = [], up = [], i;
    for (i = 0; i <= t.bays; i++) lo.push([2 + ((h - 4) * i) / t.bays, j.inner / 2 - t.camber / 2]);
    for (i = 0; i < t.bays; i++) {
      var ox = (lo[i][0] + lo[i + 1][0]) / 2;
      up.push([ox, core.arch(t, ox) - j.outer / 2]);
    }
    var wins = [];
    for (i = 0; i < t.bays; i++) {
      wins.push(inset([lo[i], lo[i + 1], up[i]], [j.inner / 2, j.web / 2, j.web / 2]));
      if (i < t.bays - 1) wins.push(inset([up[i], up[i + 1], lo[i + 1]], [j.outer / 2, j.web / 2, j.web / 2]));
    }
    wins.filter(Boolean).forEach(function (w) {
      solid = solid.cut(cad.draw(w[0]).lineTo(w[1]).lineTo(w[2]).close().fillet(1).sketchOnPlane('XY', low).extrude(H + 2));
    });
    var joints = t.cuts.slice(1, -1);
    joints.forEach(function (x) {
      var x0 = x - j.lap / 2 - 1.6, x1 = x + j.lap / 2 + 1.6;
      solid = solid.fuse(poly([[x0, 1], [x1, 1], [x1, core.arch(t, x1) - 1], [x, core.arch(t, x) - 0.5], [x0, core.arch(t, x0) - 1]], 'XY', [0, 0, -H]).extrude(H));
    });

    // Below the lip the jaw steps back, leaving room for the soft band.
    solid = solid.cut(cad.draw([0, -3]).lineTo([h, -3]).lineTo([h, j.relief]).threePointsArcTo([0, j.relief], [mid, j.relief - t.camber]).close()
      .sketchOnPlane('XY', low).extrude(H + 1 - q.p.lip));

    // Head end: clearance hole, 90° countersink, driver access.
    var cone = (m.bore - m.hole) / 2;
    solid = solid.cut(
      cad.draw([0, -1]).lineTo([m.hole / 2, -1]).lineTo([m.hole / 2, j.wall - cone]).lineTo([m.bore / 2, j.wall]).lineTo([m.bore / 2, 40]).lineTo([0, 40]).close()
        .sketchOnPlane('XZ').revolve([0, 0, 1]).rotate(-90, [0, 0, 0], [1, 0, 0]).translate([-j.boltX, 0, zc])
    );
    // Nut end: a square hole for the spacer, and a flat seat for its flange.
    var nx = h + j.boltX, g = (0.15 + q.p.clearance) / 2;
    solid = solid.cut(box(nx - sp.w / 2 - g, nx + sp.w / 2 + g, -1, 40, zc - sp.h / 2 - g, zc + sp.h / 2 + g));
    solid = solid.cut(box(nx - sp.flangeW / 2 - 0.15, t.b + 1, j.tip, 40, -H - 1, 1));
    if (!joints.length) return [solid];

    // Half-lap joints, two M4 × 16 each, screwed from the spine side.
    joints.forEach(function (x) {
      [6, core.arch(t, x) - 6.5].forEach(function (y) {
        solid = solid.cut(cad.makeCylinder(j.lapBolt / 2, H - 2, [x, y, -H + 2.2], [0, 0, 1]));
        solid = solid.cut(cad.draw([0, 1]).lineTo([4.2, 1]).lineTo([4.2, 0]).lineTo([2, -2.2]).lineTo([0, -2.2]).close().sketchOnPlane('XZ').revolve([0, 0, 1]).translate([x, y, 0]));
        solid = solid.cut(poly(hex(m.nut + 0.2, x, y), 'XY', low).extrude(3)); // a 0.2 mm skin stays above it
      });
    });
    var gap = 0.1;
    return t.pieces.map(function (_, k) {
      var first = k === 0, last = k === t.pieces.length - 1;
      var a = first ? t.a - 1 : t.cuts[k] + j.lap / 2 + gap;
      var b = last ? t.b + 1 : t.cuts[k + 1] - j.lap / 2 - gap;
      var spine = k % 2 === 0; // these keep the half next to the spine
      var keep = box(a, b, -5, t.depth + 5, -H - 1, 1);
      keep = keep.fuse(box(first ? a : t.cuts[k] - j.lap / 2 + gap, last ? b : t.cuts[k + 1] + j.lap / 2 - gap, -5, t.depth + 5, spine ? zc + gap / 2 : -H - 1, spine ? 1 : zc - gap / 2));
      return solid.clone().intersect(keep);
    });
  }

  /* 5 · Spacer, in place on the jaw: flange outside, tip reaching `arm` past the inner face. */
  function spacer(q) {
    var j = D.jaw, m = D.m4, sp = D.spacer, A = q.arm;
    var x = q.p.spine + j.boltX, z = -j.height / 2;
    var o = box(x - sp.w / 2, x + sp.w / 2, -A, j.tip + 1, z - sp.h / 2, z + sp.h / 2)
      .fuse(box(x - sp.flangeW / 2, x + sp.flangeW / 2, j.tip, j.tip + sp.flange, z - sp.flangeH / 2, z + sp.flangeH / 2));
    // Nut pocket from the flange. A 0.2 mm skin closes it so it bridges cleanly; the screw breaks it.
    o = o.cut(cad.makeCylinder(m.hole / 2, j.seat - 0.2 + 1, [x, -A - 1, z], [0, 1, 0]));
    var r = (m.nut + 0.2) / Math.sqrt(3), pts = [];
    for (var i = 0; i < 6; i++) pts.push([x + r * Math.cos((i * Math.PI) / 3), z + r * Math.sin((i * Math.PI) / 3)]);
    o = o.cut(poly(pts, 'XZ', [0, j.tip + sp.flange + 1, 0]).extrude(j.tip + sp.flange + 1 + A - j.seat));
    // Its size, in mm, on the side that faces the spine.
    var label = [];
    String(A).split('').forEach(function (ch, n, all) {
      label.push(fuseAll(digit(ch, x + (n - all.length / 2) * 3.4 + 0.5, 1.2, z + sp.h / 2 - 0.4, z + sp.h / 2 + 1)));
    });
    return [o.cut(cad.makeCompound(label))];
  }

  /* Print orientation: rule upside down, awl nose up, spacer on its flange, trusses flat and turned to fit. */
  function toBed(tool, s, i, q) {
    var o = s.clone();
    var X = [1, 0, 0], O = [0, 0, 0];
    if (tool === 'rule' || tool === 'awl') o = o.rotate(180, O, X);
    if (tool === 'spacer') o = o.rotate(-90, O, X);
    if (tool === 'jaw') {
      var a = q.truss.pieces[i].angle;
      // Spine side down, except the modules whose lap is on the other half.
      o = i % 2 === 0 ? o.rotate(180, O, X).rotate(-a, O, [0, 0, 1]) : o.rotate(a, O, [0, 0, 1]);
    }
    var b = o.boundingBox.bounds;
    return o.translate([-(b[0][0] + b[1][0]) / 2, -(b[0][1] + b[1][1]) / 2, -b[0][2]]);
  }

  /*
   * Working positions. Returns [{ tool, kind, shapes }] for a scene.
   * kind 'part' is printed, 'buy' is hardware, 'book' is the paper: the last two
   * are only drawn and never exported.
   */
  function scene(q, name, get) {
    var h = q.p.spine;
    if (name === 'punch') {
      var c = D.cradle;
      var t = q.fold * Math.SQRT2;
      var w = 45; // how much of the open pliego to draw
      var up = c.apex + t + D.rule.flat;
      var st = q.stations[Math.floor(q.stations.length / 2)].x;
      var lift = up + D.rule.height;
      var tip = lift - q.exposed;
      return [
        { tool: 'cradle', kind: 'part', shapes: get('cradle') },
        { tool: 'rule', kind: 'part', shapes: get('rule').map(function (s) { return s.clone().translate([0, 0, up]); }) },
        { tool: 'awl', kind: 'part', shapes: get('awl').map(function (s) { return s.clone().translate([st, 0, lift]); }) },
        { tool: 'awl', kind: 'buy', shapes: [cad.makeCylinder(q.p.needle / 2, q.exposed, [st, 0, tip], [0, 0, 1])] },
        { tool: 'book', kind: 'book', shapes: [alongX([[0, c.apex], [w, c.apex + w], [w - t / 2, c.apex + w + t / 2], [0, c.apex + t], [-w + t / 2, c.apex + w + t / 2], [-w, c.apex + w]], 0, h)] },
      ];
    }
    var j = D.jaw, t = q.truss, zc = -j.height / 2;
    var half = q.block / 2;
    var m = D.m4;
    var turn = function (s) { return s.rotate(180, [h / 2, 0, 0], [0, 0, 1]); };
    // A countersunk screw pointing down from z = 0.
    var screw = function () {
      var R = m.head / 2;
      return cad.draw([0, 0]).lineTo([R, 0]).lineTo([R, -m.rim]).lineTo([2, -m.rim - R + 2]).lineTo([2, -m.length]).lineTo([0, -m.length]).close()
        .sketchOnPlane('XZ').revolve([0, 0, 1]);
    };
    var buy = [];
    var laps = { '1': [], '-1': [] };
    [[-j.boltX, 1], [h + j.boltX, -1]].forEach(function (c) {
      var x = c[0], d = c[1];
      buy.push(screw().rotate(-90 * d, [0, 0, 0], [1, 0, 0]).translate([x, d * (half + q.headTop), zc]));
      var y = d * (q.arm - half - j.seat); // face of the nut that pulls
      buy.push(poly(hex(m.nut, 0, 0).map(function (v) { return [x + v[1], zc + v[0]]; }), 'XZ', [0, d > 0 ? y : y + m.nutH, 0]).extrude(m.nutH));
    });
    t.cuts.slice(1, -1).forEach(function (x) {
      [6, core.arch(t, x) - 6.5].forEach(function (y) {
        [screw().translate([x, y, -0.1]), poly(hex(m.nut, x, y), 'XY', [0, 0, -j.height - 1.2]).extrude(m.nutH)].forEach(function (s) {
          laps['1'].push(s.clone().translate([0, half, 0]));
          laps['-1'].push(turn(s.clone()).translate([0, -half, 0]));
        });
      });
    });
    var pair = function (tool) {
      return [1, -1].map(function (d) {
        return { tool: tool, kind: 'part', side: d, shapes: get(tool).map(function (s) { return (d > 0 ? s.clone() : turn(s.clone())).translate([0, d * half, 0]); }) };
      });
    };
    return pair('jaw').concat(pair('spacer'), [
      { tool: 'jaw', kind: 'buy', shapes: buy },
      { tool: 'lap', kind: 'buy', side: 1, shapes: laps['1'] },
      { tool: 'lap', kind: 'buy', side: -1, shapes: laps['-1'] },
      { tool: 'book', kind: 'book', shapes: [box(0, h, -half, half, -h * 0.5, 0)] },
    ]);
  }

  var MAKE = { cradle: cradle, rule: rule, awl: awl, jaw: jaw, spacer: spacer };

  function build(p, tool) {
    var q = core.derive(p);
    if (q.errors.length) throw new Error(q.errors[0]);
    return MAKE[tool](q);
  }

  return { build: build, toBed: toBed, derive: core.derive, scene: scene, tools: Object.keys(MAKE) };
};
