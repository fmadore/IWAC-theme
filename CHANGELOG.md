# Changelog

All notable changes to the IWAC theme are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the theme uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Release workflow: add entries under **[Unreleased]** as you work. `npm run bump --
<major|minor|patch>` moves them into a dated section for the new version, and the
release workflow uses that section as the notes of any GitHub release it has to
create.

## [Unreleased]

## [2.50.0] - 2026-12-30

### Changed

- Long reads keep “On this page” and the current section within reach in the sticky header. On mobile, the return button shares that row or the section tabs so it no longer covers the last words of a line.
- A place with one illustration now opens with a small uncropped image, its attribution and a link to the full viewer. Scanned documents and groups of images keep their original viewer.

### Fixed

- Direct links to essay sections stay aligned as newspaper thumbnails load. Two- and three-document rows also work with the standard Omeka media block.
- Following a section link with the keyboard keeps the heading visible below the sticky header in Firefox and Safari.
- Mobile navigation no longer shows fragments of neighbouring labels or carousel captions. Single-document captions are centred with the image.

## [2.49.0] - 2026-12-30

### Added

- The five exhibitions, About and Why newspapers share a reading layout in English and French. The text keeps its place across Omeka blocks. Interactive exhibits retain their event and chapter navigation.
- Long essays have a numbered section guide with a current-section indicator and a collapsible contents list on phones.

### Fixed

- Exhibition carousels adapt to the number of available documents. Empty blocks leave no gap, and small newspaper galleries use the whole row.
- Desktop menu arrows keep a clear background on hover and retain their keyboard focus indicator.

## [2.48.1] - 2026-12-29

### Fixed

- Clicking the homepage search loupe on 320px screens no longer collapses the masthead tools row on focus before the click lands on `#fulltext-search-hero`.
- Removed a redundant `$depth > 0` guard in `MediaKind::findDivClose()` flagged by PHPStan and normalized `asset/js/navigation.js` line endings for deterministic source maps.

## [2.48.0] - 2026-12-29

### Changed

- The home page opens with a shorter masthead and a single row of figures. Search, navigation and reading guides take less space on narrow screens. The new bilingual home, Explore and Exhibitions pages use editorial lists with contextual links.
- A standalone `ul.exhibit-contents` in an HTML block uses the illustrated Exhibitions index when IwacVisualizations provides it. Replace the list block with the native Exhibitions block to choose a different lead.
- Person records open with a biography and a link to related records. The full image viewer remains available. Breadcrumbs reflect the record type and long reference titles fit phone screens.
- Cited works (`bibo:cites`) fold into a closed disclosure by default with a count toggle, preserve human-readable labels beside Wikidata/OpenAlex/DOI badges instead of collapsing them to bare identifiers, and carry the EU AI-generated mark when annotated with `iwac:citationModel`.

## [2.47.2] - 2026-12-29

### Fixed

- Italic text inside a link in a page's HTML block now changes colour with the
  rest of the link when hovered or visited, instead of staying in the body text
  colour.

## [2.47.1] - 2026-12-28

### Fixed

- **Records that thousands of others link to open in about 2 seconds or less**, instead
  of up to 10: the centrality and sentiment ratings, the languages, the largest subjects
  and countries. To list the newest linked records first, Omeka looked up each one's date
  again for every link. The theme now asks the database for the order in one query. The
  records, their order, the totals and the filters are the same, and private records are
  still shown only to those who may see them.

## [2.47.0] - 2026-12-28

### Added

- **Tested on Omeka S 4.3.0** as well as 4.2.1. Omeka S 4.2.1 remains the
  minimum. Every change is now also checked on a freshly installed site of each
  version, which the theme's own test data could not replace: it found the 404
  and "Internal Server Error" problems listed below.
- The 404 page offers a search, and the pager has links to the first and last
  pages (from 600px up; on a phone, type the page number).
- A clear button in the Linked resources search.
- The language switcher stays when a site page does not exist, and opens the
  other language's homepage. It used to disappear.
- Zoomed in the image viewer, the arrow, Page Up/Down, Home and End keys move
  around the image.

### Changed

- **Records are named by type in plain words, the same everywhere**: "News
  article", "Islamic publication", "Conference paper" (in French "Article de
  presse", "Publication islamique", "Communication") instead of the
  vocabulary's "Article", "Issue" and "Personal Communication". The names are in
  `config/type-names.json`, and the search and visualisation modules are checked
  against them.
- YouTube videos on a media page and in the Media embed block play in the same
  responsive, cookie-less frame as on item pages. They used to contact
  youtube.com as soon as the page loaded.
- Browse cards show the description in the page's language when the record has
  one, and mark one in another language for screen readers.
- The 404 and error pages are set flush left like the rest of the site, and the
  browse page's sort controls share one height and fit a phone.
- The search and page-number buttons are named for what they do, notably in
  French: "Rechercher" and "Aller à la page" instead of "Soumettre" and
  "Traiter".
- Browse cards leave space between the type label, the title and the text.
- The pager's "Go" button shows a return arrow instead of a second "next" mark.
- A record page no longer fetches its next page of Linked resources on every
  visit, only when the reader points at or tabs to the link. This spares the
  server one page render per visit.
- Text in another language is now marked as such in carousels, file blocks, item
  blocks and the publisher line, so screen readers pronounce it correctly.
- The script `script.js` is now three (`header.js`, `back-to-top.js`,
  `annotations.js`), and a page loads only those it uses.
- Finished roadmaps moved to `docs/archive/`.
- Development tooling updated: Playwright 1.66, cssnano 10.1, ESLint 10.17,
  jsdom 31.3, Lighthouse 13.8 and PostCSS 8.5.35. cssnano 10.1 merges
  duplicate media-query blocks, so `style.css` is about 210 bytes smaller.
  The moved rules were checked against the cascade, and rendering is
  unchanged.
- The stylesheet is now compiled by Sass 2 (from 1.109), with identical output,
  and minified by cssnano 10.2, which drops one redundant pair of parentheses
  from the header's `@supports` rule. No page renders differently. Playwright
  1.66.1 and Lighthouse 13.9 come with it.
- Contributor notes moved from `CLAUDE.md` to the cross-tool `AGENTS.md`, which
  now leads with commands, a "which check fits the change" table and explicit
  boundaries. `CLAUDE.md` imports it, and neither file ships in the release ZIP.

### Fixed

- The 404 page's links left the reader's site for the server's default one, and
  its link to the browse page was missing. On the English site, "Go to homepage"
  opened the French site.
- An item, media or item-set page failed with an "Internal Server Error" when one
  of Omeka's own page blocks that need the site was placed on it.
- On a touch screen wide enough for the full menu, tapping a submenu arrow opened
  the submenu and closed it at once.
- Back or Forward in Linked resources left the wrong rows on screen when the
  server could not be reached. The page now reloads.
- Copy buttons gave up when the browser refused clipboard access. They now try
  the older copy command first.
- The phone browser's own bar keeps the theme chosen with the toggle, and a
  theme chosen in one tab reaches the others.
- Escape hides a value annotation shown by the pointer, a second tap closes one,
  and screen readers are told which one is showing.
- With several Mirador viewers on a page, those that started late missed the dark
  theme and the full-page view.
- The open menu on a phone reaches the bottom of the screen when the address bar
  slides away.
- Closing the image viewer no longer scrolls the page unless another image was
  chosen.
- The item browse heading no longer touches the breadcrumb or menu above it.
- A value whose annotation is empty no longer shows an annotation mark (as in
  Omeka S 4.3).
- Typing a page number in search results ranked by relevance re-sorted them by
  the site's default order. The same happened when searching inside an item set.
- After following a link from the phone menu, Back showed the page with the menu
  still open over it.
- In the image viewer and the carousel, reaching the last image with the keyboard
  lost the keyboard's place, and in the viewer the arrow keys stopped working.
- Back to a page reached through a same-page link (such as "Skip to main
  content") changed the address and left the wrong rows in Linked resources.
- In Firefox, buttons had a thin dotted focus ring instead of the theme's.
- In Windows contrast themes, the current section tab, relation filter, layout
  button and citation style looked like the others.
- The item sets page said "1–25 of 134" under all 134 sets.
- An absurdly large page number in the address failed the page.
- A record with only a title no longer prints an empty value list.
- The weekly check in the two modules no longer fails after a theme release that
  changed no design token. The token guard also compares colours that alias
  another (`--panel-bg`) and refuses range-syntax media queries.
- A release now fails if the ZIP lacks a stylesheet, script or image that the
  templates link.

## [2.46.0] - 2026-12-18

### Added

- Guides with several consecutive H2 sections in one HTML block now get a
  heading rail for each section on wide screens. The theme also recognises
  the empty paragraph that can precede a heading in Obsidian exports.

### Fixed

- In illustrated 3 + 9 groups, a following full-width paragraph block keeps
  the same reading alignment as the text beside the images.
- Portrait groups place their introduction above the biographies and show
  one named profile per row. Groups narrower than the
  page keep headings above their text.

## [2.45.1] - 2026-12-16

### Fixed

- **Pages no longer fail on IWAC SEO 1.9.0's clean URLs.** The site link in the header, footer, breadcrumbs, search form, error pages and the web-app manifest is now built with `$site->siteUrl()` instead of the inherited `$site->url()`. Core answers `url()` only when `Omeka\Status` takes the request for a site request, and memoizes that answer; on `/<slug>/…` it came back `null` for the whole page, so `helper/PwaManifest.php` threw a `TypeError` (`rtrim()` on `null`) and every public page answered 500. The test fake's `Site::url()` now returns `null`, so a template that relies on it fails the suite.

## [2.45.0] - 2026-12-15

### Changed

- **Prose blocks, AI summaries and footer legal notices no longer split into two CSS columns.** Full-width HTML blocks that open on a single `<h2>` (such as *About the collection* on the homepage and the text sections of *About*) now use an asymmetric editorial layout from 1024 px (`helper/ProseSplit.php` + `components/blocks/prose-split/`): the heading sits in a ~24% left rail aligned with neighbouring `3/12` asset columns, while the body reads in one unbroken column capped at `--measure-base` (`52.5rem`). Unheaded HTML blocks, item AI summaries (`bibo:shortDescription`) and the footer rights notice also stay in one calibrated `--measure-base` column instead of breaking sentences across columns.
- The live Lighthouse baseline is re-measured for the search pages, the home
  page and the article page. Since 11 December the default search results open
  with references whose titles carry transliterated Arabic (ā, ḥ, ʿ), which
  correctly load the latin-ext font subsets. `--baseline-from` now honours
  `--only`, so collection-overview keeps its 1.00 accessibility floor while its
  touch-target failure is fixed in IwacVisualizations.

## [2.44.0] - 2026-12-10

### Changed

- **Rights statements are drawn by the theme, translated, and no longer need the RightsStatements module** (#13). A record's rights statement (`dcterms:rights`) or licence (`dcterms:license`) now shows its official icon and its name as text, in the page's language — "Protégé par le droit d’auteur – Utilisation à des fins pédagogiques autorisée" on the French site — linked to the statement's `https://rightsstatements.org/…` page. The module's badge was an image with the English name lettered into it, on both sites. The theme reads the twelve RightsStatements.org statements, the Creative Commons licences, CC0 and the Public Domain Mark by their address, whether a value is still stored by the module or as an ordinary URI, so nothing changes in the data for this release. A value it does not recognise, such as "All rights reserved", is shown as plain text, without a badge. The module can be uninstalled once the values have been converted to ordinary URIs; until then it is still needed to edit them.
- Documentation: `DESIGN.md` and its `.impeccable/design.json` sidecar describe the AI lede as a ledger row set apart by its type (its ink rule went in 2.38.1), the mobile drawer as full-width and shadowless, and the masthead icon controls as square (#47).

## [2.43.0] - 2026-12-08

### Added

- **The image viewer opens with a strip of thumbnails on a record with several images.** An eight-page newspaper issue shows its eight pages under the current one, and a click goes to any of them; the arrows were the only way through before. A record with a single image gets no strip, and neither does a phone (below 768px), where the strip would take a fifth of the viewer; the viewer's own menu still offers it there. Nothing to configure, and a thumbnail position already set in the Mirador module's configuration is left as it is.
- **The IIIF manifest and the PDF are one click away, under the viewer.** Three controls follow the Mirador block: "IIIF manifest" (the link carries the IIIF logo and can be dragged into another IIIF viewer), "Copy manifest link", and "Download PDF" when the record has exactly one PDF. They were three and two clicks deep in the viewer's own menu, which keeps them too. The theme reads all of it from the viewer the Mirador module (3.4.18) starts, so no module file is overridden.

## [2.42.0] - 2026-12-07

### Changed

- **Faster pages on mobile: Source Serif 4 now loads as static files.** The reading serif (the homepage's "About" text, full text, tables of contents, citations) came as variable font files of 122 KB (regular) and 130 KB (italic), fetched at top priority on any page that shows the serif. It now ships as static weights 400, 500 and 600 plus italic 400, about 20 KB each, so the homepage loads 60 KB of serif instead of 248 KB. In a Lighthouse mobile run of the homepage, the first paint came 1.1 s sooner and the banner 1.3 s sooner. The text looks the same: the serif is only set at reading sizes, where the optical-size axis the variable files carried made almost no difference. `tokens.json` now lists the serif's weights as 400, 500 and 600.

## [2.41.0] - 2026-12-06

### Added

- An item page links an OpenAlex identifier (a reference's work, a researcher's author profile) and a researcher's ORCID iD under each scheme's mark, as it already did for a DOI or a Wikidata entity. Nothing to configure: the values already on `dcterms:identifier` take the new form.

### Changed

- The stylesheet is now minified by cssnano 10 (from 9). Its output differs from the previous build in 34 places, none of which changes how a page renders: a few keywords are written as `initial` (`font-style`, `white-space`, `order`), a redundant `calc()` around `clamp()`/`min()` is dropped, and a handful of rules and media blocks stay where the source puts them instead of being merged into earlier ones. Development tooling also moves to `@axe-core/playwright` 4.14.1, autoprefixer 10.7.1, ESLint 10.16.0, PostCSS 8.5.34 and sharp 0.35.6.

## [2.40.2] - 2026-12-02

### Security

- Development tooling: `glob` (pulled in by Lighthouse through `@sentry/node`) moves to 14.0.7, clearing a moderate advisory about `ignore` patterns escaping the brace-expansion limit (GHSA-qxr8-q827-836c). Lighthouse 13.6.0 stays; only its Sentry dependency moves to 11.21.0, inside its own range. Nothing in the released theme used it.
- Development tooling: `minimatch` moves to 11.0.10 (the `overrides` floor rises with it), clearing a high advisory about quadratic compile time for long wildcard patterns (GHSA-cf2h-pxjq-68xw), and `ws` under Lighthouse's Puppeteer moves to 8.23.1, clearing a high advisory about memory exhaustion through automatic pong replies (GHSA-37g9-w4hg-h9qr). Both are development dependencies; the released theme ships neither.

## [2.40.1] - 2026-12-01

### Fixed

- A DOI or Wikidata identifier on a record page no longer wraps between its mark and the identifier on a narrow screen: the mark, the identifier and the outbound arrow now move to the next line together. Printed pages are unchanged.

## [2.40.0] - 2026-12-01

### Changed

- A Linked resources block that is filtered or searched now counts its "All" chip with a bare count query, without sorting or loading an item.
- Development tooling: `npm run build` now rebuilds `tokens.json` before checking it, so a token change is checked against the new file in the same build. The compiled-CSS check also reads the first rule inside an `@media` block, and the token export reads four- and eight-digit hex colours correctly. Locally, `check:generated` no longer lets a stale `fr.po` pass as a hand edit. CI's frontend job skips the fixture render its older PHP cannot run, and `test:minified` runs only the tests that load a theme script.
- The advanced item search page (shown only without IwacSearch) opens on a level-one heading, and a Browse preview block's heading is a level-two heading, as in core, so neither page skips a heading level.

### Removed

- The release ZIP no longer ships the Sass sources, the unminified theme scripts or the two image masters the build works from (75 fewer files on the server). Templates never loaded any of them. `citation.js` and the vendored MiniMasonry stay, and the release check now also requires the minified scripts and `tokens.json`.
- Styles and files nothing renders: the unused `.tooltip` styles and their icon, rules for a `#main-content` id and search-result rows the templates never print, six list-marker resets, and the media browse template (Omeka has no public media browse page). A negative banner height setting is now ignored, and the installed app's description no longer shows HTML entities such as `&amp;`.

### Fixed

- Submit buttons that a component restyles keep their own focus and hover colours. Focusing the item list's "Go" page button from the keyboard turned its arrow white on a white ground, and hovering it or the masthead search button painted a solid blue block. Module submit buttons (IwacSearch, IwacVisualizations) keep their own hover states for the same reason. The Reset button of the advanced search form now gets its outlined style.
- Annotation panels on an item page open above their button again once the page has scrolled. The masthead's height was measured from the top of the document rather than the screen, so after a short scroll every panel opened downward, and near the bottom of the screen it was cut off.
- With "Filter values based on site locale" on, a regional site locale such as `en-US` no longer prints "[Untitled]" for titles tagged `en`. Linked records in the metadata list, the cards of the collection hierarchy, the File and Item with metadata blocks, the Media list and the video captions now accept the full locale, its main language and untagged titles, as the browse pages already did since 2.38.
- On a site without the WebArchive module active, an item with a `.wacz` or `.warc` file shows that file through the regular media embed again. The Archived web page block had already hidden it from the media embed and then had no player to show it with, so the file appeared nowhere.
- In a Linked resources block, picking a relation chip or a page while a typed search was still pausing no longer brings back the old search and undoes your click. The block also no longer reloads the whole page after a swap when the focused control has an unusual id, and it opens a link to another site as a normal link.
- Changing the sort order of a browse page keeps the grid or list layout you chose, as paging already did.
- A carousel's Previous and Next arrows now turn off when a slide stops a fraction of a pixel short of either end.
- In the full-screen image viewer, stepping to an image whose thumbnail had not loaded yet no longer keeps the previous image's size, and the zoom button appears once the image has loaded. Arrow keys and step buttons do nothing while the viewer is closing.
- Printing a page while it is shown in dark mode now gives the light sheet everywhere, the page ground included. Before, the page's root stayed dark.
- A quotation of several paragraphs stacks them instead of placing them side by side. In print, the quote mark no longer sits on the first line, and an embedded frame no longer prints a stray "Embedded content:" line.
- In Windows high-contrast (forced colours) mode, horizontal rules, the active section marker in the main navigation, the carousel's progress line and the current breadcrumb's dot stay visible. A pressed link also no longer drops its focus outline, and the linter now refuses `outline: 0` as it refuses `outline: none`.
- The French catalogue (`language/fr.po`) now declares its plural rule (`Plural-Forms`) in its header, as the compiled `fr.mo` already did, so `msgfmt -c` and Poedit accept it.
- The generic error page's warning icon is drawn at its intended strength (it showed at 9% opacity). The back-to-top button, the app-install hint and a focused skip link get the theme's one remaining shadow again; they had been left on a shadow token that has drawn nothing since 2.33.

### Security

- Development tooling: `cross-spawn` (pulled in by ESLint) moves to 7.1.2, clearing a critical advisory about command injection when it runs Windows batch files (GHSA-ghv9-86vm-4v8m). Nothing in the released theme used it.
- The footer's social-network links print only `http://` and `https://` addresses. Any other value saved in those theme settings, such as a `javascript:` URL, is now ignored instead of becoming a link on every page.

## [2.39.1] - 2026-11-30

### Fixed

- Clicking an entry of a section-strip submenu (About, Browse, Exhibits) after scrolling down no longer brings the slid-away masthead back under the pointer. The mouse press focused the link, and the masthead treated that focus as keyboard navigation and slid in, moving the menu so the click often landed on the wrong entry or nothing. It now returns only for keyboard focus. Firefox also nudged the scroll by a fraction of a pixel on that press, which read as scrolling up: the masthead now changes direction only after the page has moved 8px the other way.
- Paging, sorting or searching a Linked resources block or an item-set ledger no longer leaves the list stuck as "busy" when the server stops answering. A warmed next page is dropped after 15 seconds and fetched again, and a request that still has no answer falls back to a normal page load.

## [2.39.0] - 2026-11-30

### Added

- A class modules can set on an element that draws its own 2px top rule: `block--self-ruled`. Inside a page section after the first, the theme keeps the section's rule and drops the element's, so the two no longer stack. IwacVisualizations sets it on its block titles, collection intro, pipeline explainer, timeline and On This Day (#55).

### Fixed

- Range sliders are no longer styled as text fields. They had the text field's box, padding and full width, which hid the filled track of IwacVisualizations' year sliders; they now keep the browser's own control, tinted with the primary colour (#55).
- Tables no longer clip their content (`overflow: hidden`, left from the rounded corners removed in 2.33). A sticky first column inside a horizontally scrolling table, such as the person dashboard's time matrix, now stays in place (#55).
- The homepage hero in Windows High Contrast (forced colours) drops its photograph, halftone screen and scrim, as the plate page head already did, and closes on a rule. The photograph used to stay under the system-coloured text, which then sat on a collage of newsprint (#33).
- The help-icon tooltip, the drawer's submenu chevron and the desktop submenu chevron change colour smoothly on hover again instead of snapping (#47).

### Removed

- Styles and a template nothing renders any more: the Item Showcase block (dropped by Omeka S 4.0), the old span-based annotation trigger, the linked-resources rows hidden by the client-side filter removed in 2.25, and several selectors left from the Freedom theme (`.menu-header`, `.permalink`, `.o-icon-chevron-down`, `button.link-style`, `button.icon-btn`, `.iiif-copy`) (#47).

### Changed

- Tooling: `check:generated` treats `language/fr.po` as both an input and a build output, and counts every directory the token vocabulary is read from as an input to `tokens.json`; `build-i18n` reads escaped backslashes correctly, sorts the `.mo` in byte order and ships a plural only when every form is translated; `npm run test:php` no longer leaves empty directories in the temp folder; the syntax check covers every config file; the live smoke workflow's checkout keeps no credentials (#46).
- Documentation: the condensed face (`--font-condensed`, Fira Sans Condensed) is listed with the other font tokens, and stale file references and comments are corrected (#47).

### Security

- Resolved the open CodeQL code-scanning alerts. The Quality workflow no longer takes a ref to check out: a manual release rebuild now runs on the tag itself (`gh workflow run release.yml --ref vX.Y.Z`; the `tag` input is gone, and a run started on a branch stops at once), so no job checks out a caller-chosen ref beside a shared npm or Playwright cache. The build and test scripts read files without a separate existence check, escape every regular-expression character they interpolate, and strip HTML comments from release notes without leaving a partial `<!--` behind.

## [2.38.3] - 2026-11-30

### Changed

- `npm run check:tokens` and the guard engine the modules share (`scripts/lib/theme-token-guard.cjs`) now check the condensed face, `normal`/`bold` weights, and a weight whose family comes from an enclosing rule (or, in the theme's Sass, from the BEM block or element it extends). The engine also reads an `@media` nested inside a selector for the focus-outline and scope rules, and no longer reads commented-out fallback tables. **Run `npm run sync:tokens` and rebuild IwacSearch and IwacVisualizations before releasing**: the stricter rules may fail their builds.

### Fixed

- Buttons inside IwacSearch and IwacVisualizations show their own hover again (blue text or the light blue wash) instead of all turning grey: the theme's default button hover no longer outweighs a module component's styles. The same applied to the theme's own controls, whose designed hovers now show too: the theme toggle and language switcher (blue wash), the citation copy button and back-to-top (blue outline and text), the citation style tabs, and images that open full screen (no grey fill behind the picture).
- Numbers in tables, and in module counts set to tabular figures, are no longer also asked for proportional old-style figures by the page's base style, so the figure style a component asks for is the one it gets. Running text keeps its old-style figures.
- A titled IwacSearch block further down a page opens on one rule instead of two.
- When the browser blocks site storage, the page still takes the visitor's light or dark system setting before it first appears, rather than only once the theme toggle script has loaded.
- In dark mode the drop-down arrow on every select box (sort menus, advanced search) is visible again; it was drawn in black on the dark page.
- The focus ring inside the full-screen image viewer is now a light blue that stands out against the black backdrop; it was a dark blue at under 3:1.
- In Windows high-contrast mode, the "Cite" link icon, the collection icons on hierarchy cards and the expand/collapse arrows take the link colour, like the links they belong to.
- Printing a section page while the site is in dark mode no longer puts the page title on a dark blue band.
- Printed pages spell out the address of Wikidata and DOI links and of an embed's "open" link; it was cut down to the size of the little arrow icon.
- Printed pages leave out the Linked resources filter chips, the "Cite" shortcut, the full-screen image hint and viewer, the previous/next page links and the web-archive player.
- The dots between dateline segments on a record page and the slash in a carousel's "3 / 12" counter use a weight the theme actually loads, instead of one the browser had to fake or swap.
- On a wide screen, moving keyboard focus into the masthead after it has slid away on scroll brings it back into view, and it stays in view while the search field has focus.
- A note opened on an AI-generated value now opens fully above its "i" button instead of partly covering it.
- Linked resources: choosing a relation filter or the next/previous page from the keyboard keeps focus on that control once the list updates, instead of dropping it to the top of the block. A search or page change that finishes after you have moved elsewhere on the page no longer pulls focus back.
- The "All" count on the Linked resources filter groups its thousands like every other count ("16 715", not "16715").
- The list of a section's sub-pages is announced to screen readers as "Pages in this section" (French: "Pages de cette section"); it was the only unnamed navigation region.
- A media page's title and its "Part of" link, and the titles in site search results, are marked with the record's language, so screen readers pronounce French titles as French on the English site. Card titles no longer repeat the page's own language.
- With "Filter values based on site locale" turned on, a title or browse heading tagged with the plain language (`en`, `fr`) is no longer dropped for "[Untitled]" on a site whose locale names a region (`en-US`). Browse pages, cards, the browse-preview and carousel blocks, site search, item and media pages and the Linked resources block now accept the site's locale, its language and untagged values.
- Using the pagers of the item-set ledger and the Linked resources block in quick succession no longer loses one of them from the address: reloading or bookmarking the page reopens both tables where they were.
- DOI links whose catalogue URL carries a query string or a fragment (`?utm_source=…`, `#…`) point at the DOI itself, rather than at an identifier with the query folded into it.
- A stale page number on a media or item-set relation in the Linked resources block shows the last page, as the pager says, instead of an empty table.
- `npm run check:tokens` and the published `tokens.json` read only the authored scripts in `asset/js/`, so a custom property removed from a script no longer stays listed because the committed minified copy still sets it.
- `npm run test:live:lighthouse` says how many pages it compared with a baseline, instead of reporting every measured page "within their baseline" when none was committed. The baseline is now committed in `e2e/lighthouse-baseline.json`.

## [2.38.2] - 2026-11-24

### Fixed

- Card titles on browse pages, in the browse-preview block and in site search results are the card's heading again: 16px, in the ink colour, clamped to three lines in the grid. Their styles targeted a wrapper the templates never print, so titles came out at 13px, the size of the description under them. In the grid the title also lines up with the tags above it instead of sitting 16px further in.
- Grid browse cards no longer pile up on top of each other when the masonry script is blocked or fails to load, or when the page is printed: without it the cards lay out as a plain grid.
- A carousel or "How to cite this page" block further down a page opens on one rule instead of two parallel rules 24px apart.
- An image block inside a block group no longer leaves 48px of empty space under the image.
- An automatic slideshow (the About page's carousel) no longer pulls the page back up to itself every few seconds once you have scrolled past it. Each step now moves the carousel's own strip and nothing else. Hiding and reshowing the browser tab also no longer risks leaving two timers advancing the slideshow.

## [2.38.1] - 2026-11-23

### Changed

- The AI-generated description on item pages no longer opens on a thick black rule. Under the previous row's hairline it read as a stray double line in the middle of every record; it is now an ordinary row. Its "Description" label also matches every other field (same colour and weight, in the label column beside the text instead of greyed out above it), with the "AI generated" mark beside it.
- Footer partner logos on a phone sit in a 2 × 2 grid of equal white plates instead of wrapping three and one.

## [2.38.0] - 2026-11-23

### Removed

- **Support for the Mapping module.** IwacVisualizations now draws the maps, including the one on each place record, and reads coordinates from `curation:coordinates`. The theme no longer ships the Mapping popup template or its styles. Once this release is installed, uninstall Mapping (Admin → Modules) and take its block out of the resource page settings if it is still listed.

## [2.37.0] - 2026-11-20

### Added

- **Each release carries a checksum and a build provenance attestation.** Beside `IWAC-theme-vX.Y.Z.zip` the release now publishes `IWAC-theme-vX.Y.Z.zip.sha256`, and GitHub keeps a signed record that the release workflow built that archive from the tagged commit (`gh attestation verify <zip> --repo fmadore/IWAC-theme`).
- **A security policy** (`SECURITY.md`): how to report a vulnerability privately and what counts as one for a theme. CodeQL now scans the scripts and workflows on every push and weekly, and Dependabot lets a GitHub Actions release age five days before proposing it, as it already did for npm packages.

### Changed

- **Outlined buttons no longer lift on hover.** The secondary button style and the previous/next page links still moved up a pixel on hover, the last leftovers from before buttons went flat in 2.33.

### Removed

- **The "Banner width" theme setting.** It never had an effect: the homepage banner is always full width. A value already saved is ignored.
- **The search redirect page in the theme.** With IwacSearch active, the module has handled old `/item/search` addresses itself since IwacSearch 3.9, so the theme's own redirect page could no longer appear. Without IwacSearch the theme still shows Omeka's advanced search there.

### Fixed

- **AI-drafted index descriptions carry the EU "AI generated" mark.** About a thousand index records (people, organisations, places…) have a description drafted by an AI model and annotated as such in Omeka, but showed it as if a curator had written it. Their Description row now gets the same mark and treatment as the AI summary on items. A description written by a curator is unchanged, and so is a row mixing both, which shows no mark rather than a label that would claim the curator's text too.
- **The add and remove buttons of Omeka's advanced search show their icons again.** Since Font Awesome was removed they were two empty circles. They now show a plus and a cross, also in Windows high-contrast mode. The form only appears on a site without IwacSearch.
- **Search result totals are grouped like every other count.** The "View all results (… total)" links on Omeka's fulltext search page printed "12345"; they now read "12 345". Every count in the theme now goes through one formatter.
- **Mooré and Kabyè records keep their language tag if their authority is renamed.** The language codes of those two authority records were found through their titles only; the theme now also reads the name in their alternative title.
- **`npm run start` regenerates `tokens.json` when the webfont rules change.** The watcher still listened to `layout.phtml`, where the fonts were read from before they were self-hosted, and ignored `asset/sass/base/_fonts.scss`.
- **Printed records break across pages normally.** A whole item record (its metadata and transcript) and a whole Linked resources table were each kept on one page, so the browser pushed them to the next page or broke them anywhere. Now only single rows, figures and quotations are kept whole. Printouts also no longer print the site address after every internal link (external links still show theirs), leave out the annotation buttons and the Linked resources search and sort controls, and print in the full light palette from dark mode.
- **The menu drawer no longer announces closed submenus as expanded.** Closing the drawer folded its open submenus but left their buttons marked "expanded", so a screen reader heard the wrong state on the next visit.
- **The carousel's Stop button stops on the first click, and a restarted slideshow keeps going.** In Chrome, Edge and Firefox a mouse click on "Stop automatic slideshow" left the carousel running. A slideshow restarted with the button froze for good after the pointer passed over it, while the button still offered "Stop".
- **The image viewer closes smoothly when asked twice.** Pressing Escape and clicking the backdrop together cut the closing animation short.
- **The Linked resources search glyph shows in dark mode.** It was an image of the SVG, whose stroke always drew black and vanished on the dark surface; it is now inked with the muted text colour in both themes and centred in the field.
- **No stray dots in Linked resources on phones.** In the stacked mobile layout each line under a title started with a "·" separator; the separators are gone, and an empty type or date line no longer leaves a gap.
- **A malformed search address no longer shows "Array" in the header search box.** A link carrying `?q[]=…` (on any page, since the search box is in the header) made PHP log an "Array to string conversion" warning and filled the field with the word "Array". The field now stays empty.

## [2.36.0] - 2026-11-19

### Added

- **An upgrade worklist for the theme's copies of Omeka core templates.** `test/php/core-overrides.json` records the 25 core templates the theme overrides, with a hash of each at Omeka S 4.2.1. When CI moves to a newer Omeka S, the compatibility check now names every one of those templates that changed upstream, so the maintainer knows which theme copies to compare and update; `--write-overrides` refreshes the record afterwards.

### Removed

- **Seven unused social-network icons.** The Facebook, X, LinkedIn, Instagram, YouTube, Mastodon and Bluesky SVG files in `asset/img/` were never loaded: the footer draws its own social icons. The Social Media settings and the footer links are unchanged.

## [2.35.0] - 2026-11-18

### Added

- **A condensed sans for the nav strip and datelines.** Fira Sans Condensed (500 and 600, self-hosted like the other faces) now sets the section menu and the menu drawer. It also sets the item dateline, the hero eyebrow, carousel datelines and news date headers. It is the narrow "press" gothic that goes with Besley headlines, and it covers every Arabic-transliteration letter, including `ʿ`, which Public Sans lacks. Modules can use it through the new `--font-condensed` token.

## [2.34.2] - 2026-11-18

### Fixed

- **The plate page head sits flush under the menu on every page.** On a page using Omeka's "normal" layout (rather than the grid), a 16px strip of white showed between the header and the blue band.

## [2.34.1] - 2026-11-17

### Fixed

- **2.34.0 was tagged but never published; this release carries its changes.** The release check that analyses the theme's PHP against Omeka S refused the new page-head helper, so no 2.34.0 ZIP was built. Nothing was wrong on a running site: Omeka S documents one of its own methods with the wrong return type, and the check now carries a correction for it. See 2.34.0 below for what changed on the site.

## [2.34.0] - 2026-11-17

### Changed

- **Section pages open on a printed title band.** A site page whose first block is a page title (Explore, Browse, Index, References, About and their sub-pages) now opens on a slim blue band under the menu, printed like the homepage hero (the same press collage, blue ground and dot screen) with the page title in large white type. On a sub-page, the breadcrumb ("Explore / Collection overview") sits in the band above the title instead of on its own line above it. Phones get the blue band without the photograph, so they download no extra image. A custom banner image uploaded under *Themes → Configure* appears in the band too. Pages whose first block is something else, page-title blocks placed further down a page, item, media and item-set pages, and the homepage are unchanged. Printed pages show the title in ink, without the band.

## [2.33.1] - 2026-11-16

### Changed

- **More short texts are set in newspaper columns, and step-by-step instructions never are.** The length up to which an HTML block flows into two columns goes from about 1,800 to about 2,400 characters, so the French homepage's "À propos" (2,300 characters) is set in columns like its English twin, and so are the history sections of the About page. A block containing a numbered list stays in one column: on the AI access page, setup steps were split between two columns, with step 1 at the bottom of one and steps 2 and 3 at the top of the next. Bulleted lists still flow.

## [2.33.0] - 2026-11-15

**Upgrade note.** The default primary colour is now a press blue (`#1C2F9E`) instead of burnt orange, and the default secondary (chart) colour is claret (`#85253A`) instead of slate. Most sites saved the old defaults the first time an admin pressed Save in the theme settings; the theme now reads exactly `#E64A19` and `#394F68` as "not set", so those sites switch to the new colours without any action. A site that chose any other colour keeps it. To keep the orange on purpose, store a neighbouring value such as `#E64A1A` under *Themes → Configure → Theme's Primary Color*. The Mirador viewer's colours are set in the Mirador module, not by the theme: paste the new values from `docs/MIRADOR.md` into its settings. Sites with a customised resource-page or page layout need no other change.

### Changed

- **A new look: ink and one spot colour.** The site now prints like a two-colour newspaper. Ink carries the masthead, headlines and the thick section rules; a deep blue is the one accent, used for links, the current page, focus and the single filled button. It replaces the burnt orange on warm off-white. In dark mode the blue is automatically lightened (keeping its hue) so it stays legible on the dark page, and any colour an admin sets in the theme settings follows the same rule.
- **Square and flat.** Corners are square everywhere (buttons, fields, chips, panels, images) and nothing on the page casts a shadow; the filled button no longer glows or lifts on hover. Only things that float over the page, such as menus, the mobile drawer and search suggestions, keep a small shadow.
- **Page sections are ruled, not boxed.** Text blocks and block groups on site pages are no longer white cards on a grey page. The page is one flat surface, and each section after the first opens on a thick ink rule, the way the "How to cite" and "Linked resources" sections already did.
- **Short texts are set in newspaper columns.** A short HTML block (up to about 1,800 characters, with no table, image, embed or quotation in it), such as "About the collection" on the homepage, now flows into two balanced columns on wide screens instead of a narrow column with empty space beside it. Headings span both columns, and phones still get a single column. Long texts fill the full page width in one column. The same goes for the AI-generated summary on item pages, and descriptions, full texts and the citation panel no longer stop at a fixed reading width.
- **Fewer capital letters.** Spaced-out capitals are kept for the main menu and for datelines and small headers ("ARTICLE · LA NATION · 15 NOV 1991", "ON THIS DAY"). Field labels on item pages, breadcrumbs, table headers, the Linked resources filters and sort, the citation styles, the homepage figures' captions and other labels are now written in normal sentence case.
- **The homepage banner** now prints the collage of newspaper covers in black on the blue, through a fine halftone dot screen, like a newspaper photograph. The banner keeps the same deep blue in dark mode.
- **Colours in charts and legends.** Because the accent is now blue, the colours that mark resource types were re-chosen so that no two look alike: Islamic periodicals are claret, audiovisual items (and People) teal, and Events magenta; AI-generated content is marked in teal too. Four chart series colours were changed for the same reason. The app screenshots shown when installing the site as an app were redrawn to match.

- **A shorter, fuller footer.** The footer is now three ruled bands: the site title and description beside the menu, the partner logos (larger) with the social links and the install button, and the rights notice in two columns on wide screens. With **Footer Menu Depth** set to 1 (the theme default) the menu is a single row of the main sections; with 2 or more, each section's sub-pages sit in columns under it that share the full width, and a long section is set in two columns. Before, a sixth section dropped onto a row of its own and the longest list set the height of all the others, leaving most of a very tall footer empty on desktop. On the IWAC sites the footer goes from about 1,125px tall to about 580px with sub-pages, or 360px with sections only. To show sections only, set *Themes → Configure → Footer → Footer Menu Depth* to 1. The menu is also announced to screen readers as a "Footer" navigation region, and the footer is left-aligned on phones instead of centred. The partner logos are now shown as the partners supply them, in full colour on a white ground in both light and dark mode; they used to be greyed out until hovered.

- **Design-token contract (for the IwacSearch and IwacVisualizations modules).** No token was removed or renamed, but several changed value: `--primary`, `--secondary`, `--info` and the resource-type and chart-series colours above; `--radius-sm/md/lg` and `--panel-radius` are now `0`; `--shadow-xs/sm/md`, `--panel-shadow` and `--glow-xs/sm/md` are now flat (a transparent zero shadow), `--shadow-lg` is smaller, and the dark `--panel-bg` is `--surface`. The dark `--primary` is derived differently (lightness only, see `docs/DESIGN-SYSTEM.md` §1), which an embed that recomputes it must mirror. Both modules need their fallbacks updated after `npm run sync:tokens`.

### Removed

- **The thin image strip at the top of inner pages.** Pages other than the homepage now open directly on their breadcrumb and title under the menu, which also loads one image less on every page.

### Security

- **minimatch 11 in the build toolchain.** An npm `overrides` entry pins minimatch to 11.0.5, clearing a moderate denial-of-service advisory in minimatch below 11.0.1 ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)), which ESLint 10 still reaches through its own minimatch 10 requirement. ESLint lints the same files with the same results on minimatch 11. It is a development dependency: nothing changes in the release ZIP or on the sites. IwacSearch already carries the same override.

## [2.32.1] - 2026-11-06

### Fixed

- **The main menu no longer jumps on every page load.** The section strip first appeared without the dropdown arrows, then every entry after a section with a submenu slid sideways when the script added them, which read as the whole menu flashing after each click. The stylesheet now reserves the arrows' space from the first paint, so nothing moves.

## [2.32.0] - 2026-11-04

### Removed

- **`fontsUrl` in `tokens.json`.** The design-token contract no longer publishes the Bunny Fonts request the theme used before it self-hosted its webfonts in 2.31. Its replacement, `fontsCss` (`asset/css/fonts.css`), is unchanged. Its last reader, the IwacVisualizations embed fallback, went in that module's 1.98.0. Nothing changes on the sites, since modules read the contract when they are built, not from the installed theme. The contract loses a key, hence a minor version.

## [2.31.2] - 2026-10-29

### Fixed

- **Enlarged text on phones.** At 150 % text and above the masthead row (wordmark, search, language, theme, menu) no longer fitted a phone, and the page scrolled sideways by up to 131px. Where the row stops fitting, the search box now takes a full-width row of its own under the other controls; the masthead follows the text size, not just the screen width, so at the default size every phone keeps the single row. Headings also break a word longer than the line: at 200 % "Ouagadougou" alone was wider than the screen.

## [2.31.1] - 2026-10-29

### Fixed

- **Source Serif 4 licence.** The OFL text shipped beside the font attributed its copyright to "Google Inc."; it now names the Source Serif 4 Project Authors, as the Google Fonts distribution of the family does.

## [2.31.0] - 2026-10-29

### Changed

- **Requirements.** The theme now declares Omeka S 4.2.1 as its minimum (it was 4.2.0); both IWAC sites run 4.2.1. The stylesheet header states the same PHP floor as `composer.json`, PHP 8.4.
- **Development.** `npm run verify` runs locally exactly what the Quality workflow's frontend job runs, and the workflow now calls it. A stale generated file is reported by name with the command that rebuilds it. `npm run check:php` runs the PHP syntax, `theme.ini`, helper-test and fixture checks, and says so when it has to skip for want of a `php` binary.
- **CI.** Every GitHub Action is pinned to its latest release by commit SHA, with one pin per action across all workflows. Dependabot proposes updates weekly, holds new npm releases back for five days, and groups action updates into one pull request.
- **Build.** Gulp is gone: `scripts/build-css.js` compiles the stylesheet through Sass, autoprefixer and cssnano directly, and `npm run start` watches without it. The compiled stylesheet's rules are byte-for-byte the same; it now opens with the theme header (name, version, Omeka and PHP requirements), which the old build stripped, and `npm run build` checks the compiled file for a stray byte-order mark, a misplaced `@charset`, a stale version and undefined custom properties.
- **Compatibility testing.** CI installs the theme into the official Omeka S 4.2.1 release and has Omeka's own theme manager discover it and load its view helpers on PHP 8.5, with every deprecation treated as an error; the release workflow does the same with the release ZIP itself. PHPStan now checks the helpers against the real Omeka classes, at level 7 instead of 6.
- **Webfonts are self-hosted.** Besley, Public Sans and Source Serif 4 are served from the theme's own `asset/fonts/` (the same families, weights, styles and optical-size axis as before, latin and latin-ext) instead of a render-blocking stylesheet from fonts.bunny.net. Pages make no third-party request for fonts, and the two faces above the fold (body text and the masthead) are preloaded. The SIL Open Font Licence texts ship beside the files. `asset/css/fonts.css` holds the same `@font-face` rules on their own, for pages that render without the theme (published in `tokens.json` as `fontsCss`; the Bunny URL stays in `fontsUrl`, deprecated).
- **Browser tests.** `npm run test:browser` runs the theme's rendered pages, with its real stylesheet and scripts, in Chromium, Firefox and WebKit: header and navigation at five widths, the menu drawer's focus handling, browsing without JavaScript, the theme toggle, the language switcher, browse layouts and masonry, Linked resources paging, the citation panel, reduced motion, forced colours, enlarged text and accessibility checks in both themes. CI runs it on every push.

### Added

- **This changelog.** It ships in the theme ZIP, and a release's GitHub notes are now its section here instead of a generated list of pull requests. `npm run bump` dates the *Unreleased* notes for the new version.

### Fixed

- With browser storage unavailable (a private window, blocked site data), the theme button went from system to light and then stayed on light; it now cycles through light, dark and system as usual for the rest of the visit.
- On a page's Media block showing thumbnails, an image without alt text made its link nameless for screen readers. When the title below links to the same item, the image link is now skipped by keyboard and screen readers (it only duplicates the title); otherwise it is named after what it opens.

## [2.30.1] - 2026-10-27

### Changed

- The DOI and Wikidata marks beside reconciled identifiers are now the schemes' official artwork in their own colours (the DOI's yellow disc, Wikidata's red, green and blue barcode) instead of single-colour glyphs. They stay visible in Windows high-contrast mode. IwacSearch draws the same files.

## [2.30.0] - 2026-10-26

### Changed

- **Requirements.** The theme declares PHP 8.4 as its minimum, matching what CI tests.
- Development dependencies updated in range, including cssnano 9.9.0, whose merging of media blocks rewrote the compiled stylesheet without changing any computed style. The `braces` audit exception is retired.

## [2.29.0] - 2026-10-23

### Added

- IWAC-SEO's *How to cite this page* block now renders through the theme's citation panel, so an online exhibit gets the same style tabs, copy button and downloads as an item. Its heading reads "How to cite this page" / "Comment citer cette page".

## [2.28.0] - 2026-10-23

### Added

- DOIs and Wikidata identifiers on a record are shown with the scheme's mark, the bare identifier and an outbound link to its canonical address, whichever spelling (`http://`, `dx.doi.org`, `/entity/`) the record stored. The mark is the link's accessible name ("Wikidata Q141697087"). Every other value keeps core's markup. New helper `ExternalIdentifier`, registered in `theme.ini`.

## [2.27.1] - 2026-10-23

### Fixed

- A masonry wall in a block aligned left, centre or right collapsed to a single narrow column (the Hajj exhibit's *Further references*). A block holding a masonry wall now always spans its row, and inside a block group it no longer doubles the group's bottom padding. `docs/PAGE-BLOCKS.md` tells editors that Masonry ignores Alignment.

## [2.27.0] - 2026-10-21

### Changed

- The last eleven interface icons still drawn from Bootstrap Icons (quote, clipboard, check, book, bookmark, camera, newspaper, file, external link, sort arrows) are now Lucide, so every interface icon matches the ones IwacSearch and IwacVisualizations draw. Brand marks and the EU AI label are unchanged.

## [2.26.0] - 2026-10-21

### Added

- A *Masonry* template for the Media embed block (Omeka S 4.2 block templates): each card goes under the shortest column, so mixed portrait and landscape images and captions of different lengths leave no gaps. It works without JavaScript as CSS columns and re-packs when an image or player changes size. `docs/PAGE-BLOCKS.md` explains which page-block options to use.

### Fixed

- Block groups stack on screens narrower than 768px. On the About page a photograph beside text had shrunk to 70px with its caption clipped.

## [2.25.1] - 2026-10-21

### Fixed

- Two image values that wrap onto consecutive lines (an item set with two sources, on a phone) no longer touch: stacked logos are spaced by the text line's leading.

## [2.25.0] - 2026-10-19

### Added

- When IwacSearch's index covers an item set, the item-set page lists its items through IwacSearch (full-text search, facets, sort and paging over the whole set) instead of the ledger. Whenever the module should not stand in, the page shows the ledger as before.

### Changed

- The *Linked resources* block's title search, sort and pager now run over every linked item on the server instead of rearranging the 25 rows on screen. Both its search and the item set's ledger search are plain forms that work without JavaScript; with it, results update as you type without losing focus. The empty state is a line of muted text instead of a boxed panel.

## Earlier releases

Releases before 2.25.0 are described in their
[GitHub release notes](https://github.com/fmadore/IWAC-theme/releases) and the commit
history.

[Unreleased]: https://github.com/fmadore/IWAC-theme/compare/v2.50.0...HEAD
[2.50.0]: https://github.com/fmadore/IWAC-theme/compare/v2.49.0...v2.50.0
[2.49.0]: https://github.com/fmadore/IWAC-theme/compare/v2.48.1...v2.49.0
[2.48.1]: https://github.com/fmadore/IWAC-theme/compare/v2.48.0...v2.48.1
[2.48.0]: https://github.com/fmadore/IWAC-theme/compare/v2.47.2...v2.48.0
[2.47.2]: https://github.com/fmadore/IWAC-theme/compare/v2.47.1...v2.47.2
[2.47.1]: https://github.com/fmadore/IWAC-theme/compare/v2.47.0...v2.47.1
[2.47.0]: https://github.com/fmadore/IWAC-theme/compare/v2.46.0...v2.47.0
[2.46.0]: https://github.com/fmadore/IWAC-theme/compare/v2.45.1...v2.46.0
[2.45.1]: https://github.com/fmadore/IWAC-theme/compare/v2.45.0...v2.45.1
[2.45.0]: https://github.com/fmadore/IWAC-theme/compare/v2.44.0...v2.45.0
[2.44.0]: https://github.com/fmadore/IWAC-theme/compare/v2.43.0...v2.44.0
[2.43.0]: https://github.com/fmadore/IWAC-theme/compare/v2.42.0...v2.43.0
[2.42.0]: https://github.com/fmadore/IWAC-theme/compare/v2.41.0...v2.42.0
[2.41.0]: https://github.com/fmadore/IWAC-theme/compare/v2.40.2...v2.41.0
[2.40.2]: https://github.com/fmadore/IWAC-theme/compare/v2.40.1...v2.40.2
[2.40.1]: https://github.com/fmadore/IWAC-theme/compare/v2.40.0...v2.40.1
[2.40.0]: https://github.com/fmadore/IWAC-theme/compare/v2.39.1...v2.40.0
[2.39.1]: https://github.com/fmadore/IWAC-theme/compare/v2.39.0...v2.39.1
[2.39.0]: https://github.com/fmadore/IWAC-theme/compare/v2.38.3...v2.39.0
[2.38.3]: https://github.com/fmadore/IWAC-theme/compare/v2.38.2...v2.38.3
[2.38.2]: https://github.com/fmadore/IWAC-theme/compare/v2.38.1...v2.38.2
[2.38.1]: https://github.com/fmadore/IWAC-theme/compare/v2.38.0...v2.38.1
[2.38.0]: https://github.com/fmadore/IWAC-theme/compare/v2.37.0...v2.38.0
[2.37.0]: https://github.com/fmadore/IWAC-theme/compare/v2.36.0...v2.37.0
[2.36.0]: https://github.com/fmadore/IWAC-theme/compare/v2.35.0...v2.36.0
[2.35.0]: https://github.com/fmadore/IWAC-theme/compare/v2.34.2...v2.35.0
[2.34.2]: https://github.com/fmadore/IWAC-theme/compare/v2.34.1...v2.34.2
[2.34.1]: https://github.com/fmadore/IWAC-theme/compare/v2.34.0...v2.34.1
[2.34.0]: https://github.com/fmadore/IWAC-theme/compare/v2.33.1...v2.34.0
[2.33.1]: https://github.com/fmadore/IWAC-theme/compare/v2.33.0...v2.33.1
[2.33.0]: https://github.com/fmadore/IWAC-theme/compare/v2.32.1...v2.33.0
[2.32.1]: https://github.com/fmadore/IWAC-theme/compare/v2.32.0...v2.32.1
[2.32.0]: https://github.com/fmadore/IWAC-theme/compare/v2.31.2...v2.32.0
[2.31.2]: https://github.com/fmadore/IWAC-theme/compare/v2.31.1...v2.31.2
[2.31.1]: https://github.com/fmadore/IWAC-theme/compare/v2.31.0...v2.31.1
[2.31.0]: https://github.com/fmadore/IWAC-theme/compare/v2.30.1...v2.31.0
[2.30.1]: https://github.com/fmadore/IWAC-theme/compare/v2.30.0...v2.30.1
[2.30.0]: https://github.com/fmadore/IWAC-theme/compare/v2.29.0...v2.30.0
[2.29.0]: https://github.com/fmadore/IWAC-theme/compare/v2.28.0...v2.29.0
[2.28.0]: https://github.com/fmadore/IWAC-theme/compare/v2.27.1...v2.28.0
[2.27.1]: https://github.com/fmadore/IWAC-theme/compare/v2.27.0...v2.27.1
[2.27.0]: https://github.com/fmadore/IWAC-theme/compare/v2.26.0...v2.27.0
[2.26.0]: https://github.com/fmadore/IWAC-theme/compare/v2.25.1...v2.26.0
[2.25.1]: https://github.com/fmadore/IWAC-theme/compare/v2.25.0...v2.25.1
[2.25.0]: https://github.com/fmadore/IWAC-theme/compare/v2.24.2...v2.25.0
