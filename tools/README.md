# tools — local only

Not published. `_config.yml` keeps this folder out of the GitHub Pages build,
so these files are in version control but never served.

## Adding a new client to the portal

**1. Fill in the intake, with the client.**

Open `tools/intake.html` in a browser — double-click it, or serve it locally.
Seven steps; the sixth is the only one the client does not need to see. At the
end it saves `client-<their-name>.json` to your Downloads.

**2. Add them to the portal.**

From the project folder:

```
node tools/add-client.js "C:\Users\mikey\Downloads\client-their-name.json"
```

It prints the password to give them. That password is **not stored anywhere**
and cannot be recovered — write it down before closing the terminal.

**3. Commit and push `js/portal-data.js`.**

They cannot sign in until it is live.

## How the portal stores clients

One AES-256-GCM blob per client in `js/portal-data.js`, each encrypted under
that client's own password:

```
salt(16) || iv(12) || ciphertext||tag        base64
key = PBKDF2-SHA256(password, salt, 120000 iterations, 32 bytes)
```

A client who reads the page source sees everyone's ciphertext and can open
only their own. The format is fixed by `js/portal.js` — if you change the
iteration count or the layout in one, change it in the other or every existing
client is locked out.

Because the ciphertext sits on a public URL it can be attacked offline, so the
passwords have to be long. `add-client.js` generates 16 characters from an
alphabet with no look-alikes, which is about 79 bits. Do not replace them with
something memorable.

## Changing or removing a client

There is no edit. Delete that client's line from `js/portal-data.js` and add
them again — which also gives them a new password.
