# 📖 BookMaker

Impose a PDF into **pliegos (signatures)** — a print-ready booklet you fold,
stack and bind into a book.

Everything runs **in your browser**; the PDF never leaves your device. There is
**no build step** — just open `index.html`.

## Use it

- **Locally:** double-click `index.html` (or open it in any browser). It works
  straight from the file system.
- **Hosted:** drop the whole folder on any static host (GitHub Pages, Netlify,
  your own server). No build, no backend.

Then: choose a PDF → pick the pliego size and options → **generate** → download.

## What it does

Given any PDF, BookMaker performs **saddle-stitch imposition**:

1. Pads the document with blank pages up to a multiple of the pliego size.
2. Splits it into **pliegos (signatures)** of **8, 12, or 16 pages** each.
3. Imposes the pages 2-up on each side of every sheet so that when you print
   double-sided, fold each pliego, stack the pliegos in order, and bind, the
   pages read `1 → N`.

A pliego is `pages ÷ 4` folded sheets (8 → 2 sheets, 12 → 3, 16 → 4).

### Options

- **Pages per pliego** — `8`, `12`, or `16`.
- **Sheet size**
  - **Keep page size** — output sheet is double-width (e.g. A4 → A3 landscape);
    pages keep their original size.
  - **Fit same paper** — the sheet is one source page turned landscape with two
    pages scaled to fit (e.g. A4 → two A5 pages on one A4 sheet).
- **Spine margin** — a binding margin (in mm, e.g. `5`) added on the spine
  side of every page, next to the fold, leaving room to clamp, sew or glue the
  pliegos. With *keep page size* the sheet grows by twice the margin; with
  *fit same paper* the pages shrink slightly to make room.
- **Fold line & crop marks** — a faint centre fold guide and corner crop ticks.

## How to print and bind

1. Print the generated PDF **double-sided** (flip on the short edge).
2. Keep the sheets in order — every `pages ÷ 4` sheets make one pliego.
3. Fold each pliego in half.
4. Stack the pliegos in order and bind the spine (staple, sew, or glue).

## Binding tab

The **bind** tab is an illustrated guide to folding, punching, sewing and
gluing the pliegos, plus a generator for the 3D-printable tools, sized for your
book:

- **Punching cradle** — a 90° trough with a fence at the head.
- **Hole rule** — sits inside the open fold and guides the needle to each hole.
- **Awl handle** — holds a sewing needle; its nose stops on the rule.
- **Gluing press** — two flat trusses with a thin lip at the folds and a step below
  it for a strip of foam, which keeps the pliegos from slipping. They are bowed by
  as much as they bend, so the middle presses too.
- **Spacers** — carry the nuts and set the thickness, in 3 mm steps. Change these
  for another book and keep the trusses.

Paper weight and finish give the thickness of the block; a measured value
overrides the estimate.

Set the spine height, the stitch (one pliego, link stitch, on tapes, or your own
holes), the needle and the print bed. Parts longer than the bed are split into
modules: dovetails for the punching set, screwed laps for the press. All
screws are M4 × 16 DIN 965. Every part downloads as **STEP** (real solids, not a mesh) and
**STL** (turned the way it should be printed), one by one or all in a `.zip`.

After imposing a PDF, *make the binding tools* carries its size over.

The CAD kernel (about 7 MB compressed) loads only when you press *build the
tools*. To change proportions, edit `D` at the top of `binding-core.js`: the
drawings and the solids both read from it.

## Files

- `index.html` — the page.
- `style.css` — design (ported from zuccarelli.xyz: warm paper, signal-cobalt
  accent, Hanken Grotesk + JetBrains Mono).
- `imposition.js` — the imposition engine (`signatureOrder`, `buildSheetPlan`,
  `imposePdf`).
- `app.js` — the UI (file input, drag & drop, options, download).
- `binding-core.js` — hole positions, tool dimensions, module splits.
- `binding-parts.js` — the solids.
- `binding-figures.js` — the guide drawings (SVG).
- `binding-cad.js` / `binding-viewer.js` / `binding.js` — CAD worker, 3D view, UI.
- `vendor/occt-*.js` — OpenCascade + replicad, see `vendor/README.md`.
- `vendor/pdf-lib.min.js` — vendored [pdf-lib](https://pdflib.js.org/), loaded
  locally (no CDN needed).

Fonts load from Google Fonts when online; if offline, the page falls back to
system monospace/sans and stays fully functional.

### Optional: run a local server

Not required, but if you prefer serving over HTTP:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```
