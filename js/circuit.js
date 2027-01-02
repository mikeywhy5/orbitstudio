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

  /* The corner, and how long the line waits there, both in p. PAUSE_AT is
     the same 0.439 css/circuit.css turns the camera at. PAUSE is the width
     of the build itself. The wait is longer than the build now — the line
     also waits on the screen coming on — so HOLD_MAX bounds how far it can
     grow, which keeps scroll left over for the rest of the run and stops
     the remap below dividing by nothing. */
  var PAUSE_AT = 0.439, PAUSE = 0.10, HOLD_MAX = 0.30;

  /* state for the built machine's screen; see where --wb is written */
  var webDone = false, webTimer = null, webLit = false, webHold = PAUSE;
  var curP = 0;
  /* how long the dot's send-off gets before the line lets go of the corner */
  var SEND_OFF = 380;

  var svg = document.getElementById("pcb");
  var live = document.getElementById("pcb-live");
  var glow = document.getElementById("pcb-live-glow");
  var spark = document.getElementById("pcb-spark");
  var ring = document.getElementById("pcb-ring");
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

  /* The light around each head. Positioned with its tip and coloured by
     the same is-merged flag, so there is one idea of where the head is. */
  var halo = document.getElementById("pcb-halo");
  var feedHalo = document.getElementById("pcb-feed-halo");

  /* The merged stretch: the same route, shown only from the junction on. */
  var merge = document.getElementById("pcb-merge");
  var mergeGlow = document.getElementById("pcb-merge-glow");

  /* A dash of exactly the length wanted, where it is wanted, with a gap
     long enough that the pattern cannot repeat along the path. Used for
     any stroke that needs both of its ends driven rather than one. */
  function segment(el, total, from, to) {
    var lit = Math.max(0, to - from) * total;
    el.style.strokeDasharray = lit.toFixed(1) + " " + (total + 10).toFixed(1);
    el.style.strokeDashoffset = (-from * total).toFixed(1);
  }

  var trail = [
    document.getElementById("pcb-trail-0"),
    document.getElementById("pcb-trail-1"),
    document.getElementById("pcb-trail-2")
  ];
  var trailGrad = [
    document.getElementById("pcb-trail-a"),
    document.getElementById("pcb-trail-b"),
    document.getElementById("pcb-trail-c")
  ];
  /* how far back the tail reaches, as a fraction of the whole run */
  var TRAIL = 0.075;

  /* All three strokes cover the same stretch; the fade and the swelling
     both come from the gradients. The gradient runs from the tail point
     to the head point in the path's own coordinates, which tracks the
     line exactly because everything past the corner is straight. */
  function paintTrail(from, to) {
    var i;
    if (to <= from) {
      for (i = 0; i < trail.length; i++) if (trail[i]) trail[i].style.opacity = "0";
      return;
    }
    var a = Math.max(from, to - TRAIL);
    var pa = live.getPointAtLength(a * LEN);
    var pb = live.getPointAtLength(to * LEN);
    for (i = 0; i < trailGrad.length; i++) {
      if (!trailGrad[i]) continue;
      trailGrad[i].setAttribute("x1", pa.x.toFixed(1));
      trailGrad[i].setAttribute("y1", pa.y.toFixed(1));
      trailGrad[i].setAttribute("x2", pb.x.toFixed(1));
      trailGrad[i].setAttribute("y2", pb.y.toFixed(1));
    }
    for (i = 0; i < trail.length; i++) {
      if (!trail[i]) continue;
      segment(trail[i], LEN, a, to);
      trail[i].style.opacity = "1";
    }
  }

  function paintMerge(from, to) {
    if (!merge) return;
    segment(merge, LEN, from, to);
    segment(mergeGlow, LEN, from, to);
  }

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
    curP = p;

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

    /* The run stops at the corner while a page is built on the Build chip,
       then carries on. It is done by holding p still for the width of the
       pause and compressing what is left of the scroll into what is left
       of the line — so the line itself knows nothing about any of this and
       every fraction measured off it still means what it did.

       PAUSE_AT is the corner in p, the same 0.439 css/circuit.css turns
       the camera at. The camera is NOT paused with it: carrying on down
       while the line waits is what brings the board's bottom edge into
       view, which is the other half of why the pause is here. */

    /* The wait is not a fixed width of scroll any more. The line holds at
       the corner until the machine's screen comes on — five pieces, then
       the half second, then the light — and only then carries on out past
       the board.

       While it waits the hold grows with the scroll, which is what keeps q
       pinned to exactly PAUSE_AT however far the page has moved meanwhile.
       When the light fires the hold freezes at what it had reached, so the
       line resumes FROM the corner rather than jumping ahead to catch up
       with the scroll that happened while it was waiting. Past HOLD_MAX it
       gives up and goes anyway: better a line that moves than one stranded
       at the corner because the reader scrolled faster than the timer. */
    var hold = webLit ? webHold : Math.max(PAUSE, Math.min(HOLD_MAX, p - PAUSE_AT));

    var q = p;
    if (p > PAUSE_AT) {
      q = p < PAUSE_AT + hold
        ? PAUSE_AT
        : PAUSE_AT + (p - PAUSE_AT - hold) * (1 - PAUSE_AT) / (1 - PAUSE_AT - hold);
    }

    var t = q <= HOLD ? 0 : (q - HOLD) / (1 - HOLD);
    t = t / FINISH;
    if (t > 1) t = 1;

    /* How far through the pause, for the page to build against. */
    var wb = (p - PAUSE_AT) / PAUSE;
    rig.style.setProperty("--wb", (wb < 0 ? 0 : wb > 1 ? 1 : wb).toFixed(3));

    /* The screen comes on half a second after the last piece lands.
       wb >= 1 is exactly that moment: the fifth block's opacity is
       clamp(0, wb * 5 - 4, 1), which reaches 1 there and not before.

       Driven off a change in state rather than set every frame, or the
       timer would restart on every scroll event and the screen would
       never come on while the wheel was moving. Scrolling back up takes
       it off again and cancels a pending one, so the build runs backwards
       as cleanly as it runs forwards. */
    var done = wb >= 1;
    if (done !== webDone) {
      webDone = done;
      clearTimeout(webTimer);
      if (done) {
        /* Two beats, not one. First the screen comes on and the dot
           answers it with a pulse and a ring; only once that has read does
           the line let go of the corner. Releasing on the same tick as the
           light would have the dot leaving during its own send-off. */
        webTimer = setTimeout(function () {
          /* The ring starts where the dot is standing. Reading it off the
             spark rather than recomputing the corner means it is right
             even if the hold released somewhere else. */
          if (ring && spark) {
            ring.setAttribute("cx", spark.getAttribute("cx"));
            ring.setAttribute("cy", spark.getAttribute("cy"));
          }
          rig.classList.add("is-web-lit");

          webTimer = setTimeout(function () {
            webLit = true;
            /* Freeze the hold at what it grew to while waiting, so the
               line picks up from the corner instead of snapping forward. */
            webHold = Math.max(PAUSE, Math.min(HOLD_MAX, curP - PAUSE_AT));
            /* draw() declines to repaint when the scroll has not moved,
               and at a standstill it will not have: clear the guard so the
               line actually starts moving again on this one. */
            lastP = -1;
            draw();
          }, SEND_OFF);
        }, 500);
      } else {
        webLit = false;
        webHold = PAUSE;
        rig.classList.remove("is-web-lit");
      }
    }

    rig.classList.toggle("is-past", p > 0.055);

    /* joinAt is how far along the main run the computer is. Dividing by it
       stretches the feed's own progress so the two heads meet there rather
       than one idling while the other catches up. It is also where the run
       turns merge, the second supply having arrived. */
    var joinAt = stopAt.length > 2 ? stopAt[2] : 1;

    /* While the hint is playing it owns every one of these, and two
       writers on one dash means each frame undoes the last. Everything
       below this guard is the line; everything after it is the hero, which
       the hint does not touch. */
    if (!teasing) {

    live.style.strokeDashoffset = (LEN * (1 - t)).toFixed(1);
    glow.style.strokeDashoffset = (LEN * (1 - t)).toFixed(1);

    /* Only the stretch past the junction, and only once reached. */
    paintMerge(joinAt, Math.max(joinAt, t));
    if (spark) spark.classList.toggle("is-merged", t > joinAt);

    if (feed) {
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
          if (feedHalo) {
            feedHalo.setAttribute("cx", fp.x.toFixed(1));
            feedHalo.setAttribute("cy", fp.y.toFixed(1));
            feedHalo.style.opacity = "1";
          }
        } else {
          feedSpark.style.opacity = "0";
          if (feedHalo) feedHalo.style.opacity = "0";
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
        if (halo) {
          halo.setAttribute("cx", pt.x.toFixed(1));
          halo.setAttribute("cy", pt.y.toFixed(1));
          halo.style.opacity = "1";
          halo.classList.toggle("is-merged", t > joinAt);
        }
      } else {
        spark.style.opacity = "0";
        if (halo) halo.style.opacity = "0";
      }

      /* The trail belongs to the stretch past the corner. Before it the
         dot is still crossing the board with the line being drawn right
         behind it, and a tail there just reads as the line drawn twice.

         cornerT is the corner in the line's own progress: where q sits
         while the hold is on, put through the same mapping as everything
         else. Derived rather than written down, so it follows if HOLD,
         FINISH or PAUSE_AT ever move.

         Clipped at cornerT as well as at the head, so the tail grows out
         of the corner on release instead of appearing at full length. */
      var cornerT = ((PAUSE_AT - HOLD) / (1 - HOLD)) / FINISH;
      if (t > cornerT && t > 0.002 && t < 0.999) paintTrail(cornerT, t);
      else paintTrail(0, 0);
    }

    for (var j = 0; j < stopAt.length; j++) {
      if (parts[j]) parts[j].classList.toggle("is-live", t >= stopAt[j] - 0.004);
    }

    }   /* end of the guard: the hint owns the line above this */

    /* Which stage is open: the last one the power has reached. Outside the
       guard because the steps are the hero's, not the line's. */
    var at = -1;
    for (var i = 0; i < stopAt.length; i++) {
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

  /* ------------------------------------------------------------------
     The hint, before anyone has scrolled.

     At rest the run is drawn to zero and the board sits there with no
     indication that scrolling does anything to it. So the power makes one
     trip from the source down to the first stage, fades, and goes again —
     a demonstration of what the wheel is for.

     It writes the same two properties draw() does and nothing else: no
     stage is lit and no step is opened, because it is a preview of the
     motion and not of the outcome. The moment anyone actually scrolls it
     is stopped for good and draw() owns those properties again, which is
     why stop() puts them back to where a scroll position of zero would
     have left them rather than wherever the loop had got to.
     ------------------------------------------------------------------ */
  /* teasing is a switch, not a latch: the hint belongs to the top of the
     page, so it stops on the way down and plays again on the way back. */
  var teaseId = null, teaseTimer = null, teasing = false;
  var AT_TOP = 2;      /* px of scroll still counted as the top */
  var SETTLE = 650;    /* time to sit at the top before it plays again */

  function stopTease() {
    clearTimeout(teaseTimer); teaseTimer = null;
    if (teaseId) { cancelAnimationFrame(teaseId); teaseId = null; }
    if (!teasing) return;
    teasing = false;

    /* Two things have to be handed back, and both were found by catching
       the loop mid-fade and nudging the wheel one pixel.

       The opacity is borrowed, so it is given back unconditionally. Stop
       during the fade without this and the line stays half-lit for good.

       And lastP is reset because draw() returns early when the scroll has
       barely moved — which is exactly the case one pixel in. Without this
       it declines to repaint and the line is left wherever the loop had
       got to, part drawn, instead of back at the start where a scroll
       position of nothing says it belongs. */
    live.style.removeProperty("opacity");
    glow.style.removeProperty("opacity");
    if (spark) spark.style.opacity = "0";
    if (halo) { halo.style.opacity = "0"; halo.classList.remove("is-merged"); }
    if (feedHalo) feedHalo.style.opacity = "0";

    /* The loop drives both ends of the stroke, so the dash pattern itself
       is borrowed too and has to go back to the single full-length dash
       draw() expects to be working with. */
    live.style.strokeDasharray = LEN;
    glow.style.strokeDasharray = LEN;
    if (spark) spark.classList.remove("is-merged");
    if (feed) {
      feed.style.strokeDasharray = FEEDLEN;
      feedGlow.style.strokeDasharray = FEEDLEN;
      if (feedSpark) feedSpark.style.opacity = "0";
    }
    lastP = -1;
  }

  function startTease() {
    teaseTimer = null;
    if (teasing || !pinned) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if ((window.pageYOffset || 0) > AT_TOP) return;
    teasing = true;

    /* The whole route, all four stages, and then away. DRAW walks the head
       from the source to the machine; DRAIN walks the tail after it, so the
       line empties from behind and leaves rather than simply switching off.
       Both ends need driving for that, which a single full-length dash
       cannot do — hence the two-value dasharray below. */
    var DRAW = 2800, HOLD = 520, DRAIN = 780, GAP = 900;
    var CYCLE = DRAW + HOLD + DRAIN + GAP;
    var joinAt = stopAt.length > 2 ? stopAt[2] : 1;
    var t0 = null;

    /* A dash of exactly the length we want lit, placed where we want it,
       with a gap long enough that the pattern never repeats on the path. */
    function seg(el, total, from, to) {
      var lit = Math.max(0, to - from) * total;
      el.style.strokeDasharray = lit.toFixed(1) + " " + (total + 10).toFixed(1);
      el.style.strokeDashoffset = (-from * total).toFixed(1);
    }

    function step(now) {
      if (!teasing) return;
      if (t0 === null) t0 = now;
      var ms = (now - t0) % CYCLE;

      var head, tail;
      if (ms < DRAW) {
        var k = ms / DRAW;
        head = 1 - Math.pow(1 - k, 3);   /* brisk away, gentle arrival */
        tail = 0;
      } else if (ms < DRAW + HOLD) {
        head = 1; tail = 0;
      } else if (ms < DRAW + HOLD + DRAIN) {
        var d = (ms - DRAW - HOLD) / DRAIN;
        head = 1;
        /* Ease-out rather than smoothstep: the tail is off the moment the
           drain starts instead of creeping for the first third, which is
           what makes the line read as leaving quickly rather than fading
           slowly. It still settles gently at the end. */
        tail = 1 - Math.pow(1 - d, 2.4);
      } else {
        head = 0; tail = 0;
      }

      seg(live, LEN, tail, head);
      seg(glow, LEN, tail, head);

      /* The merge begins at the junction, or at the tail once the tail has
         passed it, so the colour drains away with everything else. */
      paintMerge(Math.max(joinAt, tail), Math.max(joinAt, head));
      if (spark) spark.classList.toggle("is-merged", head > joinAt);

      /* The second supply is paced against the fraction of the main run
         that reaches the computer, exactly as draw() paces it. */
      if (feed) {
        var fh = joinAt > 0 ? Math.min(1, head / joinAt) : 1;
        var ft = joinAt > 0 ? Math.min(1, tail / joinAt) : 1;
        seg(feed, FEEDLEN, ft, fh);
        seg(feedGlow, FEEDLEN, ft, fh);
        if (feedPart) feedPart.classList.toggle("is-live", fh > 0.001 && ft < 1);
        if (feedSpark) {
          if (fh > 0.002 && fh < 0.999) {
            var fp = feed.getPointAtLength(fh * FEEDLEN);
            feedSpark.setAttribute("cx", fp.x.toFixed(1));
            feedSpark.setAttribute("cy", fp.y.toFixed(1));
            feedSpark.style.opacity = "1";
          } else {
            feedSpark.style.opacity = "0";
          }
        }
      }

      /* Each stage lights as the head passes it and goes out as the tail
         does, so the preview shows what the scroll will actually do rather
         than only where the line goes. */
      if (source) source.classList.toggle("is-live", head > 0.001 && tail < 0.02);
      for (var i = 0; i < stopAt.length; i++) {
        if (parts[i]) {
          parts[i].classList.toggle("is-live",
            head >= stopAt[i] - 0.004 && tail < stopAt[i]);
        }
      }

      if (spark) {
        if (head > 0.002 && head < 0.999) {
          var pt = live.getPointAtLength(head * LEN);
          spark.setAttribute("cx", pt.x.toFixed(1));
          spark.setAttribute("cy", pt.y.toFixed(1));
          spark.style.opacity = "1";
          if (halo) {
            halo.setAttribute("cx", pt.x.toFixed(1));
            halo.setAttribute("cy", pt.y.toFixed(1));
            halo.style.opacity = "1";
            halo.classList.toggle("is-merged", head > joinAt);
          }
        } else {
          spark.style.opacity = "0";
          if (halo) halo.style.opacity = "0";
        }
      }

      teaseId = requestAnimationFrame(step);
    }

    teaseId = requestAnimationFrame(step);
  }

  var ticking = false;
  function onScroll() {
    /* Away from the top the hint has no business running, and draw() owns
       the line. Back at the top it is armed again — on a timer, so that
       scrubbing up and down does not set it flickering, and only once the
       reader has actually come to rest there. */
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    if (y > 0) {
      /* Any movement at all, not "more than the tolerance". AT_TOP is a
         tolerance for coming BACK — a pixel of scroll is still the top as
         far as re-arming goes. It is not a licence to keep playing: at one
         pixel down, draw() is live and would be writing the same dash that
         the hint is, every frame, each undoing the other. */
      stopTease();
    } else if (!teasing && !teaseTimer) {
      teaseTimer = setTimeout(startTease, SETTLE);
    }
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

      /* After the board has built itself — the last band lands at 1.16s
         and takes 0.56s — so the hint is not competing with the arrival
         for the reader's attention. */
      teaseTimer = setTimeout(startTease, 2100);
    } else {
      /* Hand it back to the stylesheet exactly as it found it. */
      stopTease();
      window.removeEventListener("scroll", onScroll);
      rig.classList.remove("is-live", "is-past");
      rig.style.removeProperty("--p");
      live.style.strokeDashoffset = "0";
      glow.style.strokeDashoffset = "0";
      if (feed) { feed.style.strokeDashoffset = "0"; feedGlow.style.strokeDashoffset = "0"; }
      if (feedSpark) feedSpark.style.opacity = "0";
      if (feedPart) feedPart.classList.add("is-live");
      if (spark) { spark.style.opacity = "0"; spark.classList.remove("is-merged"); }
      if (halo) { halo.style.opacity = "0"; halo.classList.remove("is-merged"); }
      if (feedHalo) feedHalo.style.opacity = "0";
      if (merge) paintMerge(0, 0);
      paintTrail(0, 0);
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

   A grid of soft light-cyan dots over the hero ground, lit around the
   pointer. The geometry is measured from the reference: a 22px grid with
   21px dots, so they very nearly touch, and edges that fall off smoothly
   rather than ending at a rim — at this little contrast a hard circle
   reads as a sticker and a blurred one reads as light.

   The colour is NOT the reference's hex. Theirs is #d0eef5, which on their
   ground is +26 luma and glows; on this paler hero it is +1.3 and vanishes.
   The hue is kept and the value raised instead.

   How it answers the pointer:

     - it is driven by MOVEMENT, not presence. Hold still and it fades;
       wiggle in one place and it keeps building, which is what makes it
       brighten under a restless cursor.
     - moving fast narrows it, so a quick sweep leaves a thin streak and a
       slow one a broad pool.

   Cost. Every dot is the same picture laid on a regular grid, so the field
   is one tile repeated as a pattern and then masked down to a circle round
   the pointer: two fills a frame, whatever the reach. Stamping each dot
   separately was the obvious way and cost about 370 drawImage calls a
   frame — p95 18.3ms with frames dropped. This holds 60fps. The loop still
   stops dead once the field has faded out.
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

  var GAP  = 22;     /* grid spacing, px */
  var DOT  = 10.5;   /* dot radius, px — 21 across, so they almost meet */
  /* Cyan is a balancing act on a ground this pale. Green carries 72% of
     luminance, so the way to look cyan without going dark is to hold green
     and blue near the top and spend red, which is only 21%.

     Red sits 34 below green and blue here, against 12 for the near-white
     this replaced, so it reads as cyan rather than as white. That costs
     contrast — +14.4 over the ground where the old one had +20, out of the
     +24 pure white would manage. The falloff below pays it back. */
  var TINT = "220, 252, 255";   /* light cyan  #dcfcff */

  /* How far the light reaches, at a dwell and at a sprint. */
  var REACH_SLOW = 210;
  var REACH_FAST = 110;
  var SPEED_REF  = 55;     /* px per frame that counts as "fast" */

  var EASE = 0.16;   /* how quickly the light catches up with the pointer */
  var GAIN = 0.055;  /* how fast movement builds the glow */
  var DECAY = 0.955; /* and how fast it leaks away again */

  /* Everything below is in device pixels, not CSS pixels. A canvas pattern
     repeats in the context's own space, so scaling the context by dpr would
     scale the tile with it and blur the dots. */
  var cw = 0, ch = 0, dpr = 1;
  var px = -1e4, py = -1e4;     /* pointer, CSS px */
  var lx = -1e4, ly = -1e4;     /* the light, trailing it, CSS px */
  var heat = 0;                 /* 0 to 1: how lit the field is */
  var speed = 0;                /* smoothed px per frame */
  var placed = false, running = false;
  var ready = false;

  /* Dots are sorted into a handful of brightness bands and drawn a band at
     a time. globalAlpha is a context state change, and setting it between
     every blit makes the canvas flush its batch each time — with a couple
     of hundred dots that was costing more than the drawing. Twelve bands
     is far finer than the eye can separate at these alphas, and it turns
     ~200 state changes into 12. The arrays are allocated once and refilled,
     so a frame does no garbage. */
  var BANDS = 12, CAP = 4096;
  var bandX = [], bandY = [], bandN = [];
  for (var bi = 0; bi < BANDS; bi++) {
    bandX.push(new Float32Array(CAP));
    bandY.push(new Float32Array(CAP));
    bandN.push(0);
  }

  var sprite = document.createElement("canvas");

  /* One dot, drawn once. Stamping this is what keeps the per-frame work to
     a few hundred cheap blits instead of building a gradient each time. */
  function buildSprite() {
    var r = Math.max(1, Math.ceil(DOT * dpr));
    sprite.width = sprite.height = r * 2;
    var sc = sprite.getContext("2d");
    sc.clearRect(0, 0, r * 2, r * 2);
    /* Stops held bright through the middle and doing most of the fading in
       the last third: a blurred disc, not a cone. */
    var grad = sc.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0.00, "rgba(" + TINT + ",1)");
    grad.addColorStop(0.45, "rgba(" + TINT + ",0.92)");
    grad.addColorStop(0.70, "rgba(" + TINT + ",0.55)");
    grad.addColorStop(0.88, "rgba(" + TINT + ",0.18)");
    grad.addColorStop(1.00, "rgba(" + TINT + ",0)");
    sc.fillStyle = grad;
    sc.fillRect(0, 0, r * 2, r * 2);
    ready = true;
  }

  function size() {
    var r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    /* This layer is drawn at 1x whatever the screen, and that is not a
       compromise — every dot is a soft blur, so there is no edge for the
       extra pixels to sharpen. It matters because destination-in below
       processes the WHOLE canvas rather than the rect it is given, so the
       bill is the canvas area: at 2x that is four million pixels a frame
       and the field dropped 18 frames in three seconds. At 1x it holds. */
    dpr = 1;
    cw = Math.round(r.width * dpr);
    ch = Math.round(r.height * dpr);
    cv.width = cw;
    cv.height = ch;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    buildSprite();
  }

  function frame() {
    lx += (px - lx) * EASE;
    ly += (py - ly) * EASE;
    heat *= DECAY;
    speed *= 0.86;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    if (heat > 0.004 && ready) {
      /* Fast pointer, tight beam. */
      var t = Math.min(speed / SPEED_REF, 1);
      var reach = (REACH_SLOW + (REACH_FAST - REACH_SLOW) * t) * dpr;
      var reach2 = reach * reach;
      var cx = lx * dpr, cy = ly * dpr;
      var g = GAP * dpr, d = DOT * dpr, sz = d * 2;

      var x0 = Math.max(0, Math.floor((cx - reach) / g));
      var x1 = Math.min(Math.ceil(cw / g), Math.ceil((cx + reach) / g));
      var y0 = Math.max(0, Math.floor((cy - reach) / g));
      var y1 = Math.min(Math.ceil(ch / g), Math.ceil((cy + reach) / g));

      for (var k = 0; k < BANDS; k++) bandN[k] = 0;

      for (var gy = y0; gy <= y1; gy++) {
        for (var gx = x0; gx <= x1; gx++) {
          var x = gx * g, y = gy * g;
          var ddx = x - cx, ddy = y - cy;
          var d2 = ddx * ddx + ddy * ddy;
          if (d2 > reach2) continue;

          /* Squared falloff to the rim, so the pool has no visible edge.
             Carried on each dot's own alpha rather than by masking the
             layer afterwards: destination-in reprocesses the whole canvas,
             not the rect it is handed, and that cost more than every dot
             here put together. */
          var f = 1 - Math.sqrt(d2) / reach;
          /* Halfway between linear and squared. Squared alone left most of
             the pool under a quarter brightness and the field read as
             faint; this lifts the middle by about half again while keeping
             the rim soft enough to have no edge to it. */
          var a = f * (0.5 + 0.5 * f) * heat;
          /* The outer fifth of the pool is under 3% alpha — invisible, but
             it was still a third of every blit. The rim is already
             transparent by then, so dropping it cannot be seen. */
          if (a < 0.035) continue;

          var band = (a * BANDS) | 0;
          if (band >= BANDS) band = BANDS - 1;
          var ni = bandN[band];
          if (ni < CAP) { bandX[band][ni] = x - d; bandY[band][ni] = y - d; bandN[band] = ni + 1; }
        }
      }

      for (var b2 = 0; b2 < BANDS; b2++) {
        var cnt = bandN[b2];
        if (!cnt) continue;
        ctx.globalAlpha = (b2 + 0.5) / BANDS;
        var ax = bandX[b2], ay = bandY[b2];
        for (var j = 0; j < cnt; j++) ctx.drawImage(sprite, ax[j], ay[j], sz, sz);
      }
      ctx.globalAlpha = 1;
    }

    /* Stop once it has gone out: an idle page should not be running a loop
       sixty times a second. */
    if (heat <= 0.004) { ctx.clearRect(0, 0, cw, ch); running = false; return; }
    requestAnimationFrame(frame);
  }

  function wake() {
    if (running) return;
    running = true;
    requestAnimationFrame(frame);
  }

  window.addEventListener("pointermove", function (e) {
    var r = cv.getBoundingClientRect();
    var inside = e.clientX >= r.left && e.clientX <= r.right &&
                 e.clientY >= r.top  && e.clientY <= r.bottom;
    if (!inside) return;

    var nx = e.clientX - r.left, ny = e.clientY - r.top;

    /* First sighting: light it where the pointer already is rather than
       flying the pool in from the corner. */
    if (!placed) { lx = nx; ly = ny; placed = true; }

    var moved = Math.sqrt((nx - px) * (nx - px) + (ny - py) * (ny - py));
    if (px < -1e3) moved = 0;            /* the first event is not a move */
    speed = Math.max(speed, moved);

    /* Movement is what feeds it, and a long jump is worth no more than a
       short one past a point — or one flick across the page would light the
       lot. That cap is why wiggling in a corner builds and a single sweep
       does not. */
    heat += Math.min(moved, 26) * GAIN;
    if (heat > 1) heat = 1;

    px = nx; py = ny;
    wake();
  }, { passive: true });

  /* Pointer gone, or the window put aside: let it go out on its own. */
  function cool() { heat = Math.min(heat, 0.25); wake(); }
  document.addEventListener("pointerleave", cool);
  window.addEventListener("blur", cool);

  var rt;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () { size(); wake(); }, 120);
  }, { passive: true });

  size();
})();


/* ===========================================================================
   Pointer parallax on the hero.

   Two planes at different depths: the board travels furthest because it is
   the thing being looked into, and the words move a little so they sit in
   front of it rather than on it. Depth is the whole illusion — nothing
   rotates and nothing has perspective, the planes simply move by different
   amounts and the eye reads that as distance.

   Vertical travel is damped to 60%. The eye forgives sideways movement far
   more readily than up and down, and at full strength a headline looks like
   it is sliding off its line.

   It belongs to the top of the page only. The moment the reader scrolls,
   the board's camera takes the same transform over for the run across the
   circuit, and two things steering one property would fight. So the whole
   effect is scaled by how far down the page we are and is worth nothing at
   all past the first 90px — it unwinds rather than snapping off, and it
   comes back if the reader returns to the top.
   =========================================================================== */
(function () {
  var rig = document.getElementById("rig");
  if (!rig) return;

  var copy = document.getElementById("rig-copy");
  var scene = rig.querySelector(".rig__scene");
  if (!copy && !scene) return;

  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var SCENE_D = 15;   /* px of travel at the edge of the screen */
  var COPY_D  = 6;
  var FADE_BY = 90;   /* px of scroll that takes it to nothing */
  var EASE    = 0.085;

  var tx = 0, ty = 0;   /* where the pointer wants them */
  var cx = 0, cy = 0;   /* where they are */
  var running = false;

  function strength() {
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    if (y >= FADE_BY) return 0;
    return 1 - y / FADE_BY;
  }

  function frame() {
    var s = strength();
    cx += (tx * s - cx) * EASE;
    cy += (ty * s - cy) * EASE;

    if (scene) {
      scene.style.setProperty("--mx", (cx * SCENE_D).toFixed(2) + "px");
      scene.style.setProperty("--my", (cy * SCENE_D * 0.6).toFixed(2) + "px");
    }
    if (copy) {
      copy.style.setProperty("--mx", (cx * COPY_D).toFixed(2) + "px");
      copy.style.setProperty("--my", (cy * COPY_D * 0.6).toFixed(2) + "px");
    }

    /* Settled, and not being pushed: stop. */
    if (Math.abs(tx * s - cx) < 0.0015 && Math.abs(ty * s - cy) < 0.0015) {
      running = false;
      return;
    }
    requestAnimationFrame(frame);
  }

  function wake() {
    if (running) return;
    running = true;
    requestAnimationFrame(frame);
  }

  window.addEventListener("pointermove", function (e) {
    /* -1 at one edge, 0 in the middle, 1 at the other. */
    tx = (e.clientX / window.innerWidth) * 2 - 1;
    ty = (e.clientY / window.innerHeight) * 2 - 1;
    wake();
  }, { passive: true });

  /* Scrolling does not move the planes itself; it changes what the pointer
     is worth, and the next frames carry them home. */
  window.addEventListener("scroll", wake, { passive: true });

  function home() { tx = 0; ty = 0; wake(); }
  document.addEventListener("pointerleave", home);
  window.addEventListener("blur", home);
})();

