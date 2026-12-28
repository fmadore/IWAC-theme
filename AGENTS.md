# AGENTS.md

Instructions for coding agents (and humans) working in this repository. The README is
for site admins; this file covers what you need in order to change the code without
breaking the live sites.

## Project

IWAC-theme is an Omeka S 4.2.1+ theme, forked from Freedom, for the **Islam West
Africa Collection**: a francophone West African digital collection at ZMO Berlin.
Live sites: [EN](https://islam.zmo.de/s/westafrica/) · [FR](https://islam.zmo.de/s/afrique_ouest/).

| Path | What |
|---|---|
| `view/` | PHP templates (`.phtml`) |
| `helper/` | theme view helpers, each one registered in `config/theme.ini` |
| `asset/sass/` | Sass on the module system → `asset/css/` (generated) |
| `asset/js/` | vanilla JS → `asset/js/dist/*.min.js` (generated) |
| `scripts/` | the plain Node build and guards (no gulp) |
| `test/` | node:test + jsdom, plain-PHP tests, Playwright browser suite |
| `docs/` | design philosophy, design system, testing, Mirador, PWA (`archive/`: finished plans) |

**Before any visual change, read [docs/DESIGN-PHILOSOPHY.md](docs/DESIGN-PHILOSOPHY.md).**
The register is specific ("press archive": not a museum, not a dashboard) and easy to
violate by accident. The design artifacts are `PRODUCT.md` (product truth), the root
`DESIGN.md` and `.impeccable/design.json` (North Star: "The Research Broadsheet").
`tokens.json` is normative. `DESIGN.md`'s frontmatter mirrors its **light** values and
is regenerated, never hand-edited (see [Design tokens](#design-tokens-and-the-guards)).

## Commands

```bash
npm run verify         # the whole CI frontend contract, in CI's order. Run it before pushing.
npm run check:tokens   # fast gate: every var(--…) resolves, plus the token rules below
npm run build          # build:tokens → check:tokens → build:i18n → build:js → build:css → check:css
npm run build:css      # stylesheet only: sass → autoprefixer → cssnano
npm run start          # compile once, then watch
npm test               # JS behaviour on pages rendered from the templates
npm run test:minified  # the same suite against asset/js/dist/*.min.js
npm run test:php       # view helpers + template regressions (plain PHP, no Composer)
npm run test:browser   # Chromium/Firefox/WebKit + axe on the rendered pages (docs/TESTING.md)
npm run build:fixtures # re-render test/fixtures/rendered/ after a template change (needs php)
npm run lint           # ESLint + Stylelint
npm run check:assets   # every theme file the templates link exists (release.yml: in the ZIP)
npm run check:audit    # npm audit at high+, minus the written exceptions
npm run bump -- patch  # the only writer of the version (patch|minor|major|X.Y.Z)
```

### Which check fits the change

| You changed | Run | Commit too |
|---|---|---|
| Sass | `npm run build:css`, `npm run check:tokens` | `asset/css/` |
| a token / `abstracts/variables/` | `npm run build`, then `npm run sync:tokens` and rebuild both sibling modules | `tokens.json`, `DESIGN.md`, generated doc tables |
| JS in `asset/js/` | `npm test`, `npm run build:js` | the `dist/` twin + map |
| anything under `view/` | `npm run build:fixtures`, `npm test` | `test/fixtures/rendered/` |
| a helper | `npm run test:php` | — |
| PHP or JS only | `check:tokens`, **not** `npm run build`, which also regenerates `tokens.json` and the i18n catalogue and adds unrelated diffs | — |
| anything user-visible or tooling | — | a `CHANGELOG.md` line under `[Unreleased]` |

`npm run verify` is the Quality workflow's frontend job: the workflow calls it rather
than restating a step list. It ends with `check:generated` (fails in CI when a committed
artifact differs from a fresh build) and `check:php` (skips without `php` on PATH; CI
runs it with `--require`). **A new CI check goes into `verify`, not into the workflow.**

### Against real Omeka (PHPStan, discovery test)

The theme is tested on every Omeka S release in
[test/php/omeka-releases.json](test/php/omeka-releases.json): the one the live sites run
and the newest. CI's `omeka-compatibility` job does all of this on each. To run it
locally, use a scratch directory outside the repo:

```bash
test/php/fetch-omeka.sh 4.3.0 /scratch/omeka-4.3.0   # SHA-256 verified; prints OMEKA_PATH
curl -fsSLO https://github.com/phpstan/phpstan/releases/download/2.3.3/phpstan.phar
# from the theme root:
OMEKA_PATH=… php /scratch/phpstan.phar analyse     # helpers at level 7
# copy the theme to OMEKA_PATH/themes/IWAC-theme first:
OMEKA_PATH=… php test/php/omeka-compatibility.php
# installs that Omeka into an EMPTY MySQL/MariaDB database, seeds both sites and checks
# the pages it serves; --serve keeps them up to look at:
OMEKA_PATH=… OMEKA_DB_NAME=… OMEKA_DB_USER=… OMEKA_DB_PASSWORD=… php test/php/omeka-render.php
```

- **`omeka-render.php` is the only test where Omeka calls the templates.** The fakes
  hand a template whatever the test author believed core passes. The live 404 page and
  core's own page blocks failed that way: neither gets a `$site` unless the theme
  supplies `$this->currentSite()`.
- The discovery test also guards the **overrides of core templates**. Every
  `view/**/*.phtml` that also exists under core's `application/view/` is listed in
  [test/php/core-overrides.json](test/php/core-overrides.json) with the SHA-256 of
  core's copy, per release. To add a release: put it in `omeka-releases.json` and
  `build.yml`'s matrix, and run the test. It fails once for each core template that
  changed upstream: that is the worklist of copies to re-diff. Port what applies, then
  run `… omeka-compatibility.php --write-overrides`. Hash only an unzipped release:
  a git checkout with autocrlf hashes differently.
- The helpers' PHPDoc names the real representation classes, while native types stay
  `object`, because `test/php/run.php` passes small fakes. So the `method_exists()`
  guards stay and `treatPhpDocTypesAsCertain` is off.
- `release.yml` reruns the discovery test on the **unpacked release ZIP**. A newer
  Omeka S shows up as a warning in the weekly live-smoke run.

## Boundaries

- **Never edit generated files:** `asset/css/`, `asset/js/dist/`, `tokens.json`, the
  `<!-- BEGIN GENERATED -->` tables in [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md),
  `DESIGN.md`'s frontmatter, or `test/fixtures/rendered/`. Change the source, rebuild,
  and commit the output.
- **Never edit a version string by hand.** Use `npm run bump`.
- **Never weaken a gate to get green.** No `--omit=dev`, no lower `--audit-level`, and no
  skipped test. Every dependency here is a dev dependency, so either flag turns the
  audit off. See [Releases and dependencies](#releases-and-dependencies).
- **Change a token-guard rule here**, in `scripts/lib/theme-token-guard.cjs`, never in a
  sibling module's synced copy.
- Pushing to `master` deploys nothing. The live sites install the release ZIP.
- Check every visual change in light **and** dark mode, preferably by rendering it
  rather than reasoning about the CSS.

## PHP, templates and helpers

### Theme view helpers: one spelling, three jobs

Omeka uses the `helpers[]` string in `config/theme.ini` as the service name, the class
name **and** the `helper/<Name>.php` filename. Filename and service name are
case-sensitive on the Linux server. So `helpers[] = "BrowseLayout"` must be called as
`$this->BrowseLayout()`. A case mismatch returns a 500 on every page that renders it.
Lowercasing `theme.ini` to "fix" that only moves the failure to a `require_once` fatal,
which a case-insensitive dev filesystem never shows.

### Template logic lives in helpers — and a helper's statics need the helper loaded

Rules a template applies (which values show, how a tree resolves, what a setting may
contain) go in a `helper/` class as pure static methods, tested in `test/php/run.php`.
The template keeps the markup. Which scripts a page loads is `PageScripts`. `ResourceValues`, `HierarchyTree`,
`LinkedResourcesPaging::facetChips()` and `CssLength` follow this pattern.

Omeka requires a helper's file **on demand**, the first time `$this->Name()` fetches it.
So a template may call `\OmekaTheme\Helper\Name::staticMethod()` only after something in
that request has fetched `Name`. FakeView and the discovery test require every helper
eagerly, so neither catches this mistake: on the live site it is a `Class not found`.

### Template edits: re-render the fixtures

The DOM tests and the browser suite load whole pages from `test/fixtures/rendered/`.
[test/php/render-fixtures.php](test/php/render-fixtures.php) renders them from the real
templates (`layout.phtml` around item, item-set, browse and About content) through
FakeView, with [test/php/fake-omeka.php](test/php/fake-omeka.php) standing in for core
and the modules. **After any edit under `view/`, run `npm run build:fixtures` and commit
the diff**: it is the review copy of what the markup change did. A stale set fails
`check:fixtures` and, wherever `php` is on PATH, `npm test`.

When a template needs data the fake does not supply, the renderer throws. Extend
`fake-omeka.php` so it imitates what core or the module really prints. Never hand-edit
a fixture. Module-owned markup the theme does not render (the Mirador block) is a copy
in the renderer and says so.

### Record language comes from `dcterms:language`

Corpus values carry no language tag. `ResourceLanguage` maps the record's linked
language authority (the ISO code in its `dcterms:alternative`, plus a small name map for
the three without one) to a BCP-47 tag. The tag goes on the h1, the current crumb, card
titles and untagged full-text and description values. A multilingual record gets no tag
rather than a guess.

### Direct SQL must repeat Omeka's visibility rules

Omeka hides private records and values by adding conditions to its own queries. SQL sent
straight to the connection gets none. `LinkedResourcesQuery::itemIds()` is the theme's
only such query, because the API took 6.5 s to sort the 10,989 records linked to one
item. It takes the conditions from Omeka's own filters (`visible()`), for every `value`
and `resource` it reads, and `omeka-render.php` compares its answers with the API's as a
visitor, an author and an editor. Another direct query needs the same two things.

### Two listings on one page: separate query parameters, never core's shared pager

Core's `pagination()` is **one shared helper per request**, holding the paginator the
browse controller configured. `api()->search()` with `page`/`per_page` sets that same
paginator. So a second paginated listing on a page needs:

- its own query parameter (the Linked resources block uses `lr_page`, `lr_q` and
  `lr_sort`, all decided in the `LinkedResourcesPaging` helper);
- its own `common/pagination` render with `$pageParam`, never a call to core's helper;
- an API query by ids or with `limit`/`offset`, never `page`/`per_page`;
- JS that composes each request from its own root's parameters (`data-query-params`)
  plus the address bar's for the other listing, as `linked-resources.js` does.

### Head scripts are moved to the end of `<body>`, never deferred

`MoveBlockingHeadScripts` takes every parser-blocking script out of the `<head>` (jQuery,
`global.js`, module scripts **and the inline blocks between them**). `layout.phtml`
prints them in order and synchronously at the end of `<body>`, ahead of
`inlineScript()`. Modules, `defer`/`async` scripts and data islands stay in the head.

Don't reintroduce `defer` on jQuery, and a test refuses it. Deferring broke every place
record's map twice. An inline block cannot be deferred, so it ran before the library it
needs. And a deferred jQuery fires `ready` on a timer that can land between two deferred
scripts. Simulate any head change against live HTML (rewrite the document in a
Playwright route) before shipping it. `e2e/live.spec.js` catches page errors only after
a release is installed.

## Sass, tokens and styling

### Design tokens and the guards

`scripts/build-tokens.js` reads the variable files and writes `tokens.json`. With
`npm run sync:tokens` it also copies `tokens.json` and the guard engine
(`scripts/lib/theme-token-guard.cjs`) into IwacSearch and IwacVisualizations, whose
builds fail on any disagreement. **Adding a token is a cross-repo change.**

`tokens.json` publishes `light`/`dark` colours as hex, `values` (every non-colour token
as a literal), `names`, `public` (what modules may consume: everything in
`abstracts/variables/`), `deprecated`, `fonts` (the loaded weights), `fontsCss`, `themed`
(tokens the dark blocks redeclare), `breakpoints`, `series`, `typeNames` (what each
resource class is called, from `config/type-names.json`) and `themeVersion`.

Drift here has always been a coverage problem, not a discipline problem: every value
the generator publishes and a guard compares has stayed correct, and every value left to
prose has moved. **When you add a design decision, publish it and assert it.** A comment
saying `/* sm */` next to `640px` is not documentation.

`npm run check:tokens` asserts the following. Run it instead of reasoning from memory.

- Every `var(--…)` resolves. Deprecated names fail: the numeric `--space-N` scale is
  canonical. A font weight the theme does not load fails too (Besley loads 500, 600 and
  800 only).
- **Type:** no absolute `font-size` literal (px/rem/pt), including inside
  `clamp()`/`min()`/`max()`. Use `--text-*`. `--text-2xs` (11px) is the floor, and
  there is deliberately no 14px step. Relative units (`em`, `%`, `vw`) are fine.
- **Tracking and motion:** no literal `letter-spacing` or animation/transition duration.
  Use `--tracking-*` and `--duration-fast/base/slow`.
- **Breakpoints:** `min-width` sits **on** a published breakpoint and `max-width` at
  **breakpoint − 1**. Write `#{$md - 1px}`, never `- 0.02px`. The same applies to
  `matchMedia()` strings in `asset/js` and `media=""` attributes in `view/`.
- **Contrast:** every `--series-*` and `--type-*` colour clears 3:1 on all four surfaces
  in both themes.
- **Composed tokens** (next section).
- `DESIGN.md`'s frontmatter matches `tokens.json`. When this fails after a token change,
  regenerate it with the Impeccable documenter (`/impeccable document`). Release order:
  edit tokens → `npm run build` → documenter → green.

### A composed token must be redeclared wherever its referent flips

A custom property is substituted **on the element that declares it**. So a light-scope
token whose value references a token the dark block redeclares must itself be
redeclared there, or dark pages keep the light composition. **If a new token's value
contains a `var()`, put it in the light/dark mixin pair, not in `:root`**, unless the
referent is theme-independent. This has broken dark mode four times (the `--type-*` map,
the focus rings, the panel shadow and glows, and module heatmaps). The shared engine
enforces it for modules as the `scope` rule: a module property declared only on
`:root`/`html` that composes a `themed` token must also be declared on `body`.

The same engine's `focus-outline` rule allows `outline: none|0` only inside
`:focus:not(:focus-visible)`, because forced-colors mode drops box-shadow rings.

### Sass rules (Stylelint enforces most of them)

- **Module system only:** `@use` / `@forward`, never `@import`. `@forward` comes before
  any other rule, and every file that uses variables or mixins needs its own
  `@use "../../abstracts/abstracts" as *;`.
- **`color-mix` takes `in oklab`, not `in srgb`**: sRGB mixing muddies mid-tones. The
  palette is OKLCH throughout.
- Gradients only in the allowlisted files, `backdrop-filter` only in the header, and no
  brand- or status-coloured side stripes.
- **Resource-show metadata selectors must be child-scoped:** `> dl > .property > dd`.
  Value-annotation tooltips nest their own `<dl>` inside a `<dd>`, and a descendant
  selector leaks the 168px label column into them.
- **Read a module's rendered HTML before styling it.** Modules ship their own markup and
  vendor CSS (tablesaw; RightsStatements inline-styles `height:4em`). Selectors written
  against assumed markup match nothing, and a vendor `max-width: 100%` beats your
  `min-width`.

### The `<button>` default is QUIET — the loud one opts in

A bare `<button>` is an outlined flat control: ink text, hairline border, no shadow, no
lift. The filled primary treatment (brand fill, `--glow-sm`, hover lift) comes from
`.btn--primary` or from being a **submit** control (`input[type=submit]`,
`button[type=submit]`), which core and module forms render without a theme class. **A
control that needs to shout must say so.** Older component files still carry resets
from when the default was loud. They are harmless and safe to drop when you are already
in the file.

The label colour is `--ink-on-primary`, never `--white`, here and in both modules. Dark
mode *lightens* the primary, and white on it is 3.23:1.

### Icons are Lucide masks — and masks need a forced-colors colour

No icon font loads. Every UI glyph is `@include icon-mask(url, $forced)`, which paints
with `background-color: currentColor`. Forced-colors mode replaces backgrounds with
`Canvas`, so pass `ButtonText` inside buttons and `LinkText` inside links (the default
is `CanvasText`). A rule that sets `background-color` after the mixin hides the glyph
again. Set `color` instead.

### Webfonts are self-hosted — and preloaded un-versioned

The fonts are `asset/fonts/*.woff2` (latin and latin-ext, from @fontsource, OFL texts
beside them), declared in `asset/sass/base/_fonts.scss`. They compile into `style.css`
and, alone, into `asset/css/fonts.css`. `layout.phtml` preloads the two above-the-fold
faces with `crossorigin` and an **un-versioned** `assetUrl(…, null, false, false)`. The
preload must match the stylesheet's bare `url()` exactly, or the face downloads twice.
Renaming a woff2 means updating the preload in the same commit. A new family or weight
starts in `_fonts.scss`.

## JavaScript and the build

### `asset/css/` and `asset/js/dist/` are generated

Edit `asset/sass/` and `asset/js/<name>.js`. `npm run build:js` (esbuild) writes
`asset/js/dist/<name>.min.js` and its source map, and templates load only the twin
(`assetUrl('js/dist/<name>.min.js')`). A new script needs no registration, but its
template must name the `dist/` path and the twin must be committed: `check:js-dist`
fails on a missing, stale or orphaned one. Minification is not bundling, so top-level
names such as the shared `IWACUtils` global survive, and `test:minified` proves it.
Vendored `*.min.js` (MiniMasonry) are not inputs. `citation.js` is enqueued by IWAC-SEO,
so `layout.phtml` swaps its src for the twin.

### The CSS build is `scripts/build-css.js` — no gulp

The build runs Sass' JS API with `style: 'expanded'`, then PostCSS (autoprefixer +
cssnano). **Don't switch to `style: 'compressed'`**: Sass then emits a U+FEFF BOM
instead of `@charset`, and a BOM anywhere but byte 0 kills the rule it lands on.
`npm run check:css` asserts the artifact's shape: `@charset` first and only once, no
BOM, the header's `Version` equal to theme.ini's, no selector with a control character,
and no fallback-less `var()` that nothing defines. `npm run start` survives a compile
error and keeps the last good stylesheet.

### The browser suite runs the same rendered pages, with the real CSS

`npm run test:browser` ([docs/TESTING.md](docs/TESTING.md)) serves the fixtures and the
**committed** `asset/` and checks layout, focus, keyboard, the theme toggle, AJAX paging,
masonry and scoped axe in both themes. Rebuild before running it after a Sass or JS
edit. `test/browser/fixtures.js` adds only the charset and stylesheet link, which
FakeView does not print. A page it needs is a new renderer entry, never hand-written
HTML.

## Releases and dependencies

### The version lives in six places — `npm run bump` is the only writer

The version appears in `config/theme.ini`, `package.json`, `package-lock.json` (twice:
root and `packages[""]`), `CITATION.cff` and the `asset/sass/style.scss` banner. The
list is data in [scripts/lib/versions.js](scripts/lib/versions.js). `npm run bump`
writes all six and stamps `date-released`, and `npm run check:versions` asserts that
they agree, on every push and against the tag. Hand edits are how this kept drifting.
A seventh location means one entry in that file. To release, run
`git tag vX.Y.Z && git push origin vX.Y.Z`.

### CHANGELOG.md is the release notes — write the entry with the change

In the commit that makes a user-visible or tooling change, add a line under
`## [Unreleased]`. Use the Keep a Changelog types and write for a site admin, not as a
commit log. `npm run bump` promotes the section and moves the links
([scripts/lib/changelog.js](scripts/lib/changelog.js)), and `release.yml` publishes it as
the release notes.

### An unfixable advisory gets an exception with a reason, not a weaker gate

`npm run check:audit` fails on any high or critical advisory not listed in
[scripts/lib/audit-exceptions.js](scripts/lib/audit-exceptions.js). Each entry says why
no upgrade clears the advisory and why the code is unreachable. The check also fails
when an entry is no longer needed, so the list retires itself. Keep an advisory fix
separate from upgrades that change `asset/css/`: a cssnano minor once rewrote ~460
declarations, and a compiled-CSS diff deserves its own review. Dependabot PRs predate
later version bumps, so check that one does not roll back `package.json`'s `version`.

### Release ZIP contents

`.gitattributes` `export-ignore` decides what stays out of the release ZIP, and
`release.yml` derives its leak check from that file. A new development-only file needs
an `export-ignore` line.

## Modules and cross-repo contract

This theme is the single source of truth for design tokens. Two sibling modules consume
them: [IwacSearch](https://github.com/fmadore/IwacSearch) (Svelte 5 search) and
[IwacVisualizations](https://github.com/fmadore/IwacVisualizations) (ECharts/MapLibre
dashboards). The contract is [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md).
Data-encoding colours (chart series, sentiment scales) are the only colours a module may
own, prefixed `--iwac-vis-*`. Everything else must resolve from a theme token.

- **"How to cite"** is a resource-page block owned by
  [IWAC-SEO](https://github.com/fmadore/IWAC-SEO). The theme supplies only the UI
  (`view/common/citation.phtml`). Don't reimplement citation formatting here.
- **AI-sentiment properties** (`iwac:*Centralite`, `*Polarite`, `*SubjectiviteScore`,
  `*Justification`) are hidden by IwacVisualizations
  (`Module::SENTIMENT_MODEL_STEMS`), not by the theme. If one shows up on an item page,
  fix the module's stem list. Don't add an exclusion list or a `display:none` here.
- **Mirador** is React/MUI and cannot read CSS custom properties, so its palette is
  hex in the module config ([docs/MIRADOR.md](docs/MIRADOR.md)).

### Mirador only shows file-backed media — everything else needs its own block

Mirador builds its manifest from media with a stored file, so a fileless media (a
`youtube` ingest, say) renders an empty block. The theme's `videoEmbeds` block
([video-embeds.phtml](view/common/resource-page-block-layout/video-embeds.phtml)) and
`webArchive` block (`.wacz`/`.warc`) cover these, and their media are excluded from
`mediaEmbeds` so no source renders twice. A new fileless ingester needs the same
treatment, plus a line in `config/theme.ini`. An admin must also visit Themes →
Configure resource pages, because a customised stack does not pick up new defaults.

### Mirador's "Maximize window" is workspace-scoped — the full-page lift is the theme's

Mirador maximizes a window only inside its own 70vh workspace. `mirador-theme-sync.js`
subscribes to each viewer's store, mirrors `state.windows[*].maximized` onto
`.mirador.viewer` as `.is-maximized`, and the stylesheet makes that container
`position: fixed; inset: 0`. Two parts of this are load-bearing:

- `.block-mirador`'s `z-index: 1` (which keeps MUI's 1300-range z-indexes below the
  sticky header) must go to `--z-modal` while maximized. A fixed child's z-index
  resolves inside that stacking context.
- The block gets an inline `min-height` placeholder while maximized, so the page does
  not collapse behind the overlay and lose the reader's scroll position.
