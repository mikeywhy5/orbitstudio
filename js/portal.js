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

  /* ------------------------------------------------------------------
     Staying signed in.

     Twenty minutes from the password being typed, so a reload, a trip to
     the homepage and back, or a tab left open over a phone call does not
     ask again. The window is fixed rather than sliding: it ends when it
     ends, which is easier for everyone to reason about than a clock that
     keeps restarting.

     What is kept is the decrypted sheet, never the password. The sheet is
     exactly what the password protects, so a borrowed computer gives up no
     more than the open page already does — and a client who uses that
     password elsewhere does not have it sitting in their browser. It goes
     in sessionStorage, so closing the tab ends the window early too.
     ------------------------------------------------------------------ */
  var SESSION_KEY = "orbit.portal.session.v1";
  var SESSION_MINUTES = 20;

  function keepSession(entry) {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({
        until: Date.now() + SESSION_MINUTES * 60 * 1000,
        entry: entry,
      }));
    } catch (err) {}      // a blocked or full store only means signing in again
  }

  function resumeSession() {
    var raw;
    try { raw = sessionStorage.getItem(SESSION_KEY); }
    catch (err) { return null; }
    if (!raw) return null;

    try {
      var saved = JSON.parse(raw);
      if (saved && saved.entry && saved.until > Date.now()) return saved.entry;
    } catch (err) {}

    dropSession();        // expired, or unreadable: start again at the gate
    return null;
  }

  function dropSession() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (err) {}
  }

  function el(id) { return document.getElementById(id); }

  /* Show a block only when there is something to put in it, so a client with
     no build sheet gets the preview alone rather than a column of empty
     headings. */
  function block(id, has) { el(id).hidden = !has; return has; }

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
      any = true;
    }

    if (block("cell-cards", !!entry.cards)) {
      var cards = el("sheet-cards");
      cards.href = entry.cards;
      cards.setAttribute("data-caption",
        entry.client + " \u2014 business cards, both sides");
      var cardsImg = el("sheet-cards-img");
      cardsImg.src = entry.cards;
      cardsImg.alt = entry.client + " business cards, both sides";
      any = true;
    }

    /* The typefaces, and what each one is doing. Built from the sheet
       rather than read off the live site: the preview is an iframe from
       another document, and its stylesheets are not ours to inspect. */
    var fonts = entry.fonts || [];
    if (block("cell-fonts", fonts.length > 0)) {
      el("fonts-count").textContent =
        fonts.length + (fonts.length === 1 ? " font" : " fonts");
      var fontList = el("sheet-fonts");
      fontList.textContent = "";
      fonts.forEach(function (f) {
        var li = document.createElement("li");
        li.className = "font";

        /* The sample, one line per word: a face that behaves differently in
           capitals is worth showing twice. Decorative to a screen reader,
           which gets the name on the next line anyway.

           font-family is set as a property and never written into markup:
           the value comes out of the decrypted blob, and an invalid one is
           dropped by the CSSOM instead of writing CSS.

           The face has to be served from fonts/ for this to be the real
           thing; without it the sample quietly falls back to the page font.
           A client on a typeface we do not host yet needs the woff2 added. */
        var sample = document.createElement("span");
        sample.className = "font__sample";
        sample.setAttribute("aria-hidden", "true");
        sample.style.fontFamily = f.stack || ('"' + f.name + '", system-ui, sans-serif');

        var shown = Array.isArray(f.sample) ? f.sample : [f.sample || "AaBbCc"];
        shown.forEach(function (word) {
          var line = document.createElement("span");
          line.textContent = word;
          sample.appendChild(line);
        });

        var name = document.createElement("b");
        name.className = "font__name";
        name.textContent = f.name;

        var use = document.createElement("span");
        use.className = "font__use";
        use.textContent = f.where || "";

        li.appendChild(sample);
        li.appendChild(name);
        li.appendChild(use);
        fontList.appendChild(li);
      });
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

    /* What the build actually uses from the vault. The code beside each one
       is the vault's own, so a client can look it up and see it running. */
    var features = entry.features || [];
    if (block("cell-features", features.length > 0)) {
      el("features-count").textContent =
        features.length + (features.length === 1 ? " feature" : " features");
      var featList = el("sheet-features");
      featList.textContent = "";
      features.forEach(function (f) {
        var li = document.createElement("li");
        li.className = "feat";

        var ref = document.createElement("code");
        ref.textContent = f.ref || "";

        var name = document.createElement("b");
        name.textContent = f.name || "";

        var where = document.createElement("span");
        where.className = "feat__where";
        where.textContent = f.where || "";

        if (f.ref) li.appendChild(ref);
        li.appendChild(name);
        if (f.where) li.appendChild(where);
        featList.appendChild(li);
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

  function restUrl(query) {
    return SUPABASE_URL.replace(/\/+$/, "") + "/rest/v1/" + SUPABASE_TABLE +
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

      /* Their colour, down the edge of the card and again beside the name.
         Checked against the six on the form rather than trusted: this comes
         back from a table anyone holding the anon key can write to, and it
         is about to be set as a style. */
      var colour = /^#[0-9a-f]{6}$/i.test(post.colour || "") ? post.colour : "";
      if (colour) li.style.borderLeftColor = colour;

      var head = document.createElement("p");
      head.className = "board__by";

      if (colour) {
        var dot = document.createElement("span");
        dot.className = "board__dot";
        dot.style.background = colour;
        head.appendChild(dot);
      }

      /* Who asked, then when. Both typed or stamped rather than guessed, and
         a post from before the name was required simply has no name. */
      var who = post.who || post.by || "";
      if (who) {
        var byName = document.createElement("b");
        byName.textContent = who;       // never innerHTML: this is typed input
        head.appendChild(byName);
      }

      var when = document.createElement("time");
      when.className = "board__when";
      when.dateTime = post.at;
      when.textContent = stamp(post.at);
      head.appendChild(when);

      var body = document.createElement("p");
      body.className = "board__text";
      body.textContent = post.text;     // never innerHTML: this is typed input

      li.appendChild(head);
      li.appendChild(body);
      list.appendChild(li);
    });
  }

  /* Reads the shared list for this project, newest first. A failure here
     is reported rather than swallowed: an empty board that is empty because
     the request failed looks exactly like one nobody has posted to. */
  async function fetchPosts(client) {
    try {
      var res = await read(client);
      if (await dropMissing(res)) res = await read(client);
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

  /* The columns a board may or may not have. A table made before one of
     them answers 400 and says which column it is missing, so that one is
     switched off and the request goes again. A missing column then costs
     its own feature rather than the whole board, and adding it later needs
     nothing here. See vault-src/supabase-setup.md. */
  var extras = { who: true, colour: true };

  function selected() {
    var cols = ["at", "text"];
    for (var col in extras) if (extras[col]) cols.push(col);
    return cols.join(",");
  }

  /* True when something was switched off, so the caller knows to try the
     same request once more. */
  async function dropMissing(res) {
    if (res.status !== 400) return false;

    var body = "";
    try { body = await res.clone().text(); } catch (err) { return false; }

    var dropped = false;
    for (var col in extras) {
      if (extras[col] && body.indexOf(col) > -1) { extras[col] = false; dropped = true; }
    }
    if (dropped) console.warn("[orbit] the board is missing a column:", body);
    return dropped;
  }

  function post(client, text, who, colour) {
    var row = { project: client, text: text };
    if (extras.who && who) row.who = who;
    if (extras.colour && colour) row.colour = colour;
    return fetch(restUrl(), {
      method: "POST",
      headers: restHeaders({
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      }),
      body: JSON.stringify(row),
    });
  }

  function read(client) {
    return fetch(
      restUrl("project=eq." + encodeURIComponent(client) +
              "&select=" + selected() + "&order=at.desc"),
      { headers: restHeaders() }
    );
  }

  function boardTrouble(message) {
    var note = el("board-trouble");
    note.textContent = message;
    note.hidden = !message;
  }

  async function addPost(client, text, who, colour) {
    if (!text) return;

    if (!sharedBoard()) {
      var posts = readPosts(client);
      posts.unshift({
        at: new Date().toISOString(),
        text: text,
        who: who || "",
        colour: colour || "",
      });
      writePosts(client, posts);
      renderBoard(client);
      return;
    }

    try {
      var res = await post(client, text, who, colour);
      if (await dropMissing(res)) res = await post(client, text, who, colour);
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
          addPost(currentClient,
                  (ev.detail.data.get("changes") || "").trim(),
                  (ev.detail.data.get("who") || "").trim(),
                  (ev.detail.data.get("colour") || "").trim());
        });
      }
    }

    currentClient = entry.client;
    renderBoard(entry.client);


    /* The domain the finished site will answer on, which is not the address
       of the preview. It links out to that domain in a new tab; the stored
       value carries no scheme ("www.theirdomain.ca"), so one is added here.
       The preview stays one click away on Open in New Tab.

       Without a website field it falls back to linking the preview URL,
       which is what every entry did before. */
    var urlEl = document.getElementById("build-url");
    if (entry.website) {
      urlEl.textContent = entry.website;
      urlEl.href = /^https?:\/\//i.test(entry.website)
        ? entry.website
        : "https://" + entry.website;
      urlEl.setAttribute("target", "_blank");
    } else {
      urlEl.textContent = entry.url;
      urlEl.href = entry.url;
      urlEl.setAttribute("target", "_blank");
    }
    document.getElementById("build-open").href = entry.url;

    /* Who the domain and the site are actually hosted with, which is not
       always us and is the first thing anyone needs to know when something
       has to be pointed somewhere else. Hidden when the sheet does not say. */
    var hostRow = document.getElementById("build-host-row");
    document.getElementById("build-host").textContent = entry.host || "";
    hostRow.hidden = !entry.host;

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
    footerBack(true);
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

    /* The password itself is still not kept anywhere; what is kept is what
       it just opened, and only for the next twenty minutes. */
    keepSession(entry);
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

  /* ------------------------------------------------------------------
     Pick your colour.

     A button showing the one in use, and a panel of the six behind it.
     The radios still do the choosing, so this only opens and shuts the
     panel and keeps the button in step with what is checked.

     Closing on a click rather than on a change, deliberately: arrow keys
     move the selection inside a radio group, and a panel that shut on the
     first arrow press would let nobody reach the sixth colour.
     ------------------------------------------------------------------ */
  (function colourPicker() {
    var btn = el("c-colour-btn");
    var panel = el("c-colour-list");
    if (!btn || !panel) return;

    var shown = el("c-colour-shown");
    var named = el("c-colour-name");
    var radios = panel.querySelectorAll('input[type="radio"]');

    function open(yes) {
      panel.hidden = !yes;
      btn.setAttribute("aria-expanded", yes ? "true" : "false");
      if (yes) {
        var checked = panel.querySelector("input:checked");
        if (checked) checked.focus();
      }
    }

    function close() {
      if (panel.hidden) return;
      open(false);
      btn.focus();
    }

    function sync(radio) {
      shown.style.setProperty("--pick", radio.value);
      named.textContent = radio.getAttribute("aria-label") || "";
    }

    btn.addEventListener("click", function () { open(panel.hidden); });

    Array.prototype.forEach.call(radios, function (radio) {
      radio.addEventListener("change", function () { sync(radio); });
    });

    /* A click on one is a decision; an arrow key onto one is not. Moving
       through a radio group with the arrows fires a click on each radio it
       lands on, so the two have to be told apart: a click from a mouse or a
       finger carries a detail count, and one the keyboard caused does not.
       Without this the panel shuts on the first arrow press and nobody can
       reach the sixth colour without a mouse. */
    panel.addEventListener("click", function (e) {
      if (e.detail === 0) return;
      if (e.target.closest("label")) close();
    });

    panel.addEventListener("keydown", function (e) {
      /* Enter inside a form submits it, which is not what someone picking a
         colour means by it. */
      if (e.key === "Enter") { e.preventDefault(); close(); }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") close();
    });

    /* A panel left open over the rest of the form is just in the way. */
    document.addEventListener("click", function (e) {
      if (panel.hidden) return;
      if (!panel.contains(e.target) && !btn.contains(e.target)) open(false);
    });

    var start = panel.querySelector("input:checked");
    if (start) sync(start);
  })();

  /* The footer link points at whichever place is the way out of where you
     are: the main site from the sign-in, the sign-in from a build.

     Leaving a build has to drop the session as well as navigate. Without
     that the twenty minutes would carry the next load straight back into
     the build and the link would look broken. */
  var backLink = el("gate-back");

  function footerBack(signedIn) {
    if (!backLink) return;

    /* Signed in, this is the way back to the sign-in and is kept. Signed
       out it used to read "Home" and point at the main site, which is shut
       while the site is not public — so rather than leave a link going
       somewhere nobody should be yet, there is no link at all.

       Hidden rather than deleted: the signed-in half of this element is how
       a client signs out, and that still has to work. Restore these lines,
       and the button in portal.html, when the site opens. */
    backLink.hidden = !signedIn;
    if (!signedIn) return;

    backLink.textContent = "Back to Client Portal";
    backLink.setAttribute("href", "portal.html");
  }

  if (backLink) {
    backLink.addEventListener("click", function (e) {
      /* Leaving a build drops the session as well as navigating, or the
         twenty minutes would carry the next load straight back in. The
         guard below is belt and braces: while the site is shut this link
         only ever points at the portal, so it never returns early. */
      if (backLink.getAttribute("href") !== "portal.html") return;
      e.preventDefault();
      dropSession();
      location.href = "portal.html";
    });
  }

  /* An arrival inside the twenty minutes goes straight to the build; every
     other one starts at the gate. */
  var resumed = resumeSession();
  if (resumed) show(resumed);
  else input.focus();
})();
