# IWAC Theme: An Omeka S Theme for the Islam West Africa Collection

> **Origin**: IWAC Theme started as a fork of the [Freedom theme](https://github.com/omeka-s-themes/freedom) by the [Omeka Team](https://omeka.org) at the Corporation for Digital Scholarship. It has since diverged substantially and is maintained as a standalone theme, but we gratefully acknowledge Freedom as the foundation it grew out of.

This is a customized Omeka S theme for the [Islam West Africa Collection](https://islam.zmo.de/s/westafrica/page/home), an open-access digital collection at ZMO Berlin, with modern enhancements including a light/dark mode toggle and multilingual support.

## Features

### Light/Dark Mode Toggle
- User-selectable theme with toggle button in the header
- Respects system preference (`prefers-color-scheme`) as default
- Persists user choice in `localStorage`
- Smooth transitions between themes
- Accessible keyboard navigation and ARIA labels

### Language Switcher
- Integration with the [Internationalisation module](https://github.com/Daniel-KM/Omeka-S-module-Internationalisation)
- Displays the current language code (EN/FR) without country flags
- Dropdown menu for switching between available translations
- Only visible when module is installed and page has translations

### Installable PWA
- Each site is installable as an app ("Add to Home Screen" / desktop "Install") under the ZMO signet, the same mark Omeka serves as the site favicon
- The favicon ships as an SVG (crisp at every size) with the PNG set as fallback — one light look in both colour schemes
- Quiet install button in the footer bottom bar — **no auto-popup**; it only appears when the browser can install
- iOS Safari gets a click-only "Share → Add to Home Screen" hint
- Per-site web-app manifest (name, icons, screenshots, theme color, Browse/Search shortcuts) built at runtime
- Toggle off via **General Settings → Enable PWA**. See [`docs/PWA.md`](docs/PWA.md)

### Modern Design System
- **CSS Custom Properties** - Comprehensive design token system for colors, spacing, typography
- **OKLCH Color System** - Perceptually-uniform palette derived from a single admin-set brand seed (`--primary-base`) via `color-mix(in oklab, …)`
- **Display-tier fluid type** - `clamp()` on the largest headings; a fixed `rem` scale for body/UI so labels don't drift between breakpoints
- **Besley + Source Serif 4 + Public Sans + Fira Sans Condensed** - four-font system (Clarendon display / long-form serif / UI sans / condensed press gothic for the nav strip, datelines and chart labels), self-hosted and exposed as `--font-*` tokens for sibling modules to consume
- **Logical Properties** - RTL-ready with `margin-inline`, `padding-block`, etc.

### Additional Features
- **Responsive** - Mobile-first approach with flexible layouts
- **Accessible** - WCAG 2.2 AA compliant with proper contrast ratios
- **Customizable** - Extensive theme settings and Sass-based styling
- **Modular Sass** - Modern `@use`/`@forward` syntax (no deprecated `@import`)

## Requirements

- **Omeka S**: 4.2.1 or higher (tested on 4.2.1 and 4.3.0)
- **PHP**: 8.4 or higher
- **Node.js**: 24.15 or higher on an even-numbered release line (for builds and tests; CI uses Node 24.18.1)

### Optional Modules
- [Internationalisation](https://github.com/Daniel-KM/Omeka-S-module-Internationalisation) - For language switching functionality
- [IwacSearch](https://github.com/fmadore/IwacSearch) - Canonical Typesense search UI; when active, legacy advanced-search links redirect to it

## Installation

For basic out-of-the-box use of the theme, follow the [Omeka S User Manual instructions for installing themes](https://omeka.org/s/docs/user-manual/sites/site_theme/#installing-themes).

For more advanced use, such as customizing the theme with Sass, install [Node.js](https://nodejs.org/en/) 24.15 or newer on an even-numbered release line. The current `.nvmrc` selects the CI-tested release. Navigate to the theme directory and run:

```bash
npm install
```

## Theme Settings

### General Settings
- **Primary Color** - The theme's spot colour (default: `#1C2F9E`, press blue). Every primary variant (hover, active, focus ring, blockquote, the homepage banner ground) and the data-visualization sequential ramps derive from it via `color-mix(in oklab, …)`. Dark mode re-lights it, keeping its hue. The former default `#E64A19` (burnt orange) is read as unset, so a site that once saved its settings gets the blue.
- **Secondary Color** - A second, **non-brand** color used only for data visualizations — chart series 2 and corpus comparison in the IwacVisualizations module (default: `#85253a`, claret). The former default `#394f68` (slate) is read as unset, so a site that once saved its settings gets the claret. Not used for buttons, links, or focus. See [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md).
- **Enable PWA (installable app)** - Adds the web app manifest, icons, and the footer install button so visitors can install the site as an app. Default on. See [`docs/PWA.md`](docs/PWA.md).

### Header
- **Top Navigation Depth** - Maximum number of levels to show in the site's top navigation bar. Set to 0 or empty to show all levels.
- **Site title acronym** - Short acronym (e.g. IWAC, CIAO) shown as the masthead wordmark on narrow screens instead of a truncated title, and used as the installed app's short name. Leave empty to keep the full title.

### Banner
- Banner image
- Eyebrow — optional small uppercase label above the heading
- Heading
- Description
- Content position
- Banner height
- Banner height for mobile devices
- Banner image vertical position within the wrapper
- Banner image horizontal position within the wrapper

### Footer
- Footer Site description
- Footer Menu
- Footer Menu Depth — 1 (default) shows the main sections as one row; 2 or more adds their sub-pages in columns on wide screens
- Footer Content
- Footer Copyright

### Social Media
- Facebook
- X (Twitter)
- LinkedIn
- Instagram
- Youtube
- Mastodon
- Bluesky

### Image Settings
- Decorative border for Media and/or Assets

### Resource Tags
- Show tags based on Resource Type or Class

### Browse Settings
- Layout for Browse Pages
- Truncate Body Property

### Building Pages
Which page-block options to use for images and media — the **Masonry** template
for Media embed blocks, Asset captions and alignment, image-beside-text block
groups (stacked on phones), and the Item carousel options the theme honours — is
in [`docs/PAGE-BLOCKS.md`](docs/PAGE-BLOCKS.md).

## Customizing the Theme

If you want to customize the site with your own CSS, the [CSS Editor](https://omeka.org/s/modules/CSSEditor/) module allows site administrators to write style overrides.

For advanced CSS and Sass users, this theme includes variables and mixins for managing and extending many styles.

### Sass Tasks

Run these commands within the theme's root directory.

* **npm run start**: Compiles once, then watches: any `.scss` recompiles the CSS, a variable file or `asset/sass/base/_fonts.scss` also regenerates `tokens.json`, and `asset/js/*.js` rebuilds the minified twins. A compile error is reported and the last good stylesheet kept.
* **npm run build**: Full production build — validates token usage, regenerates `tokens.json` + the DESIGN-SYSTEM.md tables (`build:tokens`), regenerates the i18n catalog (`build:i18n`), minifies the scripts (`build:js`), compiles the CSS (`build:css`: `scripts/build-css.js`, Sass → autoprefixer → cssnano) and checks it (`check:css`). Always use this so the generated artifacts can't drift.
* **npm run build:js**: Minifies every `asset/js/<name>.js` into `asset/js/dist/<name>.min.js` with a source map (esbuild). Templates load only these twins; `npm run check:js-dist` fails on a missing, stale or orphaned one.
* **npm run check:css**: Checks the compiled stylesheet's shape — `@charset` first and once, no stray byte-order mark, a header whose version matches `theme.ini`, no undefined `var()`. The last step of `npm run build`.
* **npm run build:tokens**: Regenerates this theme's `tokens.json` and the docs tables from `_colors.scss`.
* **npm run sync:tokens**: Explicitly regenerates tokens and copies them into checked-out sibling IwacSearch/IwacVisualizations repositories.
* **npm run build:i18n**: Re-extracts `language/template.pot` from the templates, merges `fr.po`, and recompiles `fr.mo`.
* **npm test** / **npm run check:js**: Runs the DOM interaction regressions and JavaScript syntax checks used by CI. The DOM tests run on pages rendered from the theme's own templates (`test/fixtures/rendered/`).
* **npm run build:fixtures** / **npm run check:fixtures**: Re-render those pages after a template change (needs a `php` binary), or fail if the committed ones are stale.
* **npm run test:browser**: Runs the rendered pages with the theme's real CSS and scripts in Chromium, Firefox and WebKit — navigation, drawer focus, theme toggle, browse layouts, AJAX paging, citation panel, reduced motion, forced colours, enlarged text and scoped axe checks — with no Omeka or network. Install the browsers once with `npx playwright install chromium firefox webkit`. See `docs/TESTING.md` in the repository.
* **npm run test:live**: Runs the opt-in Playwright smoke suite against `https://islam.zmo.de/s/westafrica` (override with `IWAC_LIVE_BASE_URL`). The scheduled GitHub workflow runs this weekly; it is intentionally separate from pull-request checks because it tests the deployed site.
* **npm run test:live:lighthouse**: Measures the live site's key pages with Lighthouse (mobile, slow 4G, median of several runs) and fails when a figure falls below the committed baseline in `e2e/lighthouse-baseline.json`. A weekly workflow runs it too. Re-baseline from at least three CI runs, never a laptop: download each run's `lighthouse-live` artifact into one folder and run `npm run test:live:lighthouse -- --baseline-from=<folder>`.
* **npm run build:images** / **npm run build:icons**: Regenerate the responsive banner variants and the PWA icon set.
* **npm run verify**: Everything the Quality workflow's frontend job runs, in the same order — `check:js`, `lint`, `check:versions`, `npm test`, `test:minified`, `check:js-dist`, `build`, `check:generated` (names any generated file the build changed), `check:assets` (every theme file the templates link exists), `check:php` and `check:audit`. Run it before pushing; the workflow calls this same script.
* **npm run check:php**: `php -l` over every template and helper, the `theme.ini` parse, `test:php` and `check:fixtures`. Without a `php` on PATH it skips with a message saying so; CI runs it with `--require`, where a missing PHP is fatal.

GitHub's quality workflow runs `npm run verify`, then `check:php --require` on PHP 8.5, matching production, and PHP 8.4, the theme's declared minimum, plus Composer validation. A browser job runs `test:browser` in Chromium, Firefox and WebKit. A fourth job installs the theme into the official Omeka S 4.2.1 and 4.3.0 releases (SHA-256 verified) on PHP 8.5. On each, Omeka's own theme manager discovers it and loads its helpers with every deprecation an error, PHPStan (level 7) checks the helpers against the real Omeka and Laminas classes, and a freshly installed site serves the theme's pages; the release workflow repeats the discovery test on the unpacked release ZIP.

### Sass Module System

This theme uses the modern Sass module system with `@use` and `@forward` (not deprecated `@import`).

```scss
// In component files, import abstracts:
@use "../../abstracts/abstracts" as *;

// In index files, forward sub-modules:
@forward "component-name";
```

**Key rules:**
- `@forward` rules must come before any other rules
- Each file using variables/mixins needs its own `@use` statement
- Use `as *` to access members without namespace prefix

### Sass File Structure

The full, authoritative structure lives under `asset/sass/`. The high-level layout is:

```text
sass/
├── abstracts/          # Variables, tokens, mixins (no output)
│   ├── mixins/
│   └── variables/      # _breakpoints, _colors, _layout, _tokens, _typography
├── base/               # Element & layout baseline (buttons, fields, links…)
│   ├── elements/
│   ├── layout/
│   ├── typography/
│   └── _theme.scss     # Dark/light theme infrastructure
├── components/         # Component styles (BEM-scoped)
│   ├── ai-toc, annotation, banner, back-to-top, citation
│   ├── blocks/         # Block-layout styles (carousel, timeline, …)
│   ├── breadcrumbs, error-page, external-id, footer, header
│   ├── hierarchy, iframe-embed, linked-resources, local-contexts
│   ├── metadata, mirador, navigation, pagination, plate-viewer
│   ├── resource-show, transcript, video-embed, web-archive
│   ├── resources/      # resource-grid, resource-list, browse-controls
│   └── search-results, uri-dereferencer, user-bar
├── generic/            # Box-sizing, normalize
└── utilities/          # Accessibility, alignments, clearfix, print
```

The canonical list of CSS custom properties is `tokens.json` (generated — see
`docs/DESIGN-SYSTEM.md`); `npm run check:tokens` fails on any token that isn't
defined there.

## Utility Classes

IWAC Theme offers a set of predefined utility classes that will help you to add styles to certain elements by just assigning them these classes.

You can even combine multiple utility classes.

- `inline`
- `alignleft`
- `alignright`
- `aligncenter`
- `alignfull`
- `alignwide`
- `alignnarrow`
- `textleft`
- `textright`
- `textcenter`
- `clearfix`
- `screen-reader-text`

## Module Integration

### Internationalisation Module

This theme is designed to work with the [Internationalisation module](https://github.com/Daniel-KM/Omeka-S-module-Internationalisation) for language switching.

**Setup:**
1. Install and configure the Internationalisation module
2. Create translated versions of your site pages
3. The language switcher will automatically appear in the header

The language switcher displays:
- Current language code (e.g., "EN" or "FR")
- Dropdown with available translations for the current page
- Links styled consistently with the theme

### Sibling Modules

Three companion modules are developed alongside the theme. They couple to it in
two different ways, and the distinction matters when changing either side.

**Design-token consumers.** These two are part of the **same design system** and
*consume* the theme's design tokens rather than defining their own. The full
contract — which tokens they may use, the canonical fallback values, dark-mode
rules, and the one sanctioned exception (module-owned chart/data colours) — is
documented in [**`docs/DESIGN-SYSTEM.md`**](docs/DESIGN-SYSTEM.md).

- **[IwacSearch](https://github.com/fmadore/IwacSearch)** - Typesense-backed public search (Svelte 5). The header search box (`view/common/search-form.phtml`) feeds the module's typeahead via a `data-iwac-header-search` hook; the public/admin apps mount on `[data-iwac-search-root]` / `[data-iwac-admin-root]`. All colours, type, and spacing resolve from the theme's `--*` tokens.
- **[IwacVisualizations](https://github.com/fmadore/IwacVisualizations)** - ECharts/MapLibre dashboards on the homepage and resource pages. Reads theme tokens at runtime (so charts track light/dark and admin colour overrides) and uses the admin **Secondary Color** as chart series 2 / corpus B.

**Markup contract, not tokens.** This one ships no public-facing CSS and reads
no theme tokens; the coupling is a shared template.

- **[IWAC-SEO](https://github.com/fmadore/IWAC-SEO)** - SEO, citation metadata and XML sitemaps. It owns the **"How to cite" panel**: the module registers the `iwacCitation` resource page block and computes the Chicago/APA/MLA renderings and the BibTeX, RIS and CSL-JSON downloads, while this theme supplies only the UI partial ([`view/common/citation.phtml`](view/common/citation.phtml)). Don't reimplement citation formatting here — and don't restyle the panel without checking the markup the module's helper actually emits. The block is placed per site via **Admin → Themes → Configure resource pages**.

### Other Supported Modules

The theme also includes styling for:
- **Collecting** - User submission forms
- **Numeric Data Types** - Date/time and number fields
- **URI Dereferencer** - External linked data display

## Design Tokens

The theme uses CSS custom properties for consistent theming. The list below
is an overview, not the contract: the generated `tokens.json` is — its
`public` array is every token a module may consume, and `deprecated` the
names that must not be used anew. Do **not** invent token names;
`npm run check:tokens` tells you immediately if a name doesn't resolve or is
deprecated.

```css
/* Colors (semantic, auto-adapted for light/dark theme) */
--primary, --primary-hover, --primary-active
--secondary    /* 2nd categorical/data-series colour (charts) — not UI chrome */
--ink-strong, --ink, --ink-light, --muted     /* text, strongest to quietest */
--surface      /* page and panel ground */
--surface-raised, --surface-sunken, --background
--border, --border-light, --border-strong
--type-*       /* categorical dots: item types + the five index types */
--series-1 through --series-20                /* ordered chart palette */

/* Focus */
--focus-outline  /* the default: outline: var(--focus-outline) */
--ring-focus, --ring-focus-sm                 /* when an outline would clip */

/* Spacing scale (4px base) — the numeric names are canonical */
--space-1 through --space-40
/* --space-xs/sm/md/lg/xl/2xl/3xl are DEPRECATED aliases: use the numbers */

/* Typography */
--text-2xs, --text-xs, --text-sm, --text-base, --text-lg  /* fixed UI scale; 2xs is the floor */
--text-xl, --text-2xl, --text-3xl, --text-4xl, --text-5xl /* 3xl-5xl use fluid clamp() */
--font-headings, --font-serif-text, --font-body, --font-condensed, --font-mono
--line-height-tight, --line-height-snug, --line-height-normal, --line-height-relaxed
--tracking-display, --tracking-tight, --tracking-normal, --tracking-wide, --tracking-wider

/* Effects and motion */
--shadow-xs, --shadow-sm, --shadow-md, --shadow-lg
--radius-sm, --radius-md, --radius-lg, --radius-full  /* sm/md/lg are 0 (square, 2.33); full is for dots */
--transition-fast, --transition-base, --transition-slow  /* duration + easing */
--duration-fast, --duration-base, --duration-slow        /* for *-duration */

/* Accent mixing (for tinted borders/backgrounds) */
--accent-mix-subtle, --accent-mix-medium, --accent-mix-strong
```

The raw brand seeds `--primary-base` and `--secondary-base` are injected at
runtime from the admin's Primary/Secondary Color settings in
`view/layout/layout.phtml`; every variant (hover/active, focus ring,
blockquote, hero ground, chart ramps…) is derived from them in Sass via
`color-mix(in oklab, …)`. The old HSL components `--primary-hue` /
`--primary-sat` were removed in the OKLCH migration.

For how the **IwacSearch** and **IwacVisualizations** modules consume these
tokens — including the canonical fallback values and the module-owned
data-colour exception — see [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md).

## Credits & Acknowledgments

IWAC Theme began as a fork of the [Freedom theme](https://github.com/omeka-s-themes/freedom) (v1.1.0) developed by the Omeka Team at the [Corporation for Digital Scholarship](https://digitalscholar.org). Freedom provided the initial foundation and architecture; the theme has since evolved its own design system, build pipeline, and component library, and is now maintained as a standalone project (no longer linked to the upstream fork network on GitHub).

**Original Freedom Theme Authors:**
- Omeka Team / Corporation for Digital Scholarship
- Nelson Amaya (Out of the Bugs)

We extend our sincere thanks for their excellent work, which made it possible to bootstrap this theme on a solid, well-structured base.

## Copyright

IWAC Theme is Copyright © 2024-present Frédérick Madore / ZMO Berlin

**Based on Freedom S**, Copyright © 2023-present Corporation for Digital Scholarship, Vienna, Virginia, USA http://digitalscholar.org

The Corporation for Digital Scholarship distributes the Omeka source code
under the GNU General Public License, version 3 (GPLv3). The full text
of this license is given in the license file.

The Omeka name is a registered trademark of the Corporation for Digital Scholarship.

Third-party copyright in this distribution is noted where applicable.

All rights not expressly granted are reserved.
