# CLAUDE.md

## What this is

IWAC-theme — an Omeka S 4.2.1+ theme (fork of Freedom) for the **Islam West Africa
Collection**, a francophone West African digital collection at ZMO Berlin. PHP templates
(`view/`), Sass on the modern module system (`asset/sass/`), a plain Node build (`scripts/`), vanilla JS.

Live: [EN](https://islam.zmo.de/s/westafrica/) · [FR](https://islam.zmo.de/s/afrique_ouest/)

**Before any visual change, read [docs/DESIGN-PHILOSOPHY.md](docs/DESIGN-PHILOSOPHY.md).**
The register is specific — "press archive", not museum, not dashboard — and easy to
violate by accident.

The Impeccable design skill reads its own artifact layer: `PRODUCT.md` (product truth),
root `DESIGN.md` + `.impeccable/design.json` (machine-readable design system, North Star
"The Research Broadsheet"). `DESIGN.md`'s frontmatter mirrors `tokens.json` **light**
values — `tokens.json` stays normative; when tokens change, refresh `DESIGN.md` via
`/impeccable document` rather than letting the two drift.

## Build

```bash
npm run check:tokens   # fast gate: fails if any var(--…) in asset/sass doesn't resolve
npm run build          # build:tokens → check:tokens → build:i18n → build:js → build:css → check:css
npm run build:css      # just the stylesheet: sass → autoprefixer → cssnano (scripts/build-css.js)
npm run start          # compile once, then watch: .scss → CSS, base/_fonts.scss → tokens, asset/js → dist
npm run bump -- patch  # write every version declaration (patch|minor|major|X.Y.Z)
npm test               # JS behaviour (node:test + jsdom), on pages rendered from the templates
npm run test:minified  # the same suite against asset/js/dist/*.min.js
npm run test:php       # view helpers + template regressions (plain PHP, no Composer)
npm run test:browser   # rendered pages in Chromium/Firefox/WebKit + axe (docs/TESTING.md)
npm run build:fixtures # re-render test/fixtures/rendered/ after a template change (needs php)
npm run check:fixtures # fail if a committed fixture differs from a fresh render
npm run lint           # ESLint + Stylelint (correctness rules and the gotchas below)
npm run check:audit    # npm audit at high+, minus the written exceptions (see below)
npm run check:php      # php -l, theme.ini parse, test:php, check:fixtures (skips without php)
npm run verify         # the whole CI frontend contract, in CI's order — run before pushing
OMEKA_PATH=… php phpstan.phar analyse            # helpers at level 7, against real Omeka (below)
OMEKA_PATH=… php test/php/omeka-compatibility.php # Omeka's theme manager on themes/IWAC-theme
```

`npm run verify` is the Quality workflow's frontend job: the workflow calls it rather
than restating a step list, so a green `verify` locally means a green job. It ends with
`check:generated`, which names any committed artifact the build changed (locally it only
reminds you when the matching sources are uncommitted too; in CI any change fails), and
`check:php`, which skips with a message when `php` is not on PATH — CI's PHP job runs it
with `--require`. A new CI check goes into `verify`, not into the workflow.

PHPStan and the Omeka discovery test need an unpacked **official Omeka S 4.2.1** —
CI's `omeka-compatibility` job (build.yml) downloads it and checks its SHA-256; the
helpers are analysed against the real `Omeka\`/`Laminas\` classes, not a stub. Locally,
in a scratch directory outside the repo:

```bash
curl -fsSLO https://github.com/omeka/omeka-s/releases/download/v4.2.1/omeka-s-4.2.1.zip
echo "cc27d1c7aca0209523d19aa285f4a08e29e34950dcc446951a7c1311de348e82  omeka-s-4.2.1.zip" | sha256sum -c
unzip -q omeka-s-4.2.1.zip                  # → omeka-s/
curl -fsSLO https://github.com/phpstan/phpstan/releases/download/2.3.3/phpstan.phar
# from the theme root:
OMEKA_PATH=/scratch/omeka-s php /scratch/phpstan.phar analyse
# the discovery test reads OMEKA_PATH/themes/IWAC-theme, so copy the tree there first
OMEKA_PATH=/scratch/omeka-s php test/php/omeka-compatibility.php
```

The discovery test also guards the theme's **overrides of core templates**: every
`view/**/*.phtml` whose path exists under core's `application/view/` is listed in
[test/php/core-overrides.json](test/php/core-overrides.json) with the SHA-256 of core's
file at the recorded Omeka release. After an `OMEKA_S_VERSION` bump the job fails once
per core template that changed upstream: that list is the worklist of theme copies to
re-diff. Port what applies, then refresh the manifest from the new release with
`OMEKA_PATH=… php test/php/omeka-compatibility.php --write-overrides`. Hash only an
unzipped release: a git checkout of omeka-s with autocrlf hashes differently.

The helpers' PHPDoc names the real representation classes (`SiteRepresentation`,
`AbstractResourceEntityRepresentation`, …) while the native types stay `object`:
`test/php/run.php` passes small fakes, so the `method_exists()` guards stay and
`treatPhpDocTypesAsCertain` is off. Level 8 would need a null check around every
`getView()`. `release.yml` runs the discovery test again on the **unpacked release ZIP**,
so an export-ignore mistake fails the release. A newer Omeka S release shows up as a
warning in the weekly live-smoke run; bump `OMEKA_S_VERSION` + `OMEKA_S_SHA256` in
build.yml and release.yml together.

Match the command to the change. `npm run build` regenerates `tokens.json` **and** the
i18n catalogue, so on a PHP- or JS-only edit it produces unrelated diffs — `check:tokens`
is the right gate there.

## Gotchas

### Theme view helpers: one spelling, three jobs

Omeka uses the `helpers[]` string in `config/theme.ini` as the service name, the class
name, **and** the `helper/<Name>.php` filename. Filename and service name are
case-sensitive on the Linux server; only the class name is not. So `helpers[] =
"BrowseLayout"` must be called `$this->BrowseLayout()`. A case mismatch 500s every page
that renders it — and "fixing" it by lowercasing `theme.ini` just moves the failure to a
`require_once` fatal that is invisible on a case-insensitive dev filesystem.

### Template logic lives in helpers — and a helper's statics need the helper loaded

Rules a template applies (which values show, how a tree resolves, what a setting may
contain) go in a `helper/` class as pure static methods with tests in
`test/php/run.php`; the template keeps the markup. `ResourceValues`, `HierarchyTree`,
`LinkedResourcesPaging::facetChips()` and `CssLength` are the pattern.

Omeka requires a theme helper's file **on demand**, the first time `$this->Name()` (or
`$this->plugin('Name')`) fetches it — not at bootstrap. So a template may call
`\OmekaTheme\Helper\Name::staticMethod()` only after something in that request has
fetched `Name`; the templates above invoke the helper first for that reason. FakeView
and the Omeka discovery test require every helper eagerly, so neither would catch the
mistake: it would be a `Class not found` on the live site.

### An unfixable advisory gets an exception with a reason, not a weaker gate

`npm run check:audit` fails on any high or critical advisory not listed in
[scripts/lib/audit-exceptions.js](scripts/lib/audit-exceptions.js), whose entries each
say why no upgrade clears it and why the code is unreachable. It also fails when an
entry is no longer needed — npm can fix it in range, or it stopped appearing — so the
list retires itself. Don't reach for `--omit=dev` or a lower `--audit-level`: every
dependency here is a dev dependency, so either turns the gate off. And keep a fix
for an advisory separate from upgrades that change `asset/css/` — a cssnano minor
rewrote ~460 declarations of the compiled stylesheet, which deserves its own review.

### The version lives in six places — `npm run bump` is the only writer

`config/theme.ini`, `package.json`, `package-lock.json` (**twice** — root and
`packages[""]`), `CITATION.cff` and the `asset/sass/style.scss` banner. Editing them by
hand is how the same failure keeps recurring: `style.scss` drifted from 2.9.0 across
thirteen releases, and the lockfile's two copies sat at 2.10.1 across four more — both
times because the release gate asserted its own inline list of the files a human
remembered, and the writer was a human.

So the list is now data, in [scripts/lib/versions.js](scripts/lib/versions.js), read by
both sides:

- `npm run bump -- <patch|minor|major|X.Y.Z>` writes all six and stamps `date-released`.
  `package.json` + `package-lock.json` are delegated to `npm version`, which does the
  semver arithmetic and keeps the lockfile's two copies in step; the increment keywords
  work without this repo parsing semver at all.
- `npm run check:versions` asserts they agree — on every push (Quality), and against the
  tag in `release.yml`. Adding a seventh site means one entry in that file, and both the
  writer and the guard pick it up.

The release itself is still `git tag vX.Y.Z && git push origin vX.Y.Z`: pushing to
`master` deploys nothing, because the live sites install the release ZIP.

### CHANGELOG.md is the release notes — write the entry with the change

Add a line under `## [Unreleased]` in the commit that makes a user-visible or tooling
change (Keep a Changelog types: Added, Changed, Deprecated, Removed, Fixed, Security;
written for a site admin, not as a commit log). `npm run bump` promotes `[Unreleased]`
to `## [X.Y.Z] - YYYY-MM-DD` and moves the link references
([scripts/lib/changelog.js](scripts/lib/changelog.js)); `release.yml` publishes that
section as the notes of a release it creates, and falls back to GitHub's generated
notes with a warning when the version has none. `check:versions` warns about the same
gap, and `test/changelog.test.js` keeps the file's shape. CHANGELOG.md ships in the
release ZIP.

### Design tokens are machine-checked — never hand-maintain a list

`scripts/build-tokens.js` reads the variable files and writes `tokens.json`; with
`--sync-siblings` (`npm run sync:tokens`) it also copies `tokens.json` **and the guard
engine** (`scripts/lib/theme-token-guard.cjs`) into IwacSearch and IwacVisualizations,
whose `check-theme-tokens` wrappers run that engine and fail their builds on anything
that disagrees. Change a guard rule here, never in a module's copy. It publishes:

| Key | What |
|---|---|
| `light` / `dark` | every OKLCH colour token resolved to sRGB hex |
| `values.light` / `values.dark` | every **other** token resolved to a literal CSS value — type steps, spacing, radii, control sizes, font stacks, shadows (collapsed to `rgba()`), transitions |
| `names` | the full custom-property vocabulary |
| `public` | the subset modules may consume: everything declared in `abstracts/variables/` (component parameters like `--plate-*` are not) |
| `deprecated` | retired name → replacement, from `// deprecated: --x` markers on declaration lines |
| `fonts` | the weights each font token actually loads, parsed from the self-hosted `@font-face` rules (`asset/sass/base/_fonts.scss`) |
| `fontsCss` | `asset/css/fonts.css`, theme-relative: those `@font-face` rules alone, for routes that render without the theme (IwacVisualizations' embeds) |
| `themed` | the tokens the dark blocks redeclare — what the guard's `scope` rule reads to decide whether a module composition must also live on `body` |
| `breakpoints` | the six media-query widths |
| `series` | the ordered categorical chart palette (`--series-1 … --series-20`), light + dark, with the theme-driven lead slots marked |
| `themeVersion` | the theme release the contract came from |

- A wrong or invented token name is caught by `npm run check:tokens`. Run it; don't
  reason about it from memory. It also refuses a deprecated name (the numeric
  `--space-N` scale is canonical; the size-name aliases are deprecated) and a font
  weight the theme does not load (Besley is 500/600/800 only).
- **Adding a token is a cross-repo change**: `npm run sync:tokens`, then rebuild both modules.
- Never hand-edit `tokens.json` or the `<!-- BEGIN GENERATED -->` tables in
  [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md).

`values` and `breakpoints` exist because the guards used to check colour and nothing
else: the fallback assertion was a regex matching a hex literal in the fallback slot, so
every non-colour fallback in three repos was unchecked, and roughly 290 of them had
drifted — line-heights, control sizes, type steps, font stacks (one still naming the
removed *Noto Serif*), shadows, transitions. **Drift here has never been a discipline
problem; it is a coverage problem.** Every value the generator publishes and a guard
compares has stayed correct across a major redesign. Every value left to prose moved.
So: when you add a design decision, publish it and assert it — a comment saying
`/* sm */` beside a `640px` media query is what "documented" looked like right up until
it was wrong.

### Type sizes and media widths are asserted too

`npm run check:tokens` also fails on a `font-size` carrying an absolute literal
(px/rem/pt) anywhere in `asset/sass` — including **inside a `clamp()`/`min()`/`max()`**,
which was the blind spot until 2.14 (`clamp(4rem, 15vw, 8rem)` was a private 64–128px
scale the guard could not see). Use a `--text-*` token; `--text-2xs` (11px) is the floor,
and there is deliberately no 14px step. Relative units (`em`, `%`, `vw`) stay legal.

The breakpoint contract is enforced here too as of 2.14 (it was enforced only in the two
modules before): `min-width` sits **on** a published breakpoint, `max-width` at
**breakpoint − 1**, so the halves of a pair never both match. `#{$md - 1px}` is now the
only legal spelling of the "below" half — the `- 0.02px` variant is gone. The same
contract covers the literal pixel widths Sass can't name: `matchMedia()` strings in
`asset/js` and `media=""` attributes in `view/`.

### A composed token must be redeclared wherever its referent flips

A custom property is substituted **on the element that declares it**. So a light-scope
token whose value references a token the dark block redeclares must itself be redeclared
in the dark block, or dark pages inherit the light composition forever — and neither
`tokens.json` nor any value-comparing guard can see it, because the generator resolves
the dark block in isolation and the cascade does not.

This has bitten the repo three times: the `--type-*` map (2.13, browse dots at 2.41:1 on
dark), the composed focus tokens (2.13, every dark focus ring in the *light* primary),
and `--panel-shadow` + `--glow-xs/sm/md` (2.14 — the file carried a comment asserting the
glows "auto-update", which was true of the `@media` path and false of the manual toggle).
`npm run check:tokens` now asserts it statically. Practical rule: if a new token's value
contains a `var()`, put it in the light/dark **mixin pair**, not in `:root`, unless the
referent is theme-independent.

The fourth occurrence was in a module (IwacVisualizations, found in the 2026-10 review):
21 data-colour ramps composed on `:root`, so heatmaps inverted for anyone whose toggle
disagreed with their OS. The theme's own check could not see module CSS, so the rule now
lives in the shared engine as `scope`: a module custom property declared only on `:root` /
`html` that composes a token listed in `tokens.json` `themed` must also be declared on
`body` (`:root, body`). The engine's `focus-outline` rule rides along: no `outline: none|0`
anywhere except `:focus:not(:focus-visible)`, because forced-colors mode drops the
box-shadow rings that usually replace it.

### Colour, tracking and motion are asserted beyond font-size

`check:tokens` rule 2b refuses literal `letter-spacing` and transition/animation durations
in `asset/sass` (use `--tracking-*` and `--duration-fast/base/slow`; `--transition-*` are
built from the durations). Rule 9 requires every `--series-*` and `--type-*` colour to
clear 3:1 on all four surfaces in both themes — nine light series slots sat at
1.84–3.05:1 until 2026-10 and moved in lightness only. Stylelint carries the prose-only
design rules: gradients only in the allowlisted files, `backdrop-filter` only in the
header, no brand/status-coloured side stripes.

### `DESIGN.md` frontmatter is checked against `tokens.json`

Do not hand-edit it. On a token change the guard will fail until
`/impeccable document` regenerates it — that failure is the artifact telling you it is
stale. Release order: edit tokens → `npm run build` → documenter → green.

### `asset/css/` and `asset/js/dist/` are generated

Edit `asset/sass/`. Anything written to `asset/css/` is overwritten by the next build.

Likewise edit `asset/js/<name>.js`, never `asset/js/dist/<name>.min.js`:
`npm run build:js` (esbuild, part of `npm run build`) rewrites the minified twin and
its source map, and templates load only the twin — `assetUrl('js/dist/<name>.min.js')`.
A new script needs no registration (every non-`.min` file in `asset/js/` is an input),
but its template must name the `dist/` path, and the twin must be committed:
`npm run check:js-dist` fails on a missing, stale or orphaned one. Minification is a
transform, not a bundle — no module format, so top-level names (the `IWACUtils`
global the scripts share) survive; `npm run test:minified` proves it by running the
whole behaviour suite against the twins. Vendored `*.min.js` (MiniMasonry) are not
inputs and stay where they are. `citation.js` is enqueued by IWAC-SEO, not the theme,
so `layout.phtml` swaps its src for the twin in the same pass that moves the head
scripts to the end of `<body>`.

### The browser suite runs the same rendered pages, with the real CSS

`npm run test:browser` ([docs/TESTING.md](docs/TESTING.md)) serves
`test/fixtures/rendered/` and the committed `asset/` on a routed origin and drives them
in Chromium, Firefox and WebKit: layout, focus, keyboard, the theme toggle, AJAX paging,
masonry and scoped axe checks in both themes. It needs no PHP at test time, but it tests
the **committed** CSS and twins, so rebuild before running it after a Sass or JS edit.
FakeView prints no `headMeta()`/`headLink()`, so `test/browser/fixtures.js` adds the
charset and the stylesheet link; a page it needs and the renderer does not make is a new
renderer entry, never hand-written HTML. It found two real bugs on its first run (the
theme toggle stuck on light without storage; nameless Media-block thumbnail links) and
a third since fixed (the masthead overflowed a phone at 150 %+ text; the search box now
takes a row of its own there, and `a11y.spec.js` asserts it at 320 and 390px).

### The JS tests run on rendered templates — re-render after a template edit

The DOM tests in `test/*.test.js` load whole pages from `test/fixtures/rendered/`
(`fixtureDom('item.en')`, [test-support/fixtures.js](test-support/fixtures.js)), and
those pages are the real templates — `layout.phtml` around item, item-set, browse and
About-page content — rendered by
[test/php/render-fixtures.php](test/php/render-fixtures.php) through FakeView, with
[test/php/fake-omeka.php](test/php/fake-omeka.php) standing in for core and the modules.
Through 2.24 each test typed its own HTML, so a renamed `data-*` hook, class or id in
a `.phtml` passed both suites and broke the live page.

So **after any edit under `view/`, run `npm run build:fixtures` and commit the
diff** — it is the review copy of what the markup change did. A stale set fails
`npm run check:fixtures` (CI's PHP job, both PHP versions) and, wherever `php` is on
PATH, `npm test` itself. When a template needs data or a helper the fake does not
supply, the renderer throws rather than rendering a silent blank: extend
`fake-omeka.php` (keep it imitating what core or the module really prints) — never
hand-edit a fixture. Module-owned markup the theme does not render (the Mirador block)
is a copy in the renderer, and says so.

### The CSS build is `scripts/build-css.js` — no gulp

Sass' JS API with `style: 'expanded'`, then PostCSS (autoprefixer + cssnano). Gulp went
in 2026-10: gulp-sass v6 passed `outputStyle: 'compressed'` to an API whose option is
`style`, so the gulpfile's compression was a silent no-op and cssnano did all the
minifying — the switch was byte-identical. Don't "fix" it to `style: 'compressed'`:
Sass then emits a U+FEFF BOM instead of `@charset`, and a BOM anywhere but byte 0 kills
the rule it lands on (DRE-theme lost its whole spacing scale that way).
`npm run start` survives a compile error and keeps the last good stylesheet.

The output is `@charset "UTF-8";`, then `style.scss`'s header comment (cssnano strips
comments, so the script puts it back — the shipped stylesheet now says which version it
is), then the rules. `npm run check:css` (the last step of `npm run build`) asserts that
shape on the artifact: `@charset` first and only once, no U+FEFF anywhere, the header's
`Version` equal to theme.ini's (a stylesheet not rebuilt after `npm run bump`), no
selector with a control character, no `var()` without a fallback that nothing defines.

### Webfonts are self-hosted — and preloaded un-versioned

`asset/fonts/*.woff2` (latin + latin-ext subsets from @fontsource, OFL texts beside
them) and the `@font-face` rules in `asset/sass/base/_fonts.scss`, which compile into
`style.css` and, alone, into `asset/css/fonts.css`. `layout.phtml` preloads the two
faces above the fold (Public Sans latin, Besley latin 800) with `crossorigin` and an
**un-versioned** `assetUrl(…, null, false, false)`: the preload has to match the bare
`url()` in the stylesheet exactly, or the browser downloads the face twice. Renaming a
woff2 means updating the preload in the same commit. No `fonts.bunny.net` request is
left; adding a family or weight starts in `_fonts.scss`, and `fonts` in `tokens.json`
follows it.

### Sass module system

`@use` / `@forward` only — never `@import`. `@forward` rules must come before any other
rule in a file, and every file using variables or mixins needs its own
`@use "../../abstracts/abstracts" as *;`.

### `color-mix` takes `in oklab`, not `in srgb`

sRGB mixing muddies mid-tones (blue + yellow → gray). The palette is OKLCH throughout;
keep the mixing perceptual.

### Resource-show metadata selectors must be child-scoped

Use `> dl > .property > dd`. Value-annotation tooltips nest their own `<dl>` inside a
`<dd>`, and a descendant selector leaks the 168px label-column layout into them.

### The `<button>` default is QUIET — the loud one opts in

Inverted in 2.10. A bare `<button>` is now an outlined flat control (ink text, hairline
border, no shadow, no lift). The filled-primary treatment — brand fill, `--glow-sm`
halo, hover lift — comes from `.btn--primary` or from being a **submit** control
(`input[type=submit]` / `button[type=submit]`), which Omeka core and module forms render
without any theme class to hook.

Before this, the base selector painted *every* button filled-and-glowing, so sixteen
component files reset `border-radius` / `box-shadow` / `transform` purely to escape the
default, and a component overriding only `background`/`color` silently kept a rounded
floating halo. Those resets are now redundant rather than load-bearing — harmless where
they remain, and safe to drop when you're already editing the file. The thing to watch
now is the reverse: **a control that needs to shout must say so**, or it will render
quiet.

Its label is `--ink-on-primary`, never `--white` — here and in both modules. Dark mode
*lightens* the primary ramp, so white on a dark-mode fill is 3.23:1; the token flips to
dark ink there (6.10:1). The light-only scans stayed green on that for every submit and
IwacSearch's active tab until the token landed.

### Head scripts are moved to the end of `<body>`, never deferred

jQuery left the render path in 2.19 (worth ~400ms of mobile FCP). It went there by
`defer`, and deferring cannot keep the order module scripts were written against: twice
it broke every place record's map. 2.19–2.23 deferred only jQuery, so the Mapping
module's synchronous `mapping-show.js` threw `$ is not defined`. 2.24 deferred every
external head script, and that broke differently, because **an inline block cannot be
deferred** (Mapping's inline credentials block ran before `mapping-basemap.js`:
`MappingBasemap is not defined`) and **a deferred jQuery fires `ready` early**: it finds
`readyState` already `interactive`, so `ready` goes on a timer instead of waiting for
`DOMContentLoaded`, and that timer can land between two deferred scripts
(`L.Control.FitBounds is not a constructor`, a blank map whenever it won the race).

So `MoveBlockingHeadScripts` takes every parser-blocking script out of the `<head>` —
jQuery, `global.js`, module scripts *and the inline blocks between them* — and
`layout.phtml` prints them, in order and synchronously, at the end of `<body>` ahead of
`inlineScript()`. Modules, `defer`/`async` scripts and data islands stay in the head.
Don't reintroduce `defer` on jQuery: a test refuses it. `e2e/live.spec.js` fails on any
page error and samples a place record on both sites. It caught both breakages, but only
after the release was installed. Simulate a head change against live HTML before
shipping it, by rewriting the document in a Playwright route.

### Icons are Lucide masks — and masks need a forced-colors colour

No icon font loads: Font Awesome went in 2026-10, after an inventory of 96 live pages found
it drawing only the two search submits. Every UI glyph is `@include icon-mask(url,
$forced)`, which paints with `background-color: currentColor` — and forced-colors mode
replaces backgrounds with `Canvas`, so a mask with no `$forced` colour vanishes. Pass
`ButtonText` inside buttons and `LinkText` inside links (`CanvasText` is the default). A
rule that sets `background-color` after the mixin re-hides the glyph; set `color` instead.

### Record language comes from `dcterms:language`

Corpus values carry no language tag, so `$value->lang()` is empty and French text on the
English site was read with English pronunciation. `ResourceLanguage` maps the record's
linked language authority (ISO code in its `dcterms:alternative`, plus a small name map
for the three without one) to a BCP-47 tag, which goes on the h1, the current crumb,
card titles and untagged full-text/description values. A multilingual record gets no tag
rather than a guess.

### Two listings on one page: separate query parameters, never core's shared pager

The item-set page paginates its ledger with `?page=`, and the Linked resources block
paged with `?page=` too, so turning the ledger moved the block onto its own (usually
empty) page 2. Core's `pagination()` is also **one shared helper per request**, holding
the paginator the browse controller configured for the page's own listing; the block
called it with its figures, so the ledger rendered after it printed the block's count and
fragment. Both were latent (the block isn't placed on item sets live) and surfaced in the
rendered fixtures. The block now reads `lr_page` through the `LinkedResourcesPaging`
helper — the one place its parameters are decided — and renders `common/pagination`
itself with `$pageParam`; `linked-resources.js` composes each request from its own root's
parameters (`data-query-params`) plus the address bar's for the other. A second paginated
listing on any page needs the same: its own parameter, and never a call to core's helper.

The same shared state bites through the API. `api()->search()` with `page`/`per_page`
sets core's one `Omeka\Paginator` — the object `pagination()` renders — so the Linked
resources block, which lists the items pointing at a record through an item search
(`LinkedResourcesPaging::apiQuery()`), pages with `limit`/`offset`. That search is what
lets its title search (`lr_q`) and sort (`lr_sort`) run over every linked item: core's
`displaySubjectValues()` takes neither, and through 2.24 both only rearranged the 25 rows
on screen. Core is still called, for one row, because it is the only public source of
the relation chips.

### Read a module's rendered HTML before styling it

Omeka modules ship their own markup and vendor CSS (tablesaw; RightsStatements inline-styles
`height:4em`). Selectors written against assumed markup silently match nothing, and a
vendor `max-width: 100%` beats your `min-width`.

### The AI-sentiment properties are hidden by IwacVisualizations, not by the theme

The `iwac:*Centralite` / `*Polarite` / `*SubjectiviteScore` terms and their
`*Justification` siblings never reach the public value list: IwacVisualizations listens on
`rep.resource.display_values` and strips every annotator family it knows about
(`Module::SENTIMENT_MODEL_STEMS`), across both annotation generations. The theme has no
part in it — no `excludeProperties` list, no `display:none` rule, no
`components/sentiment/` partial. All three existed once and all three were dead by the
time they were removed in 2.9.14; a hardcoded list here can only fall behind the next
model rename. If a sentiment field shows up on an item page, the fix belongs in the
module's stem list.

### Mirador only shows file-backed media — everything else needs its own block

The live sites' resource-page stack uses the Mirador module's block in place of core's
`mediaEmbeds`, and Mirador builds its manifest from media that have a stored file. A media
with no file — a `youtube`-ingested one, say — yields a canvas-less manifest, so the block
renders an empty `<div class="block block-mirador">` and the item's only content is
invisible. That is what the theme's `videoEmbeds` block
([video-embeds.phtml](view/common/resource-page-block-layout/video-embeds.phtml)) exists to
cover; `webArchive` covers `.wacz`/`.warc` the same way. Both output nothing on items they
don't apply to, and both have their media excluded from `mediaEmbeds` so no source is ever
rendered twice. A new fileless ingester needs the same treatment — plus a line in
`config/theme.ini` and an admin visit to Themes → Configure resource pages, since a site
whose stack is already customised does not pick up new theme defaults.

### Mirador's "Maximize window" is workspace-scoped — the full-page lift is the theme's

Mirador maximizes a window inside its own workspace (`position: absolute; inset: 0` against
`.mirador-workspace-viewport`), and the module sizes that workspace as a card
(`.mirador { height: 70vh; min-height: 600px }`). So the control did exactly what Mirador
intends and still read as broken: the window grew by the width of the workspace rail and
stopped. Mirador's actual full-page path is the *separate* "Full screen" button — an
unlabelled icon in that rail, and absent on iOS, where element fullscreen doesn't exist.

The theme now lifts the container instead: `mirador-theme-sync.js` subscribes to each
viewer's store, mirrors `state.windows[*].maximized` onto `.mirador.viewer` as
`.is-maximized`, and the stylesheet takes that container `position: fixed; inset: 0`.
Two things are load-bearing and easy to drop:

- **`.block-mirador`'s `z-index: 1` has to be lifted with it.** That containment is what
  keeps MUI's 1300-range z-indexes below the sticky header — but a fixed child resolves
  its z-index *inside* that stacking context, so the overlay paints under the header
  unless the block goes to `--z-modal` too.
- **The block gets an inline `min-height` placeholder while maximized.** The container
  leaves the flow; letting the page collapse behind the overlay clamps `scrollTop` and
  the reader lands somewhere else on the way out.

`state.windows` and the `mirador/MINIMIZE_WINDOW` action are the same
undocumented-but-stable store surface the dark-mode sync already rides on.

## Cross-repo contract

This theme is the single source of truth for design tokens. Two sibling modules consume
them instead of defining their own:

| Repo | What it is |
|---|---|
| [IwacSearch](https://github.com/fmadore/IwacSearch) | Svelte 5 search / discovery client |
| [IwacVisualizations](https://github.com/fmadore/IwacVisualizations) | ECharts / MapLibre dashboards |

The full contract is [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md). Data-encoding colours
(chart series, sentiment scales) are the *only* colours a module may own, and they live
there prefixed `--iwac-vis-*`; everything else must resolve from a theme token.

**Mirador** is React/MUI and cannot read CSS custom properties, so its palette is concrete
hex in the module config — canonical values and setup in [docs/MIRADOR.md](docs/MIRADOR.md).

**The "How to cite" panel** is a resource page block owned by
[IWAC-SEO](https://github.com/fmadore/IWAC-SEO), placed via Admin → Themes → Configure
resource pages. The theme supplies only the UI (`view/common/citation.phtml`); the
formatters live in the module. Don't reimplement citation formatting here.

## Verifying visual changes

There is a local preview rig in `.claude/` (gitignored, machine-local): a reverse proxy
plus a headless-Chrome screenshot script that renders the live site against local CSS.
Prefer it over guessing, and check light **and** dark mode.
