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
      /* Says how many are inside while it is shut, so the row is worth
         reading without opening it. */
      el("colors-count").textContent =
        colors.length + (colors.length === 1 ? " colour" : " colours");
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
        li.appendChild(use);
        li.appendChild(hex);
        list.appendChild(li);
      });
      any = true;
    }

    var assets = entry.assets || [];
    if (block("cell-assets", assets.length > 0)) {
      el("assets-count").textContent =
        assets.length + (assets.length === 1 ? " item" : " items");
      var ul = el("sheet-assets");
      ul.textContent = "";
      assets.forEach(function (a) {
        var li = document.createElement("li");

        if (a.file) {
          /* A link, so site.js picks it up: one lightbox for the whole site
             rather than one here and another on the services page. The href
             is a real one, so it still does something without script. */
          var thumb = document.createElement("a");
          thumb.className = "sheet__thumb" + (a.dark ? " is-dark" : "");
          thumb.href = a.file;
          thumb.setAttribute("data-lightbox", "");
          thumb.setAttribute("data-caption",
            (a.name || "") + (a.note ? " \u2014 " + a.note : ""));
          if (a.dark) thumb.setAttribute("data-dark", "");

          var img = document.createElement("img");
          img.src = a.file;
          img.alt = "";
          img.loading = "lazy";
          thumb.appendChild(img);

          li.appendChild(thumb);
        }

        var body = document.createElement("div");

        var name = document.createElement("b");
        name.textContent = a.name || a.file || "";
        body.appendChild(name);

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

  /* ------------------------------------------------------------------
     The change board.

     Each post is still sent to us — that is what puts it in front of
     anyone who can act on it. The board is the client's own copy, so they
     can see what they have already asked for and when, instead of
     wondering whether they sent it.

     It lives in this browser. Two honest consequences: the same client on
     a different device sees an empty board, and clearing site data clears
     it. A board we both read from the same list needs somewhere to keep
     it that is not a static file host.
     ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------
     Where the board keeps its posts.

     Fill these two in and every client sees the same list, whichever
     device they open it on. Leave them empty and the board falls back to
     this browser only, which is where it started.

     Both values are public by design: the anon key is meant to ship in a
     page, and the table is guarded by row-level security rather than by
     keeping the key secret. The honest consequence is that anyone who
     reads the page source can read the posts, so nothing belongs on this
     board that would matter if a stranger saw it.

     Setup is in vault-src/supabase-setup.md.
     ------------------------------------------------------------------ */
  var SUPABASE_URL = "https://emqvkbrqladnyqmqafvl.supabase.co";
  var SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVtcXZrYnJxbGFkbnlxbXFhZnZsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg1OTY0NzUsImV4cCI6MjExNDE3MjQ3NX0.heHPwM5TFVRMzhmM9o7OWfgVGF71LS23Un3NZV8wE3w";
  var SUPABASE_TABLE = "changes";

  function sharedBoard() { return !!(SUPABASE_URL && SUPABASE_KEY); }

  function restUrl(table, query) {
    return SUPABASE_URL.replace(/\/+$/, "") + "/rest/v1/" + table +
           (query ? "?" + query : "");
  }

  function restHeaders(extra) {
    var h = { apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY };
    for (var k in extra) h[k] = extra[k];
    return h;
  }

  var BOARD_KEY = "orbit.portal.changes.v1";
  var currentClient = "";

  function boardKeyFor(client) { return BOARD_KEY + ":" + client; }

  function readPosts(client) {
    try {
      var raw = localStorage.getItem(boardKeyFor(client));
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];                       // unreadable is the same as empty
    }
  }

  function writePosts(client, posts) {
    try { localStorage.setItem(boardKeyFor(client), JSON.stringify(posts)); }
    catch (err) {}                     // a full or blocked store must not break posting
  }

  function stamp(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleString(undefined, {
      day: "numeric", month: "long", year: "numeric",
      hour: "numeric", minute: "2-digit",
    });
  }

  async function renderBoard(client) {
    var posts = sharedBoard() ? await fetchPosts(client) : readPosts(client);
    var wrap = el("board");
    var list = el("board-list");

    wrap.hidden = posts.length === 0;
    el("board-count").textContent =
      posts.length + (posts.length === 1 ? " change posted" : " changes posted");
    el("board-where").textContent =
      sharedBoard() ? "visible to everyone on this project" : "kept on this device";

    list.textContent = "";
    posts.forEach(function (post) {
      var li = document.createElement("li");

      var when = document.createElement("time");
      when.className = "board__when";
      when.dateTime = post.at;
      when.textContent = stamp(post.at);

      var body = document.createElement("p");
      body.className = "board__text";
      body.textContent = post.text;     // never innerHTML: this is typed input

      li.appendChild(when);
      li.appendChild(body);
      list.appendChild(li);
    });
  }

  /* Reads the shared list for this project, newest first. A failure here
     is reported rather than swallowed: an empty board that is empty because
     the request failed looks exactly like one nobody has posted to. */
  async function fetchPosts(client) {
    try {
      var res = await fetch(
        restUrl(SUPABASE_TABLE, "project=eq." + encodeURIComponent(client) +
                "&select=at,text&order=at.desc"),
        { headers: restHeaders() }
      );
      if (!res.ok) throw new Error("HTTP " + res.status);
      boardTrouble("");
      return await res.json();
    } catch (err) {
      console.warn("[orbit] could not read the board:", err);
      boardTrouble("The posted changes could not be loaded just now. " +
                   "Anything you post still reaches us.");
      return [];
    }
  }

  function boardTrouble(message) {
    var note = el("board-trouble");
    note.textContent = message;
    note.hidden = !message;
  }

  async function addPost(client, text) {
    if (!text) return;

    if (!sharedBoard()) {
      var posts = readPosts(client);
      posts.unshift({ at: new Date().toISOString(), text: text });
      writePosts(client, posts);
      renderBoard(client);
      return;
    }

    try {
      var res = await fetch(restUrl(SUPABASE_TABLE), {
        method: "POST",
        headers: restHeaders({
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        }),
        body: JSON.stringify({ project: client, text: text }),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      boardTrouble("");
    } catch (err) {
      /* The post is already on its way to us by email, so it is not lost —
         but the board is about to redraw without it, and saying nothing
         would make it look as though the post vanished. */
      console.warn("[orbit] could not post to the board:", err);
      boardTrouble("That did not reach the board, but it did reach us by " +
                   "email. It will appear once we add it.");
    }

    renderBoard(client);
  }

  /* ------------------------------------------------------------------
     Site checklist: what is done, and what is still outstanding.

     The list is the same for every build, so it lives here rather than in
     each client's encrypted sheet — one place to edit, and no re-encrypting
     a build just to add a line to it.

     The ids are half the primary key in the database. Renaming a label is
     free; changing an id orphans whatever was ticked against the old one,
     so they are written once and then left alone.
     ------------------------------------------------------------------ */
  var CHECK_TABLE = "checklist";
  var CHECK_KEY = "orbit.portal.checklist.v1";

  /* Split by who it is waiting on, which is the thing a client actually
     wants from a checklist: not just what is left, but what is left for
     them as against what is left for us. */
  var CHECK_GROUPS = [
    { title: "From you",
      note: "What we need from your side before the build can finish.",
      items: [
        { id: "logo",    label: "Logo files" },
        { id: "photos",  label: "Photos of your work" },
        { id: "details", label: "Business details \u2014 phone, email, hours" },
        { id: "areas",   label: "Areas you cover" },
        { id: "reviews", label: "Google reviews link" },
        { id: "domain",  label: "Domain name" },
      ] },
    { title: "From us",
      note: "What we build once the above is in.",
      items: [
        { id: "favicon",    label: "Favicon" },
        { id: "hero-title", label: "Hero title" },
        { id: "hero-copy",  label: "Hero write-up" },
        { id: "pages",      label: "Page copy" },
        { id: "colours",    label: "Colour scheme" },
        { id: "form",       label: "Contact form" },
        { id: "mobile",     label: "Mobile layout" },
        { id: "search",     label: "Search listing" },
        { id: "live",       label: "Final check and go live" },
      ] },
  ];

  function checkKeyFor(client) { return CHECK_KEY + ":" + client; }

  function readChecks(client) {
    try {
      var raw = localStorage.getItem(checkKeyFor(client));
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (err) {
      return {};
    }
  }

  function writeChecks(client, state) {
    try { localStorage.setItem(checkKeyFor(client), JSON.stringify(state)); }
    catch (err) {}
  }

  function checkTrouble(message) {
    var note = el("checklist-trouble");
    note.textContent = message;
    note.hidden = !message;
  }

  /* A failed read returns nothing, which draws every box unticked — the same
     picture as a build nobody has started. Said out loud rather than left to
     look like progress that was lost. */
  async function fetchChecks(client) {
    try {
      var res = await fetch(
        restUrl(CHECK_TABLE, "project=eq." + encodeURIComponent(client) +
                "&select=item,done,at"),
        { headers: restHeaders() }
      );
      if (!res.ok) throw new Error("HTTP " + res.status);
      var state = {};
      (await res.json()).forEach(function (row) {
        state[row.item] = { done: !!row.done, at: row.at };
      });
      checkTrouble("");
      return state;
    } catch (err) {
      console.warn("[orbit] could not read the checklist:", err);
      checkTrouble("The checklist could not be loaded just now, so the ticks " +
                   "below may be out of date. Reload in a moment.");
      return {};
    }
  }

  async function saveCheck(client, item, done) {
    if (!sharedBoard()) {
      var state = readChecks(client);
      state[item] = { done: done, at: new Date().toISOString() };
      writeChecks(client, state);
      return true;
    }

    try {
      var res = await fetch(restUrl(CHECK_TABLE), {
        method: "POST",
        headers: restHeaders({
          "Content-Type": "application/json",
          /* One row per project and item, so ticking a box a second time
             updates that row instead of adding another next to it. */
          Prefer: "resolution=merge-duplicates,return=minimal",
        }),
        body: JSON.stringify({
          project: client, item: item, done: done,
          at: new Date().toISOString(),
        }),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      checkTrouble("");
      return true;
    } catch (err) {
      console.warn("[orbit] could not save the checklist:", err);
      checkTrouble("That tick did not save, so it has been put back. " +
                   "Try again in a moment.");
      return false;
    }
  }

  function paintTotals(state) {
    var done = 0, all = 0;
    CHECK_GROUPS.forEach(function (group) {
      group.items.forEach(function (item) {
        all++;
        if (state[item.id] && state[item.id].done) done++;
      });
    });
    el("checklist-count").textContent = done + " of " + all + " done";
    el("checklist-fill").style.width = all ? (done / all * 100) + "%" : "0%";
  }

  async function renderChecklist(client) {
    var groups = el("checklist-groups");
    var state = sharedBoard() ? await fetchChecks(client) : readChecks(client);

    groups.textContent = "";

    CHECK_GROUPS.forEach(function (group) {
      var sec = document.createElement("section");
      sec.className = "checkgroup";

      var head = document.createElement("h3");
      head.textContent = group.title;
      sec.appendChild(head);

      var note = document.createElement("p");
      note.className = "checkgroup__note";
      note.textContent = group.note;
      sec.appendChild(note);

      var list = document.createElement("ul");
      list.className = "checks";

      group.items.forEach(function (item) {
        var row = state[item.id] || {};

        var li = document.createElement("li");
        li.className = "check";
        li.classList.toggle("is-done", !!row.done);

        var label = document.createElement("label");
        label.className = "check__label";

        var box = document.createElement("input");
        box.type = "checkbox";
        box.className = "check__box";
        box.checked = !!row.done;

        var span = document.createElement("span");
        span.className = "check__text";
        span.textContent = item.label;

        var when = document.createElement("span");
        when.className = "check__when";
        when.textContent = row.done && row.at ? stamp(row.at) : "";

        /* Ticked at once rather than after the round trip, so the box does
           not lag the click — and put back if the save does not land. */
        box.addEventListener("change", async function () {
          var want = box.checked;
          box.disabled = true;
          li.classList.toggle("is-done", want);

          var ok = await saveCheck(client, item.id, want);
          box.disabled = false;

          if (!ok) {
            box.checked = !want;
            li.classList.toggle("is-done", !want);
            return;
          }

          state[item.id] = { done: want, at: new Date().toISOString() };
          when.textContent = want ? stamp(state[item.id].at) : "";
          paintTotals(state);
        });

        label.appendChild(box);
        label.appendChild(span);
        li.appendChild(label);
        li.appendChild(when);
        list.appendChild(li);
      });

      sec.appendChild(list);
      groups.appendChild(sec);
    });

    paintTotals(state);
    el("build-checklist").hidden = false;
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
    if (changes) {
      changes.dataset.subject = "Change request — " + entry.client;

      /* Posted only once the send is confirmed, so the board never shows a
         request that never left the building. Bound once per sign-in. */
      if (!changes.dataset.bound) {
        changes.dataset.bound = "1";
        changes.addEventListener("formspree:sent", function (ev) {
          addPost(currentClient, (ev.detail.data.get("changes") || "").trim());
        });
      }
    }

    currentClient = entry.client;
    renderBoard(entry.client);
    renderChecklist(entry.client);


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
