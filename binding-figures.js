/*
 * Binding tab — guide drawings, as SVG strings.
 * Tool sections are drawn from the same dimensions the solids use (BM_CORE.D).
 * Classes: .ln outline, .hl hairline, .pp paper, .tl tool, .th thread,
 *          .thi thread inside the fold, .ac accent, .tx label, .txa accent label.
 */
window.BM_FIG = (function () {
  'use strict';
  var D = window.BM_CORE.D;

  function f(n) { return Math.round(n * 100) / 100; }
  function path(pts, cls, close) {
    return '<path class="' + cls + '" d="M' + pts.map(function (p) { return f(p[0]) + ' ' + f(p[1]); }).join('L') + (close ? 'Z' : '') + '"/>';
  }
  function line(x1, y1, x2, y2, cls) { return path([[x1, y1], [x2, y2]], cls || 'ln'); }
  function rect(x, y, w, h, cls) { return '<rect class="' + cls + '" x="' + f(x) + '" y="' + f(y) + '" width="' + f(w) + '" height="' + f(h) + '"/>'; }
  function dot(x, y, r, cls) { return '<circle class="' + cls + '" cx="' + f(x) + '" cy="' + f(y) + '" r="' + r + '"/>'; }
  function text(x, y, s, anchor, cls) {
    return '<text class="' + (cls || 'tx') + '" x="' + f(x) + '" y="' + f(y) + '" text-anchor="' + (anchor || 'start') + '">' + s + '</text>';
  }
  function arrow(x1, y1, x2, y2) {
    var a = Math.atan2(y2 - y1, x2 - x1);
    var s = 5;
    return line(x1, y1, x2, y2, 'ac') +
      path([[x2 - s * Math.cos(a - 0.5), y2 - s * Math.sin(a - 0.5)], [x2, y2], [x2 - s * Math.cos(a + 0.5), y2 - s * Math.sin(a + 0.5)]], 'ac');
  }
  function svg(w, h, label, body) {
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + label + '">' + body + '</svg>';
  }

  /* 01 — sheets, pliego, stack (seen from the head) */
  function fold(sheets) {
    var o = '';
    var i;
    for (i = 0; i < sheets; i++) o += line(14, 58 + i * 6, 154, 58 + i * 6);
    o += line(84, 40, 84, 64 + sheets * 6, 'hl ds') + text(84, 34, 'fold', 'middle', 'txa');
    o += arrow(172, 66, 200, 66);
    // One pliego: nested sheets, fold on the left.
    function pliego(x, y, w, n, g) {
      var s = '';
      for (var k = 0; k < n; k++) {
        var r = (n - k) * g;
        s += '<path class="ln" d="M' + (x + w) + ' ' + f(y - r) + 'H' + f(x + n * g) + 'A' + f(r) + ' ' + f(r) + ' 0 0 0 ' + f(x + n * g) + ' ' + f(y + r) + 'H' + (x + w) + '"/>';
      }
      return s;
    }
    o += pliego(222, 66, 86, sheets, 3.2);
    o += arrow(318, 66, 340, 66);
    for (i = 0; i < 4; i++) o += pliego(392, 33 + i * 22, 100, Math.min(sheets, 4), 2.4);
    o += line(384, 22, 384, 110, 'ac') + text(378, 69, 'spine', 'end', 'txa') + text(500, 69, 'fore-edge');
    o += text(84, 128, sheets + (sheets > 1 ? ' sheets' : ' sheet'), 'middle') + text(265, 128, '1 pliego', 'middle') + text(442, 128, 'stacked in order', 'middle');
    return svg(560, 136, 'Sheets folded into a pliego, pliegos stacked into a book block', o);
  }

  /* 02 — the spine with its holes, to scale along x */
  function ruler(q) {
    var h = q.p.spine;
    var W = 560, L = 24, R = 24;
    var k = (W - L - R) / h;
    var X = function (x) { return L + x * k; };
    var o = '';
    if (q.p.stitch === 'tapes') {
      for (var i = 1; i + 1 < q.stations.length - 1; i += 2)
        o += rect(X(q.stations[i].x), 34, (q.stations[i + 1].x - q.stations[i].x) * k, 46, 'tape');
    }
    o += rect(L, 48, h * k, 18, 'pp') + line(L, 57, L + h * k, 57, 'hl ds');
    var last = -99;
    var low = false;
    q.stations.forEach(function (s) {
      var x = X(s.x);
      low = x - last < 30 ? !low : false;
      last = x;
      o += line(x, 66, x, low ? 94 : 82, 'hl') + dot(x, 57, 3.2, s.kind === 'kettle' ? 'dk' : 'da');
      o += text(x, low ? 104 : 92, s.x, 'middle');
    });
    o += text(L, 28, '0 · head') + text(W - R, 28, 'tail · ' + h, 'end');
    return svg(W, 112, 'Hole positions along the spine, in millimetres from the head', o);
  }

  /* 03 — punching: section through the cradle, and along the spine */
  function punch(q) {
    var c = D.cradle, r = D.rule, a = D.awl;
    var k = 2.3, cx = 150, by = 176;
    var Y = function (z) { return by - z * k; };
    var P = function (y, z) { return [cx + y * k, Y(z)]; };
    var drop = c.arm * Math.SQRT2, top = c.apex + c.reach, g = 1.4;
    var right = [[c.base, 0], [c.base, c.floor], [c.stem, c.floor], [c.stem, c.apex + c.stem - drop], [c.reach, top - drop], [c.reach, top], [g, c.apex + g], [g, c.floor]];
    var sec = right.concat(right.slice().reverse().map(function (p) { return [-p[0], p[1]]; }));
    var o = path(sec.map(function (p) { return P(p[0], p[1]); }), 'tl', true);
    for (var i = 0; i < Math.min(q.p.sheets, 4); i++) {
      var d = 0.5 + i * 0.75;
      o += path([P(-36, c.apex + 36 + d), P(0, c.apex + d), P(36, c.apex + 36 + d)], 'ln');
    }
    var up = c.apex + 3.2;
    o += path([P(-0.5, up), P(0.5, up), P(r.height + 0.5, up + r.height), P(-r.height - 0.5, up + r.height)], 'tl2', true);
    var nose = up + r.height;
    o += line(cx, Y(nose), cx, Y(c.apex - a.travel), 'nd');
    o += path([P(-a.nose / 2, nose), P(a.nose / 2, nose), P(a.nose / 2, nose + 2), P(a.body / 2, nose + 14), P(a.body / 2, nose + 46), P(-a.body / 2, nose + 46), P(-a.body / 2, nose + 14), P(-a.nose / 2, nose + 2)], 'tl', true);
    o += arrow(cx + 26, Y(nose + 46), cx + 26, Y(nose + 28));
    o += line(cx - 14, Y(nose - 7), cx - 74, Y(nose - 7), 'hl') + text(cx - 77, Y(nose - 7) + 3, 'hole rule', 'end');
    o += text(cx - 25, Y(nose + 36), 'awl', 'end');
    o += line(cx - 26, Y(1 + c.floor / 2), cx - 74, Y(1 + c.floor / 2), 'hl') + text(cx - 77, Y(1 + c.floor / 2) + 3, 'cradle', 'end');
    o += text(cx + 98, Y(c.apex + 46), 'pliego,') + text(cx + 98, Y(c.apex + 46) + 13, 'open 90°');

    // Side view: everything pushed against the fence at the head.
    var x0 = 326, w = 224, s = w / (q.p.spine + r.handle), b = 138;
    o += rect(x0 - 10, b - 66, 10, 66, 'tl') + rect(x0, b - 26, q.p.spine * s, 26, 'tl');
    o += rect(x0, b - 31, q.p.spine * s, 5, 'pp') + rect(x0, b - 49, w, 18, 'tl2');
    q.stations.forEach(function (t) { o += line(x0 + t.x * s, b - 49, x0 + t.x * s, b - 14, 'nd'); });
    o += arrow(x0 + 64, b - 78, x0 + 6, b - 78) + text(x0 + 70, b - 75, 'push against the fence', 'start', 'txa');
    o += text(x0 - 10, b + 16, 'head') + text(x0 + w, b + 16, 'handle', 'end');
    return svg(560, 184, 'Section of the punching cradle with pliego, hole rule and awl, and a side view', o);
  }

  /* 05 — gluing press: load, tighten, glue */
  function press() {
    var j = D.jaw, m4 = D.m4;
    var k = 1.2, o = '';
    function frame(cx, base, flip, gap, glue) {
      var Y = function (z) { return flip ? base - z * k : base - (j.height + j.setback - z) * k; };
      var s = '';
      var bk = 6;
      var hidden = '';
      var zTop = j.height + j.setback;
      var page = 72;
      var y0 = Math.min(Y(zTop), Y(zTop - page));
      s += rect(cx - bk * k, y0, 2 * bk * k, page * k, 'pp');
      for (var i = 1; i < 6; i++) s += line(cx - bk * k + (i * 2 * bk * k) / 6, y0, cx - bk * k + (i * 2 * bk * k) / 6, y0 + page * k, 'hl');
      [1, -1].forEach(function (m) {
        var off = bk + gap;
        var pts = [[0, 0], [j.thick, 0], [j.thick, j.height - j.chamfer], [j.thick - j.chamfer, j.height], [0, j.height]];
        s += path(pts.map(function (p) { return [cx + m * (off + p[0]) * k, Y(p[1])]; }), 'tl', true);
        s += path([[0, j.height], [0, zTop], [j.thick - j.chamfer, zTop], [j.thick - j.chamfer, j.height]].map(function (p) { return [cx + m * (off + p[0]) * k, Y(p[1])]; }), 'tl ds', true);
        // Driver access on the right, nut pocket on the left.
        var from = m > 0 ? j.wall : j.seat - 2 * bk + j.squeeze;
        var r = m > 0 ? m4.bore / 2 : m4.nut / 2;
        var xa = cx + m * (off + from) * k, xb = cx + m * (off + j.thick) * k;
        hidden += rect(Math.min(xa, xb), Y(j.boltZ) - r * k, Math.abs(xb - xa), 2 * r * k, 'hl ds');
        if (gap) s += arrow(cx + m * (off + j.thick + 30) * k, Y(14), cx + m * (off + j.thick + 8) * k, Y(14));
      });
      // The arm passes beside the book, so it is drawn dashed over it.
      var left = cx - (bk + gap) * k, right = cx + (bk + gap) * k, tip = 2 * bk - j.squeeze, head = right + (j.wall - 0.3) * k;
      s += rect(left, Y(j.boltZ) - (j.arm / 2) * k, tip * k, j.arm * k, 'ar ds') + hidden;
      s += line(head - m4.length * k, Y(j.boltZ), head, Y(j.boltZ), 'nd');
      s += '<path class="hw" d="M' + f(head) + ' ' + f(Y(j.boltZ) - 3.75 * k) + 'v' + f(7.5 * k) + 'l' + f(-2.2 * k) + ' ' + f(-1.75 * k) + 'v' + f(-4 * k) + 'z"/>';
      s += rect(left + (tip - j.seat - m4.nutH) * k, Y(j.boltZ) - 3.5 * k, m4.nutH * k, 7 * k, 'hw');
      if (glue) s += '<path class="gl" d="M' + (cx - bk * k) + ' ' + Y(zTop) + 'q' + bk * k + ' -7 ' + 2 * bk * k + ' 0z"/>';
      return s;
    }
    o += line(12, 132, 172, 132) + frame(92, 132, false, 1.5, false);
    o += text(92, 150, 'spine down, on the table', 'middle');
    o += line(200, 132, 360, 132) + frame(280, 132, false, 0, false) + text(280, 150, 'tighten both screws', 'middle');
    o += frame(468, 88, true, 0, true);
    o += arrow(510, 22, 478, 36) + text(514, 22, 'glue', 'start', 'txa');
    o += text(468, 150, 'turn over, brush glue in', 'middle');
    return svg(560, 158, 'Loading the gluing press spine down, tightening it, and gluing the spine', o);
  }

  /*
   * 04 — sewing. Returns [{ title, text, svg }], one per step.
   * Spine elevation: each bar is one pliego seen from outside the spine.
   */
  function sew(q) {
    var xs = q.stations.map(function (s) { return s.x; });
    if (q.p.stitch === 'pamphlet' || (q.p.stitch === 'custom' && q.p.pliegos === 1 && (xs.length === 3 || xs.length === 5))) return pamphlet(q, xs);
    if (xs.length < 4 || xs.length % 2) return null;
    return multi(q, xs);
  }

  function multi(q, xs) {
    var W = 560, L = 44, k = (W - 2 * L) / q.p.spine;
    var X = xs.map(function (x) { return L + x * k; });
    var n = xs.length;
    var ROWS = 4, pitch = 34, bar = 16, H = 176;
    var Y = function (r) { return H - 34 - r * pitch; };
    var tapes = q.p.stitch === 'tapes';

    // Thread drawn while sewing row r: lists of fragments per layer.
    function row(r) {
      var o = { behind: '', inside: '', front: '' };
      var ltr = r % 2 === 0;
      var y = Y(r);
      var put = function (layer, d, cls) { o[layer] += '<path class="halo" d="' + d + '"/><path class="' + cls + '" d="' + d + '"/>'; };
      for (var i = 0; i + 1 < n; i++) {
        var a = X[i], b = X[i + 1];
        if (i % 2 === 0) o.inside += '<path class="thi" d="M' + f(a) + ' ' + y + 'H' + f(b) + '"/>';
        else if (tapes || r === 0) put('front', 'M' + f(a) + ' ' + y + 'H' + f(b), 'th');
        else {
          // Link stitch: dip under the span of the pliego below, then come back up.
          var depth = pitch + 5;
          for (var m = 2; m <= r; m++) depth = pitch + 5 + depth * 0.25;
          var tx = ltr ? a + 0.8 * (b - a) : a + 0.2 * (b - a);
          var ty = y + depth;
          var from = ltr ? a : b, to = ltr ? b : a;
          put('front', 'M' + f(from) + ' ' + y + 'L' + f(tx) + ' ' + f(ty), 'th');
          put('behind', 'M' + f(tx) + ' ' + f(ty) + 'L' + f(to) + ' ' + y, 'th');
        }
      }
      if (r > 0) {
        // Climb from the previous pliego, at the end where that one finished.
        var start = ltr ? X[0] : X[n - 1];
        put('front', 'M' + f(start) + ' ' + Y(r - 1) + 'V' + y, 'th');
      }
      var end = ltr ? X[n - 1] : X[0];
      var dir = ltr ? 1 : -1;
      if (r > 1) {
        // Kettle: round the thread that joins the two pliegos below.
        var yy = (Y(r - 1) + Y(r - 2)) / 2;
        put('front', 'M' + f(end) + ' ' + y + 'C' + f(end + dir * 20) + ' ' + f(y + 14) + ' ' + f(end + dir * 18) + ' ' + f(yy + 8) + ' ' + f(end - dir * 5) + ' ' + f(yy + 5) +
          'C' + f(end - dir * 14) + ' ' + f(yy) + ' ' + f(end - dir * 4) + ' ' + f(yy - 8) + ' ' + f(end + dir * 9) + ' ' + f(yy - 8), 'th');
      }
      if (r === 0) put('front', 'M' + f(X[0]) + ' ' + y + 'C' + f(X[0] - 8) + ' ' + (y + 14) + ' ' + f(X[0] - 20) + ' ' + (y + 8) + ' ' + f(X[0] - 28) + ' ' + (y + 18), 'th');
      if (r === 1) put('front', 'M' + f(X[0]) + ' ' + Y(0) + 'V' + y + 'M' + f(X[0] - 6) + ' ' + ((Y(0) + y) / 2 - 3) + 'l12 6m0 -6l-12 6', 'th');
      return o;
    }
    var rows = [];
    for (var r = 0; r < ROWS; r++) rows.push(row(r));

    function frame(upto) {
      var o = '';
      var i;
      for (i = upto + 1; i < ROWS; i++) o += rect(L, Y(i) - bar / 2, q.p.spine * k, bar, 'next');
      for (i = 0; i <= upto; i++) {
        o += rect(L, Y(i) - bar / 2, q.p.spine * k, bar, 'pp') + text(L - 22, Y(i) - 8, i + 1, 'end');
      }
      if (tapes) for (i = 1; i + 1 < n - 1; i += 2) o += rect(X[i] + 1.5, 10, X[i + 1] - X[i] - 3, H - 20, 'tape');
      ['behind', 'inside', 'front'].forEach(function (layer) {
        // Upper rows first in the back layer, last in the front one: that is how the links overlap.
        for (var s = 0; s <= upto; s++) {
          var rr = layer === 'behind' ? upto - s : s;
          o += '<g class="' + (rr === upto ? 'now-th' : 'old-th') + '">' + rows[rr][layer] + '</g>';
        }
      });
      for (i = 0; i <= upto; i++) X.forEach(function (x) { o += dot(x, Y(i), 2.4, 'dk'); });
      var ltr = upto % 2 === 0;
      var ay = Y(upto) - 17;
      o += ltr ? arrow(X[0], ay, X[0] + 46, ay) : arrow(X[n - 1], ay, X[n - 1] - 46, ay);
      o += text(L, H - 3, 'head') + text(W - L, H - 3, 'tail', 'end');
      return svg(W, H, 'Spine seen from outside with ' + (upto + 1) + ' pliegos sewn', o);
    }
    var span = tapes ? 'Every outside stitch wraps over a tape.' : 'The outside stitches are short and lie flat on the spine.';
    var link = tapes ? 'Pass over each tape again.' : 'At each outside stitch, slide the needle under the stitch of the pliego below before going back in. That is the link.';
    return [
      { title: 'first pliego', svg: frame(0), text: 'Enter the first hole from outside and leave a 10 cm tail. Run along the fold, out of one hole and into the next, until you come out at the last one. ' + span },
      { title: 'second pliego', svg: frame(1), text: 'Lay pliego 2 on top, enter the hole directly above and sew back. ' + link + ' At the head, pull everything snug and tie the thread to the tail with a square knot.' },
      { title: 'third pliego + kettle', svg: frame(2), text: 'Climb to pliego 3 and sew across. At the end make a kettle stitch: pass the needle between the two pliegos below, behind the thread that joins them, and up through your own loop. Pull along the spine, never outwards.' },
      { title: 'repeat and finish', svg: frame(3), text: 'Keep going, one pliego per pass, with a kettle stitch at the end of each. After the last pliego make two kettle stitches in a row and cut the thread 2 cm long.' },
    ];
  }

  /* One pliego, seen as a line: outside of the fold above, inside below. */
  function pamphlet(q, xs) {
    var W = 560, L = 44, k = (W - 2 * L) / q.p.spine, y = 72;
    var X = xs.map(function (x) { return L + x * k; });
    var five = xs.length === 5;
    // [from hole, to hole, side]; side 1 = outside
    var seq = five
      ? [[2, 1, 1], [1, 0, 0], [0, 1, 1], [1, 3, 0], [3, 4, 1], [4, 3, 0], [3, 2, 1]]
      : [[1, 0, 1], [0, 2, 0], [2, 1, 1]];
    var cut = five ? [2, 4, 7] : [1, 2, 3];
    function frame(upto, knot) {
      var o = rect(L, y - 5, q.p.spine * k, 10, 'pp') + text(L, 18, 'outside') + text(L, 138, 'inside the fold');
      var c = X[five ? 2 : 1];
      o += '<path class="th" d="M' + f(c) + ' ' + y + 'q6 16 14 30"/>';
      seq.slice(0, upto).forEach(function (s, i) {
        var a = X[s[0]], b = X[s[1]];
        var d = (s[2] ? -1 : 1) * Math.min(38, 14 + Math.abs(b - a) * 0.13);
        o += '<path class="' + (i >= (cut[cut.indexOf(upto) - 1] || 0) ? 'th' : 'th dim') + '" d="M' + f(a) + ' ' + y + 'C' + f(a) + ' ' + f(y + d) + ' ' + f(b) + ' ' + f(y + d) + ' ' + f(b) + ' ' + y + '"/>';
        // Label on the curve; the long inside stitch is labelled off-centre, clear of the knot.
        var long = Math.abs(s[1] - s[0]) === 2;
        var bx = long ? a + (b - a) * 0.156 : (a + b) / 2, yy = y + d * (long ? 0.5625 : 0.75);
        o += dot(bx, yy, 7, 'bub') + text(bx, yy + 3.2, i + 1, 'middle', 'txa');
      });
      if (knot) o += '<path class="th" d="M' + f(c) + ' ' + y + 'q-6 16 -14 30M' + f(c - 8) + ' ' + (y + 22) + 'q8 8 16 0"/>';
      X.forEach(function (x) { o += dot(x, y, 2.6, 'dk'); });
      return svg(W, 146, 'Pamphlet stitch, step with ' + upto + ' passes', o);
    }
    return [
      { title: 'start at the centre', svg: frame(cut[0], false), text: five ? 'From inside the fold, go out through the centre hole and leave a 10 cm tail. Enter the next hole, then go out through the end one.' : 'From inside the fold, go out through the centre hole and leave a 10 cm tail. Enter the hole nearest the head.' },
      { title: 'cross over', svg: frame(cut[1], false), text: five ? 'Come back in through the second hole, skip the centre on the inside and go out through the fourth.' : 'Skip the centre on the inside and go out through the hole nearest the tail.' },
      { title: 'return and tie', svg: frame(cut[2], true), text: (five ? 'Enter the last hole, go out again through the fourth, and return through the centre.' : 'Return through the centre hole.') + ' Bring the two ends up on either side of the long inside stitch and tie a square knot over it.' },
    ];
  }

  return { fold: fold, ruler: ruler, punch: punch, press: press, sew: sew };
})();
