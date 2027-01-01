/* ==========================================================================
   Homepage choreography.

   Loaded only by index.html. Its whole job is to let groups of things arrive
   one after another instead of all at once, which is the difference between
   a page that appears and a page that is presented.

   Two rules it keeps:

   - Nothing is hidden unless it can be shown again. The hiding class is
     added here, by script, after checking that the browser can observe
     elements and that the reader has not asked for less movement. If either
     is missing, this file does nothing at all and the page renders as
     written. A page that needs script to reveal itself is a page that breaks
     when the script does not arrive.

   - Each element is watched until it arrives and then let go. There is no
     scroll handler, nothing is measured while you scroll, and once the page
     has been read through, the observer is holding nothing.
   ========================================================================== */
(function () {
  "use strict";

  if (!("IntersectionObserver" in window)) return;
  if (!window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  /* Groups whose children should arrive in sequence. Each entry is a
     container; its element children are numbered and delayed in turn. */
  var GROUPS = [
    ".services",      /* the numbered service cards */
    ".features",      /* the specimen cards */
    ".contact",       /* email and phone */
    "#contact-form"   /* the fields, then the button */
  ];

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("in");
      io.unobserve(entry.target);          // it only has to arrive once
    });
  }, { rootMargin: "0px 0px -6% 0px", threshold: 0.08 });

  GROUPS.forEach(function (sel) {
    var group = document.querySelector(sel);
    if (!group) return;

    var kids = group.children;
    if (!kids.length) return;

    /* The index rides on the element as a custom property and the stylesheet
       multiplies it by one step. Capped low: a stagger is a sequence, not a
       queue, and the last card of a long list should not be a third of a
       second behind the first before its own 620ms has even started.

       The whole group is on screen inside half a second either way. */
    for (var i = 0; i < kids.length; i++) {
      kids[i].style.setProperty("--i", Math.min(i, 4));
    }

    group.classList.add("st");
    io.observe(group);
  });

  /* The hero image is handled on its own: it carries a slow drift on
     transform, so its arrival has to be opacity or the two would fight over
     the same property. */
  var art = document.querySelector(".hero__art");
  if (art) {
    art.classList.add("st-fade");
    /* It is on screen at load, so there is nothing to wait for — one frame,
       to let the class take before the transition is asked to run. */
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { art.classList.add("in"); });
    });
  }
})();
