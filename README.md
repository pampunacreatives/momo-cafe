# Momo Café

Website for **Momo Café**: matcha, cookies and little moments of happiness, available for pickup daily in Made (near Breda and Oosterhout), 17:00–01:00.

Built by Pampuna.

## What's inside

- `index.html`: the full one-page site (hero carousel, menu with ordering, Mix & Match box builder, bag, checkout, About, footer)
- `momo-runtime.js`: a small, dependency-free script that renders the page and keeps menus, the bag and the checkout interactive
- `assets/`: product photos, transparent cutouts and icons

No build step and no frameworks. Open `index.html` through any static web server, or host it as is (GitHub Pages, Netlify, Vercel…).

## Good to know

- **Ordering is a prototype.** The checkout validates everything and shows a confirmation, but orders are **simulated and are not sent to Momo Café**. The page says so in the checkout. Customers can order for real via WhatsApp (+31 6 83 52 03 26).
- The bag is remembered in the visitor's browser (`localStorage`).
- Fonts: Bricolage Grotesque and Gaegu from Google Fonts.

## Run locally

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```
