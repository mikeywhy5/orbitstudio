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
   Theme switch — Modern (default) <-> Old School.

   The attribute lives on <html> rather than <body> so the inline script in
   each page's <head> can undo it before anything paints. All this file does
   is flip it and remember the choice.
   ========================================================================== */
(function () {
  "use strict";

  var KEY = "orbit.theme";
  var toggle = document.getElementById("theme-toggle");
  if (!toggle) return;

  function apply(modern) {
    if (modern) document.documentElement.setAttribute("data-theme", "modern");
    else document.documentElement.removeAttribute("data-theme");
    // role=switch carries the state; the label stays the thing it switches on
    toggle.setAttribute("aria-checked", modern ? "true" : "false");
  }

  // the inline script has already settled the attribute; catch the button up
  apply(document.documentElement.getAttribute("data-theme") === "modern");

  toggle.addEventListener("click", function () {
    var modern = toggle.getAttribute("aria-checked") !== "true";
    apply(modern);
    try { localStorage.setItem(KEY, modern ? "modern" : "retro"); } catch (e) {}
  });
})();
