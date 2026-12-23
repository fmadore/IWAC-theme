# IWAC Design System — Shared Token Contract & Module Integration

This document is the **authoritative contract** for design tokens shared across
the IWAC front-end. It exists so the theme and its sibling modules never grow
*competing* design variables — one canonical value per design decision, defined
once, consumed everywhere.

- **Source of truth:** [`IWAC-theme`](https://github.com/fmadore/IWAC-theme) —
  tokens live in `asset/sass/abstracts/variables/` (`_colors.scss`,
  `_tokens.scss`, `_typography.scss`).
- **Consumers:**
  - [`IwacSearch`](https://github.com/fmadore/IwacSearch) — Svelte 5 discovery
    client (public search, admin, header typeahead).
  - [`IwacVisualizations`](https://github.com/fmadore/IwacVisualizations) —
    ECharts / MapLibre dashboards (vanilla JS block layouts).

Read this alongside [`DESIGN-PHILOSOPHY.md`](DESIGN-PHILOSOPHY.md) (the visual
stance) and `AGENTS.md` (repo gotchas). The canonical token list is the
generated `tokens.json`, not prose.

---

## 1. Single source of truth

Every colour, type, spacing, radius, shadow, and motion value is a CSS custom
property defined by the theme. Nothing downstream redefines them.

Two **brand seeds** are admin-configurable and injected at runtime in
[`view/layout/layout.phtml`](../view/layout/layout.phtml):

```php
$brandSeeds = $this->BrandSeeds($this->themeSetting('primary_color'), $this->themeSetting('secondary_color'));
// → ['primary' => '#1c2f9e', 'secondary' => '#85253a'] unless the admin chose otherwise
```

```html
<style>
  :root {
    --primary-base:   <?= $primaryColor ?>;   /* press blue — the spot colour */
    --secondary-base: <?= $secondaryColor ?>; /* claret, 2nd data colour */
  }
</style>
```

`helper/BrandSeeds.php` accepts one `#rrggbb` per seed and reads the
**pre-2.33 defaults as unset**: Omeka stores every field of the settings form
on the first Save, so `#e64a19` (burnt orange) and `#394f68` (slate) sit in the
settings of any site configured before the redesign as if someone had chosen
them. Those two exact values resolve to today's defaults; an admin who wants
the orange back stores a neighbour (`#e64a1a`). A consumer that repaints from
the raw setting (IwacVisualizations' embed routes) must apply the same rule.

Every other brand variant is **derived** from these seeds in SCSS via
`color-mix(in oklab, …)` (see `_colors.scss`):

```scss
--primary:   color-mix(in oklab, var(--primary-base), black 8%);                   // light
--primary:   color-mix(in oklab, var(--primary-base) 10%, oklab(78% none none));   // dark
--secondary: var(--secondary-base);                                                // light
--secondary: color-mix(in oklab, var(--secondary-base), white 30%);                // dark
```

**The dark primary is the seed re-lit, not tinted.** `oklab(78% none none)`
has no a/b of its own; in a `color-mix`, a component missing on one side takes
the other side's value (CSS Color 4 §12.4), so only lightness interpolates and
the seed's hue and chroma survive intact. Mixing toward white — the recipe
until 2.32 — works for a mid-lightness seed and fails for a deep one: the blue
seed plus white 12% sat at 2.0:1 on the dark ground, and any amount of white
that made it legible also bleached it grey. Out-of-gamut chroma is clipped by
the browser; `build-tokens.js` resolves `none` and clips the same way.

**Consequence:** when an admin changes the Primary or Secondary colour in the
theme settings, the new value cascades automatically through every focus ring,
blockquote, hero ground, chart series, and map swatch — in both modules, with no
rebuild. The modules read the *live* values at runtime; they never bake the
brand colour into their bundles.

> **Why OKLCH / `oklab` mixing.** Equal lightness steps look equal, and mixing
> in `oklab` keeps mid-tones vibrant instead of muddy. **Always** mix `in oklab`,
> never `in srgb` — this applies to the modules too.

---

## 2. The token contract — what modules may consume

Modules may consume **any** token below. They must reference it as
`var(--token, <fallback>)` where the fallback mirrors the theme's canonical
value (see §3). Do **not** invent token names — undefined tokens fail silently.

| Category | Tokens |
|----------|--------|
| **Brand** | `--primary`, `--primary-hover`, `--primary-active`, `--secondary`, `--white`, `--black` |
| **Ink (text)** | `--ink-strong`, `--ink`, `--ink-light`, `--ink-subtle`, `--muted`, `--ink-on-pastel`, `--ink-on-primary` (text/icons on a `--primary` fill — white in light, dark ink in dark; never hardcode `--white` there) |
| **Surfaces** | `--surface`, `--surface-raised`, `--surface-sunken`, `--surface-overlay`, `--background` |
| **Borders** | `--border-light`, `--border`, `--border-strong` |
| **Status** | `--success`, `--warning`, `--error`, `--info` (+ matching `*-bg`) |
| **Categorical** | `--type-*` (six item types + five index types — §3); `--series-1 … --series-20` (the ordered chart palette) |
| **Focus** | `--focus-outline` (default), `--ring-focus`, `--ring-focus-sm`, `--focus-color`, `--focus-ring-color` |
| **Typography** | `--font-headings`, `--font-serif-text`, `--font-body`, `--font-condensed`, `--font-mono`; `--text-2xs … --text-5xl`; `--line-height-tight/snug/normal/relaxed`; `--tracking-display/tight/normal/wide/wider` |
| **Spacing** | `--space-1 … --space-40` (the numeric scale is canonical — see below) |
| **Radius** | `--radius-sm/md/lg/full` — sm/md/lg are **0** since 2.33 (square); `full` is for dots |
| **Shadow / glow** | `--shadow-xs … --shadow-lg`; `--glow-xs/sm/md` — all but `--shadow-lg` are **flat** since 2.33 (see below) |
| **Panel** | `--panel-bg`, `--panel-border`, `--panel-radius` (0), `--panel-shadow` (flat) |
| **Controls** | `--size-control-xs … --size-control-xl` |
| **Measures** | `--measure-narrow/base/wide` |
| **Motion** | `--transition-fast/base/slow` (shorthand: duration + easing), `--duration-fast/base/slow` (150 / 200 / 300ms, for `*-duration`), `--ease-out-quart`; `--lift-xxs/xs/sm` |
| **Stacking** | `--z-dropdown`, `--z-sticky`, `--z-modal`, `--z-tooltip` (see below) |
| **Accent mix** | `--accent-mix-subtle/medium/strong`, `--accent-line-sm/md` |

The machine-readable list is `tokens.json` → `public`: every token declared in
`asset/sass/abstracts/variables/`. `names` is the larger set of everything the
theme defines, and the difference is the theme's **component parameters**
(`--carousel-*`, `--plate-*`, `--menu-drawer-top`) — declared inside one
component to tune that component, and free to change with its markup. The
module guards refuse them. Rather than consulting a table of names to avoid,
run the guard — it names the fix.

### Square and flat — what 2.33 changed in the contract

No token was removed or renamed; seven changed **value**, and a consumer that
reads them goes square and flat with the theme instead of re-deciding:

| Token | Was | Is | Why it stays published |
|---|---|---|---|
| `--radius-sm` / `-md` / `-lg` | 6 / 8 / 12px | `0` | ~230 module uses; each keeps its job, so softer corners are three values here |
| `--panel-radius` | `var(--radius-md)` | `var(--radius-md)` → `0` | — |
| `--shadow-xs` / `-sm` / `-md` | soft drop shadows | `0 0 0 0 transparent` | consumed by module panels and controls |
| `--panel-shadow` | `var(--shadow-sm)` | `0 0 0 0 transparent` | consumed by IwacSearch |
| `--glow-xs` / `-sm` / `-md` | primary halos on the filled button | `0 0 0 0 transparent` | re-declared by IwacVisualizations' embed brand sheet |
| `--shadow-lg` | `0 10px 15px -3px …` | `0 4px 12px -4px …` (smaller) | the one elevation left: overlays only |
| `--panel-bg` (dark) | `--surface-raised` | `--surface` | panels sit on the page; no raised tone without a shadow |

A flat shadow is a transparent zero-offset shadow, not `none`, because shadow
tokens are composed into comma-separated lists (`var(--ring-focus),
var(--shadow-sm)`) where `none` would invalidate the whole declaration. The
three flat steps and the glows are theme-independent now, so they moved out of
the light/dark mixins (and out of `tokens.json` → `themed`). `--lift-*` stay
defined; the theme's filled button no longer uses them.

### Spacing — one scale

The theme used to publish two names for each of seven spacing values
(`--space-md` *and* `--space-4`), and each repository picked a different one:
IwacSearch wrote the size names 162 times and the numbers once, while
IwacVisualizations and the theme did the reverse. Two names for one decision
is the drift this contract exists to prevent, so **the numeric scale is
canonical**. The size names stay *defined* — as aliases of their numeric twin,
so they cannot disagree — for any third-party consumer, and are published as
`tokens.json` → `deprecated`; every guard, the theme's included, fails on a new
use and names the replacement:

| Deprecated | Use | Value |
|---|---|---|
| `--space-xs` | `--space-1` | 0.25rem |
| `--space-sm` | `--space-2` | 0.5rem |
| `--space-md` | `--space-4` | 1rem |
| `--space-lg` | `--space-6` | 1.5rem |
| `--space-xl` | `--space-8` | 2rem |
| `--space-2xl` | `--space-12` | 3rem |
| `--space-3xl` | `--space-16` | 4rem |

A deprecation is declared in the variable file itself, by a trailing
`// deprecated: --replacement` on the declaration line; `build-tokens.js`
publishes it from there.

### Line height — four steps

`--line-height-tight` (1.25, headings and display numerals), `--line-height-snug`
(1.4, dense UI — card titles, captions, chip and table text), `--line-height-normal`
(1.5, UI body) and `--line-height-relaxed` (1.7, long-form reading — also a
prose marker for the accent rule below). The scale used to stop at two steps
while the stack needed four, so the rest were literals: 19 distinct
line-heights in the theme and 12 in IwacVisualizations. `line-height: 1` stays
a literal — it is a reset for icons and single-line numerals, not a leading
decision. Values that sit between steps (1.3, 1.35, 1.55 …) are still literal
today; moving them onto the scale changes leading and deserves a visual review
of its own, so the guards do not yet refuse line-height literals.

### Font weights — only the ones the theme loads

The theme self-hosts (`asset/fonts/`, `asset/sass/base/_fonts.scss`)
**Besley at 500/600/800 only**, Public Sans at 400–700 (italic 400),
Source Serif 4 at 400/500/600 (italic 400; static cuts since 2.42) and
Fira Sans Condensed at 500/600. A weight
outside that set is not rendered; the browser substitutes the nearest face, so
`font-weight: 700` on a `--font-headings` element renders at **800** and the
stylesheet describes a weight nobody sees. The theme's own `section-head` mixin
and three module rules said exactly that.

`tokens.json` → `fonts` publishes the loaded axes per font token, parsed from
those `@font-face` rules, and every guard checks a block that sets both a
theme family and a numeric weight against it. To use a new weight, add its
woff2 files and `@font-face` rules first. For a surface that renders without
the theme's layout (§6, embed routes), `tokens.json` → `fontsCss` is the
theme-relative path of a stylesheet holding only those rules
(`asset/css/fonts.css`; its `url()`s are relative, so it works wherever the
theme is served). Its Bunny Fonts predecessor, `fontsUrl`, went in 2.32.

### Stacking order — derive from `--z-*`

The theme's stacking scale is `--z-dropdown` (100) · `--z-sticky` (200, the
masthead) · `--z-modal` (300, drawers and maximized viewers) · `--z-tooltip`
(500, tooltips, toasts and the skip link). A module's overlay that must clear
the page chrome states that relationship — `z-index: var(--z-modal, 300)` or
`calc(var(--z-modal, 300) + 1)` — rather than a number that restates the
theme's in a comment. Stacking *inside* a module's own component (a raised
toolbar over its own chart) is local and stays module-owned
(`--iwac-vis-z-raised` / `-overlay`).

### Type scale — the floor, and the step that deliberately isn't there

The UI tier is a 2px arithmetic progression: **11 · 13 · 15 · 17 · 19**
(`--text-2xs` … `--text-lg`), then 24 / 30 for headings and three `clamp()`ed
display steps. Only `--text-3xl/4xl/5xl` are fluid; **every UI step is fixed on
purpose**, so a 15px facet label doesn't quietly become 15.6px between
breakpoints.

- `--text-2xs` (11px) is the **floor**. Nothing in the stack may set type
  smaller. It exists because the scale used to stop at 13px while dense axis,
  legend and chip labels genuinely need less — so ~12 of them were written as
  bare `0.6875rem` literals, plus one at 9px. A step nobody can reach is a step
  everybody reaches around.
- There is **no 14px step**, and adding one would put three sizes inside 2px.
  IwacVisualizations' 12 / 14 / 18px literals came from a generic utility
  framework, not from a gap here; they migrate to 13 / 15 / 19.

Both modules' guards fail on a `font-size` set to an absolute literal. Relative
units (`em`, `%`) stay legal — they scale *with* the token the cascade already
set, so they don't fork the scale.

### Focus — one decision, two idioms, and the rule for picking

| Token | When |
|---|---|
| `--focus-outline` | **Default.** `outline: var(--focus-outline); outline-offset: 2px;` |
| `--ring-focus` | When an outline would be clipped: inside `overflow: hidden`, inside a scroll container, or flush against a panel edge. `--ring-focus-sm` is the tighter 2px version for dense controls. |
| `--focus-color` | The colour, when you're composing something custom. |
| `--focus-ring-color` | The translucent tint `--ring-focus` is built from. Consuming it directly is almost always a mistake. |

Before 2.10 there was no token for the *composed outline* — only for its
colour — and the two ring names were one transposition apart
(`--focus-ring` / `--ring-focus`). The result downstream was
`outline: 2px solid var(--focus-color, var(--primary, #ce4115))` hand-copied
44 times across IwacVisualizations' block stylesheets. The tint has been
renamed `--focus-ring-color` so no two focus tokens are near-homographs.

### `--primary` is an accent, not a text colour

**Normative.** `--primary` as text, measured on each surface (default seed,
2.33):

| | on `--surface` | on `--surface-raised` | on `--background` | on `--surface-sunken` |
|---|---|---|---|---|
| light `#18298d` | 11.77:1 | 11.39:1 | 11.09:1 | 10.73:1 |
| dark `#7aa2ff` | 7.82:1 | 7.28:1 | 8.17:1 | 8.07:1 |

The press blue clears AA as text everywhere, in both themes. The burnt orange
it replaced (`#ce4115`) did not — 4.67:1 on `--surface` but 4.25:1 on
`--surface-sunken`, so one declaration passed or failed depending on the panel
it landed in. The rule below was written for that orange and **stays**, because
the seed is admin-configurable and a site may set a lighter one: it is the
policy that holds for any seed, not a patch for one colour.

| Sanctioned | Not sanctioned |
|---|---|
| Links and link hover | Running body text on any surface |
| Buttons, controls, and their states | Paragraph, list-item or table-cell copy |
| Current / active state (nav tab, active facet, active count) | Long-form prose blocks, ledes, abstracts |
| Large display text (the 404 numeral, KPI figures) | Anything set from `--font-serif-text` |
| Pseudo-element marks: interpuncts, `::marker`, chevrons, dots | |
| Non-text: borders, fills, focus rings, the duotone plate | |

A darker primary was considered and rejected (for the orange): the brand seed
is admin-configurable, so no fixed token value can guarantee 4.5:1 for a site
that sets its own — and `--primary` is already darkened 8% from the raw hex for
exactly this reason. Scoping the use is the durable answer.

`--ink-on-primary` (text on a `--primary` fill) is white in light — 12.1:1 at
rest, 13.8 / 15.6:1 on hover / pressed — and dark ink in dark mode — 7.9:1 at
rest, 10.0 / 6.3:1 — where white would read 2.5:1.

`npm run check:tokens` enforces the rule mechanically over the theme's Sass —
narrowly, and it says so in the script: it flags `color: var(--primary…)` only
where the same block *also* declares itself long-form reading
(`--font-serif-text`, `--line-height-relaxed`, a `--measure-*`), or where the
selector's leaf is a bare prose element (`p`, `li`, `dd`, `blockquote`, …) with
no link, control, state or pseudo-element in the chain. A prose container named
only by a class, carrying none of those markers, is invisible to it. The rule
is a floor under the policy, not a proof of it.

> **Why it is phrased positively.** Every one of the theme's ~60 current
> `color: var(--primary…)` sites is sanctioned. A rule phrased as "flag unless
> it looks interactive" would therefore have been an exemption list seeded with
> sixty entries and growing — a check that gets weaker with every component. A
> rule phrased as "flag what positively looks like prose" starts at zero and
> gets *stronger* as the prose vocabulary grows.

### Breakpoints

`tokens.json` publishes them as `breakpoints`, and both modules' guards assert
that every `@media` width is one of them:

| | `xs` | `sm` | `md` | `lg` | `xl` | `xxl` |
|---|---|---|---|---|---|---|
| | 400px | 600px | 768px | 1024px | 1200px | 1460px |

Media queries can't read custom properties, so modules necessarily restate
these as literals — which is why they were the one part of the contract held
together by a `/* sm */` comment rather than a check, and why that failed:
`blocks/laicite.css` reflowed at 640px labelled `sm` while every other block on
the same page reflowed at 600px.

**`min-width` sits ON the breakpoint; `max-width` sits at breakpoint − 1**, so
the two halves of a pair never both match. `max-width: 600px` beside
`min-width: 600px` means both rules fire in a 1px sliver, and the guard rejects
it with the correction.

**One spelling of the "below" half.** `− 0.02px` (Bootstrap's) was tolerated
here until 2.14, and the theme carried both — ten queries one way, five the
other, in files that reflow the same header. Neither is wrong alone; carrying
both is, for the reason the `/* sm */` comment failed: two answers to one
question and nothing asserting either.

Until 2.14 the contract was enforced only *downstream* — both modules'
`check-theme-tokens.js` checked their CSS, and the source of truth checked
nothing. `npm run check:tokens` now enforces it on `asset/sass` too. Note the
trap it has to avoid, if you ever port this rule: `@media (max-width: #{$md -
1px})` carries a `{` **inside** the condition, so the obvious
`@media([^{]*)\{` stops at the interpolation, hands back a condition with no
closing paren, and silently checks nothing — while the `min-width` half, which
has no interpolation, passes and looks like coverage.

`@container` queries are exempt — they measure their own container, not the
viewport.

### `--secondary` — read this before using it

`--secondary` (claret `#85253a`; slate `#394f68` until 2.33) is a **second
categorical / data-series colour**, not a second brand accent. It moved off
slate because slate beside the new press blue, beside a blue `--info`, made a
stacked bar of three blues; the spot blue, claret and the teal `--info` now sit
0.23–0.26 ΔEok apart in both themes and differ in lightness too. It exists for
data visualisation:

- the second slot of the categorical chart palette (`--series-2`, palette
  index 1),
- the "corpus B" colour in the Compare-Newspapers block.

It is **never** used for chrome — no buttons, links, focus rings, or headings.
Primary is the one brand accent; secondary is a data encoding that happens to be
admin-tunable so a site can keep its two-corpus comparisons on-brand.

---

## 2b. The token vocabulary (`tokens.json` → `names`)

`tokens.json` publishes a `names` array: **every** custom property the theme
defines — not just the colours resolved in `light` / `dark`, but spacing,
tracking, panel, control-size and measure tokens too. It is generated from the
theme's SCSS, templates and JS by `scripts/build-tokens.js`.

It exists because value-checking alone let *name* drift through unnoticed. A
module could write `var(--space-2xs, 0.25rem)` or
`var(--panel-border-color, var(--border, #ced1d6))` — names the theme has never
defined / no longer defines — and every guard would pass, because the hex
fallbacks were correct and nothing downstream knew the names were fiction. The
declarations then render from their fallback forever, silently decoupled from
the scale they appear to track.

Each module's `check-theme-tokens.js` therefore also asserts that every
`var(--…)` it finds is either:

- in `public` (a theme token modules may consume — not merely one that exists;
  see §2), **and not** in `deprecated`, **or**
- in the module's own namespace (§4: `--iwac-vis-` for IwacVisualizations,
  `--iwac-` minus `--iwac-vis-` for IwacSearch), **or**
- defined by that module's own sources.

Anything else fails the build, with the fix named: an unknown name, a
theme-internal component parameter, or a deprecated alias and its replacement.

`tokens.json` also carries `themeVersion` (the theme release it was generated
from, printed by every module guard), `fonts` (§2, font weights), `fontsCss`
(the theme's own stylesheet of those faces, §6) and `themed` (every token
the dark blocks redeclare — the input to the guard's `scope` rule, §5). When
you add or change a token, run `npm run sync:tokens` and rebuild the modules —
same workflow as a colour change.

---

## 2c. Shared conventions — decisions every surface makes the same way

Tokens settle values. These settle *behaviour* that the three repositories
used to decide separately, and disagreed on (review 2026-10). Each is one
rule, applied in the theme's PHP, IwacSearch's Svelte and IwacVisualizations'
charts alike.

### Numbers and dates

- **Thousands are grouped with U+202F** (narrow no-break space) in **every**
  locale — never a comma a French reader would take for a decimal mark, never
  a full space a line can break at. The theme's pagination, hero stat strip
  and resource values already do (`number_format($n, 0, '.', "\u{202F}")`).
- **The decimal mark follows the page locale**: `fr` comma, `en` point.
  Percent: `12,5 %` in French, with U+202F before the sign; `12.5%` in English.
- **The page locale, never the browser's.** A reader on an English browser
  reading the French site gets French numbers. Compact chart notation
  (`Intl.NumberFormat(pageLocale, { notation: 'compact' })`) is fine, with the
  grouping rule applied after.
- **One formatter per repository**, and no bare `toFixed()` /
  `toLocaleString()` without a locale in display code: every call site that
  formats for itself is a site that will disagree.
- **Date-only values are formatted in UTC.** Publication dates are stored as
  midnight UTC (or `YYYY-MM-DD`), so formatting them in the reader's zone puts
  every date west of Greenwich one day early. Pass `timeZone: 'UTC'`, and test
  under a non-UTC zone (Node on Windows may ignore `TZ`; assert with an
  explicit `timeZone` in the test).

### Controls grammar

Two kinds of switch, two treatments — and the loud fill is not either of them.

| Control | Treatment | Active state |
|---|---|---|
| **Page-level tab set** (switching between sections of a page) | Ruled tabs: ink text on the page ground, no box | `--ink-strong` text + a 2px `--primary` underline. No fill. |
| **In-panel switch / toggle** (chart mode, list ↔ gallery, a filter chip) | Outlined chip, `--radius-sm` (0 — square) | `--primary` border + the existing primary wash (`--primary` mixed toward `transparent` at a low percentage), ink text |

- **Never a filled-primary active state.** A brand fill is reserved for the one
  loud action — a submit or `.btn--primary` (see the button-default note in
  AGENTS.md: the quiet control is the default).
- **`--radius-full` is for dots**, not controls: categorical dots and status
  pips. A pill-shaped chip or tab is off-grammar.
- **Labels are sentence case.** Tracked uppercase is rationed (2.33) to the
  nav strip and to datelines / eyebrows (`TYPE · PUBLISHER · DATE`, "ON THIS
  DAY"). A control's label, a filter chip, a table header, a form label, a
  figure's caption: sentence case, no `--tracking-wide/-wider`, weight 600
  where it is a label.
- **Prose fills the width.** No `max-width` measure on prose with empty space
  beside it. Short prose flows into balanced columns at wide viewports
  (`column-width: 28rem`, `--space-10` gap, a 1px `--border` column rule,
  headings `column-span: all`); long prose is one column at full width.
- **Primary-coloured text** uses `--primary-hover` wherever `--primary` would
  sit under 4.5:1 (see "`--primary` is an accent" above).

### What a record type is called

`config/type-names.json` gives each resource class one name in English and one
in French: "News article" / « Article de presse », never "Article" in one place
and "Newspaper article" in another. The theme prints it on cards and datelines
(`helper/TypeName.php`), and `npm run build:tokens` publishes it in
`tokens.json` as `typeNames`, keyed by class term. A module that names a type in
the singular uses that name, and its tests compare its labels with `typeNames`.
To rename a type, edit the JSON, run `npm run build:tokens` and
`npm run sync:tokens`, and change the labels the modules' tests then report.

The names are not in the gettext catalogues, because Omeka and every module
share one text domain and core already translates some of the same words
("Review" is « Vérification », a job status).

### The offset under the sticky masthead

The theme alone keeps an anchor, a focused control or a scrolled-to heading
clear of the masthead: `asset/js/header.js` sets `scroll-padding-top` on the
page to the masthead's current height plus 16px. **A module sets no
`scroll-margin-top` for it.** The two add up, and the heading lands that much
too low.

### Focus

Every focusable element keeps a visible **outline** — `outline:
var(--focus-outline); outline-offset: 2px`, or, where it would clip,
`outline: 2px solid transparent` beside a `--ring-focus` box-shadow (forced-
colors mode drops the shadow and repaints the transparent outline). The one
place `outline: none | 0` is legal is `:focus:not(:focus-visible)`: a pointer
or programmatic focus the browser would not ring anyway. Asserted in the theme
by Stylelint and in both modules by the guard's `focus-outline` rule (§8),
which reads a base rule's `outline: none` as the same mistake as a focus
rule's.

### Section headings

A section-level `h2` on a resource or page layout opens on the newspaper
**section-opener**: a **2px `--ink-strong` rule** above it (`border-block-start`
on the section), then the heading in `--font-headings` at `--text-lg`, weight
800, `--tracking-display`, `--ink-strong`. It is the treatment "How to cite"
and "Linked resources" already use (the theme's `section-head` mixin); a
module block that renders its own section heading reproduces it with the
tokens rather than inventing a quieter one. Never primary-coloured.

A module element that draws that 2px rule itself, because it also stands
alone (an embed, the first block on a page), carries the class
**`block--self-ruled`**. Inside a page section after the first, the theme
draws the section's own rule and drops the element's top border and top
margin, so the two never stack. The class is inert where the theme is absent.

---

## 3. The fallback-harmonization rule

Fallbacks (`var(--token, #hex)`) only render when the IWAC theme is **not** the
active Omeka theme — i.e. never, on production. They are kept for two reasons:
graceful degradation, and as living documentation of the contract. Because of
the second reason, **a fallback must equal the theme's canonical default**.
A stale fallback (old brand orange, cream surface) is a "competing variable"
even if it never paints a pixel — fix it.

Two corollaries, both now mechanical:

**The rule is not about colour.** It applies to *every* token — type steps,
spacing, radii, control sizes, line-heights, font stacks, shadows, transitions.
`tokens.json` publishes `values.light` / `values.dark`: every non-colour token
resolved to a literal CSS value, including shadows collapsed to `rgba()`. Both
modules' guards compare against it. Until 2026-08 the assertion was a regex
that matched a hex literal in the fallback slot and nothing else, so the
contract was enforced for colour and unenforced everywhere else — which is
precisely where three repositories had drifted apart: `--line-height-relaxed`
fallback at 1.6 against a canonical 1.7, `--size-control-sm` at 2rem against
2.25rem, `--text-sm` at 14px against 15px, `--transition-base` at `200ms ease`
against `200ms var(--ease-out-quart)`, and a `--font-headings` fallback still
naming the removed **Noto Serif** — in the one property whose quoting bug had
already silently rendered ~30 declarations in the wrong face.

**A fallback must be a flat literal — no nested `var()`.**
`var(--ink-strong, var(--ink, #13161c))` renders exactly when the theme is
absent, in which case `--ink` is absent too: the chain rescues nothing, and
what it *does* do is assert that a headline ink degrades to a body ink — a
substitution the type hierarchy would not survive if it ever fired. The one
exception is a **module-owned** property, where the chain asks a scope question
rather than a theme-absent one: `var(--iwac-vis-compare-color-a,
var(--primary, #18298d))` correctly means "outside a compare block, use the
brand".

### Canonical fallback values

> **Dark mode is the warm "lamplit reading room" set** (hue ~70–80, chroma
> ~0.012) as of theme v2.6 — the older blue-cool dark hexes (`#1f232b`,
> `#ebecf0`, …) are stale; replace them on sight.

The hex values below are **generated** from `_colors.scss` by
`scripts/build-tokens.js` (→ `tokens.json`); do not edit them by hand. CSS
`var(--token, #hex)` fallbacks must equal the **Light** column; the runtime
`FALLBACK_LIGHT` / `FALLBACK_DARK` objects must equal the matching theme
column. The OKLCH source for each value lives in `_colors.scss`.

<!-- BEGIN GENERATED:TOKEN-TABLE -->
| Token | Light fallback | Dark fallback |
|-------|---------------|---------------|
| `--primary` | `#18298d` | `#7aa2ff` |
| `--primary-hover` | `#132278` | `#90baff` |
| `--primary-active` | `#0e1a64` | `#668bff` |
| `--secondary` | `#85253a` | `#ae6770` |
| `--ink-strong` | `#05070c` | `#f7f5f1` |
| `--ink` | `#13161c` | `#e7e4df` |
| `--ink-light` | `#3f4349` | `#b5b0aa` |
| `--ink-subtle` | `#5a5e63` | `#99948f` |
| `--muted` | `#66696e` | `#8a8580` |
| `--ink-on-pastel` | `#0d121b` | `#0f0a05` |
| `--surface` | `#fdfcfb` | `#110c08` |
| `--surface-raised` | `#faf8f6` | `#1a1510` |
| `--surface-sunken` | `#f4f1ef` | `#0b0704` |
| `--background` | `#f7f5f3` | `#080503` |
| `--border-light` | `#e2e5e8` | `#26211a` |
| `--border` | `#ced1d6` | `#352f28` |
| `--border-strong` | `#aeb1b7` | `#534c44` |
| `--success` | `#2e9052` | `#56bd78` |
| `--warning` | `#d66800` | `#f99532` |
| `--error` | `#c9222b` | `#ff645f` |
| `--info` | `#007980` | `#3ebfc6` |
| `--white` | `#ffffff` | `—` |
<!-- END GENERATED:TOKEN-TABLE -->

> `--error` is red (`oklch(54% .20 25)`), distinct from the claret
> `--secondary` by lightness and chroma (0.14 ΔEok). Tokens whose dark value mixes in `transparent` (the `*-bg` tints,
> `--surface-overlay`, …) are not single-hex fallbacks and so are omitted.

### Categorical type-colour map (`--type-*`)

The resource-type → colour mapping is **theme-owned**, defined in
`abstracts/variables/_colors.scss` as `--type-*` custom properties that
reference the semantic tokens — **in both the light and the dark block**.
Both modules consume `var(--type-*, <hex>)` and **must not re-encode the
mapping** — this is the fix for the map that previously drifted across the
three repos (the `document` badge fallback was `#e89c4a` in IwacSearch but
`#ea580c` in IwacVisualizations).

<!-- BEGIN GENERATED:TYPE-TABLE -->
| `--type-*` token | → semantic token | Light | Dark |
|---|---|---|---|
| `--type-article` | `--primary` | `#18298d` | `#7aa2ff` |
| `--type-publication` | `--secondary` | `#85253a` | `#ae6770` |
| `--type-audiovisual` | `--info` | `#007980` | `#3ebfc6` |
| `--type-document` | `--warning` | `#d66800` | `#f99532` |
| `--type-reference` | `--muted` | `#66696e` | `#8a8580` |
| `--type-photograph` | `--success` | `#2e9052` | `#56bd78` |
| `--type-entity-personnes` | `--info` | `#007980` | `#3ebfc6` |
| `--type-entity-lieux` | `--success` | `#2e9052` | `#56bd78` |
| `--type-entity-organisations` | `--warning` | `#d66800` | `#f99532` |
| `--type-entity-sujets` | `--series-5` | `#7c5295` | `#7e5497` |
| `--type-entity-evenements` | `--series-9` | `#a53c75` | `#da7baa` |
<!-- END GENERATED:TYPE-TABLE -->

Each `--type-*` resolves to its semantic token, so the fallback hex equals
that token's value above (e.g. `--type-document` = `--warning`).

**The five index (entity) types** each have one token, and every surface that
colours an entity — result chips, network nodes, legends, badges — reads it
rather than choosing a slot of its own:

| Index type | Token | Label (en / fr) |
|---|---|---|
| Personnes | `--type-entity-personnes` | People / Personnes |
| Lieux | `--type-entity-lieux` | Places / Lieux |
| Organisations | `--type-entity-organisations` | Organisations / Organisations |
| Sujets | `--type-entity-sujets` | Subjects / Sujets |
| Événements | `--type-entity-evenements` | Events / Événements |

English labels use British spelling, and "Subjects", never "Topics": topics
on this site are the LDA topic models. Sujets and Événements were added after
the 2026-10 review (X-01) found IwacVisualizations colouring entities from
series slots of its own choosing — Personnes slate, Lieux red — so its network
legend gave Persons and Newspaper articles the same dot while IwacSearch's
chips said blue / green / orange. No status hue was left that stands apart
from the other nine type colours, so the two new ones alias series slots:
purple `--series-5` and `--series-9` — teal until 2.33, magenta since, when
`--info` took the teal — each ≥ 0.09 ΔEok from every other `--type-*` in light
and ≥ 3.1:1 on every surface in both themes. Three entity types
share a status hue with an item type by design — `--info` (audiovisual /
Personnes), `--success` (photograph / Lieux), `--warning` (document /
Organisations) — so a view that draws item and entity types in one legend
labels them rather than relying on colour alone.

Consumers: `IwacSearch/src/svelte/components/ResultItem.svelte`
(`.iwac-card__type[data-type=…]` / `[data-entity-type=…]`) and
`IwacVisualizations/asset/css/iwac-core.css` (`.iwac-vis-badge--…`).

> **An alias flips only where it is declared** (fixed in 2.13; the dark
> column above was `—` before). `--type-publication: var(--secondary)` is
> substituted against the `--secondary` **on the element that declares it**,
> and the light block declares the map on `:root` while the manual toggle
> applies the dark block to `<body>`. Descendants then inherit nine
> already-substituted *light* hues. Since `layout/layout.phtml`'s pre-paint
> script writes `data-theme` on `<body>` for system-dark too, that was every
> dark session with JS enabled — the browse publication dot measured
> **2.41:1** on the dark ground (Phase-1 critique, P1). The system-preference
> `@media` block hid it in review, because there the override lands on
> `:root` and the map does flip. Declaring the map in both blocks is the fix
> — and it makes a *divergent* dark mapping a value edit rather than a
> contract change. A theme-relative alias is not automatically theme-aware:
> check which element carries the referent.

### Categorical series palette (`--series-*`)

The ordered qualitative scale charts cycle through. **Theme-owned and
published** since 2.13 — `tokens.json` carries it as `series`, so it is
guard-assertable like every other token. Before that it was a 19-entry hex
array in `IwacVisualizations/asset/js/iwac-theme.js` (`PALETTE_REST`): no
name to check, no value to compare, and slot 0 a hand-kept twin of
`--secondary` that the module sliced back off at runtime.

```jsonc
"series": {
  "leadSlots": 2,                          // slots that alias a theme token
  "leads": ["--primary", "--secondary"],   // …and which token each aliases
  "tokens": ["--series-1", …, "--series-20"],
  "light":  ["#18298d", …],                // series.light[i] === --series-{i+1}
  "dark":   ["#7aa2ff", …]
}
```

Two views of one resolution pass: `light["--series-7"]` for a CSS consumer,
`series.light[6]` for a JS palette array. They cannot disagree.

- **Lead slots are read live, not baked.** `--primary` and `--secondary` come
  from the admin-tunable seeds, so a runtime consumer must resolve them from
  CSS (as `iwac-theme.js` already does); the published hexes are the canonical
  *default*, which is what fallbacks assert against. `leadSlots` is derived
  from the SCSS — however many leading slots are written as `var(--token)` —
  so moving the boundary is a token edit, not an edit plus a constant plus a
  number in this file.
- **Slots past the lead are fixed** and must be reproduced exactly.
- **Light and dark are independent per slot.** Contract v1 (2.13) published
  the two at parity from slot 3 on, keeping "move the scale into the
  contract" apart from "redesign it". Diverging a slot is a value edit in
  `_colors.scss`, invisible to consumers — and since the 2026-10 review twelve
  slots do (below).
- **Every slot clears 3:1 on all four surfaces of its theme**, because a chart
  mark is a graphical object and a module does not know which surface its
  panel sits on. `npm run check:tokens` asserts it (rule 9) for `--series-*`
  and `--type-*` alike. Until 2026-10 nothing measured it, and nine light
  slots — the pastel twins 6, 9, 10, 12, 13, 14, 16, 18, 20 — sat at
  1.84–3.05:1, while dark slot 7 sat at 2.62:1 on `--surface-raised`. They
  moved in **lightness only**, hue and chroma held:

  | Slot | Light before → after (min ratio) | Dark before → after (min ratio) |
  |---|---|---|
  | 5 | — | `#7c5295` 3.02 → `#7e5497` 3.11 |
  | 6 | `#d4a574` 1.98 → `#ae8050` 3.11 | — |
  | 7 | — | `#2c5f7c` 2.62 → `#386b88` 3.13 |
  | 9 | `#5ba3a0` 2.60 → `#4c9491` 3.14 | — |
  | 10 | `#cc8963` 2.55 → `#824620` 6.56 | — |
  | 12 | `#a68e6d` 2.78 → `#6d5737` 6.09 | — |
  | 13 | `#d49b6a` 2.15 → `#a46e3e` 3.83 | — |
  | 14 | `#6fb08e` 2.26 → `#246648` 6.08 | — |
  | 16 | `#e0a88a` 1.84 → `#8a583c` 5.27 | — |
  | 18 | `#d87e7a` 2.60 → `#c76f6b` 3.16 | — |
  | 19 | — | `#6b5b95` 3.07 → `#6c5c96` 3.11 |
  | 20 | `#4db6ac` 2.17 → `#007b72` 4.58 | — |

  Slots 6 and 9 (the two most-used of the set) and the dark slots took the
  smallest step that clears 3.1:1 on the hardest surface. Taking that step
  everywhere would have collapsed the warm group 6 / 10 / 13 / 16 into one
  colour (0.012–0.025 ΔEok apart), so the others were placed — never darker
  than slot 7, L 46% — to keep every pair that touches a moved slot at least
  0.05 ΔEok apart; the worst such pair was 0.024 before. The older
  near-duplicates nothing here moved need a **hue** re-pick, which is a
  design decision rather than a fix: 15 / 17 (0.025) and 5 / 19 (0.035) in
  both themes, and in dark — where the warm pastels pass and kept their
  values — 6 / 13 (0.024) and 6 / 16 (0.034).
- **2.33 re-picked four light slots and three dark ones by hue**, because the
  new leads (press blue, claret) and the new teal `--info` crowded them:
  light 3 (green-teal `#4a8c6f` → leaf `#4f8751`), 9 (teal `#4c9491` →
  magenta `#a53c75`), 11 (steel `#4a8aab` → cornflower `#5682bb`), 20 (teal
  `#007b72` → olive `#7d7728`); dark 9 (→ `#da7baa`), 14 (`#6fb08e` →
  `#86b37d`), 20 (→ `#afa851`). Every light slot is now ≥ 0.09 ΔEok from all
  three leads. The pre-existing near-pairs (15 / 17, 5 / 19) are unchanged.
- The generator **fails the build** on a hole in the numbering, a slot missing
  from either theme, or a lead that is an alias in one theme and a literal in
  the other.

<!-- BEGIN GENERATED:SERIES-TABLE -->
| Palette index | Token | Source | Light | Dark |
|---|---|---|---|---|
| 0 | `--series-1` | `--primary` | `#18298d` | `#7aa2ff` |
| 1 | `--series-2` | `--secondary` | `#85253a` | `#ae6770` |
| 2 | `--series-3` | fixed | `#4f8751` | `#4a8c6f` |
| 3 | `--series-4` | fixed | `#bb4c49` | `#bb4c49` |
| 4 | `--series-5` | fixed | `#7c5295` | `#7e5497` |
| 5 | `--series-6` | fixed | `#ae8050` | `#d4a574` |
| 6 | `--series-7` | fixed | `#2c5f7c` | `#386b88` |
| 7 | `--series-8` | fixed | `#876c45` | `#876c45` |
| 8 | `--series-9` | fixed | `#a53c75` | `#da7baa` |
| 9 | `--series-10` | fixed | `#824620` | `#cc8963` |
| 10 | `--series-11` | fixed | `#5682bb` | `#4a8aab` |
| 11 | `--series-12` | fixed | `#6d5737` | `#a68e6d` |
| 12 | `--series-13` | fixed | `#a46e3e` | `#d49b6a` |
| 13 | `--series-14` | fixed | `#246648` | `#86b37d` |
| 14 | `--series-15` | fixed | `#9e7bb8` | `#9e7bb8` |
| 15 | `--series-16` | fixed | `#8a583c` | `#e0a88a` |
| 16 | `--series-17` | fixed | `#8e7cb8` | `#8e7cb8` |
| 17 | `--series-18` | fixed | `#c76f6b` | `#d87e7a` |
| 18 | `--series-19` | fixed | `#6b5b95` | `#6c5c96` |
| 19 | `--series-20` | fixed | `#7d7728` | `#afa851` |
<!-- END GENERATED:SERIES-TABLE -->

### Font tokens

| Token | Stack | Role |
|-------|-------|------|
| `--font-headings` | `"Besley", "Source Serif 4", Georgia, "Times New Roman", serif` | Masthead, headlines, section heads, display numerals (KPI figures) |
| `--font-serif-text` | `"Source Serif 4", "Source Serif Pro", Georgia, "Times New Roman", serif` | Long-form reading: article full text, ledes, blockquotes |
| `--font-body` | `"Public Sans", system-ui, …` | UI text, form controls, long labels |
| `--font-condensed` | `"Fira Sans Condensed", "Public Sans", system-ui, …` | Tracked uppercase: nav strip and drawer, datelines, eyebrows; chart axes, legends and tooltips in IwacVisualizations. Loads 500/600 only |

Module fallbacks for `--font-headings` must name **Besley** (not the removed
"Noto Serif").

> **The quotes are load-bearing.** These properties are emitted through
> `meta.inspect()` in `_typography.scss`, not bare `#{$var}` interpolation,
> because interpolation strips the quotation off every family name. Unquoted,
> `Source Serif 4` is not a valid `<family-name>` — an identifier cannot begin
> with a digit — so `font-family: var(--font-headings, …)` becomes invalid at
> computed-value time and silently falls back to the *inherited* font. The
> theme's own rules use the Sass variables directly and never saw this; it
> broke only the downstream consumers these properties exist for (fixed in
> 2.9.2, after ~30 IwacVisualizations declarations had been rendering in
> Public Sans instead of Besley). Note that `var(--token, fallback)` does not
> rescue it: the token *is* defined, just to an invalid value — so verify by
> reading the **computed** `font-family` in a browser, not by eye.

> The light cool-neutral set above is mirrored verbatim in
> `IwacVisualizations/asset/js/iwac-theme.js` (`FALLBACK_LIGHT` / `FALLBACK_DARK`),
> which is the runtime fallback object the charts use when the theme is absent.
> Treat that object and this table as the same contract.

### Removed tokens — do NOT reference them as fallbacks

These were consumed by the modules historically and have been repointed:

| Old reference | Use instead |
|---------------|-------------|
| `var(--primary-contrast, …)` | `var(--ink-on-primary, #ffffff)` |
| `var(--on-primary, …)` | `var(--ink-on-primary, #ffffff)` |
| `var(--accent, …)` | `var(--primary, …)` |
| `var(--success-strong, …)` | `color-mix(in oklab, var(--success), black 18%)` |
| `#c66` (old rose brand) | `var(--primary, #18298d)` / `var(--error, #c9222b)` |
| `#e64a19` / `#ce4115` / `#ec653f` (burnt orange, until 2.32) | `var(--primary, #18298d)` |
| `#394f68` / `#708093` (slate `--secondary`, until 2.32) | `var(--secondary, #85253a)` |
| `var(--space-xs/sm/md/lg/xl/2xl/3xl, …)` | `--space-1/2/4/6/8/12/16` (deprecated aliases — §2) |
| `var(--focus-ring, …)` | `--focus-ring-color` (tint) — but you almost certainly want `--focus-outline` |
| `var(--radius-xl, …)` | `--radius-lg` (media) / `--radius-md` (chrome) |
| `var(--shadow-xl, …)` | `--shadow-lg` |
| `var(--iwac-vis-shadow-{subtle,soft,strong})` | `--shadow-color-subtle` / `--shadow-color` / `--shadow-color-strong` |
| `var(--iwac-vis-icon-btn{,-sm})` | `--size-control-sm` / `--size-control-xs` |
| `var(--iwac-vis-model-<release-id>)` | `--iwac-vis-model-1` … `-5` |

---

## 4. Sanctioned exceptions — the module-owned namespace

A module may define a custom property only when the theme **should not** carry
the value. That is two cases, and no others:

1. **Data-encoding colours.** Data encoding needs more distinct, controlled
   colours than a UI theme should carry. Note the limit of this: it licenses
   the module to *decide* a scale, never to leave one unpublished — the
   categorical series was owned here for exactly that reason and moved into
   the theme's published contract in 2.13.
2. **Module-local layout constants with no theme equivalent** — a thumbnail
   ramp, a toolbar reservation, a chart gutter. Values that describe *this
   module's* composition, not a shared design decision.

What the namespace is **not** is a legal home for a duplicate of a theme token.
It had become one: `--iwac-vis-icon-btn-sm: 28px` was `--size-control-xs` to
the pixel, and three shadow tints re-derived from `--ink` exactly what
`--shadow-color`, `--shadow-color-subtle` and `--shadow-color-strong` already
publish. Because the guard exempts the prefix, these were competing variables
that passed every check — so the namespace is the one place worth watching.
Both sets are gone as of module 1.48.

The prefix is **`--iwac-vis-`** (IwacVisualizations) / **`--iwac-`** for
IwacSearch's own scoped properties, and each module's guard exempts only its
own. The looser `--iwac-` form had already let `--iwac-compare-color-a/b` and
`--iwac-otd-axis-gap` drift out of the documented namespace.

Module-owned colours must **not** leak into UI chrome. The data colours below
are owned by **IwacVisualizations** — except the first, which is now the
theme's:

1. ~~**Categorical chart palette**~~ — **no longer an exception.** The
   ordered series moved into the theme in 2.13 and is published as
   `tokens.json` → `series` (see §3). `buildPalette()` still assembles the
   runtime array — the two lead slots must be read live so admin brand
   changes cascade — but it no longer *owns* any of the values, and **a new
   series colour is a theme token edit, not a module edit.**

   It was the last data colour the contract could not see, and the reason is
   worth keeping: the exception was written for colours a UI theme *should
   not* carry, and a 20-step qualitative scale genuinely is that. But
   "the theme shouldn't own the decision" was silently doing duty for
   "the theme shouldn't publish the value", and the gap showed — slot 0 was a
   hand-maintained duplicate of `--secondary` (`#394f68` twice, sliced apart
   at runtime), the scale had no dark-mode story at all, and nothing could
   assert any of it. **Sanctioned module ownership is about who decides, and
   it is not a reason to leave a value unpublished.**
2. **Sentiment divergent scale** (`--iwac-vis-sent-*`, `iwac-core.css`):
   positive → neutral → negative, mapped to `--success` / `--muted` /
   `--warning` / `--error`; "strong positive" is a darkened `--success`.
3. **Sequential ramps** (`--iwac-vis-cent-*`, `--iwac-vis-subj-*`,
   `--iwac-vis-heatmap-*`): built from `--primary` faded toward `--surface`, so
   they track the brand seed automatically.
4. **AI-model accents** (`--iwac-vis-model-1` … `-5`): five distinct hues, one
   per model on the sentiment panels — the subjectivity trend draws all five
   at once, so the slots must stay apart there, including under colour-vision
   deficiency. Site-overridable. Named by **role
   slot, not by model**: the names used to be the pinned release ids
   (`--iwac-vis-model-gpt-5-6-luna`, …), built at runtime from the Hugging Face
   column prefix, so every model upgrade renamed a design token and orphaned
   any rule referencing it. A version identifier is not a design decision. The
   id → slot map lives in one place, `MODEL_SLOT` in
   `charts/sentiment-atlas.js`.
5. **Resource-type badge chrome** (`.iwac-vis-badge--*`): the dot / pill SHAPE
   is module-owned, but the category COLOUR now comes from the theme's
   single-source `--type-*` map (see §3) — the module no longer owns the
   type→colour mapping, so it can't drift from IwacSearch's result chips.

If you find yourself adding a hard-coded colour anywhere else, it belongs in
the theme as a token, or it is a bug.

---

## 5. Dark-mode contract

- The **theme** owns light/dark, three ways: `:root` (light default),
  `@media (prefers-color-scheme: dark)`, and `body[data-theme="dark"|"light"]`
  (manual toggle, persisted in `localStorage` key `iwac-theme-preference`).

### Substitution scope — the rule that decides where a composed token lives

**A custom property is substituted at computed-value time on the element that
DECLARES it.** So a token declared in the light scope whose value references a
token the dark block redeclares must **itself** be redeclared in the dark
block. Otherwise the dark page inherits the light composition — permanently,
and invisibly to every generator and every guard that resolves the dark block
in isolation.

It is not an edge case here. The manual toggle applies the dark blocks to
`<body>` while `:root` keeps the light ones, and `layout/layout.phtml`'s
pre-paint script writes `data-theme` on `<body>` for *system* dark too — so
this is every dark session with JS enabled. The `@media` path hides it, because
there the override lands on `:root` and the composition does flip.

It has now bitten this repo three times:

| Fixed in | Token(s) | What dark actually painted |
|---|---|---|
| 2.13 | the nine `--type-*` | light hues; the browse publication dot at **2.41:1** |
| 2.13 | `--focus-outline`, `--ring-focus`, `--ring-focus-sm` | every dark focus ring in the **light** primary |
| 2.14 | `--panel-shadow`, `--glow-xs/sm/md` | light panel shadow; button halos from the light primary |

Every time, `tokens.json` published the correct dark value and the browser
delivered the light one. Three occurrences with the same shape is a missing
check, so `npm run check:tokens` now asserts it statically across the five
variable files: for each light-scope declaration, if its value references a
token the dark block redeclares, the declaration must be redeclared there too.
The fix is always the same — move the pair into the light/dark mixin pair.

**Corollary for a token you are adding:** if its value contains a `var()`, ask
which side of the theme boundary the referent lives on. Theme-independent
compositions (`--panel-radius: var(--radius-md)`) stay in `:root`; everything
else belongs in both mixins.

**The same rule binds a module's own compositions**, and until the 2026-10 review
IwacVisualizations declared 21 ramps on `:root` alone
(`--iwac-vis-heatmap-0: color-mix(in oklab, var(--primary) 8%, var(--surface))`
and friends), so a light-OS reader who toggled dark got the light heatmap on
dark panels, its lowest bucket near-white (review V-01). A module cannot
redeclare in the dark block — it must not branch on the theme at all — so its
fix is to declare the composition where the theme's dark tokens land:
**`:root, body`**. `tokens.json` → `themed` lists every token the dark blocks
redeclare, and the module guard's `scope` rule (§8) fails a custom property
declared only on a root-only selector (`:root`, `html`, `:root:not(…)`) whose
value reaches one of them — directly, or through another module property that
does — unless the same property is also declared on a selector whose subject
is `body`. A composition scoped to a component class is fine: it is
substituted on that element, under `<body>`.

### `DESIGN.md` frontmatter is generated, and asserted

The root `DESIGN.md` (the Impeccable skill's machine-readable artifact) carries
a YAML frontmatter that restates the **light** palette plus the radius and
spacing scales. `tokens.json` is normative; the frontmatter is produced by
`/impeccable document` from the shipped tree — **never hand-edited**.

`npm run check:tokens` compares the three sections whose keys map 1:1 onto
token names — `colors:` → `light['--<key>']`, `rounded:` → `--radius-*`,
`spacing:` → `--space-*` — and fails on disagreement, naming the documenter as
the fix. The `typography:` and `components:` sections are editorial groupings
(a shortened font stack, a role name like "headline" chosen for the tooling)
with no token name to compare against, so they stay the documenter's to own;
nor is the reverse asserted — the frontmatter lists a curated subset and it is
not a bug for it to omit `--black` or the `--footer-*` family.

**Release order after a token change:** edit the variable files → `npm run
build` → `/impeccable document` → guard green. Between the second and third
step the guard is *expected* to fail; that is the artifact telling you it is
stale, which is the whole point of asserting it.

### A consumer's palette is published to it, not transcribed by it

The rule above is the theme's own. A **consumer** repo does the opposite: its
`DESIGN.md` deliberately records only the colours that repo genuinely owns
(IwacVisualizations lists its four AI-model data slots and nothing else),
because mirroring this palette by hand would stand up a second authority in a
repo whose whole contract is that it has none — and it would go stale exactly
the way every hand-kept copy in this project has.

That left the Impeccable design detector with almost no palette to check
against downstream, so every correct `var(--ink-light, #3f4349)` fallback read
as an unknown colour: **152 findings in `iwac-core.css` alone, none of them
real.** That volume is worse than no check, because it trains a reader to
dismiss the rule — and the one finding that eventually matters goes with it.

So `npm run sync:tokens` now publishes the resolved palette into each
sibling's `.impeccable/design.json` under `extensions.colorMeta`, keyed
`theme/<token>` with the light value as `canonical` and the dark value as its
`tonalRamp`. Properties of the arrangement:

- **Generated, not transcribed.** Written by `build-tokens.js` in the same run,
  from the same SCSS, as `tokens.json`. It cannot drift from the theme.
- **Non-destructive.** Only `theme/`-prefixed keys are rewritten; a module's
  own entries are untouched. The prefix is deleted before rewriting, so an
  upstream token *removal* propagates instead of leaving a retired colour
  whitelisted downstream forever.
- **Still a real check.** Verified by injecting a non-theme hex into a block
  stylesheet: it is still flagged. Consumer CSS went 152 findings → 0 without
  losing the ability to catch a genuinely drifted value.
- **Idempotent**, so it is safe in any build order and produces no diff churn.

A consumer with no `.impeccable/` directory (IwacSearch today) is skipped with
a line, not an error.

This does **not** replace each module's own `check-theme-tokens.js`, which is
strictly stronger: it asserts that every hex sits in a fallback slot, that the
fallback equals the canonical light value, and that the token name is one this
theme actually publishes. The sidecar sync makes the *design* detector agree
with that guard rather than duplicating it badly.
- Tokens flip values across these blocks; **modules must not branch on the
  theme** in their own CSS. Consume the token and dark mode follows for free.
  (The Compare-Newspapers corpus colours, for example, dropped their manual
  `body[data-theme="dark"]` override once they consumed `--primary` /
  `--secondary`, which also fixed system-dark coverage.)
- **IwacVisualizations** charts can't inherit CSS cascade into a `<canvas>`, so
  `iwac-theme.js` reads tokens at runtime via `getComputedStyle`, converts
  `oklch()`/`oklab()`/`color(srgb …)` to legacy `rgb()` for ECharts' zrender
  parser, and re-applies via `chart.setTheme()` on theme switch. Add new
  token-driven chart colours by reading them in `readTokens()`, never by
  hard-coding.

---

## 6. Per-module integration

### IwacSearch (Svelte 5)

- **Mounts** into module-rendered hooks — `[data-iwac-search-root]` (standalone
  search, browse pages and page blocks) and `[data-iwac-federated-root]` (the
  "search everything" landing page) — and enhances the theme's header search
  box (`view/common/search-form.phtml` → `data-iwac-header-search`).
- **Styling:** scoped component `<style>` blocks; consumes theme tokens via
  `var(--token, <canonical fallback>)`. No own theme system, no Sass.
- **Build:** `npm run build` → `asset/dist/iwac-search.{js,css}` (the search
  app, loaded on the search surfaces) and `asset/dist/iwac-search-header.{js,css}`
  (the framework-free typeahead, loaded on every site page — keep it small).
  Run `npm run lint && npm run check` first. Edit `src/`, never `asset/dist/`.
- The hand-written `asset/css/iwac-search.css` (layout container styles) is
  *not* produced by Vite and is edited directly. It is **inside** the guard's
  walk as of 2026-08 — it was outside it before, and every colour fallback in
  it had stayed on the pre-v2.6 blue-grey palette while `src/` was spotless.
  A guard that skips a file is not a guard; it is a comment about the files it
  does read.

### IwacVisualizations (vanilla JS + ECharts/MapLibre)

- **Mounts** as Omeka `BlockLayout` / `ResourcePageBlockLayout` types, rendered
  inline — inherits theme tokens through the normal cascade.
- **Styling:** plain CSS with tokens (`asset/css/iwac-core.css`, `blocks/*.css`,
  `iwac-maplibre.css`); chart colours resolved in JS via `iwac-theme.js`.
- **Embed routes** render without the theme's CSS, so they load
  `asset/css/iwac-embed-tokens.css` — generated from `tokens.json` by
  `npm run build:embed-tokens` (light on `:root`, dark on `[data-theme="dark"]`)
  and asserted by `npm run lint:embed-tokens`. Without it `?theme=dark` painted
  light fallbacks around charts drawn with the dark palette. They carry no
  theme layout either, so no webfont `<link>`: link the theme's own
  `tokens.json` → `fontsCss` (`asset/css/fonts.css`, served from the theme
  directory — no third-party origin) rather than a copied URL, and the embed
  renders in the faces `fonts` says are loaded.
  The brand accent follows the same logic: the published `--primary` is the
  seed **derived** (`seeds['--primary-base']` + 8% black in light; in dark,
  the seed re-lit to ~78% lightness with its own hue and chroma — §1), so an
  embed that repaints from the raw `primary_color` setting must apply that
  derivation, not use the seed as `--primary` — and must read the pre-2.33
  defaults (`#e64a19`, `#394f68`) as unset, as `helper/BrandSeeds.php` does.
- **Build:** `npm run build:js` (esbuild) bundles `asset/js/**` into
  `asset/js/dist/` per `asset/js/bundles.json`; `npm run build:css` (csso)
  writes the `*.min.css` the templates load. CSS sources are hand-edited; never
  hand-edit `dist/` or a `.min.*` file.

---

## 7. Changing or adding a token

1. Edit the theme's variable files in `asset/sass/abstracts/variables/`.
2. Rebuild the theme: `npm run build` (it regenerates `tokens.json` and the
   tables in this file). If the change touches a colour, radius or spacing
   value, refresh the root `DESIGN.md` with `/impeccable document` —
   `check:tokens` fails until you do (§5).
3. Publish it: `npm run sync:tokens` copies `tokens.json` **and** the guard
   engine into both modules. Then, in each module, update any **fallback** for
   that token to the new canonical value (§3), rebuild, and run its guard
   (`npm run lint:theme`) — a module that is not re-synced checks itself
   against the old contract and stays green, which its weekly
   `theme-contract` job exists to catch (§8).
4. Never duplicate framework/UI tokens in a module; never invent names that
   aren't in the theme.

When in doubt, the rule is: **one design decision → one token in the theme →
consumed (not redefined) everywhere else.**

---

## 8. One guard, published with the contract

The rules above are enforced downstream by **one engine**,
`scripts/lib/theme-token-guard.cjs`, which `npm run sync:tokens` copies into
each module as `scripts/theme-token-guard.cjs` in the same run that writes its
`tokens.json`. A module's `check-theme-tokens.js` only declares what is its
own: where its sources live, which generated files to skip, and its namespace.

It exists because the guards were the last hand-kept copy. Each module carried
a 600–700-line fork, and the forks had drifted: one could not see a media query
written in rem, the other a declaration wrapped over several lines or an
`oklch()` literal; both still accepted the `− 0.02px` breakpoint spelling this
theme retired in 2.14; and one exempted from the raw-colour rule any line
mentioning a namespace that module does not use. The contract was generated
and single-sourced; the thing enforcing it was not.

The engine's rules, each with a must-fire and a must-pass case in
`test/token-guard.test.js`:

| Rule | Checks |
|---|---|
| `names` | every `var()` is public, module-owned or in the module's namespace; internal and deprecated names fail with the fix named |
| `override` | a module never re-declares a theme token (`/* allow-override */` for a deliberate, scoped one — the embed's brand accent) |
| `fallback` | hex, non-colour and chained fallbacks equal the canonical light value |
| `raw-colour` | no colour literal outside a fallback, in any notation (CSS only) |
| `srgb-mix` / `absolute-mix` | mix in oklab, never toward black/white |
| `media` / `media-string` | px `min-width` / `max-width` on the breakpoint contract — in `@media`, and in scripts (`matchMedia` strings); range syntax (`width >= 700px`) is refused |
| `font-size` | no absolute length, including inside `clamp()` / `calc()` |
| `font-weight` | a weight (and italic) the theme loads |
| `script-fallback` / `fallback-object` | runtime colour fallbacks, `FALLBACK_*` tables and the series palette equal `tokens.json` |
| `scope` | a custom property declared only on `:root` / `html` whose value reaches a `themed` token is also declared on `body` (§5, substitution scope) |
| `focus-outline` | no `outline: none \| 0` (or `outline-style: none` / `outline-width: 0`) outside `:focus:not(:focus-visible)` — on a focus selector or a base rule alike (see Focus, §2) |

**Change a rule here, never in a module's copy.** Both modules ignore their copy
in their own ESLint (it is linted here), and each runs a weekly job that
compares its `tokens.json` and engine copy against this repository's `master` —
so a contract change that was never synced shows up as a failing check in the
module rather than as a silent disagreement. A theme release that changed no
token leaves the copies current: the release number itself is not compared.
