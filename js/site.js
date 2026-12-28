/* Orbit Studio — homepage. Only the contact form needs scripting. */
(function () {
  "use strict";

  var yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* Same Formspree form the client portal and the old site post to; the
     _subject is what separates them in the inbox. */
  var ENDPOINT = "https://formspree.io/f/xppqjblz";

  var form = document.getElementById("contact-form");
  if (!form) return;

  var note = document.getElementById("f-note");
  var submit = document.getElementById("f-submit");
  var fields = ["f-name", "f-email", "f-message"].map(function (id) {
    return document.getElementById(id);
  });

  function invalid(field) {
    var v = field.value.trim();
    if (!v) return "required";
    if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "email";
    return null;
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();

    for (var i = 0; i < fields.length; i++) {
      var why = invalid(fields[i]);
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
      data.append("_subject", "New enquiry from orbitstudio");
      var res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: data,
      });
      if (!res.ok) throw new Error("HTTP " + res.status);

      note.textContent = "Thanks \u2014 that is sent. We will reply within one business day.";
      form.reset();
    } catch (err) {
      console.warn("[orbit] contact form failed to send:", err);
      note.classList.add("is-error");
      note.textContent =
        "That did not send. Please email mikeyounie@hotmail.com or call (604) 316-8878.";
    } finally {
      submit.disabled = false;
      submit.textContent = "Send";
    }
  });
})();
