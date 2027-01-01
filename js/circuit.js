/* ==========================================================================
   The homepage board: turning scroll into one number.

   Everything the section does — the camera slide, the line drawing itself,
   which stage is open — hangs off a single value between 0 and 1 published
   as the custom property --p. The stylesheet does the rest.

   What this file deliberately does not do is read layout during a scroll.
   The section's geometry is measured once, and again on resize; a scroll
   only reads window.scrollY, which is free.
   ========================================================================== */
/* ==========================================================================
   The bar over the hero.

   While the header is still within the blue, it has nothing behind it: the
   ground shows straight through. It only becomes a bar once the hero has
   been left behind and there is content that would otherwise slide under
   it unreadably.

   Kept out of the block below on purpose — that one bails under reduced
   motion and on narrow windows, and the header still has to do this in both
   of those cases.
   ========================================================================== */
(function () {
  "use strict";

  var rig = document.getElementById("rig");
  var header = document.getElementById("siteheader");
  if (!rig || !header) return;

  var until = 0;

  function measure() {
    /* Published so the stylesheet can pull the hero up under the header by
       exactly the bar's height, rather than by a number guessed here and
       forgotten when the bar changes. */
    document.documentElement.style.setProperty("--hdr", header.offsetHeight + "px");

    /* The point at which the bottom of the hero reaches the bottom of the
       header. Past that the header has real content behind it. */
    until = rig.getBoundingClientRect().top + window.scrollY +
            rig.offsetHeight - header.offsetHeight;
  }

  var ticking = false;
  function check() {
    ticking = false;
    header.classList.toggle("is-clear", window.scrollY < until);
  }

  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(check); }
  }, { passive: true });

  var t = null;
  window.addEventListener("resize", function () {
    clearTimeout(t);
    t = setTimeout(function () { measure(); check(); }, 150);
  }, { passive: true });

  measure();
  check();
})();

(function () {
  "use strict";

  var rig = document.getElementById("rig");
  if (!rig) return;

  /* Without this the page is the no-script view: a still board, every stage
     open, no pin. That is a reasonable page, so there is no hurry to leave
     it if the browser cannot do better. */
  var reduced = window.matchMedia &&
                window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return;

  var svg = document.getElementById("pcb");
  var live = document.getElementById("pcb-live");
  var glow = document.getElementById("pcb-live-glow");
  var spark = document.getElementById("pcb-spark");
  var steps = [].slice.call(rig.querySelectorAll(".rig__step"));
  if (!svg || !live || !steps.length) return;

  /* Below this the section is not pinned — the stylesheet lays it out as a
     picture with a list under it, and driving a camera that is not there
     would be a waste of every frame. */
  var PIN_FROM = 901;
  /* null, not false: the first setMode() has to take a branch whichever way
     it decides, and starting at false meant a narrow first load matched
     "no change" and did nothing — leaving the run drawn but every part it
     passes unlit. */
  var pinned = null;

  /* ------------------------------------------------------------------
     The route, and where along it each stage sits.
     ------------------------------------------------------------------ */
  var LEN = live.getTotalLength();
  live.style.strokeDasharray = LEN;
  glow.style.strokeDasharray = LEN;

  /* The second supply. Shorter than the main run, and it has to arrive at
     the junction at the same moment, so it is paced against the fraction of
     the main run that reaches the computer rather than against the clock. */
  var feed = document.getElementById("pcb-feed");
  var feedGlow = document.getElementById("pcb-feed-glow");
  var feedSpark = document.getElementById("pcb-feed-spark");
  var FEEDLEN = feed ? feed.getTotalLength() : 0;
  if (feed) { feed.style.strokeDasharray = FEEDLEN; feedGlow.style.strokeDasharray = FEEDLEN; }
  var feedPart = svg.querySelector('[data-part="feed"]');

  var stops = [];
  try { stops = JSON.parse(svg.dataset.stops || "[]"); } catch (err) { stops = []; }

  /* The corner the run turns. Measured the same way the stops are, so the
     camera changes direction at the exact point the line does rather than
     at a fraction someone guessed. */
  /* How far along the run each stop is, as a fraction. Found by walking the
     path once and keeping the nearest point to each stop, which is steadier
     than assuming the stops are evenly spaced — they are not. */
  function measureStops() {
    var SAMPLES = 400;
    var best = stops.map(function () { return { d: Infinity, t: 0 }; });
    for (var i = 0; i <= SAMPLES; i++) {
      var t = i / SAMPLES;
      var pt = live.getPointAtLength(t * LEN);
      for (var n = 0; n < stops.length; n++) {
        var dx = pt.x - stops[n].x, dy = pt.y - stops[n].y;
        var d = dx * dx + dy * dy;
        if (d < best[n].d) { best[n].d = d; best[n].t = t; }
      }
    }
    return best.map(function (b) { return b.t; });
  }

  var stopAt = measureStops();

  /* The parts that light up, in the same order as the stops. */
  var parts = stops.map(function (s) {
    return svg.querySelector('[data-part="' + s.id + '"]');
  });
  var source = svg.querySelector('[data-part="source"]');

  /* ------------------------------------------------------------------
     Geometry, measured off the scroll path.
     ------------------------------------------------------------------ */
  var top = 0, span = 1;

  function measure() {
    var box = rig.getBoundingClientRect();
    top = box.top + window.scrollY;
    /* The run is over once the sticky stage reaches the bottom of the
       section, which is one viewport short of its height. */
    span = Math.max(1, rig.offsetHeight - window.innerHeight);
  }

  /* ------------------------------------------------------------------
     One frame.
     ------------------------------------------------------------------ */
  var lastP = -1;
  var lastAt = -1;

  function draw() {
    ticking = false;
    if (!pinned) return;

    var raw = (window.scrollY - top) / span;
    var p = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    if (Math.abs(p - lastP) < 0.0005) return;
    lastP = p;

    rig.style.setProperty("--p", p.toFixed(4));

    /* The hero holds the screen for the first stretch, then leaves. The run
       of power is mapped onto what is left, so the line does not finish
       before the last stage has been read. */
    /* The hero holds the screen at the start, and the last stage needs a
       stretch of its own at the end — the machine is the point of the whole
       run and it cannot light up on the final pixel of scroll. So the line
       is drawn over the middle: nothing until HOLD, finished by FINISH, and
       what is left after that is dwell on the last stage. */
    var HOLD = 0.10, FINISH = 0.82;
    var t = p <= HOLD ? 0 : (p - HOLD) / (1 - HOLD);
    t = t / FINISH;
    if (t > 1) t = 1;

    rig.classList.toggle("is-past", p > 0.055);

    live.style.strokeDashoffset = (LEN * (1 - t)).toFixed(1);
    glow.style.strokeDashoffset = (LEN * (1 - t)).toFixed(1);

    /* joinAt is how far along the main run the computer is. Dividing by it
       stretches the feed's own progress so the two heads meet there rather
       than one idling while the other catches up. */
    if (feed) {
      var joinAt = stopAt.length > 2 ? stopAt[2] : 1;
      var tf = joinAt > 0 ? Math.min(1, t / joinAt) : 1;
      feed.style.strokeDashoffset = (FEEDLEN * (1 - tf)).toFixed(1);
      feedGlow.style.strokeDashoffset = (FEEDLEN * (1 - tf)).toFixed(1);
      if (feedPart) feedPart.classList.toggle("is-live", tf > 0.001);

      if (feedSpark) {
        if (tf > 0.002 && tf < 0.999) {
          var fp = feed.getPointAtLength(tf * FEEDLEN);
          feedSpark.setAttribute("cx", fp.x.toFixed(1));
          feedSpark.setAttribute("cy", fp.y.toFixed(1));
          feedSpark.style.opacity = "1";
        } else {
          feedSpark.style.opacity = "0";
        }
      }
    }

    if (source) source.classList.toggle("is-live", t > 0.001);

    /* The head of the line, so there is something to follow. */
    if (spark) {
      if (t > 0.002 && t < 0.999) {
        var pt = live.getPointAtLength(t * LEN);
        spark.setAttribute("cx", pt.x.toFixed(1));
        spark.setAttribute("cy", pt.y.toFixed(1));
        spark.style.opacity = "1";
      } else {
        spark.style.opacity = "0";
      }
    }

    /* Which stage is open: the last one the power has reached. */
    var at = -1;
    for (var i = 0; i < stopAt.length; i++) {
      if (parts[i]) parts[i].classList.toggle("is-live", t >= stopAt[i] - 0.004);
      if (t >= stopAt[i] - 0.004) at = i;
    }
    if (at < 0) at = 0;

    if (at !== lastAt) {
      lastAt = at;
      steps.forEach(function (el, i) {
        el.classList.toggle("is-at", i === at);
        el.classList.toggle("is-done", i < at);
        /* Done ones read as full, ones not reached as empty, so moving
           back up the page leaves nothing half-drawn behind. */
        if (i !== at) el.style.setProperty("--fill", i < at ? "1" : "0");
      });
    }

    /* How far through this one stage the run has got, which is what the
       rail under the open number fills to. The stages are not evenly
       spaced along the route, so each one is measured against its own
       start and the next one's — or against the end of the run, for the
       last, which has nothing after it. */
    var from = stopAt[at];
    var to = at + 1 < stopAt.length ? stopAt[at + 1] : 1;
    var within = to > from ? (t - from) / (to - from) : 1;
    if (within < 0) within = 0;
    if (within > 1) within = 1;
    steps[at].style.setProperty("--fill", within.toFixed(3));
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(draw);
  }

  /* ------------------------------------------------------------------
     Turning the whole thing on, and off again when the window is too
     narrow for it.
     ------------------------------------------------------------------ */
  function setMode() {
    var want = window.innerWidth >= PIN_FROM;
    if (want === pinned) { if (pinned) { measure(); lastP = -1; draw(); } return; }
    pinned = want;

    if (pinned) {
      rig.classList.add("is-live");
      measure();
      lastP = -1; lastAt = -1;
      window.addEventListener("scroll", onScroll, { passive: true });
      draw();
    } else {
      /* Hand it back to the stylesheet exactly as it found it. */
      window.removeEventListener("scroll", onScroll);
      rig.classList.remove("is-live", "is-past");
      rig.style.removeProperty("--p");
      live.style.strokeDashoffset = "0";
      glow.style.strokeDashoffset = "0";
      if (feed) { feed.style.strokeDashoffset = "0"; feedGlow.style.strokeDashoffset = "0"; }
      if (feedSpark) feedSpark.style.opacity = "0";
      if (feedPart) feedPart.classList.add("is-live");
      if (spark) spark.style.opacity = "0";
      steps.forEach(function (el) { el.classList.remove("is-at", "is-done"); });
      parts.concat([source]).forEach(function (el) { if (el) el.classList.add("is-live"); });
    }
  }

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(setMode, 150);
  }, { passive: true });

  setMode();
})();

/* ===========================================================================
   The dot field.

   A grid of light blue dots across the hero ground, lit only where the
   pointer is. Nothing is visible until the reader moves the mouse into it.

   Three things keep it cheap:

     - only the dots inside the lit circle are drawn, not the whole grid;
     - the loop stops dead once the field has finished fading, so an idle
       page costs nothing at all;
     - the canvas is cleared and redrawn, never composited or masked — a
       moving CSS mask over a dot-patterned layer repaints the whole
       viewport on every pointer move, which is the cost this avoids.
   =========================================================================== */
(function () {
  var cv = document.getElementById("rig-dots");
  if (!cv) return;

  /* No pointer to follow, no effect worth running. Touch screens report a
     coarse pointer and never hover, so they would pay for a field that can
     only ever be invisible. */
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var ctx = cv.getContext("2d");
  if (!ctx) return;

  var GAP = 26;      /* grid spacing, px */
  var DOT = 1.7;     /* dot radius, px */
  var LIT = 210;     /* how far the light reaches, px */
  var EASE = 0.14;   /* how quickly the light catches up with the pointer */
  var TINT = "140, 188, 230";   /* light blue, #8cbce6 */

  var w = 0, h = 0, dpr = 1;
  var px = -1e4, py = -1e4;     /* where the pointer is */
  var lx = -1e4, ly = -1e4;     /* where the light is, trailing it */
  var power = 0, want = 0;      /* fade in and out at the edges of the hero */
  var running = false, placed = false;

  function size() {
    var r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    /* Past 2x the extra pixels are not visible but are still paid for. */
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = r.width; h = r.height;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame() {
    /* The light eases toward the pointer, and the whole field fades with
       it, so arriving and leaving are both gradual. */
    lx += (px - lx) * EASE;
    ly += (py - ly) * EASE;
    power += (want - power) * 0.09;

    ctx.clearRect(0, 0, w, h);

    if (power > 0.004) {
      /* Walk only the grid cells the circle actually covers. */
      var x0 = Math.max(0, Math.floor((lx - LIT) / GAP));
      var x1 = Math.min(Math.ceil(w / GAP), Math.ceil((lx + LIT) / GAP));
      var y0 = Math.max(0, Math.floor((ly - LIT) / GAP));
      var y1 = Math.min(Math.ceil(h / GAP), Math.ceil((ly + LIT) / GAP));
      var lit2 = LIT * LIT;

      for (var gy = y0; gy <= y1; gy++) {
        for (var gx = x0; gx <= x1; gx++) {
          var x = gx * GAP, y = gy * GAP;
          var dx = x - lx, dy = y - ly;
          var d2 = dx * dx + dy * dy;
          if (d2 > lit2) continue;

          /* Squared falloff: bright at the middle, gone at the rim, with
             no hard edge where the circle ends. */
          var t = 1 - Math.sqrt(d2) / LIT;
          var a = t * t * power;
          if (a < 0.01) continue;

          ctx.fillStyle = "rgba(" + TINT + "," + a.toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(x, y, DOT, 0, 6.2832);
          ctx.fill();
        }
      }
    }

    /* Stop once the field is out and the light has caught up: an idle page
       should not be running a loop sixty times a second. */
    var settled = power <= 0.004 && want === 0;
    if (settled) { ctx.clearRect(0, 0, w, h); running = false; return; }
    requestAnimationFrame(frame);
  }

  function wake() {
    if (running) return;
    running = true;
    requestAnimationFrame(frame);
  }

  window.addEventListener("pointermove", function (e) {
    var r = cv.getBoundingClientRect();
    /* The stage is pinned, so the canvas is effectively the viewport while
       the hero is on screen; outside it the field is simply off. */
    var inside = e.clientX >= r.left && e.clientX <= r.right &&
                 e.clientY >= r.top  && e.clientY <= r.bottom;
    want = inside ? 1 : 0;
    if (!inside) return;

    px = e.clientX - r.left;
    py = e.clientY - r.top;

    /* First sighting: light it where the pointer already is rather than
       flying the circle in from the corner. */
    if (!placed) { lx = px; ly = py; placed = true; }
    wake();
  }, { passive: true });

  document.addEventListener("pointerleave", function () { want = 0; wake(); });
  window.addEventListener("blur", function () { want = 0; wake(); });

  var rt;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () { size(); wake(); }, 120);
  }, { passive: true });

  size();
})();
