/* ==========================================================================
   Client portal — decryption.

   Every client's build details ship as their own AES-256-GCM blob in
   portal-data.js. A typed password is tried against each blob in turn; GCM's
   authentication tag means only the right password produces plaintext, and a
   wrong one fails cleanly rather than yielding garbage.

   The point of one blob per client rather than one shared gate: a client who
   views the page source sees ciphertext, including everyone else's. Their
   password only derives a key that authenticates against their own entry.

   Worth being honest about the limit: this is a static site, so the
   ciphertext is downloadable by anyone who finds the URL. A short or guessable
   password can be attacked offline at leisure. Give clients long passwords.
   ========================================================================== */
(function () {
  "use strict";

  var PBKDF2_ITERATIONS = 120000;   // must match build-portal.js
  var SESSION_KEY = "orbit.portal.v1";

  var gate = document.getElementById("gate");
  var build = document.getElementById("build");
  var form = document.getElementById("gate-form");
  var input = document.getElementById("gate-pw");
  var go = document.getElementById("gate-go");
  var note = document.getElementById("gate-note");
  var status = document.getElementById("status");
  var frame = document.getElementById("build-frame");

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function deriveKey(password, salt) {
    var base = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
  }

  /* Returns the matching entry, or null when the password fits none of them. */
  async function unlock(password) {
    var entries = window.PORTAL_ENTRIES || [];
    for (var i = 0; i < entries.length; i++) {
      var raw;
      try {
        raw = b64ToBytes(entries[i]);
      } catch (err) {
        continue;                       // a corrupt entry must not stop the rest
      }
      var salt = raw.slice(0, 16);
      var iv = raw.slice(16, 28);
      var body = raw.slice(28);         // ciphertext||tag, as Web Crypto wants it

      try {
        var key = await deriveKey(password, salt);
        var plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, body);
        return JSON.parse(new TextDecoder().decode(plain));
      } catch (err) {
        /* Wrong password for this entry. That is the normal case for every
           entry but one, so it is not worth reporting. */
      }
    }
    return null;
  }

  function show(entry) {
    document.getElementById("build-client").textContent = entry.client;

    var noteEl = document.getElementById("build-note");
    noteEl.textContent = entry.note || "";
    noteEl.hidden = !entry.note;

    var urlEl = document.getElementById("build-url");
    urlEl.textContent = entry.url;
    urlEl.href = entry.url;
    document.getElementById("build-open").href = entry.url;

    var updatedRow = document.getElementById("build-updated-row");
    document.getElementById("build-updated").textContent = entry.updated || "";
    updatedRow.hidden = !entry.updated;

    frame.src = entry.url;

    gate.hidden = true;
    build.hidden = false;
    status.textContent = "Signed in as " + entry.client + ".";
    document.title = entry.client + " — Client Portal";
  }

  function lock() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (err) {}
    frame.removeAttribute("src");
    build.hidden = true;
    gate.hidden = false;
    note.classList.remove("is-error");
    note.textContent = "";
    input.value = "";
    status.textContent = "Enter your password to continue.";
    document.title = "Client Portal — Orbit Studio";
    input.focus();
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    var password = input.value.trim();

    if (!password) {
      note.classList.add("is-error");
      note.textContent = "Enter your password to continue.";
      return;
    }

    if (!window.isSecureContext || !crypto.subtle) {
      note.classList.add("is-error");
      note.textContent = "This page has to be opened over https to work.";
      return;
    }

    note.classList.remove("is-error");
    note.textContent = "";
    go.disabled = true;
    go.textContent = "Checking\u2026";
    status.textContent = "Checking\u2026";

    /* Let the browser paint the disabled state before PBKDF2 blocks: at
       120,000 iterations per entry this takes a visible moment, and a button
       that looks idle invites a second click. */
    await new Promise(function (r) { setTimeout(r, 16); });

    var entry = await unlock(password);

    go.disabled = false;
    go.textContent = "View My Build";

    if (!entry) {
      note.classList.add("is-error");
      note.textContent = "That password does not match any build.";
      status.textContent = "Enter your password to continue.";
      input.select();
      return;
    }

    /* sessionStorage, not localStorage: a client preview is not a public
       showcase, so being signed in should not outlive the browser tab —
       particularly on a shared or borrowed machine. */
    try { sessionStorage.setItem(SESSION_KEY, password); } catch (err) {}
    show(entry);
  });

  document.getElementById("build-lock").addEventListener("click", lock);

  document.getElementById("build-reload").addEventListener("click", function () {
    var src = frame.src;
    frame.removeAttribute("src");
    // cache-bust so a rebuilt page is actually re-fetched, not re-shown
    frame.src = src + (src.indexOf("?") > -1 ? "&" : "?") + "r=" + Date.now();
    status.textContent = "Preview reloaded.";
  });

  /* Resume an unlocked session on reload, so a client who refreshes is not
     asked again inside the same tab. */
  (async function resume() {
    var saved = null;
    try { saved = sessionStorage.getItem(SESSION_KEY); } catch (err) {}
    if (!saved || !window.isSecureContext || !crypto.subtle) {
      input.focus();
      return;
    }
    var entry = await unlock(saved);
    if (entry) show(entry);
    else { try { sessionStorage.removeItem(SESSION_KEY); } catch (err) {} input.focus(); }
  })();
})();
