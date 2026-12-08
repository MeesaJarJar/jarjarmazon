# JarJarMazon

JarJarMazon is a Manifest V3 Chrome extension for **Amazon, Etsy, eBay, Walmart, Target and Micro Center** search-results and listing pages. The same bar, filters, local memory, sorting, and multi-page scan run on every site through a site adapter.

| Site | Deal filter | Brand filter | Ratings | Pagination |
|---|---|---|---|---|
| Amazon | **Has coupon** and **On sale** (separate filters) | Brand line + title | Yes | `page` |
| Etsy | **On sale** (sale / "% off") | Shop name | Disabled (not on cards) | `page` |
| eBay | **On sale** ("Was $X" / "% off") | Seller + title | Yes | `_pgn` |
| Walmart | **On sale** (Price / Price Now / Was) | Title | Yes | `page` |
| Target | **On sale** (sale vs. `reg $`) | Title | Yes | `Nao` (24/page) |
| Micro Center | **On sale** (Was / Save) | Title | Yes (Bazaarvoice) | `page` |

On Etsy, the same bar also runs on **market** (`/market/...`), **category** (`/c/...`), and **shop** (`/shop/...`) listing pages, not just `/search`. Market cards use `h2` titles and the `#search-results` grid, both handled by the Etsy adapter.

Price, title includes, exclude, sponsored, sort, seen memory, hover galleries (Etsy/eBay) and multi-page scans work across all six sites. Walmart and Target may return bot checks on fetched scan pages; filtering the rendered page still works and scan errors are reported per page. On `https://www.amazon.com/s?...` it adds a compact, Amazon-inspired bar above the results with:

- An **On sale** checkbox that hides every result card without a deal. Amazon additionally gets a separate **Has coupon** checkbox, because coupon offers and ordinary sale prices are different signals.
- A **Show sponsored** checkbox, **off by default**, so sponsored products, brand strips, wide ad units, and fully sponsored carousels are hidden unless you opt in.
- Post-filters for **price range**, **weight range (kg)**, **brand text**, **title includes**, **exclude words**, **minimum ratings count**, **minimum star rating**, and **minimum % off**. Weight extraction is currently enabled on Etsy only (disabled elsewhere with `n/a`), covering `4800g`, `4.8kg`, `2 lb 3 oz`, `400–600g`, `800g–1.2kg`, and `1,200g`. Ranges match when they overlap the requested window, so `800g–1.2kg` passes a `≥1kg` filter. Items whose weight cannot be determined are excluded while the filter is active. The discount percentage is coupon-adjusted (effective price vs. the original/list price), so it matches the `25% off`-style badges shown on cards. Title includes and Exclude take comma- or pipe-delimited lists (`red, blue, mini`): includes matches any term, exclude rejects any term, and terms keep their spaces. They apply instantly to the loaded page and are honored by multi-page scans. A card missing the required datum (no price, no rating) is excluded while that filter is active.
- **Effective-price sorting**: price filters and sort options use the coupon-adjusted price where Amazon exposes one ("Coupon price $X", "Save 10% with coupon", "$5 off coupon"), not just the sticker price. Sort by price (both directions), biggest discount, or top rated.
- **Hide sellers**: comma- or pipe-delimited Etsy shop names (`badshop, worse`) remove those sellers from results and scans.
- **Hide item**: every scan card has a **Hide** action that permanently removes that listing locally; **Unhide all** in the scan panel restores them.
- **Columns**: the scan panel's **Columns** selector switches between Auto and 2–6 items per row; the choice is remembered with the other settings.
- **Etsy videos**: listings with a search-card video autoplay it muted and looped in the scan panel, pausing offscreen.
- **Full-screen gallery**: clicking any scan card opens a floating gallery with the full-resolution product images and video. Use the arrows, thumbnails, or keyboard; close with the X, Escape, or by clicking the backdrop. The listing link stays available inside the gallery.
- **Dark mode**: enabled by default. The bar's **Dark mode** checkbox darkens the JarJarMazon panel and applies a dark-gray theme across Etsy (search, market, shop, listing, and account pages). Product photos and videos keep their original colors. The setting is saved in `localStorage`.
- **Etsy variant inspector**: **Load variants** fetches each listing page and shows its selectable options with real prices (e.g. `Small $1.99`, `Medium $39.99`), flagging price spreads so "from $1.99" bait listings are obvious. Requests are cached, sequential (300 ms), and only run when clicked.
- **Local product memory**: every ASIN seen on a search page or product page is stored locally with its title, first-seen timestamp, last-seen timestamp, first/last price, observed low/high, and a capped observation list. Cards flagged **New** / **Seen before**, plus **Lowest seen $X** in the scan panel and a **Hide seen** filter. Product pages (`/dp/…`) count as sightings too.
- **Persistent settings**: every filter, the sort option and the page count are saved in the page origin's `localStorage` and restored on the next visit. Nothing leaves the browser and no storage permission is requested.
- A live count such as `3 of 7 results have coupons`.
- **Filter feedback**: the scan panel explains `Showing 1 of 60 scanned`, shows removable chips for every active filter, and offers **Clear filters**. When nothing matches, the empty state has the same action.
- **Progressive controls**: Price, Weight, On sale (plus Has coupon on Amazon), Min % off, Min rating and Sort stay visible; brand, seller, text, review and seen controls live under **More filters**.
- A **Pages** field and **Scan** button that walk N result pages and list every product matching the active filters in a results panel (`Process X pages deep`).
- A **Reset** button that clears every filter and returns to the defaults (sponsored off, 3 pages). **Clear seen** in the bar and **Clear history** in the scan panel both delete the local product memory; badges flip from *Seen before* to *New* immediately.

The extension filters the results already loaded in the page. The optional multi-page scan fetches further amazon.com search pages with the user's own cookies, sequentially with a delay, and stores nothing.

## Quick start (prebuilt)

A current `dist/` build is committed, so **no Node install is required to try it**.

1. Clone or download this repo.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Choose **Load unpacked** and select the `dist` folder.
4. Open one of the supported search pages.

OpenCode Desktop: **Settings → Browser → Extensions → Load from folder → `dist`**.

If you change source, rebuild and commit `dist`; CI fails when the committed build is stale.

## Requirements

Only needed to build from source or run tests.

- Node.js 22.12+ (Node 24 or newer recommended; developed on Node 26)
- npm
- For the E2E test: the Chromium executable already installed at
  `C:\Users\meesa\AppData\Local\ms-playwright\chromium-1255\chrome-win64\chrome.exe`

No Playwright browsers need to be downloaded. The E2E test uses the installed browser and loads the unpacked extension from `dist`.

## Install

```bash
npm install
```

If installing in an environment that auto-installs Playwright browsers, skip that step:

```powershell
$env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1"
npm install
```

## Build

```bash
npm run build
```

The build writes the extension to `dist`:

- `dist/content.js` — bundled content script (IIFE)
- `dist/manifest.json` — copied from `public/manifest.json`

The injected bar CSS is bundled into `content.js` through Vite's `?inline` import; there is no separate CSS file in the manifest.

## Unit tests

```bash
npm test
```

This runs Vitest with jsdom. It covers coupon detection through selector and text signals, the no-coupon "Coupon Organizer" title, sponsored cards, aria-hidden content, scanning/counting, and URL gating.

## Browser E2E test

Build first, then run:

```bash
npm run build
npm run test:e2e
```

The test launches the specified installed Chrome/Chromium with the extension loaded, intercepts `https://www.amazon.com/**` and serves `e2e/fixtures/serp.html`, and verifies the bar, attributes, count, filtering, unchecking, and Reset. It saves the filtered page screenshot to:

```text
e2e/artifacts/after-filter.png
```

A visible browser window opens briefly during the test because Chromium extension loading is most reliable with `headless: false`.

## Load in OpenCode Desktop

1. Run `npm run build`.
2. In OpenCode Desktop, open **Settings → Browser → Extensions**.
3. Choose **Load from folder**.
4. Select `D:\repos\jarjarmazon\dist`.
5. Open an Amazon search-results page such as `https://www.amazon.com/s?k=usb+cable`.

The JarJarMazon bar appears at the top of the results area. Check **On sale** to hide cards without a detected deal, or **Has coupon** on Amazon for coupon-only results, and use **Reset filters** to return to defaults.

## Design and permissions

The manifest declares only a content script matching `https://www.amazon.com/*`. It requests:

- No `permissions`
- No `host_permissions`
- No background service worker
- No `storage` permission; settings use the page's own `localStorage` only
- No separate CSS injection
- No network requests except same-origin amazon.com search pages fetched by the optional multi-page scan

The content script starts only on Amazon paths that begin with `/s` (including `/s/ref=...` navigation and pagination entry points). It does nothing on product pages, the cart, the homepage, or pages that look like Amazon bot checks. Coupon detection first looks for coupon-specific selectors, then falls back to normalized `textContent` requiring the word "coupon" in an offer context (for example "with coupon", "Clip 8% coupon", "$1.51 off coupon applied"). Bare class names are deliberately not trusted: Amazon reuses `s-coupon-*` classes for "Extra 15% off when you subscribe" promos, which are not coupons. Coupon signals inside `aria-hidden="true"` subtrees are ignored.

Cards are selected with `div[data-component-type="s-search-result"][data-asin]`, extended with product tiles inside `li.a-carousel-card` slots (sponsored brand carousels and comparison strips do not use the `s-search-result` component). Each tile and its carousel slot is marked with `data-jjm-coupon="1"` or `"0"`. A carousel widget is marked `data-jjm-empty-widget` when it contains product tiles but none with a coupon, so the whole row (header included) disappears; facet panels with no product tiles are never touched. Hiding is pure CSS:

```css
html.jjm-coupon-only [data-jjm-coupon="0"],
html.jjm-coupon-only [data-jjm-empty-widget] {
  display: none !important;
}
```

Sponsored detection uses Amazon's `.AdHolder` marker (on the card for the main grid, on the widget for sponsored brand carousels) plus explicit `.puis-sponsored-label-text` / `.s-sponsored-label-text` labels, standalone "Sponsored" labels, and ad-feedback labels. A carousel whose every tile is sponsored is marked as a whole, so the row and its header disappear together; the same applies to brand strips and wide product-ad units.

A debounced `MutationObserver` on `#search` (falling back to `body`) rescans for infinite scroll and re-renders. The bar is idempotently mounted and remounted if Amazon removes it.

### Local price memory (no network)

`localStorage` key `jarjarmazon:memory:v1` keeps up to 2,000 ASINs and 40 observations per ASIN. An observation is appended when the price changes or the last one is older than six hours. Nothing is fetched or uploaded; history only covers pages this browser actually visited. This is deliberately not a substitute for Keepa/camelcamelcamel — it is "what I have seen", not market history.

### Multi-page scan

`Pages` accepts 1-10. **Scan** reuses the rendered page 1, then fetches `&page=2..N` sequentially (3 seconds apart), parses each response off-DOM, keeps every product accepted by the current filters (Has coupon, Show sponsored, price, brand, min ratings, min stars), dedupes by ASIN, and renders Amazon-style cards in the panel: image, rating and review count, "bought in past month", current and struck list price, coupon badge, delivery line, Prime marker, and page badge. Images are restricted to https Amazon media hosts; everything else is inserted with `textContent`, never HTML from the fetched page. Bot-check responses are reported rather than parsed. **Stop** cancels an in-flight scan.

## Development

```bash
npm install
npm test          # unit tests
npm run build     # writes dist/
npm run test:e2e  # local Chromium E2E (requires the configured executable path)
```

CI runs `tsc`, unit tests, and the production build on every push and PR.

## License

MIT © 2026 MeesaJarJar. See [LICENSE](LICENSE).

## Known limitations

- Amazon changes markup and runs A/B tests, so coupon signals can vary or be absent from some layouts.
- The instant filter only affects cards currently rendered. The multi-page scan is a separate, manual action and depends on Amazon serving unauthenticated-friendly search HTML; bot checks are reported.
- Coupon detection is heuristic. It does not validate that an offer is still available.
- No support for locales beyond `www.amazon.com`.
- The extension intentionally does not use Amazon's APIs or make any network requests.
