# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Historians, political scientists, and Islamic-studies scholars doing comparative research
across francophone West African press archives. They arrive with specific questions
(a person, a newspaper, a period, a theme) and value **precision and density** — more
items per screen, exact metadata, fast filtering — over browsing comfort. Secondary
audiences: students, journalists, and the interested public in West Africa and Europe.
The audience is bilingual (French-first sources, English and French site interfaces);
scholarly users routinely read Arabic-transliteration diacritics (`ḥ ṣ ḍ ṭ ẓ ʿ ā ī ū`).

## Product Purpose

IWAC-theme is the public face of the **Islam West Africa Collection** (ZMO Berlin), an
open-access digital collection of newspaper articles, Islamic publications, archival
documents, audiovisual records, photographs, and academic references on Islam and Muslim
societies in Benin, Burkina Faso, Côte d'Ivoire, Niger, Nigeria, and Togo. The theme is
an Omeka S 4.2.1+ theme (a substantially diverged fork of Freedom) serving two live sites:
[EN](https://islam.zmo.de/s/westafrica/) and [FR](https://islam.zmo.de/s/afrique_ouest/).
Success means researchers can locate, read, cite, and contextualize sources quickly, and
trust what they see — including knowing which metadata is AI-generated.

## Positioning

A **research instrument with a press-archive face**: the computational pipeline of a
modern corpus platform (LLM sentiment annotation, LDA topics, embeddings, IIIF,
geocoding) wearing the visual language of the 20th-century newspaper it preserves.
Neither a museum website, nor a warm editorial magazine, nor a generic dashboard — a
neighboring Omeka site could not truthfully copy the pairing of scholarly density with
the press register grounded in the collection's own material.

## Operating Context

- **Runtime:** Omeka S 4.2.1+, PHP templates (`view/`), Sass on the modern module system
  (`asset/sass/`), a plain Node build (`scripts/build-css.js`), vanilla JS. `asset/css/` is generated.
- **Deployment:** theme changes reach the live server **only via a GitHub release** —
  the live Omeka installs the release ZIP. Pushing to `master` deploys nothing.
- **No local Omeka instance.** Visual verification runs through the machine-local
  live-preview rig in `.claude/` (gitignored): a reverse proxy of `islam.zmo.de` that
  swaps the deployed theme CSS and both modules' built assets for local builds, plus a
  headless-Chrome screenshot script (light/dark, scroll, focus states).
- **Cross-repo contract:** the theme is the single source of truth for design tokens.
  `scripts/build-tokens.js` generates `tokens.json` and syncs it into
  [IwacSearch](https://github.com/fmadore/IwacSearch) (Svelte 5 search client) and
  [IwacVisualizations](https://github.com/fmadore/IwacVisualizations) (ECharts/MapLibre
  dashboards), whose `check-theme-tokens` guards fail their builds on drift.
- **Mirador exception:** the IIIF viewer is React/MUI and cannot read CSS custom
  properties; its palette is concrete hex in module config (`docs/MIRADOR.md`).
- **Admin-configured surfaces:** resource-page block stacks, navigation, and page
  content are configured in the Omeka admin, not in code; a customised site does not
  pick up new theme defaults automatically.

## Capabilities and Constraints

- Light/dark theming (user toggle + system preference), language switcher (EN/FR),
  installable PWA, IIIF viewing (Mirador), video embeds for fileless media, web-archive
  replay, AI-provenance labelling, structured AI table-of-contents, citation panel
  (UI here, formatters in the IWAC-SEO module).
- Design decisions are **machine-checked, never hand-maintained**: `npm run
  check:tokens` fails on unresolvable `var(--…)`, absolute `font-size` literals
  (`--text-2xs` = 11px is the floor; deliberately no 14px step), and both modules
  assert fallback values and the breakpoint contract (`min-width` on a published
  breakpoint, `max-width` at breakpoint − 1).
- A bare `<button>` is quiet (outlined, flat); the filled-primary treatment opts in via
  `.btn--primary` or a submit control.
- Theme view-helper names are case-sensitive in `theme.ini`, filename, and call sites.
- AI-sentiment properties are hidden by IwacVisualizations, not the theme.
- `color-mix` is always `in oklab`; the palette is OKLCH throughout.

## Brand Commitments

- **Seed colors (admin-overridable):** primary `#1C2F9E` press blue — the spot
  colour; ink is the brand (resolved light `--primary` = `#18298d`, dark `#7aa2ff`);
  secondary `#85253a` claret — **data-only**, never UI chrome. (Burnt orange and
  slate until 2.33; the old defaults are read as unset.)
- **Four-font system:** Besley (Clarendon display), Source Serif 4 (long-form text),
  Public Sans (UI), Fira Sans Condensed (tracked uppercase labels, datelines, chart text) — all verified for Arabic-transliteration diacritics.
- **Icons:** **Lucide** — 24×24, `stroke-width: 2`, round caps — as SVG masks in
  `asset/img/` via the `icon-mask()` mixin. The switch was deliberate (commit `8d1bd28`,
  "Change to Lucide Icons", Jan 2026): it converted the set **in place and kept the old
  Bootstrap-Icon filenames**, so `list-ul.svg` holds Lucide's *list* and `grid-fill.svg`
  its *layout-grid*. A filename here is not evidence of provenance — open the file and
  read the `class="lucide …"` attribute. The last eleven Bootstrap-drawn masks (quote,
  clipboard, check2, book, bookmark, camera, newspaper, file-earmark-text,
  box-arrow-up-right, arrow-up, arrow-down) were converted the same way in 2.27, so
  every UI mask is Lucide; IwacVisualizations and IwacSearch draw the same set inline.
  The theme toggle, language switcher, PWA install control and generic error page
  were inline Bootstrap SVGs until 2.24 and are masks now (`contrast`, `sun`, `moon`,
  `translate`, `download`, `triangle-alert`). The one deliberate exception is the
  footer's seven brand marks (`footer.phtml`), still inlined: brand marks stay each
  platform's own official logo, not a system glyph. The same rule covers the
  identifier marks, `doi.svg`, `wikidata.svg` and `orcid.svg`: each organisation's own full-colour logo
  (Wikimedia Commons, orcid.org), drawn as a background image before a DOI, Wikidata or ORCID value on the item page
  (`components/external-id`) and on IwacSearch's result cards, which carry a copy. `openalex.svg` is the one
  identifier mark drawn as a mask: OpenAlex's own logo is a black silhouette, so it is inked with the link colour. FontAwesome and flag-icon are
  absent — since 2.24 the layout no longer loads Omeka's `iconfonts.css` at all, and
  the `o-icon-*` classes core emits on public pages are re-drawn as masks in
  `base/elements/_icons.scss`.
- **AI provenance:** AI-generated fields carry the official EU "AI GENERATED" mark.
- **Register:** the press-archive stance in `docs/DESIGN-PHILOSOPHY.md` is binding,
  including its anti-cliché guardrail (no warm pastiche, no cream/parchment).

## Evidence on Hand

- Two live sites (EN/FR) with the full production corpus.
- `tokens.json` (generated), `docs/DESIGN-SYSTEM.md` (token contract, generated
  tables), `docs/DESIGN-PHILOSOPHY.md` (register), `docs/MIRADOR.md`, `docs/PWA.md`.
- `.claude/` preview rig with an archive of ~200 reference screenshots.
- Playwright browser suite (`npm run test:browser`) locating elements by accessible name.
- No testimonials, benchmarks, or usage statistics on hand — do not fabricate any.

## Product Principles

1. **Density over comfort.** Researchers want more items per screen, not fewer.
2. **Computational honesty.** AI-generated metadata is visibly marked as such, never
   cosmetically blended into human-authored fields.
3. **Multilingual rigor.** FR / EN / Arabic transliteration get equivalent typographic
   treatment; test the diacritics string before adopting any font.
4. **Publish and assert.** Every design decision lives in a generated, guard-checked
   artifact; drift is a coverage problem, not a discipline problem.
5. **Restraint is the default.** The quiet treatment is normal; loudness opts in.

## Accessibility & Inclusion

Target: **WCAG 2.2 AA** (confirmed 2026-08-18; supersedes the README's 2.1 AA claim and
covers the German public-sector floor BITV 2.0 / EN 301 549). Standing practices:
visible focus states on every interactive element, `prefers-reduced-motion` respected
everywhere, logical properties for RTL readiness, 44px minimum hit targets on icon
controls, accessible names preserved when visual labels abbreviate (e.g. the masthead
acronym swap).
