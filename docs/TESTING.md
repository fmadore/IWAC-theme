# Testing

How the theme is tested, from the fastest check to the slowest. `npm run verify` runs
everything the Quality workflow's frontend job runs; the sections below say what each
layer can and cannot see. Process document: export-ignored, not shipped.

| Layer | Command | Runs on | Needs |
|---|---|---|---|
| Static guards | `npm run lint`, `check:tokens`, `check:versions`, `check:css`, … | sources and artifacts | Node |
| PHP helpers and templates | `npm run test:php`, `check:fixtures` (`check:php` runs both) | FakeView | PHP 8.4+ |
| Omeka compatibility, PHPStan | `test/php/omeka-compatibility.php`, `phpstan analyse` | each official Omeka S release in `test/php/omeka-releases.json` | PHP, `OMEKA_PATH` (AGENTS.md, "Against real Omeka") |
| **Pages in a real Omeka** | `test/php/omeka-render.php` | the same releases, installed and seeded | PHP, an empty MySQL/MariaDB database |
| JS behaviour | `npm test`, `test:minified` | jsdom on the rendered fixtures | Node |
| **Local browsers** | `npm run test:browser` | Chromium, Firefox, WebKit on the rendered fixtures | Playwright browsers |
| Live sites | `npm run test:live`, `test:live:lighthouse` | islam.zmo.de, after a release | network |

## Rendered fixtures

`test/php/render-fixtures.php` renders `layout.phtml` around the real content templates
through FakeView into `test/fixtures/rendered/*.html` (+ `manifest.json`: each page's URL,
language, whether it is an AJAX answer, and the templates it used). They are committed;
`npm run check:fixtures` fails when a template changed without `npm run build:fixtures`.
The jsdom suite and the browser suite both run on these pages, so a renamed hook in a
`.phtml` fails a test instead of the live site.

## Pages in a real Omeka

`test/php/omeka-render.php` installs an unpacked release into an empty database, seeds an
English and a French site (30 items, a set, a media, an annotated value, navigation),
serves them with PHP's built-in server and requests the pages a reader reaches: home, a
section page, the browse pages, an item, an authority with its Linked resources, an item
set, the advanced and full-text searches, and the 404s. Each must answer with its status
and markup, and no theme file may raise a PHP warning, notice or deprecation. No module
is installed, so module blocks are not covered. `--serve` keeps the site up.

The Linked resources block asks the database itself what links to a record
(`LinkedResourcesQuery`). The script holds that query to Omeka's API: for a visitor, an
author and an editor, every sort, relation and search must list the same items in the
same order, and private records only to those who may see them.

## Local browser regressions

`npm run test:browser` (`playwright.local.config.js`, specs in `test/browser/`) serves
the rendered pages at their own URLs on a routed origin, `https://iwac.test`, together
with the theme's committed `asset/` — the compiled CSS, the minified scripts the
templates load, the self-hosted fonts — and drives them in Chromium, Firefox and WebKit.
No Omeka, no database, no PHP at test time, no network: every request to another origin
is aborted and recorded (`test/browser/fixtures.js`).

What the origin adds, because FakeView prints no `headMeta()`/`headLink()`: a
`<meta charset="utf-8">` (WebKit otherwise decodes the page as windows-1252) and the
`<link>` to `asset/css/style.css`. AJAX requests (`X-Requested-With`) are answered with
the fixture rendered for that exact URL as an AJAX answer, else with the whole page
rendered for it; anything else 404s. Media files are a placeholder image.

What it covers:

- **Masthead and navigation** at 320, 390, 768, 1024 and 1440px: no horizontal scroll,
  wordmark inside the viewport, the drawer toggle below 1024px and the section strip
  from 1024px, no third-party request.
- **Menu drawer:** opens, moves focus in, traps Tab and Shift+Tab, makes the page inert,
  closes on Escape and hands focus back to the toggle; resets when the viewport crosses
  the desktop breakpoint; reaches the bottom of the screen when the viewport grows.
- **Submenus by touch:** one tap opens, the next closes, a tap elsewhere closes.
- **No JavaScript:** the section strip and the search field still work.
- **Theme toggle:** system → light → dark, persisted across a reload (the head script
  paints the stored theme first), back to system clears it; still cycles with storage
  blocked; reaches a second tab, and colours the browser's own bar.
- **Language switcher:** a disclosure — click, Escape, focus back to the button.
- **Browse:** the masonry grid packs without overlaps in several columns; the list
  toggle swaps layouts in place, keeps focus and adds no history entry; a phone has no
  horizontal scroll. The heading stands clear of what is above it and the sort controls
  share one height; the pager reaches the first and last pages. The exhibit page's masonry Media blocks fill their row (the 2.27.1
  regression).
- **Linked resources:** an AJAX page turn by keyboard swaps the rows in place, updates
  the address, keeps focus inside the listing, and Back restores the first page without
  a reload — or with one, when the rows cannot be fetched. A visit alone fetches nothing
  more; the clear button empties the search and keeps the reader in the field.
- **404 page:** search, browse and homepage, all on the site the reader is on.
- **Annotations:** Escape hides one the pointer is on (WCAG 1.4.13).
- **Citation panel:** arrow keys move between styles (roving tabindex); Copy always
  reports a result (copied, or the text selected with instructions).
- **Reduced motion:** the carousel does not start its slideshow.
- **Accessibility:** axe (WCAG 2.0, 2.1 and 2.2, A and AA), scoped to the header, navigation,
  content, footer, linked-resources roots and open drawer, in light and dark. Each scope
  must exist on the page, so a surface cannot pass by being absent. The dateline's
  decorative middots are excluded (WCAG 1.4.3 exempts pure decoration; WebKit's run is
  the one that measures `oklab()` colours — the others report them as "incomplete", so
  colour contrast is really asserted by `check:tokens` rule 9 and by WebKit here). The
  About page's links pasted from Obsidian keep an `aria-label` holding their address;
  that is page content, fixed in the page editor, and the one finding set aside.
- **Forced colours** (Chromium only — the emulation is Chromium's): the focus outline
  survives, and the theme toggle's Lucide mask keeps a visible glyph.
- **Enlarged text**: at 200% on 768 and 1280px, no horizontal scroll and the h1 inside
  the viewport. On phones (125% at 320px, 150% and 200% at 390px, 200% at 600px) no
  horizontal scroll either: once the masthead's single row no longer fits, the search
  box takes a row of its own. At the default size phones keep the one row. (This was a
  known failure until the masthead learned to wrap: 13px over at 150%, 131px at 200%.)

Running it:

```bash
npx playwright install chromium firefox webkit   # once per @playwright/test version
npm run test:browser                              # all three engines
npm run test:browser -- --project=chromium        # one engine
npm run test:browser -- test/browser/header.spec.js -g drawer
IWAC_BROWSER_CHANNEL=msedge npm run test:browser -- --project=chromium   # an installed Edge
IWAC_CHROMIUM_PATH=/path/to/chrome npm run test:browser -- --project=chromium   # any Chromium binary
```

Layout is asserted by measuring it (gaps, heights, overlaps, edges), not by comparing
screenshots: text rasterises differently per engine and per machine, and a reference
image says that something moved, not what was meant to hold.

Failures keep a trace and a screenshot under `test-results/local/`
(`npx playwright show-trace <trace.zip>`). CI's `local-browsers` job (build.yml) runs the
suite on every push and pull request, caches the browsers per Playwright version, and
uploads `test-results/local` when it fails.

Writing a spec: open a fixture with `openFixture(page, 'item.en')`, find controls the way
a reader does (role and name) where the markup allows, and assert what a reader would
notice — position, focus, visibility, the address — rather than class names alone. A page
the suite needs and the renderer does not make yet is a new entry in
`test/php/render-fixtures.php`, never hand-written HTML.
