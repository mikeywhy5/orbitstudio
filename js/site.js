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

      /* Files, where the form takes them. Checked here rather than left to
         the endpoint: a request refused for being too large comes back as a
         bare failure, which tells the sender nothing about why or what to do
         about it. */
      var picker = form.querySelector('input[type="file"]');
      if (picker) {
        var chosen = picker.files;

        if (picker.dataset.requireFile !== undefined && chosen.length === 0) {
          note.classList.add("is-error");
          note.textContent = "Choose at least one file to send.";
          picker.focus();
          return;
        }

        var total = 0;
        for (var n = 0; n < chosen.length; n++) total += chosen[n].size;

        var cap = Number(form.dataset.maxbytes || 0);
        if (cap && total > cap) {
          note.classList.add("is-error");
          note.textContent =
            "That is " + (total / 1048576).toFixed(1) + "MB, over the " +
            Math.round(cap / 1048576) + "MB limit. Send them in two or three " +
            "goes, or email them to mikeyounie@hotmail.com.";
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

        /* Announced only after the endpoint confirmed it, and with the data
           as it was before reset() empties the fields. A page that wants to
           do something more with a submission hangs it off this. */
        form.dispatchEvent(new CustomEvent("formspree:sent", {
          detail: { data: data },
        }));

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

   Five entries, one of which is a section of this page and four of which are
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
   Tabs with a sliding indicator.

   The underline is one element whose offset and width are taken from the
   active button, so it fits any label and survives a rename. Both go into
   custom properties: transform and width are the only two things that
   animate, and neither forces a layout.

   The measuring is the fragile part. Label widths depend on the font, and
   Inter arrives after first paint, so a width measured too early belongs to
   the fallback face and the underline sits wrong until something moves. The
   fonts are waited for, and the bar is re-measured on resize.
   ========================================================================== */
(function () {
  "use strict";

  var bar = document.getElementById("tbs-bar");
  var ink = document.getElementById("tbs-ink");
  var panelBox = document.getElementById("tbs-panels");
  if (!bar || !ink || !panelBox) return;

  var tabs = Array.prototype.slice.call(bar.querySelectorAll('[role="tab"]'));
  var panels = Array.prototype.slice.call(panelBox.children);
  if (!tabs.length) return;

  function current() {
    var i = tabs.findIndex(function (t) {
      return t.getAttribute("aria-selected") === "true";
    });
    return i < 0 ? 0 : i;
  }

  function moveInk(tab) {
    ink.style.setProperty("--x", tab.offsetLeft + "px");
    ink.style.setProperty("--w", tab.offsetWidth + "px");
  }

  function select(i, focus) {
    tabs.forEach(function (t, ti) {
      var on = ti === i;
      t.setAttribute("aria-selected", String(on));
      /* Roving tabindex: the tab strip is one stop, and the arrows move
         within it. Leaving every tab tabbable makes a keyboard user walk
         through all of them to get past. */
      t.tabIndex = on ? 0 : -1;
    });
    panels.forEach(function (p, pi) { p.classList.toggle("is-on", pi === i); });
    moveInk(tabs[i]);
    if (focus) tabs[i].focus();
  }

  bar.addEventListener("click", function (e) {
    var tab = e.target.closest('[role="tab"]');
    if (tab) select(tabs.indexOf(tab), false);
  });

  bar.addEventListener("keydown", function (e) {
    var i = current();
    var to = null;

    if (e.key === "ArrowRight") to = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") to = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = tabs.length - 1;

    if (to !== null) { e.preventDefault(); select(to, true); }
  });

  /* A width measured before the webfont lands belongs to the fallback face.
     Waiting is what keeps the underline on the label it points at. */
  function place() { moveInk(tabs[current()]); }
  place();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);

  var pending = null;
  window.addEventListener("resize", function () {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(place);
  }, { passive: true });
})();

