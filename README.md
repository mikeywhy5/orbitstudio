# Orbit Studio

Marketing site for Orbit Studio — custom websites, logo and business card
design, based in the Fraser Valley, B.C. and serving customers worldwide.

Hand-written HTML, CSS and JavaScript. No framework, no build step, no
dependencies — open `index.html` and it runs. The one generated file is the
client portal's encrypted data, built by a script that lives outside this
repository.

## Pages

| File | Purpose |
| --- | --- |
| `index.html` | **The front door:** the holding page. A name, two words and two services on white. Self-contained — no stylesheet, script or image, and both fonts embedded, so it can sit on any domain |
| `portal.html` | **Client portal** — a client enters their password to see their in-progress build |
| `services.html` | What the studio builds, with examples: one site screenshot and four client logos |
| `the-vault.html` | **The Vault** — catalogue of 584 motion effects behind a password |
| `home.html` | The real homepage: `css/site.css` + `js/site.js`. Reached from the front door by clicking "Coming Soon" |
| `old-site.html` | The previous dark space-themed design, kept for reference. Nothing links to it |

`home.html`, `portal.html`, `the-vault.html` and `old-site.html` carry a `noindex` meta so
they stay out of search results. That is deliberately not a `robots.txt`
disallow: a disallowed page is never fetched, so the crawler never reads the
noindex and the URL can still surface from an external link.

**Only the portal and the Vault ask for a password.** `old-site.html` and
`coming-soon.html` are unlisted, not protected.

### Going live

To put the real homepage back on the front door, swap the two files:

```bash
git mv index.html coming-soon.html && git mv home.html index.html
```

Then point the three homepage links back at `index.html` — two in
`the-vault.html`, one in `portal.html` — and drop the `noindex` meta from the
new `index.html`.

## Running locally

Any static file server works, for example:

```bash
npx serve .
```

Opening the files straight from disk mostly works, but `portal.html` and
`the-vault.html` will not unlock: both use the Web Crypto API, which browsers
only expose over HTTPS or on `localhost`.

## Client portal

A client types the password you gave them and sees their build: the address,
when it was last updated, a note from you, and a live preview in a frame.

**Each client is encrypted under their own password, as a separate blob.**
That is the point of the design. A client who opens the page source sees
ciphertext, including everyone else's; their password derives a key that only
authenticates against their own entry. One shared gate guarding a plaintext
list would hand every client's in-progress URL to the first client who looked.

The plaintext list and the build script live **outside this repository**, in
`vault-src/`, deliberately — a copy of the passwords beside the site would
defeat the encryption.

To add or change a client, edit `vault-src/clients.json`:

```json
[
  {
    "client": "Bedrock Bookkeeping",
    "password": "a long passphrase you give them",
    "url": "https://example.com/preview/bedrock/",
    "updated": "3 January 2027",
    "note": "Home and services pages are in. Contact form next."
  }
]
```

Then rebuild:

```bash
node vault-src/build-portal.js
```

That rewrites `js/portal-data.js` with ciphertext only. `client`, `password`
and `url` are required; `updated` and `note` are optional and simply hidden
when empty. Two clients may not share a password — the build refuses it,
because whichever blob decrypted first would silently show one client the
other's build.

Note the honest limit: this is a static site, so the ciphertext can be
downloaded by anyone who finds the URL and attacked offline at leisure. Give
clients long passphrases, not words.

## The Vault

`the-vault.html` is a catalogue of 584 motion effects a prospective client can
browse on their own. They star what they like, and **Export** either copies
the shortlist or opens their mail app addressed to `MAIL_TO`. Favourites live
in their browser, so they can leave and come back to the same list.

It opens behind a password, kept as a SHA-256 digest rather than in plain
text. **This is a deterrent, not a lock.** Every effect still ships inside the
file, so anyone willing to open devtools can read past the gate — what it buys
is that the showcase is not simply there for anyone who finds the URL.

| Constant | What it does |
| --- | --- |
| `GATE_HASH` | SHA-256 of the password. Change it with `node -e "console.log(require('crypto').createHash('sha256').update('newpassword').digest('hex'))"` |
| `PAGE_CAT` / `PAGE_ALL` | How many cards a category (15) and the All tab (25) open with, and how many each "Show more" adds |

Cards are built once and hidden past the limit, so a stage that has not been
revealed never loads its iframe — that is what keeps 584 live demos affordable.

## Forms

Every form posts to one Formspree form, `xppqjblz`, told apart in the inbox by
the `_subject` each one sends. Any form marked `data-formspree` is picked up by
the shared handler in `js/site.js`, which reads its subject and confirmation
from `data-subject` and `data-sent`:

| Setting | Location | Subject line |
| --- | --- | --- |
| Contact form | `home.html` | New enquiry from orbitstudio |
| `CONTACT_ENDPOINT` | `js/main.js` (old site) | New enquiry from orbitstudio |
| `REWARD_ENDPOINT` | `js/main.js` (old site) | Reward claimed on orbitstudio (6RINGS) |

Nothing reports success it has not had. A failed send keeps the typed message
in the form and offers the email address and phone number instead, because an
enquiry that fails silently is worse than one that fails visibly: the sender
walks away believing they reached us.
