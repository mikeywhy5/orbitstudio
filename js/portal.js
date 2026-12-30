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

  var gate = document.getElementById("gate");
  var build = document.getElementById("build");
  var form = document.getElementById("gate-form");
  var input = document.getElementById("gate-pw");
  var go = document.getElementById("gate-go");
  var note = document.getElementById("gate-note");
  var status = document.getElementById("status");
  var frame = document.getElementById("build-frame");
  var resting = "Enter your password to continue.";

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

  function el(id) { return document.getElementById(id); }

  /* Show a block only when there is something to put in it, so a client with
     no build sheet gets the preview alone rather than a column of empty
     headings. */
  function block(id, has) { el(id).hidden = !has; return has; }

  function text(id, value) {
    el(id).textContent = value || "";
    return !!value;
  }

  /* ------------------------------------------------------------------
     The build sheet: what the site is made of, above the preview of it.
     ------------------------------------------------------------------ */
  function sheet(entry) {
    var any = false;

    el("sheet-overview").hidden = !text("sheet-overview", entry.overview);
    any = any || !!entry.overview;

    if (block("cell-logo", !!entry.logo)) {
      var logo = el("sheet-logo");
      logo.src = entry.logo;
      logo.alt = entry.client + " logo";
      /* A lockup drawn white for a dark header is invisible on a light
         tile. Where the build says so, the tile goes dark instead. */
      logo.parentNode.classList.toggle("is-dark", entry.logoDark === true);
      any = true;
    }

    if (block("cell-favicon", !!entry.favicon)) {
      var fav = el("sheet-favicon");
      fav.src = entry.favicon;
      fav.alt = entry.client + " favicon";
      fav.parentNode.classList.toggle("is-dark", entry.logoDark === true);
      el("sheet-favicon-note").hidden = !text("sheet-favicon-note", entry.faviconNote);
      any = true;
    }

    var hero = entry.hero || {};
    if (block("cell-hero", !!(hero.title || hero.phrase))) {
      el("sheet-hero-title").hidden = !text("sheet-hero-title", hero.title);
      el("sheet-hero-phrase").hidden = !text("sheet-hero-phrase", hero.phrase);
      any = true;
    }

    var colors = entry.colors || [];
    if (block("cell-colors", colors.length > 0)) {
      var list = el("sheet-colors");
      list.textContent = "";
      colors.forEach(function (c) {
        var li = document.createElement("li");
        li.className = "swatch";

        var chip = document.createElement("span");
        chip.className = "swatch__chip";
        /* Set as a property, never interpolated into markup: these values
           come out of the decrypted blob, and a stray quote in one would
           otherwise be writing CSS. */
        chip.style.background = c.hex || "transparent";

        var name = document.createElement("b");
        name.textContent = c.name || "";

        var hex = document.createElement("code");
        hex.textContent = (c.hex || "").toUpperCase();

        var use = document.createElement("span");
        use.className = "swatch__use";
        use.textContent = c.use || "";

        li.appendChild(chip);
        li.appendChild(name);
        li.appendChild(hex);
        li.appendChild(use);
        list.appendChild(li);
      });
      any = true;
    }

    var assets = entry.assets || [];
    if (block("cell-assets", assets.length > 0)) {
      var ul = el("sheet-assets");
      ul.textContent = "";
      assets.forEach(function (a) {
        var li = document.createElement("li");

        if (a.file) {
          var thumb = document.createElement("span");
          thumb.className = "sheet__thumb" + (a.dark ? " is-dark" : "");
          var img = document.createElement("img");
          img.src = a.file;
          img.alt = "";
          img.loading = "lazy";
          thumb.appendChild(img);
          li.appendChild(thumb);
        }

        var body = document.createElement("div");
        var b = document.createElement("b");
        b.textContent = a.name || a.file || "";
        body.appendChild(b);

        if (a.note) {
          var p = document.createElement("p");
          p.textContent = a.note;
          body.appendChild(p);
        }

        li.appendChild(body);
        ul.appendChild(li);
      });
      any = true;
    }

    el("build-sheet").hidden = !any;
  }

  function show(entry) {
    document.getElementById("build-client").textContent = entry.client;

    /* Live or not. Treated as a fact about the build rather than decoration:
       grey until someone sets it, so the default never reads as a colour
       that was forgotten. */
    var live = entry.status === "live";
    var statusEl = el("build-status");
    statusEl.textContent = live ? "Live" : "Offline";
    statusEl.classList.toggle("is-live", live);

    var noteEl = document.getElementById("build-note");
    noteEl.textContent = entry.note || "";
    noteEl.hidden = !entry.note;

    /* So a change request says which build it is about without the client
       having to, and without us guessing from the reply address. */
    var project = el("c-project");
    if (project) project.value = entry.client;
    var changes = document.getElementById("changes-form");
    if (changes) changes.dataset.subject = "Change request — " + entry.client;

    var uproject = el("u-project");
    if (uproject) uproject.value = entry.client;
    var files = document.getElementById("files-form");
    if (files) files.dataset.subject = "Files — " + entry.client;

    /* The address the finished site will answer on, which is not the
       address of the preview. Shown as plain text rather than a link: it
       would otherwise read "www.theirdomain.ca" and open the preview, or
       open the old site from inside the portal for the new one. The
       preview stays one click away on Open in New Tab.

       Without a website field it falls back to linking the preview URL,
       which is what every entry did before. */
    var urlEl = document.getElementById("build-url");
    if (entry.website) {
      urlEl.textContent = entry.website;
      urlEl.removeAttribute("href");
      urlEl.removeAttribute("target");
      urlEl.classList.add("is-plain");
    } else {
      urlEl.textContent = entry.url;
      urlEl.href = entry.url;
      urlEl.setAttribute("target", "_blank");
      urlEl.classList.remove("is-plain");
    }
    document.getElementById("build-open").href = entry.url;

    var updatedRow = document.getElementById("build-updated-row");
    document.getElementById("build-updated").textContent = entry.updated || "";
    updatedRow.hidden = !entry.updated;

    sheet(entry);

    /* A pane that is blank because the host forbids framing looks like a
       broken build. Say which it is. */
    var framed = entry.framed !== false;
    el("preview-blocked").hidden = framed;
    document.querySelector(".preview-wrap").hidden = !framed;
    el("build-reload").hidden = !framed;
    if (framed) frame.src = entry.url;
    else frame.removeAttribute("src");

    gate.hidden = true;
    build.hidden = false;
    /* What the footer rests on while a build is open. Kept so a passing
       message can put it back rather than leaving the bar on "Preview
       reloaded." for the rest of the visit. */
    resting = "Project: " + entry.client;
    status.textContent = resting;
    document.title = entry.client + " — Client Portal";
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

    /* The password is not kept anywhere. It was held for the tab's lifetime
       so a refresh would not ask again, which also meant arriving from the
       homepage a second time walked straight in. Asking every time is the
       point of the gate. */
    show(entry);
  });

  document.getElementById("build-reload").addEventListener("click", function () {
    var src = frame.getAttribute("src");
    if (!src) return;
    frame.removeAttribute("src");
    // cache-bust so a rebuilt page is actually re-fetched, not re-shown
    frame.src = src + (src.indexOf("?") > -1 ? "&" : "?") + "r=" + Date.now();
    status.textContent = "Preview reloaded.";
    setTimeout(function () {
      if (status.textContent === "Preview reloaded.") status.textContent = resting;
    }, 2500);
  });

  /* Earlier versions kept the typed password to skip the gate on a reload
     — in sessionStorage, and before that in localStorage, which survives
     the browser closing. Not writing it any more does nothing for anyone
     who already signed in once, so both are cleared on every load. A
     client's password should not be sitting in their browser storage after
     we have stopped putting it there. */
  ['sessionStorage', 'localStorage'].forEach(function (where) {
    try { window[where].removeItem('orbit.portal.v1'); } catch (err) {}
  });

  /* Every arrival starts at the gate: there is nothing to resume from, so
     reaching a build always means typing the password. */
  input.focus();
})();
