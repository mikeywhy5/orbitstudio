/* Orbit Studio — shared page script: forms, the year, the theme switch. */

(function () {
  "use strict";

  var yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();
})();

/* ==========================================================================
   Formspree forms.

   Any form marked data-formspree is handled here, so the contact form and the
   holding page's notify box share one code path rather than two that drift.
   Each supplies its own subject line and its own confirmation, because they
   are the same inbox and promise different things.
   ========================================================================== */
(function () {
  "use strict";

  var ENDPOINT = "https://formspree.io/f/xppqjblz";
  var forms = document.querySelectorAll("form[data-formspree]");
  if (!forms.length) return;

  function problem(field) {
    var v = field.value.trim();
    if (!v) return "required";
    if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "email";
    return null;
  }

  Array.prototype.forEach.call(forms, function (form) {
    var note = form.querySelector(".formnote");
    var submit = form.querySelector('button[type="submit"]');
    var fields = form.querySelectorAll("[required]");
    var label = submit.textContent;

    form.addEventListener("submit", async function (e) {
      e.preventDefault();

      for (var i = 0; i < fields.length; i++) {
        var why = problem(fields[i]);
        if (why) {
          note.classList.add("is-error");
          note.textContent = why === "email"
            ? "That email address does not look right."
            : "Please fill in every field.";
          fields[i].focus();
          return;
        }
      }

      note.classList.remove("is-error");
      note.textContent = "";
      submit.disabled = true;
      submit.textContent = "Sending\u2026";

      /* Nothing claims success before the send is confirmed. A message that
         silently fails is worse than one that visibly fails: the sender walks
         away believing they reached us. On a failure what they typed stays in
         the form and they are given the address instead. */
      try {
        var data = new FormData(form);
        data.append("_subject", form.dataset.subject || "orbitstudio");
        var res = await fetch(ENDPOINT, {
          method: "POST",
          headers: { Accept: "application/json" },
          body: data,
        });
        if (!res.ok) throw new Error("HTTP " + res.status);

        note.textContent = form.dataset.sent || "Thanks \u2014 that is sent.";
        form.reset();
      } catch (err) {
        console.warn("[orbit] form failed to send:", err);
        note.classList.add("is-error");
        note.textContent =
          "That did not send. Please email mikeyounie@hotmail.com or call (604) 316-8878.";
      } finally {
        submit.disabled = false;
        submit.textContent = label;
      }
    });
  });
})();

/* ==========================================================================
   Header menu.

   Four entries, two of which are sections of this page and two of which are
   other pages — so it is a list of links, not a set of tabs, and the keyboard
   already walks it without help.
   ========================================================================== */
(function () {
  "use strict";

  var btn = document.getElementById("menu-btn");
  if (!btn) return;

  var list = document.getElementById("menu-list");

  function open(yes) {
    btn.setAttribute("aria-expanded", yes ? "true" : "false");
    list.hidden = !yes;
  }

  btn.addEventListener("click", function (e) {
    e.stopPropagation();              // or the document handler shuts it again
    open(btn.getAttribute("aria-expanded") !== "true");
  });

  /* A menu that only closes by its own button is a menu you have to fight. */
  document.addEventListener("click", function (e) {
    if (!list.hidden && !list.contains(e.target)) open(false);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !list.hidden) {
      open(false);
      btn.focus();                    // not stranded somewhere behind the panel
    }
  });

  /* Jumping to a section on this page does not reload anything, so without
     this the menu stays hanging open over whatever you jumped to. */
  list.addEventListener("click", function (e) {
    if (e.target.closest("a")) open(false);
  });
})();

/* ==========================================================================
   Pinned header.

   The bar is transparent until it actually covers something, then it fades in
   a backdrop — otherwise the page would scroll straight through the name.
   ========================================================================== */
(function () {
  "use strict";

  var header = document.getElementById("siteheader");
  if (!header) return;

  var ticking = false;

  function check() {
    header.classList.toggle("is-stuck", window.scrollY > 4);
    ticking = false;
  }

  /* Scroll fires far faster than the screen redraws, so the work is deferred
     to the next frame and coalesced rather than run on every event. */
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(check); }
  }, { passive: true });

  check();   // a reload partway down the page starts stuck
})();

/* ==========================================================================
   Sections arriving.

   The class is added here rather than written into the markup on purpose: if
   the browser cannot observe elements, or the reader has asked for less
   movement, nothing is ever hidden in the first place. A page that depends on
   script to reveal itself is a page that breaks when the script does not run.
   ========================================================================== */
(function () {
  "use strict";

  if (!("IntersectionObserver" in window)) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var targets = document.querySelectorAll(".window__body > section, .tagline, .lede");
  if (!targets.length) return;

  Array.prototype.forEach.call(targets, function (el) { el.classList.add("reveal"); });

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-in");
      io.unobserve(entry.target);        // it only has to arrive once
    });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });

  Array.prototype.forEach.call(targets, function (el) { io.observe(el); });
})();

/* ==========================================================================
   Before / after slider.

   Ported from the vault so the feature demonstrates itself on the page that
   names it. Pointer events cover mouse, pen and touch in one path, and
   setPointerCapture keeps the drag alive when the cursor leaves the element —
   without it the wipe sticks the moment you overshoot the edge.
   ========================================================================== */
(function () {
  "use strict";

  var baf = document.getElementById("baf");
  if (!baf) return;

  var dragging = false;

  function setTo(pct) {
    pct = Math.min(100, Math.max(0, pct));
    baf.style.setProperty("--p", pct + "%");
    baf.setAttribute("aria-valuenow", Math.round(pct));
  }

  function setFromX(clientX) {
    var r = baf.getBoundingClientRect();
    setTo(((clientX - r.left) / r.width) * 100);
  }

  baf.addEventListener("pointerdown", function (e) {
    dragging = true;
    baf.setPointerCapture(e.pointerId);
    setFromX(e.clientX);
  });

  baf.addEventListener("pointermove", function (e) {
    if (dragging) setFromX(e.clientX);
  });

  /* pointercancel matters on touch: a gesture the browser takes over never
     fires pointerup, and the slider would stay stuck to the finger. */
  ["pointerup", "pointercancel"].forEach(function (type) {
    baf.addEventListener(type, function () { dragging = false; });
  });

  baf.addEventListener("keydown", function (e) {
    var now = Number(baf.getAttribute("aria-valuenow"));
    if (e.key === "ArrowLeft") { e.preventDefault(); setTo(now - 4); }
    if (e.key === "ArrowRight") { e.preventDefault(); setTo(now + 4); }
    if (e.key === "Home") { e.preventDefault(); setTo(0); }
    if (e.key === "End") { e.preventDefault(); setTo(100); }
  });
})();

/* ==========================================================================
   Hold to confirm.

   Chosen over the magnetic button it replaced because a thumb has no hover:
   the magnet simply did nothing on a phone, while a press-and-hold reads the
   same on both.

   The progress is written to a custom property once a frame and the fill is a
   scaled pseudo-element, so the hold runs on the compositor rather than
   relaying out the button sixty times a second.
   ========================================================================== */
(function () {
  "use strict";

  var btn = document.getElementById("hld");
  var label = document.getElementById("hld-label");
  if (!btn || !label) return;

  var HOLD = 1200;
  var IDLE = "Hold to confirm";
  var start = 0;
  var raf = null;
  var done = false;

  function set(p) { btn.style.setProperty("--p", p); }

  function frame(now) {
    var p = Math.min((now - start) / HOLD, 1);
    set(p);
    if (p >= 1) { finish(); return; }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    done = true;
    cancelAnimationFrame(raf);
    btn.classList.add("is-done");
    label.textContent = "Confirmed";
    setTimeout(reset, 1500);
  }

  function reset() {
    done = false;
    cancelAnimationFrame(raf);
    btn.classList.remove("is-done");
    set(0);
    label.textContent = IDLE;
  }

  btn.addEventListener("pointerdown", function (e) {
    if (done) return;
    /* Keeps the hold alive if the finger slides off the button. It is a
       nicety, not the mechanism, so a browser that refuses the capture must
       not take the whole control down with it. */
    try { btn.setPointerCapture(e.pointerId); } catch (err) {}
    start = performance.now();
    raf = requestAnimationFrame(frame);
  });

  /* Released early: unwind rather than fire. That is the whole promise of the
     pattern — letting go has to be a reliable way out. */
  function abort() {
    if (done) return;
    cancelAnimationFrame(raf);
    set(0);
  }

  ["pointerup", "pointercancel", "pointerleave"].forEach(function (type) {
    btn.addEventListener(type, abort);
  });

  /* Keyboard users get the same deliberateness without holding a key down. */
  btn.addEventListener("keydown", function (e) {
    /* Holding a key auto-repeats keydown every few tens of ms. Without this
       guard each repeat resets the clock and the fill never advances. */
    if (e.repeat) return;
    if ((e.key === "Enter" || e.key === " ") && !done) {
      e.preventDefault();
      start = performance.now();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    }
  });
  btn.addEventListener("keyup", abort);
})();
