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

        var sentText = form.dataset.sent || "Thanks \u2014 that is sent.";
        note.textContent = sentText;

        /* Opt-in, so a form that promises a reply keeps saying so. The text
           is checked before clearing: a second submit may have put an error
           there in the meantime, and that must not be wiped by a timer the
           previous send started. */
        var clearAfter = Number(form.dataset.sentClear || 0);
        if (clearAfter) {
          setTimeout(function () {
            if (note.textContent === sentText) note.textContent = "";
          }, clearAfter);
        }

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
  var scrim = document.getElementById("menu-scrim");
  var closeBtn = document.getElementById("menu-close");

  function open(yes) {
    btn.setAttribute("aria-expanded", yes ? "true" : "false");
    list.hidden = !yes;
    if (scrim) scrim.hidden = !yes;

    /* The panel covers the page, so the page behind should not scroll
       under it while it is open. */
    document.documentElement.style.overflow = yes ? "hidden" : "";
  }

  btn.addEventListener("click", function (e) {
    e.stopPropagation();              // or the document handler shuts it again
    open(btn.getAttribute("aria-expanded") !== "true");
  });

  if (closeBtn) {
    closeBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      open(false);
      btn.focus();
    });
  }

  /* A menu that only closes by its own button is a menu you have to fight.
     The scrim is not inside the panel, so tapping the dimmed page counts
     as outside and shuts it, which is what tapping it looks like it does. */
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


/* ==========================================================================
   Lightbox.

   Any link carrying data-lightbox opens its target in a dialog instead of a
   new tab. The href stays a real link to the file, so without script — or
   in a browser with no dialog support — clicking still does something
   sensible rather than nothing.

   showModal() is doing the hard parts: Escape, the focus trap, the inert
   background, and focus returning to the thumbnail that was clicked.

   The dialog is built once, on first use, so a page with no lightbox links
   never makes one and no page has to carry the markup.
   ========================================================================== */
(function () {
  "use strict";

  var dlg = null;
  var img = null;
  var cap = null;

  function build() {
    dlg = document.createElement("dialog");
    dlg.className = "lightbox";
    dlg.setAttribute("aria-label", "Enlarged image");

    var close = document.createElement("button");
    close.type = "button";
    close.className = "lightbox__close";
    close.setAttribute("aria-label", "Close");
    close.innerHTML =
      '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round"/></svg>';
    close.addEventListener("click", function () { dlg.close(); });

    img = document.createElement("img");
    img.alt = "";

    cap = document.createElement("p");
    cap.className = "lightbox__cap";

    dlg.appendChild(close);
    dlg.appendChild(img);
    dlg.appendChild(cap);

    /* A click that lands on the dialog itself landed on the backdrop:
       anything on the picture targets the picture. */
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg) dlg.close();
    });

    /* Dropping the source on close keeps a large image out of memory and
       stops the previous one showing before the next has loaded. */
    dlg.addEventListener("close", function () { img.removeAttribute("src"); });

    document.body.appendChild(dlg);
  }

  /* Delegated, so links added after load work too. */
  document.addEventListener("click", function (e) {
    var link = e.target.closest ? e.target.closest("a[data-lightbox]") : null;
    if (!link) return;

    /* Let a modified click do what the person asked for: a new tab, a
       download, a saved file. The dialog is only for a plain click. */
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;

    if (!dlg) build();
    if (typeof dlg.showModal !== "function") return;   // no support: follow the href

    e.preventDefault();

    img.src = link.getAttribute("href");
    img.alt = link.dataset.caption || "";
    cap.textContent = link.dataset.caption || "";
    cap.hidden = !link.dataset.caption;

    /* Artwork drawn on black needs the ground it was drawn for, or it
       opens as an empty rectangle. */
    dlg.classList.toggle("is-dark", link.dataset.dark !== undefined);
    dlg.classList.toggle("is-light", link.dataset.light !== undefined);

    dlg.showModal();
  });
})();

/* ==========================================================================
   Flip card.

   The face turned away is hidden from screen readers as well as from view,
   so the button is only ever announced as the side that is showing.
   ========================================================================== */
(function () {
  "use strict";

  var card = document.getElementById("flc");
  if (!card) return;

  var front = card.querySelector(".flc__front");
  var back = card.querySelector(".flc__back");

  card.addEventListener("click", function () {
    var flipped = card.classList.toggle("is-flipped");
    front.setAttribute("aria-hidden", String(flipped));
    back.setAttribute("aria-hidden", String(!flipped));
  });
})();

/* ==========================================================================
   Rolling word swap. A stack of words stepping up through a clipped slot.

   The first word is cloned onto the end, so the step that would wrap lands
   on the duplicate; the stack is then snapped back to the top with the
   transition off, which no one sees because the two frames are identical.
   ========================================================================== */
(function () {
  "use strict";

  var stack = document.getElementById("wrl-stack");
  if (!stack) return;

  var words = ["roofers.", "builders.", "trades.", "you."];
  var ROW = 34;        // must match .wrl__slot height in the stylesheet

  words.concat(words[0]).forEach(function (w) {
    var span = document.createElement("span");
    span.textContent = w;
    stack.appendChild(span);
  });

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;           // the first word stays in the slot
  }

  var i = 0;

  setInterval(function () {
    i++;
    stack.style.transition = "";
    stack.style.transform = "translateY(" + (-i * ROW) + "px)";

    if (i === words.length) {
      setTimeout(function () {
        stack.style.transition = "none";
        stack.style.transform = "translateY(0px)";
        i = 0;
      }, 620);
    }
  }, 1900);
})();

/* ==========================================================================
   Typewriter with cycling words. Types a word, holds it, deletes it, moves
   on. The marquee beside it is pure CSS and needs nothing here.
   ========================================================================== */
(function () {
  "use strict";

  var out = document.getElementById("twr-out");
  if (!out) return;

  var words = ["roofs", "decks", "siding", "gutters"];

  /* Someone who has asked for less movement gets the sentence finished
     rather than an empty gap where the word should be. */
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    out.textContent = words[0];
    return;
  }

  var w = 0, i = 0, deleting = false;

  function tick() {
    var word = words[w];
    i += deleting ? -1 : 1;
    out.textContent = word.slice(0, i);

    var wait = deleting ? 38 : 70;
    if (!deleting && i === word.length) {
      /* the hold at the end is what makes it read as typing */
      wait = 1400;
      deleting = true;
    } else if (deleting && i === 0) {
      deleting = false;
      w = (w + 1) % words.length;
      wait = 260;
    }

    setTimeout(tick, wait);
  }

  tick();
})();
