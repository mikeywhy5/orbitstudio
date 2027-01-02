#!/usr/bin/env node
/* ==========================================================================
   Draw the homepage's isometric circuit board.

       node tools/build-circuit.js

   Writes the <svg> into index.html between the CIRCUIT_START and
   CIRCUIT_END markers. Hand-writing a few hundred isometric coordinates is
   not something anyone should do twice, so the geometry lives here as plan
   coordinates and the projection is done in code.

   Plan space is a flat board: x runs right-and-back, y runs left-and-back,
   z is height above the board. The projection is a true 2:1 isometric —

       screen x = (x - y) * cos(30)
       screen y = (x + y) * sin(30) - z

   Every face carries a class rather than a fill, so the stylesheet owns the
   palette and the lit states. Nothing here knows what colour anything is.
   ========================================================================== */
"use strict";

var fs = require("fs");
var path = require("path");

/* 38 degrees rather than the usual 30. The steeper the angle the more the
   board reads as something you are looking down at, which is what lets a
   run across it feel like travelling down the page instead of sideways
   across a shelf. */
var ANG = 38 * Math.PI / 180;
var COSA = Math.cos(ANG);            /* 0.788 */
var SINA = Math.sin(ANG);            /* 0.616 */

/* How far the board is turned in its own plane, in degrees. This is the
   other half of steepening the run: the camera angle above decides how far
   down you look, and this decides which way the board faces under it.

   With the 38 degree camera, a track along the board's x axis comes down
   at:

       turn  0  ->  38 deg        turn 25  ->  65 deg
       turn 10  ->  48 deg        turn 30  ->  71 deg
       turn 15  ->  54 deg        turn 40  ->  84 deg
       turn 20  ->  59 deg        turn 45  ->  90 deg, straight down

   45 would be exactly vertical and is also where it falls apart: the side
   of every box turns edge-on and collapses to nothing, so chips and
   capacitors flatten to single faces and the whole thing stops reading as
   something with depth. 30 is about as far as it goes while a box still
   looks like a box.

   Turned about the middle of the board rather than a corner, so the layout
   pivots where it sits instead of swinging off across the frame.

   It is done here, to the coordinates, and not with a CSS rotate on the
   finished drawing. Height is projected straight down the screen, so
   turning the plan leaves every vertical edge vertical and the parts go on
   standing up. Rotating the rendered image lays them all over instead. */
var SPIN = 30 * Math.PI / 180;
var SPIN_C = Math.cos(SPIN), SPIN_S = Math.sin(SPIN);
var SPIN_X = 150, SPIN_Y = 85;       /* BW / 2 and BD / 2 */

function iso(x, y, z) {
  var dx = x - SPIN_X, dy = y - SPIN_Y;
  var rx = SPIN_X + dx * SPIN_C - dy * SPIN_S;
  var ry = SPIN_Y + dx * SPIN_S + dy * SPIN_C;
  return [(rx - ry) * COSA, (rx + ry) * SINA - (z || 0)];
}

var out = [];          /* svg fragments, painted in the order pushed */
var pts = [];          /* every projected point, for working out the viewBox */

/* The viewBox is fitted to everything pts holds, and the SVG is drawn at a
   fixed width — so anything recorded that sits far outside the board makes
   the box wider and shrinks the board to fit inside it. The machine now
   stands well off the board at the end of the run, and recording it cost
   a third of the board's size.

   So recording is a switch. Off, a thing still draws (.pcb is overflow:
   visible) but has no say in how the board is framed. */
var recording = true;

function p(x, y, z) {
  var q = iso(x, y, z);
  if (recording) pts.push(q);
  return q[0].toFixed(1) + "," + q[1].toFixed(1);
}

/* Same projection, but the point is not recorded. The viewBox is fitted
   to everything pts holds, so anything meant to sit OUTSIDE the box — the
   run's overrun, which leaves the board entirely — has to be placed with
   this instead, or the box grows to contain it and the whole board shrinks
   to fit. .pcb is overflow: visible, so it still draws. */
function pq(x, y, z) {
  var q = iso(x, y, z);
  return q[0].toFixed(1) + "," + q[1].toFixed(1);
}

function poly(cls, coords) {
  out.push('<polygon class="' + cls + '" points="' + coords.join(" ") + '"/>');
}

/* A box standing on the board. Three faces are visible from this angle:
   the top, and the two sides facing the camera. Painter's order only works
   if boxes are emitted back-to-front, which is what sortDepth below does. */
function box(o) {
  var x = o.x, y = o.y, w = o.w, d = o.d, h = o.h;
  var z = o.z || 0, k = o.cls || "", id = o.id ? ' data-part="' + o.id + '"' : "";
  var g = [];

  g.push('<polygon class="pcb-f pcb-f--r ' + k + '" points="' +
    [p(x + w, y, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x + w, y, z + h)].join(" ") + '"/>');
  g.push('<polygon class="pcb-f pcb-f--l ' + k + '" points="' +
    [p(x, y + d, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x, y + d, z + h)].join(" ") + '"/>');
  g.push('<polygon class="pcb-f pcb-f--t ' + k + '" points="' +
    [p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)].join(" ") + '"/>');

  /* The lid: a flat plate inset on the top face, no sides of its own. Most
     packages have one and it is most of what makes a box read as a chip. */
  if (o.lid) {
    var m = o.lid;
    g.push('<polygon class="pcb-f pcb-f--t pcb-lid ' + k + '" points="' +
      [p(x + m, y + m, z + h), p(x + w - m, y + m, z + h),
       p(x + w - m, y + d - m, z + h), p(x + m, y + d - m, z + h)].join(" ") + '"/>');
  }

  /* Silkscreen. A couple of fine lines where the part number would be
     printed. Illegible at this size, which is exactly how a part number
     looks on a board photographed from this far away — what registers is
     that something is written there. */
  if (o.marks) {
    for (var mi = 0; mi < o.marks; mi++) {
      var my = y + d * (0.42 + mi * 0.17);
      var mx0 = x + w * (mi === 0 ? 0.3 : 0.36), mx1 = x + w * (mi === 0 ? 0.72 : 0.64);
      g.push('<polygon class="pcb-silk" points="' +
        [p(mx0, my, z + h), p(mx1, my, z + h),
         p(mx1, my + d * 0.045, z + h), p(mx0, my + d * 0.045, z + h)].join(" ") + '"/>');
    }
  }

  /* Pin one. Every chip has a mark at the corner the numbering starts from,
     and its absence is one of those things that reads as wrong before it
     reads as missing. */
  if (o.dot) {
    var q = iso(x + o.dot, y + o.dot, z + h);
    if (recording) pts.push(q);
    g.push('<ellipse class="pcb-dot" cx="' + q[0].toFixed(1) + '" cy="' +
           q[1].toFixed(1) + '" rx="1.6" ry="0.95"/>');
  }

  var st = o.style ? ' style="' + o.style + '"' : "";
  out.push('<g class="pcb-box ' + k + '"' + id + st + '>' + g.join("") + "</g>");
}

/* A solder pad: flat on the board, no height, so it is printed rather than
   built. Goes straight into the output at the point it is called, which is
   before any part is drawn, so pins sit on top of their pads. */
function solderPad(x, y, w, d) {
  out.push('<polygon class="pcb-pad" points="' +
    [p(x, y, BH), p(x + w, y, BH), p(x + w, y + d, BH), p(x, y + d, BH)].join(" ") + '"/>');
}

/* A run of board trace through plan points, at a fixed height. */
function trace(points, cls, z) {
  var d = points.map(function (q, i) {
    return (i ? "L" : "M") + p(q[0], q[1], z == null ? 1.2 : z);
  }).join(" ");
  out.push('<path class="' + (cls || "pcb-trace") + '" d="' + d + '" />');
  return d;
}

/* ---------------------------------------------------------------------- */
/* the board                                                              */
/* ---------------------------------------------------------------------- */

var BW = 300, BD = 170, BH = 4;       /* plan width, depth, thickness */

box({ x: 0, y: 0, w: BW, d: BD, h: BH, cls: "pcb-board" });

/* ---------------------------------------------------------------------- */
/* the route the power takes                                              */
/* ---------------------------------------------------------------------- */

/* Four stops on one diagonal. In this projection a point moves down the
   screen as x and y rise together, so a run that steps along x and then
   along y into each part descends steadily across the board — which is the
   shape the camera follows. */
var STOPS = [
  { id: "plan",   x: 52,  y: 124, label: "Plan" },
  { id: "design", x: 112, y: 96,  label: "Design" },
  { id: "build",  x: 176, y: 66,  label: "Build" },
  /* Out at the far end of the run, well off the board. The line travels
     some 670px past the last chip and the camera goes with it, so leaving
     the machine back on the board meant arriving nowhere — the board was
     out of frame before the line had finished and the last thing on screen
     was bare ground.

     It stands on a pad of its own out here. -93 leaves 40 units of line
     still running past it, so the power reaches the machine and carries
     on rather than stopping dead at it. */
  { id: "launch", x: 242, y: -93, label: "Launch" }
];

var SOURCE = { x: 8, y: 146 };

/* Right-angled jogs between stops, the way a real board is routed. */
var route = [[SOURCE.x, SOURCE.y]];
STOPS.forEach(function (s) {
  var last = route[route.length - 1];
  route.push([s.x, last[1]]);        /* run along x */
  route.push([s.x, s.y]);            /* then along y into the part */
});

/* Past the machine and away. The run used to stop dead on Launch, which
   made the last stage look like a wall rather than a departure — the point
   of it is that the site goes out into the world, so the power leaves the
   board rather than arriving at a full stop.

   It carries straight on in the direction it was already going, which on
   this projection is almost due right across the screen — 1.08 across for
   every unit, which at this scale is about 4.2 screen pixels.

   159 units is therefore some 670px of travel: 26 of them hidden behind
   the machine, a few more crossing the board's edge at y = 0, and the rest
   out over open ground. The camera goes with it, so the length here and
   the pan in css/circuit.css are two halves of one number — change this
   and the pan has to be measured again. */
var OVERRUN = 159;
var LAST = STOPS[STOPS.length - 1];
route.push([LAST.x, LAST.y - OVERRUN]);

/* A second supply, dropping in from the top edge of the board and joining
   the main run exactly where it reaches the computer. Both are drawn from
   the same moment; this one is shorter, so js/circuit.js paces it to land
   on the junction at the same instant the long way round gets there.

   It ends on the computer's own plan coordinates rather than near them, so
   the two lines finish on one point and the join is a join. */
var FEED = [
  [60,   4, BH + 0.6],
  [60,  30, BH + 0.6],
  [176, 30, BH + 0.6],
  [176, 66, BH + 0.6]
];

/* ---------------------------------------------------------------------- */
/* decoration: other traces and pads, so the board is not one lonely wire  */
/* ---------------------------------------------------------------------- */

var DECO = [
  [[20, 30], [90, 30], [90, 62], [140, 62]],
  [[150, 12], [150, 44], [210, 44]],
  [[30, 96], [30, 60], [66, 60]],
  [[120, 150], [190, 150], [190, 112], [250, 112]],
  [[258, 86], [282, 86], [282, 140]],
  [[70, 158], [140, 158]],
  [[208, 152], [208, 126]],
  [[96, 16], [128, 16]]
];
DECO.forEach(function (r) { trace(r, "pcb-trace pcb-trace--faint"); });

/* vias, in a loose scatter rather than a grid */
var VIA = [[44, 42], [62, 44], [118, 30], [134, 36], [166, 20], [228, 58],
           [246, 96], [268, 120], [96, 112], [78, 136], [154, 128], [196, 90],
           [212, 140], [36, 112], [286, 60], [104, 146]];
VIA.forEach(function (v) {
  var q = iso(v[0], v[1], BH);
  pts.push(q);
  out.push('<ellipse class="pcb-via" cx="' + q[0].toFixed(1) + '" cy="' +
           q[1].toFixed(1) + '" rx="2.2" ry="1.3"/>');
});

/* ---------------------------------------------------------------------- */
/* parts                                                                   */
/* ---------------------------------------------------------------------- */

/* Sorted back to front before drawing: in an isometric view the thing with
   the smaller x+y is further away and has to be painted first, or a near
   part ends up behind a far one. */
var parts = [];
function part(o) { parts.push(o); }

/* where the second supply drops onto the board */
part({ x: 55, y: -2, w: 11, d: 13, h: 9, z: BH, cls: "pcb-part pcb-part--conn", id: "feed" });
part({ x: 127, y: 0.5, w: 2.6, d: 8, h: 11, z: BH, cls: "pcb-part pcb-part--pin" });
part({ x: 131.5, y: 0.5, w: 2.6, d: 8, h: 11, z: BH, cls: "pcb-part pcb-part--pin" });

/* the power connector the run starts from */
part({ x: 2, y: 138, w: 14, d: 18, h: 15, z: BH, cls: "pcb-part pcb-part--conn", id: "source" });
part({ x: 4, y: 141, w: 3, d: 12, h: 19, z: BH, cls: "pcb-part pcb-part--pin" });
part({ x: 9, y: 141, w: 3, d: 12, h: 19, z: BH, cls: "pcb-part pcb-part--pin" });

/* a chip at each stop, growing as the work does */
/* Flat, because chips are flat. These were nearly cubes, which is the one
   proportion that stops a box reading as a package however many pins are
   hung off it — a real QFP is a wafer a couple of millimetres thick on a
   body twenty across. The board keeps its skyline from the capacitors and
   the heatsink, which are genuinely that tall. */
var CHIP = [
  { w: 22, d: 22, h: 4.5, pins: 10 },
  { w: 26, d: 26, h: 5.5, pins: 12 },
  { w: 30, d: 30, h: 7,   pins: 14 }
];
STOPS.slice(0, 3).forEach(function (s, i) {
  var c = CHIP[i];
  var x0 = s.x - c.w / 2, y0 = s.y - c.d / 2;
  part({ x: x0, y: y0, w: c.w, d: c.d, h: c.h, z: BH,
         cls: "pcb-part pcb-chip", id: s.id,
         lid: Math.max(2.5, c.w * 0.16), dot: Math.max(3, c.w * 0.13), marks: 2 });

  /* Pins on all four sides, fine and many. Six fat legs a side reads as a
     connector; it is the pitch that reads as a chip. Each one sits on a
     solder pad printed on the board, which is drawn flat and before the
     parts so the lead lands on it rather than floating. */
  var PINS = c.pins, LEAD = 3.2, PW = Math.max(0.8, c.w / PINS * 0.46);
  for (var n = 0; n < PINS; n++) {
    var t = (n + 0.5) / PINS;
    var px = x0 + c.w * t - PW / 2;
    var py = y0 + c.d * t - PW / 2;

    solderPad(px - 0.4, y0 + c.d,        PW + 0.8, LEAD + 0.6);
    solderPad(px - 0.4, y0 - LEAD - 0.6, PW + 0.8, LEAD + 0.6);
    solderPad(x0 + c.w,        py - 0.4, LEAD + 0.6, PW + 0.8);
    solderPad(x0 - LEAD - 0.6, py - 0.4, LEAD + 0.6, PW + 0.8);

    part({ x: px, y: y0 + c.d,  w: PW, d: LEAD, h: 0.9, z: BH, cls: "pcb-part pcb-pin" });
    part({ x: px, y: y0 - LEAD, w: PW, d: LEAD, h: 0.9, z: BH, cls: "pcb-part pcb-pin" });
    part({ x: x0 + c.w, y: py,  w: LEAD, d: PW, h: 0.9, z: BH, cls: "pcb-part pcb-pin" });
    part({ x: x0 - LEAD, y: py, w: LEAD, d: PW, h: 0.9, z: BH, cls: "pcb-part pcb-pin" });
  }
});

/* The last stop is the machine the finished site comes up on. */
var L = STOPS[3];

/* The machine is off the board now, so it is given something to stand on:
   a slab of the same stuff, sized to clear the screen's own footprint
   (52 deep about L) with a margin. Drawn as a part so it takes its turn in
   the painter sort rather than being laid over something it is behind. */
part({ x: L.x - 32, y: L.y - 34, w: 64, d: 68, h: BH, cls: "pcb-board", offBoard: true });

part({ x: L.x - 22, y: L.y - 16, w: 44, d: 32, h: 4, z: BH, cls: "pcb-part pcb-desk", offBoard: true });
part({ x: L.x - 5, y: L.y - 3, w: 10, d: 10, h: 16, z: BH + 4, cls: "pcb-part pcb-stand", offBoard: true });
/* The screen: a thin upright slab, drawn last so it stands over its foot.

   Thin across x and wide across y, which is the opposite way round from
   how it started. With the board turned, the face whose normal runs along
   +y is the one that has gone edge-on, and a monitor seen edge-on is a
   blade. The +x face is the one still square to the camera, so the glass
   is put on that side instead. */
part({ x: L.x - 2, y: L.y - 26, w: 3.5, d: 52, h: 34, z: BH + 20,
       cls: "pcb-part pcb-screen", id: "launch", offBoard: true });

/* ---------------------------------------------------------------------- */
/* the page that gets built on the Build chip                             */
/* ---------------------------------------------------------------------- */

/* The run pauses at the corner and a computer assembles here, a piece at
   a time: desk, tower, stand, screen, keyboard. It is the Build stage made
   literal — the thing the whole board is for.

   On open board rather than on the Build chip. It was on the chip first,
   and on top of a part that is already busy with pins and a lid it read as
   clutter rather than as a thing being made. This patch was chosen by
   searching the plan for somewhere genuinely clear: nothing solid within
   it, the nearest via four units off, the run well clear.

   The screen is thin across x and wide across y, the same way round as the
   machine at the end of the line — with the board turned, the face whose
   normal runs along +y has gone edge-on, and a screen seen edge-on is a
   blade. The +x face is the one still square to the camera.

   Each piece carries its own index in --w, and css/circuit.css fades them
   in one after another as --wb crosses it. */
/* The machine at the end of the line, every dimension taken to 78% — a
   34.3 x 25 desk against its 44 x 32, and so on down. Same machine, same
   proportions, read as standing further off. At full size it was too
   heavy for this spot; below about 65% it stops reading as the same
   object. The tower and the keyboard are the two extra pieces, so there
   are five things to arrive rather than three.

   Positioned so it does not stand in front of the run. It is 34 units
   tall, so its silhouette projects UP the screen and hides whatever is
   behind it on the board — at 235,101 that was four segments: the last
   of the approach, the leg into the corner, and the feed joining it.
   Clearance here is measured against the drawn paths' true silhouettes,
   not a bounding box: the screen is a thin plane and a box test says it
   covers far more than it does.

   It is also bounded by where it can be SEEN. It stands 84 svg units
   tall once the screen is up, and the pieces start landing at p 0.46,
   when the visible band is svg y 44 to 248. This sits at 163 to 247 —
   clear of every path and still arriving whole, with nothing to spare
   at the bottom. Further left and down does exist, but the nearest such
   spot bottoms out at svg 275 and would not be in frame until p 0.56,
   most of the way through the pause. */
var CX = 241, CY = 119;
var CZ = BH;

[ { x: -17.2, y: -12.5, w: 34.3, d: 25,   h: 3.1,  z: CZ,        cls: "pcb-desk"   },
  { x: -14,   y: -7.8,  w: 6.2,  d: 7.8,  h: 9.4,  z: CZ + 3.1,  cls: "pcb-part"   },
  { x: -3.9,  y: -2.3,  w: 7.8,  d: 7.8,  h: 12.5, z: CZ + 3.1,  cls: "pcb-stand"  },
  { x: -1.6,  y: -20.3, w: 2.7,  d: 40.6, h: 26.5, z: CZ + 15.6, cls: "pcb-screen" },
  { x: 6.2,   y: -6.2,  w: 6.2,  d: 12.5, h: 1.6,  z: CZ + 3.1,  cls: "pcb-part"   }
].forEach(function (b, i) {
  part({ x: CX + b.x, y: CY + b.y, w: b.w, d: b.d, h: b.h, z: b.z,
         cls: "pcb-part " + b.cls + " pcb-web", style: "--w:" + i });
});

/* capacitors and small parts for texture */
var SMALL = [
  /* capacitors: the tall cans that give a board its skyline */
  [100, 52, 9, 9, 26], [76, 32, 7, 7, 19], [140, 48, 8, 8, 22],
  [196, 18, 9, 9, 28], [262, 66, 8, 8, 24], [30, 92, 8, 8, 20],
  /* 88,30 and not 222,96: the machine built during the pause stands where
     this used to, and it is a texture part, so it moved rather than went. */
  [166, 124, 9, 9, 17], [88, 30, 7, 7, 15],
  /* flat surface-mount parts, for texture between them */
  [88, 148, 9, 5, 3], [152, 140, 9, 5, 3], [34, 70, 5, 9, 3],
  [246, 138, 5, 9, 3], [118, 126, 8, 4, 2.5], [276, 34, 6, 10, 3],
  [206, 146, 7, 4, 2.5], [58, 58, 4, 8, 3], [128, 16, 8, 4, 2.5],
  /* a heatsink: a row of fins beside the biggest chip */
  [192, 52, 3, 20, 14], [197, 52, 3, 20, 14], [202, 52, 3, 20, 14],
  [207, 52, 3, 20, 14],
  /* Out on the far side. An empty top reads as an unfinished drawing
     rather than as space. */
  [26, 14, 12, 12, 16], [48, 22, 7, 7, 21], [84, 8, 10, 10, 13],
  [116, 22, 6, 6, 18], [146, 6, 14, 9, 9], [174, 14, 7, 7, 23],
  [206, 4, 9, 9, 12], [236, 16, 6, 6, 19], [262, 8, 11, 7, 8],
  [286, 18, 6, 10, 14], [76, 4, 5, 9, 3], [132, 32, 8, 4, 2.5],
  [252, 40, 4, 8, 3]
];
SMALL.forEach(function (s) {
  part({ x: s[0], y: s[1], w: s[2], d: s[3], h: s[4], z: BH,
         cls: "pcb-part " + (s[4] > 5 ? "pcb-cap" : "pcb-smd") });
});

parts.sort(function (a, b) { return (a.x + a.y) - (b.x + b.y); });
parts.forEach(function (b) {
  recording = !b.offBoard;
  box(b);
  recording = true;
});

/* ---------------------------------------------------------------------- */
/* the live run, over the top of everything it passes                      */
/* ---------------------------------------------------------------------- */

var runD = route.map(function (q, i) {
  /* Anything past the board's edge — the machine's stop and the overrun
     beyond it — draws but is not allowed to size the box. The test is the
     geometry, not the index: the board starts at y = 0, so a point above
     that is off it. */
  var off = q[1] < 0;
  var at = (off ? pq : p)(q[0], q[1], BH + 0.6);
  return (i ? "L" : "M") + at;
}).join(" ");

var feedD = FEED.map(function (q, i) {
  return (i ? "L" : "M") + p(q[0], q[1], q[2]);
}).join(" ");

out.push('<path class="pcb-run" d="' + runD + '"/>');
out.push('<path class="pcb-run" d="' + feedD + '"/>');

/* Everything from here goes into a second <svg> laid over the first.

   The reason is paint, not tidiness. The dash offset on the live runs
   changes every frame of the scroll, and a change anywhere inside an SVG
   re-rasterises that SVG — which, in one element, means re-drawing every
   face of the board across fifteen hundred pixels, every frame. Split in
   two, the board is painted once and only moved after that, and the few
   things that actually change sit on their own. */
var liveOut = [];

/* The glow is a second, wider, softer stroke rather than an SVG filter on
   the first. A filter on a path this long is re-rasterised every frame the
   dash offset moves; two plain strokes are not. */
liveOut.push('<path class="pcb-live pcb-live--glow" id="pcb-live-glow" d="' + runD + '"/>');
liveOut.push('<path class="pcb-live pcb-live--core" id="pcb-live" d="' + runD + '"/>');
liveOut.push('<path class="pcb-live pcb-live--glow" id="pcb-feed-glow" d="' + feedD + '"/>');
liveOut.push('<path class="pcb-live pcb-live--core" id="pcb-feed" d="' + feedD + '"/>');

/* The same route again, in the merge colour, laid over the reds and drawn
   only from
   the junction onwards. Past the point where the second supply arrives the
   run is carrying both, and it changes colour to say so.

   An overlay rather than a second, shorter path: the join is a fraction
   along the route, not a vertex, so there is no clean place to cut one
   path into two. It is drawn wider than the reds it covers, or their
   antialiased edges show through along the seam. */
liveOut.push('<path class="pcb-live pcb-merge--glow" id="pcb-merge-glow" d="' + runD + '"/>');
liveOut.push('<path class="pcb-live pcb-merge--core" id="pcb-merge" d="' + runD + '"/>');

/* The head's trail: three strokes of one light blue on the same path,
   all spanning the same stretch, each a different width.

   The fade along the length is a real gradient, not a stack of bands.
   That is possible here and nowhere else on this path: everything past
   the corner is ONE straight leg — (242,66) to (242,-93) to (242,-133),
   all at x 242 — so a linear gradient drawn from the tail point to the
   head point follows the line exactly. The script sets those two points
   every frame. Anywhere before the corner the path turns and this would
   come adrift, which is the other reason the trail starts there.

   The width taper comes from the three stops profiles: the narrow one
   runs the whole length, the wider two stay at zero until late, so they
   only swell near the head. Widths cannot vary along one stroke, so the
   swelling has to be made of strokes that start later. */
liveOut.push('<defs>' +
  '<linearGradient id="pcb-trail-a" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0" stop-color="#8fe3ff" stop-opacity="0"/>' +
    '<stop offset="1" stop-color="#8fe3ff" stop-opacity=".34"/>' +
  '</linearGradient>' +
  '<linearGradient id="pcb-trail-b" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0" stop-color="#8fe3ff" stop-opacity="0"/>' +
    '<stop offset=".45" stop-color="#8fe3ff" stop-opacity="0"/>' +
    '<stop offset="1" stop-color="#8fe3ff" stop-opacity=".26"/>' +
  '</linearGradient>' +
  '<linearGradient id="pcb-trail-c" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0" stop-color="#8fe3ff" stop-opacity="0"/>' +
    '<stop offset=".72" stop-color="#8fe3ff" stop-opacity="0"/>' +
    '<stop offset="1" stop-color="#8fe3ff" stop-opacity=".22"/>' +
  '</linearGradient>' +
'</defs>');
["a", "b", "c"].forEach(function (k, ti) {
  liveOut.push('<path class="pcb-trail pcb-trail--' + k +
               '" id="pcb-trail-' + ti + '" d="' + runD + '"/>');
});

/* The head of each run glows. Two circles rather than one: a wide halo
   filled with a radial gradient that fades to nothing at its rim, and the
   bright tip itself on top of it.

   A gradient rather than an SVG filter, and that is the whole reason this
   layer exists. A filter on anything in here is re-rasterised every frame
   the dash offset moves — the same cost the live run was split out of the
   board to avoid. A gradient fill is just a fill.

   Drawn before the tips so the tips sit over their own glow. */
liveOut.push('<defs>' +
  '<radialGradient id="pcb-halo-blue">' +
    '<stop offset="0" stop-color="#bdefff" stop-opacity=".95"/>' +
    '<stop offset=".35" stop-color="#6fd3f7" stop-opacity=".5"/>' +
    '<stop offset=".7" stop-color="#2f93d4" stop-opacity=".16"/>' +
    '<stop offset="1" stop-color="#2f93d4" stop-opacity="0"/>' +
  '</radialGradient>' +
  '<radialGradient id="pcb-halo-red">' +
    '<stop offset="0" stop-color="#ffc2ca" stop-opacity=".9"/>' +
    '<stop offset=".35" stop-color="#ff8b9c" stop-opacity=".45"/>' +
    '<stop offset=".7" stop-color="#ff6275" stop-opacity=".14"/>' +
    '<stop offset="1" stop-color="#ff6275" stop-opacity="0"/>' +
  '</radialGradient>' +
'</defs>');

liveOut.push('<circle class="pcb-halo" id="pcb-halo" r="11" cx="0" cy="0"/>');
liveOut.push('<circle class="pcb-halo" id="pcb-feed-halo" r="8" cx="0" cy="0"/>');

/* a marker at the head of each run */
/* The send-off ring. Sits below the spark in paint order so the spark
   stays the brightest thing at the corner while the ring travels out
   from under it. Parked at 0,0 with no radius until the script places
   it — the animation supplies the radius. */
liveOut.push('<circle class="pcb-ring" id="pcb-ring" r="0" cx="0" cy="0"/>');
liveOut.push('<circle class="pcb-spark" id="pcb-spark" r="3.4" cx="0" cy="0"/>');
liveOut.push('<circle class="pcb-spark" id="pcb-feed-spark" r="3.4" cx="0" cy="0"/>');

/* Where each stop sits on screen, so js/circuit.js can light a part and
   pace the run without deriving the projection a second time. */
var marks = STOPS.map(function (st) {
  var q = iso(st.x, st.y, BH);
  return { id: st.id, label: st.label, x: +q[0].toFixed(1), y: +q[1].toFixed(1) };
});

/* ---------------------------------------------------------------------- */
/* viewBox from what was actually drawn                                    */
/* ---------------------------------------------------------------------- */

var xs = pts.map(function (q) { return q[0]; });
var ys = pts.map(function (q) { return q[1]; });
var pad = 14;
var minX = Math.min.apply(null, xs) - pad, maxX = Math.max.apply(null, xs) + pad;
var minY = Math.min.apply(null, ys) - pad, maxY = Math.max.apply(null, ys) + pad;
var vb = [minX, minY, maxX - minX, maxY - minY].map(function (n) { return n.toFixed(1); }).join(" ");

/* ---------------------------------------------------------------------- */
/* banding, so the board can build itself                                  */
/* ---------------------------------------------------------------------- */

/* out[] is already in the order the board has to be drawn: the slab, then
   its traces and pads and vias, then every part back-to-front by x + y,
   then the two power runs last. That is also the order a board is made in,
   so slicing it into consecutive bands and bringing them in one after
   another reads as the thing assembling rather than as an effect laid on
   top of it.

   Consecutive slices, so the painter order inside is untouched and the
   finished board is identical to before. A <g> with no attributes of its
   own changes nothing about how its contents render. */
var BANDS = 16;
var perBand = Math.ceil(out.length / BANDS);
var banded = [];
for (var bi = 0; bi * perBand < out.length; bi++) {
  var slice = out.slice(bi * perBand, (bi + 1) * perBand);
  if (!slice.length) continue;
  banded.push('<g class="pcb-band" style="--b:' + bi + '">\n' + slice.join("\n") + "\n</g>");
}

/* Two elements, same viewBox, stacked by the stylesheet so their
   coordinate spaces line up exactly. */
var svg =
  '<svg class="pcb pcb--art" id="pcb" viewBox="' + vb + '" aria-hidden="true" ' +
  'preserveAspectRatio="xMidYMid meet" ' +
  "data-stops='" + JSON.stringify(marks) + "'>\n" +
  banded.join("\n") + "\n</svg>\n" +
  '<svg class="pcb pcb--live" viewBox="' + vb + '" aria-hidden="true" ' +
  'preserveAspectRatio="xMidYMid meet">\n' +
  liveOut.join("\n") + "\n</svg>";

/* ---------------------------------------------------------------------- */

var INDEX = path.join(__dirname, "..", "index.html");
var html = fs.readFileSync(INDEX, "utf8");
var S = "<!-- CIRCUIT_START -->", E = "<!-- CIRCUIT_END -->";
var a = html.indexOf(S), b = html.indexOf(E);
if (a < 0 || b < 0) {
  console.error("index.html has no CIRCUIT_START / CIRCUIT_END markers.");
  process.exit(1);
}
html = html.slice(0, a + S.length) + "\n" + svg + "\n      " + html.slice(b);
fs.writeFileSync(INDEX, html);

console.log("Drew the board into index.html.");
console.log("  viewBox " + vb);
console.log("  " + parts.length + " parts, " + DECO.length + " decorative runs, " + VIA.length + " vias");
console.log("  artwork " + out.length + " shapes in " + banded.length + " bands, live layer " + liveOut.length + " shapes");
console.log("  stops: " + marks.map(function (m) { return m.label + " (" + m.x + "," + m.y + ")"; }).join("  "));
