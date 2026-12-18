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

  /* 4 · Gluing-press jaw. Inner face at y = 0, body towards +y, spine up. */
  function jaw(q) {
    var j = D.jaw;
    var E = j.end;
    var h = q.p.spine;
    var T = j.thick;
    var Z = j.height;
    var solid = alongX([[0, 0], [T, 0], [T, Z - j.chamfer], [T - j.chamfer, Z], [0, Z]], -E, h + 2 * E);
    // Setback pads: stand the press on them, spine down, and the spine projects exactly this far.
    // Their outer side carries the chamfer on up, so the jaw prints lying on its outer face.
    var pad = [[0, Z - 1], [T - j.chamfer, Z - 1], [T - j.chamfer, Z], [T - j.chamfer - j.setback, Z + j.setback], [0, Z + j.setback]];
    solid = solid.fuse(alongX(pad, -E, E - 4)).fuse(alongX(pad, h + 4, E - 4));
    /*
     * Clamp screws. The head end of the jaw takes the screw head, the tail end
     * takes the nut. Turn a second, identical jaw around and heads face nuts.
     */
    var m = D.m4;
    var nutX = h + j.boltX;
    var A = q.arm;
    if (A > 0) solid = solid.fuse(box(nutX - j.arm / 2, nutX + j.arm / 2, -A, 1, j.boltZ - j.arm / 2, j.boltZ + j.arm / 2));
    // Head end: clearance hole, 90° countersink, driver access.
    var cone = (m.bore - m.hole) / 2;
    solid = solid.cut(
      cad.draw([0, -1]).lineTo([m.hole / 2, -1]).lineTo([m.hole / 2, j.wall - cone]).lineTo([m.bore / 2, j.wall]).lineTo([m.bore / 2, T + 1]).lineTo([0, T + 1]).close()
        .sketchOnPlane('XZ').revolve([0, 0, 1]).rotate(-90, [0, 0, 0], [1, 0, 0]).translate([-j.boltX, 0, j.boltZ])
    );
    // Nut end: hex pocket from the outer face, deep into the arm. A 0.2 mm skin closes
    // it so the printer can bridge there; the screw pushes through it.
    var nutY = j.seat - A;
    solid = solid.cut(cad.makeCylinder(m.hole / 2, j.seat - 0.2 + 1, [nutX, -A - 1, j.boltZ], [0, 1, 0]));
    solid = solid.cut(poly(hex(m.nut + 0.2, nutX, j.boltZ), 'XZ', [0, T + 1, 0]).extrude(T + 1 - nutY)); // XZ normal is -y
    if (q.jawCuts.length > 2) {
      // Tie rod: captive nut at the head, nut + washer (room for a 7 mm socket) at the tail.
      solid = solid.cut(cad.makeCylinder(2.5, h + 2 * E + 2, [-E - 1, j.rodY, j.rodZ], [1, 0, 0]));
      solid = solid.cut(poly(hex(m.nut + 0.2, j.rodY, j.rodZ), 'YZ', [-E - 1, 0, 0]).extrude(j.cbore + 1));
      solid = solid.cut(cad.makeCylinder(6, j.cbore + 1, [h + E - j.cbore, j.rodY, j.rodZ], [1, 0, 0]));
    }
    return modules(solid, q.jawCuts, function (i) {
      return poly(outline(q.jawCuts, i, 60, j.boltZ, j.neck, j.head, q.p.clearance), 'XZ', [0, T + 1, 0]).extrude(T + q.arm + 2);
    });
  }

  /* Print orientation: rule flat side down, jaw outer face down, the rest as modelled. */
  function toBed(tool, s) {
    var o = s.clone();
    if (tool === 'rule' || tool === 'awl') o = o.rotate(180, [0, 0, 0], [1, 0, 0]);
    if (tool === 'jaw') o = o.rotate(-90, [0, 0, 0], [1, 0, 0]);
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
      var t = D.paper * Math.SQRT2;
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
    var j = D.jaw;
    var half = q.block / 2;
    var m = D.m4;
    var buy = [];
    // One screw goes in from each side: +y at the head, -y at the tail.
    [[-j.boltX, 1], [h + j.boltX, -1]].forEach(function (c) {
      var x = c[0], d = c[1], R = m.head / 2;
      buy.push(
        cad.draw([0, 0]).lineTo([R, 0]).lineTo([R, -m.rim]).lineTo([2, -m.rim - R + 2]).lineTo([2, -m.length]).lineTo([0, -m.length]).close()
          .sketchOnPlane('XZ').revolve([0, 0, 1]).rotate(-90 * d, [0, 0, 0], [1, 0, 0]).translate([x, d * (half + q.headTop), j.boltZ])
      );
      var y = d * (q.arm - half - j.seat); // face of the nut that pulls
      buy.push(poly(hex(m.nut, x, j.boltZ), 'XZ', [0, d > 0 ? y : y + m.nutH, 0]).extrude(m.nutH));
    });
    if (q.rod) {
      [1, -1].forEach(function (s) { buy.push(cad.makeCylinder(2, q.rod, [(h - q.rod) / 2, s * (half + j.rodY), j.rodZ], [1, 0, 0])); });
    }
    var a = get('jaw');
    return [
      { tool: 'jaw', kind: 'part', side: 1, shapes: a.map(function (s) { return s.clone().translate([0, half, 0]); }) },
      { tool: 'jaw', kind: 'part', side: -1, shapes: a.map(function (s) { return s.clone().rotate(180, [h / 2, 0, 0], [0, 0, 1]).translate([0, -half, 0]); }) },
      { tool: 'jaw', kind: 'buy', shapes: buy },
      { tool: 'book', kind: 'book', shapes: [box(0, h, -half, half, j.height + j.setback - h * 0.5, j.height + j.setback)] },
    ];
  }

  var MAKE = { cradle: cradle, rule: rule, awl: awl, jaw: jaw };

  function build(p, tool) {
    var q = core.derive(p);
    if (q.errors.length) throw new Error(q.errors[0]);
    return MAKE[tool](q);
  }

  return { build: build, toBed: toBed, scene: scene, tools: Object.keys(MAKE) };
};
