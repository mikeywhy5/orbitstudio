# Apex Plumbing Website

A portable static site (plain HTML/CSS/JS, no build step, no framework) for Apex Plumbing in Chilliwack, BC.

## Preview locally

No build tools required. Either:

- Open `index.html` directly in a browser, **or**
- Serve it properly (recommended, so relative paths behave exactly like on a real host):
  ```bash
  npx serve apex-plumbing
  ```

## Structure

```
apex-plumbing/
  index.html          Home
  services.html        Residential new construction / renovations / commercial
  about.html            Company story, values, licensing
  service-areas.html    Chilliwack + surrounding communities
  contact.html          Contact info + quote request form
  css/style.css         All styles (design tokens at the top)
  js/main.js            Mobile nav, scroll reveal animations, counters, form handling
  images/               Logo + generated favicons
```

## 1. Connect the quote form (do this before launch)

The form on `contact.html` (`#quote-form`) is **not yet connected to an inbox**. Right now,
submitting it just shows a friendly placeholder message. To make it actually email you:

1. Create a free account at [formspree.io](https://formspree.io) and create a new form.
2. Copy the endpoint it gives you (looks like `https://formspree.io/f/abcd1234`).
3. In `contact.html`, find:
   ```html
   <form data-quote-form action="https://formspree.io/f/YOUR_FORM_ID" method="POST" novalidate>
   ```
   and replace `YOUR_FORM_ID` with your real form ID.
4. That's it — `js/main.js` already detects a configured endpoint and submits via `fetch`.

Alternative: if you end up hosting on **Netlify**, you can use Netlify Forms instead — add
`data-netlify="true"` and a hidden `<input type="hidden" name="form-name" value="quote">` to the
form and remove the `action` attribute pointing at Formspree.

## 2. Replace placeholder content before launch

- **Testimonials** (home page): the three review cards are clearly-labeled sample text. Swap in
  real customer quotes (e.g. from Google Reviews) and remove the note below them.
- **"Emergency" messaging**: the emergency banner/CTA says "Emergency? Call..." without claiming
  24/7 availability, since your listed hours are Mon–Fri 7:30am–4:00pm. If you do offer after-hours
  emergency service, consider saying so explicitly (e.g. "After-hours emergency line available").
- **Service areas**: `service-areas.html` lists Chilliwack neighbourhoods (Sardis, Vedder Crossing,
  Yarrow, Rosedale, Greendale, Promontory, Fairfield Island) plus a general note about the wider
  Fraser Valley. Confirm/edit this list to match what you actually service.
- **Logo/colors**: the site uses a black theme (page `#000000`, cards `#111215`, light text) with a
  water-blue accent `#1670C9` (`--brand-accent`, with lighter blues `#4A9AE6` / `#8CC4F5` for small text
  and highlights), all defined as CSS variables at the top of `css/style.css`.
  The logo is cut from the high-resolution `images/Apex Final File 1.png`:
  `images/logo-light.webp` (white "PLUMBING LTD") is used in the header and footer,
  `images/logo-light-large.webp` in the home page intro, and `images/logo.png` as the social-sharing
  image. `logo.webp` / `logo-large.webp` are the dark-text versions for light backgrounds. The favicon
  files (`favicon.ico`, `favicon-32.png`, `favicon-512.png`, `apple-touch-icon.png`) are made from
  `images/Apex Final File solo.png`. Older logo versions are kept for reference
  (`logo-original.webp` green/gold, `logo-black-original.png`).

## 3. Deploy

Since there's no build step, any static host works:

- **Netlify**: drag the `apex-plumbing` folder onto [app.netlify.com/drop](https://app.netlify.com/drop).
- **GitHub Pages**: push this folder to a repo and enable Pages on the `main` branch.
- **Traditional hosting (cPanel/FTP)**: upload the contents of `apex-plumbing/` to your `public_html`.

Once you have the real domain, consider adding:
- A canonical URL and `og:url` meta tag to each page's `<head>`.
- A `sitemap.xml` and `robots.txt`.
- A full mailing address to the `LocalBusiness` JSON-LD block in `index.html` if you want one displayed.

## Notes

- Animations respect `prefers-reduced-motion` and are built with plain CSS + `IntersectionObserver`
  (no animation library dependency, keeping the site lightweight on any device).
- Icons are inline SVG (no icon font/webfont dependency).
- Fonts: Oswald (headings) + Inter (body), loaded from Google Fonts with `font-display: swap`.
