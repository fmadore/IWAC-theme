<?php
/**
 * PHP tests for the theme's view helpers and the template logic that has
 * broken before. Plain PHP, no framework and no Composer install: run with
 *
 *     php test/php/run.php          (or `npm run test:php`)
 *
 * CI runs it on both ends of the supported PHP range (see build.yml).
 *
 * Until this existed the PHP side had syntax checks and nothing else — every
 * behavioural test in the repo drove the JavaScript. Templates are rendered
 * against FakeView (FakeView.php, shared with render-fixtures.php): a stand-in
 * for Laminas' PhpRenderer that answers the helper calls a template makes from
 * plain arrays and closures. It is not Omeka; a test that needs more of Omeka
 * than a handful of stubs belongs in the live Playwright suite instead.
 */
declare(strict_types=1);

namespace IwacThemeTest {

    require_once __DIR__ . '/FakeView.php';

    // ---- Tiny runner --------------------------------------------------------

    $tests = [];
    function test(string $name, callable $fn): void
    {
        global $tests;
        $tests[$name] = $fn;
    }

    function check(bool $condition, string $message): void
    {
        if (!$condition) {
            throw new \RuntimeException($message);
        }
    }

    function same($expected, $actual, string $message = ''): void
    {
        if ($expected !== $actual) {
            throw new \RuntimeException(
                ($message ? "$message\n" : '') . '  expected: ' . var_export($expected, true)
                . "\n  actual:   " . var_export($actual, true)
            );
        }
    }

    // ---- Helpers ------------------------------------------------------------

    test('only one previewable place illustration qualifies for the compact viewer', function () {
        $kind = (new FakeView())->helpers['MediaKind'];
        $place = new class {
            public array $files = [];
            public function media(): array { return $this->files; }
        };
        $image = new class {
            public string $type = 'image/png';
            public string $preview = '/flag.png';
            public function mediaType(): string { return $this->type; }
            public function thumbnailDisplayUrl(string $type): string { return $this->preview; }
        };
        same(null, $kind::placeIllustration($place));
        $place->files = [$image, $image];
        same(null, $kind::placeIllustration($place));
        $place->files = [$image];
        same($image, $kind::placeIllustration($place));
        $image->type = 'application/pdf';
        same(null, $kind::placeIllustration($place));
        $image->type = 'image/png';
        $image->preview = '';
        same(null, $kind::placeIllustration($place));
    });

    test('a place keeps its full viewer below its metadata, while an article opens with the viewer', function () {
        $view = new FakeView();
        $record = new class {
            public string $term = 'dcterms:Location';
            public function resourceClass(): object { return $this; }
            public function term(): string { return $this->term; }
            public function media(): array { return [$this]; }
            public function mediaType(): string { return 'image/png'; }
            public function thumbnailDisplayUrl(string $type): string { return '/flag.png'; }
            public function value(string $term, array $opts = []): array { return []; }
        };
        $view->helpers['resourcePageBlocks'] = static fn ($resource, $region = 'main') => new class($region) {
            public function __construct(private string $region) {}
            public function hasBlocks(): bool { return $this->region === 'main'; }
            public function getBlocks(): string {
                return '<div class="block resource-block block-mirador"><div class="mirador viewer"></div></div><dl></dl>';
            }
        };
        $render = static fn () => $view->render('common/resource-regions.phtml', ['resource' => $record]);
        $html = $render();
        check(str_contains($html, 'href="#place-viewer"') && str_contains($html, 'src="/flag.png"'), 'missing place preview');
        same(1, substr_count($html, 'class="mirador viewer"'));
        check(strpos($html, '<dl>') < strpos($html, 'id="place-viewer"'), 'viewer displaced the metadata');
        $record->term = 'bibo:Article';
        $html = $render();
        check(!str_contains($html, 'place-viewer') && strpos($html, 'block-mirador') < strpos($html, '<dl>'), 'article order changed');
    });

    test('FrenchSpacing binds high punctuation with a narrow no-break space', function () {
        $fs = (new FakeView())->helpers['FrenchSpacing'];
        $nnbsp = "\u{202F}";
        same("Gala de bienfaisance{$nnbsp}: le Chamci", $fs('Gala de bienfaisance : le Chamci'));
        same("«{$nnbsp}Islam{$nnbsp}»", $fs('« Islam »'));
        same("Pourquoi{$nnbsp}?{$nnbsp}!", $fs("Pourquoi ?\u{00A0}!"));
        // English puts no space before the mark, so nothing changes.
        same('Title: subtitle', $fs('Title: subtitle'));
        // A mark at the head of its own line is the author's and stays put.
        same("line\n: kept", $fs("line\n: kept"));
        same('', $fs(null));
    });

    test('BrowseLayout honours the setting, then ?view= overrides it', function () {
        $cases = [
            // setting, ?view=, isGrid, hasToggle
            ['grid', null, true, false],
            ['list', null, false, false],
            ['togglegrid', null, true, true],
            ['togglelist', null, false, true],
            ['togglegrid', 'list', false, true],
            ['togglelist', 'grid', true, true],
            // Anything that is not "list" means grid — the helper never
            // echoes the raw parameter back.
            ['togglelist', '<script>', true, true],
        ];
        foreach ($cases as [$setting, $view, $isGrid, $hasToggle]) {
            $fake = new FakeView(['browse_layout' => $setting], [], $view === null ? [] : ['view' => $view]);
            $layout = $fake->helpers['BrowseLayout']();
            $label = "$setting + view=" . var_export($view, true);
            same($isGrid, $layout['isGrid'], $label);
            same($hasToggle, $layout['hasToggle'], $label);
            // aria-pressed, never `disabled` (T-10).
            same('aria-pressed="' . ($isGrid ? 'true' : 'false') . '"', $layout['gridState'], $label);
            same('aria-pressed="' . ($isGrid ? 'false' : 'true') . '"', $layout['listState'], $label);
        }

        $decorated = new FakeView(['browse_layout' => 'list', 'image_decoration' => ['media']]);
        same('decoration decoration--thumbnail', $decorated->helpers['BrowseLayout']()['decorationClass']);
    });

    test('AiGeneratedTerms adds template-gated terms only on their template', function () {
        $helper = (new FakeView())->helpers['AiGeneratedTerms'];
        $onTemplate = static fn (?int $id) => new class($id) {
            public function __construct(private ?int $id)
            {
            }

            public function resourceTemplate()
            {
                return $this->id === null ? null : new class($this->id) {
                    public function __construct(private int $id)
                    {
                    }

                    public function id(): int
                    {
                        return $this->id;
                    }
                };
            }
        };
        same(['bibo:shortDescription'], $helper(null));
        same(['bibo:shortDescription'], $helper($onTemplate(null)));
        same(['bibo:shortDescription'], $helper($onTemplate(5)));
        same(['bibo:shortDescription', 'dcterms:tableOfContents'], $helper($onTemplate(21)));
    });

    // ---- ResourceValues: the rules behind common/resource-values ----------

    $langValue = static fn (?string $lang, string $text = '') => new class($lang, $text) {
        public function __construct(private ?string $lang, public string $text)
        {
        }

        public function lang(): ?string
        {
            return $this->lang;
        }
    };

    test('ResourceValues compares languages by primary subtag', function () {
        $rv = \OmekaTheme\Helper\ResourceValues::class;
        same('en', $rv::primarySubtag('en-US'));
        same('en', $rv::primarySubtag('EN_us'));
        same('fr', $rv::primarySubtag(' fr '));
        same('', $rv::primarySubtag(null));
        same('', $rv::primarySubtag(''));
        // Untagged values count as the site's language; others by subtag.
        check($rv::inSiteLanguage('', 'en'), 'untagged kept');
        check($rv::inSiteLanguage('en-GB', 'en'), 'en-GB on an en site');
        check(!$rv::inSiteLanguage('fr', 'en'), 'fr on an en site');
    });

    test('ResourceValues narrows only translation-pair properties, and only when the site language is there', function () use ($langValue) {
        $rv = \OmekaTheme\Helper\ResourceValues::class;
        $pair = [$langValue('fr', 'Résumé'), $langValue('en', 'Summary'), $langValue(null, 'Neutral')];

        [$kept, $narrowed] = $rv::preferSiteLanguage($pair, 'en', 'bibo:shortDescription');
        same(['Summary', 'Neutral'], array_values(array_map(static fn ($v) => $v->text, $kept)));
        check($narrowed, 'narrowed flag');
        // Keys survive, as array_filter keeps them (the template iterates them).
        same([1, 2], array_keys($kept));

        // A property that is not a translation pair keeps every language.
        [$all, $narrowedDesc] = $rv::preferSiteLanguage($pair, 'en', 'dcterms:description');
        same(3, count($all));
        check(!$narrowedDesc, 'description is not narrowed');

        // No value in the site language: nothing is dropped.
        [$frOnly, $narrowedFr] = $rv::preferSiteLanguage([$langValue('fr')], 'en', 'bibo:shortDescription');
        same(1, count($frOnly));
        check(!$narrowedFr, 'lone French lede kept');

        // Nothing to compare against outside a site request.
        same([$pair, false], $rv::preferSiteLanguage($pair, '', 'bibo:shortDescription'));

        // Only untagged and site-language values when they are all there is.
        [, $already] = $rv::preferSiteLanguage([$langValue('en'), $langValue(null)], 'en', 'bibo:shortDescription');
        check(!$already, 'nothing dropped, so nothing narrowed');

        // Core's filter_locale_values, by subtag.
        same([1, 2], array_keys($rv::filterToSiteLanguage($pair, 'en')));
    });

    test('ResourceValues labels, language chips and prose language', function () {
        $rv = \OmekaTheme\Helper\ResourceValues::class;
        same('Description', $rv::displayLabel('DescriptionAI', true));
        same('Summary', $rv::displayLabel('Summary AI ', true));
        same('DescriptionAI', $rv::displayLabel('DescriptionAI', false));
        same('Raid', $rv::displayLabel('Raid', true), 'a label not ending in AI is unchanged');

        check($rv::showLanguageChip(true, 'fr', false, false, 'en'), 'a French value on the English site');
        check(!$rv::showLanguageChip(false, 'fr', false, false, 'en'), 'show_locale_label off');
        check(!$rv::showLanguageChip(true, '', false, false, 'en'), 'untagged');
        check(!$rv::showLanguageChip(true, 'fr', true, false, 'en'), 'parsed AI table of contents');
        check(!$rv::showLanguageChip(true, 'en-US', false, true, 'en'), 'narrowed: the chip repeats <html lang>');
        check($rv::showLanguageChip(true, 'fr', false, true, 'en'), 'narrowed, but another language');

        same('fr', $rv::proseLang('fr', null, 'literal', 'bibo:content'));
        same('fr', $rv::proseLang('fr', '', 'literal', 'dcterms:description'));
        same('', $rv::proseLang('fr', 'en', 'literal', 'bibo:content'), "the value's own tag wins");
        same('', $rv::proseLang('fr', null, 'uri', 'bibo:content'), 'only literals');
        same('', $rv::proseLang('fr', null, 'literal', 'dcterms:title'), 'only the record prose terms');
        same('', $rv::proseLang('', null, 'literal', 'bibo:content'), 'unknown record language');
    });

    test('ResourceValues folds a transcript only past the threshold, at a line break', function () {
        $rv = \OmekaTheme\Helper\ResourceValues::class;
        $short = str_repeat('mot ', 1999) . 'fin'; // 7,999 characters
        same(null, $rv::transcript('bibo:content', 'literal', $short));
        $long = str_repeat("Ligne de texte numérisé.\n", 400); // well over 8,000 bytes
        same(null, $rv::transcript('dcterms:description', 'literal', $long), 'another property');
        same(null, $rv::transcript('bibo:content', 'uri', $long), 'not a literal');

        [$lede, $rest, $words] = $rv::transcript('bibo:content', 'literal', $long);
        check(strlen($lede) <= $rv::TRANSCRIPT_LEDE_MAX + 200, 'lede inside its window');
        check(str_ends_with($lede, 'numérisé.'), 'cut at a line break, never mid-word: ' . substr($lede, -20));
        same($long, $lede . "\n" . $rest, 'nothing lost or duplicated');
        same($rv::countWords($rest), $words);

        // No break opportunity anywhere: a character-wise cut, never inside
        // a multibyte character.
        $unbroken = str_repeat('é', 9000);
        [$ledeU, $restU] = $rv::transcript('bibo:content', 'literal', $unbroken);
        same(1200, mb_strlen($ledeU));
        check(mb_check_encoding($ledeU, 'UTF-8') && mb_check_encoding($restU, 'UTF-8'), 'valid UTF-8 on both sides');
    });

    test('Figure groups thousands with a narrow no-break space, whatever it is given', function () {
        $figure = (new FakeView())->Figure(...);
        same("12\u{202F}345", $figure(12345));
        same("1\u{202F}234\u{202F}567", $figure('1234567'), 'a numeric string, as the API counts arrive');
        same('999', $figure(999));
        same('0', $figure(null));
        same('0', $figure('Array'), 'not a number');
        same(\OmekaTheme\Helper\Figure::format(42), $figure(42));
    });

    test('every count in the templates goes through Figure (regression: four copies and an ungrouped total)', function () {
        foreach (['common/banner.phtml', 'common/pagination.phtml', 'common/resource-values.phtml',
            'hierarchy/common/block-layout/hierarchy-public.phtml', 'omeka/site/index/search.phtml',
            'common/linked-resources.phtml'] as $template) {
            $source = (string) file_get_contents(ROOT . '/view/' . $template);
            check(!str_contains($source, 'number_format('), "$template formats a count itself");
            check(str_contains($source, 'Figure'), "$template does not use Figure");
        }
        $search = (string) file_get_contents(ROOT . '/view/omeka/site/index/search.phtml');
        check(str_contains($search, "\$this->Figure(\$result['total'])"), 'the fulltext search total is grouped');
    });

    test('no template echoes a translation unescaped (SECURITY.md: escape at output)', function () {
        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(ROOT . '/view', \FilesystemIterator::SKIP_DOTS));
        $bare = [];
        foreach ($it as $file) {
            if ($file->getExtension() !== 'phtml') {
                continue;
            }
            foreach (file((string) $file) ?: [] as $n => $line) {
                if (preg_match('/echo\s+\$(?:this->)?translate\s*\(/', $line)) {
                    $bare[] = substr((string) $file, strlen(ROOT) + 1) . ':' . ($n + 1);
                }
            }
        }
        same([], $bare);
    });

    test('the page sub-menu is a labelled landmark like every other nav', function () {
        $source = (string) file_get_contents(ROOT . '/view/omeka/site/page/show.phtml');
        check((bool) preg_match('/<nav class="sub-menu" aria-label="/', $source), 'sub-menu nav has no aria-label');
    });

    test('ResourceValues swaps a square thumbnail for the medium one, escaped or not', function () {
        $rv = \OmekaTheme\Helper\ResourceValues::class;
        $escape = static fn ($s): string => htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');
        $resource = new class {
            public function thumbnailDisplayUrl(string $type): string
            {
                return "/files/{$type}/logo.png?a=1&b=2";
            }
        };
        $html = '<img src="/files/square/logo.png?a=1&amp;b=2"> /files/square/logo.png?a=1&b=2';
        same('<img src="/files/medium/logo.png?a=1&amp;b=2"> /files/medium/logo.png?a=1&b=2',
            $rv::mediumThumbnails($html, $resource, $escape));
        same($html, $rv::mediumThumbnails($html, null, $escape), 'no linked resource');
        same($html, $rv::mediumThumbnails($html, new class {
        }, $escape), 'a resource without thumbnails');
    });

    // ---- The Hierarchy module's public block --------------------------------

    /**
     * A FakeView able to render hierarchy/common/block-layout/hierarchy-public
     * — the module's API, its hierarchyHelper and core's url() stood in by
     * plain objects — and the variables the module passes it. Item set 3 is
     * not in the site, 4 does not exist (private to this visitor).
     *
     * @return array{0: FakeView, 1: array<string,mixed>, 2: object}
     */
    function hierarchyFixture(array $siteSettings = [], string $label = 'Collections'): array
    {
        $fake = new FakeView([], $siteSettings + ['hierarchy_show_label' => true]);
        $itemSet = static fn (int $id, string $title, string $thumb = '') => new class($id, $title, $thumb) {
            public function __construct(private int $id, private string $title, private string $thumb)
            {
            }

            public function id(): int
            {
                return $this->id;
            }

            public function displayTitle($default = null, $lang = null): string
            {
                return $this->title . ($lang ? ' [' . implode(',', (array) $lang) . ']' : '');
            }

            public function thumbnailDisplayUrl(string $type): ?string
            {
                return $this->thumb === '' ? null : "/files/{$type}/{$this->thumb}";
            }
        };
        $sets = [
            1 => $itemSet(1, 'Fraternité Matin', 'fm.jpg'),
            2 => $itemSet(2, 'Photographies du Bénin'),
            3 => $itemSet(3, 'Not on this site'),
            5 => $itemSet(5, 'Références & notices'),
        ];
        $grouping = static fn (int $id) => new class($id) {
            public function __construct(private int $id)
            {
            }

            public function id(): int
            {
                return $this->id;
            }
        };
        $api = new class($sets, $grouping) {
            /** @var list<array{0:string,1:array}> */
            public array $searches = [];

            public function __construct(private array $sets, private $grouping)
            {
            }

            public function search(string $resource, array $query)
            {
                $this->searches[] = [$resource, $query];
                $content = $resource === 'item_sets'
                    ? array_values(array_intersect_key($this->sets, array_flip($query['id'])))
                    : array_map($this->grouping, $query['id']);
                return new class($content) {
                    public function __construct(private array $content)
                    {
                    }

                    public function getContent(): array
                    {
                        return $this->content;
                    }
                };
            }
        };
        $fake->helpers['api'] = static fn () => $api;
        $fake->helpers['currentSite'] = static fn () => new class {
            public function slug(): string
            {
                return 'westafrica';
            }

            public function siteItemSets(): array
            {
                return array_map(static fn (int $id) => new class($id) {
                    public function __construct(private int $id)
                    {
                    }

                    public function itemSet()
                    {
                        return new class($this->id) {
                            public function __construct(private int $id)
                            {
                            }

                            public function id(): int
                            {
                                return $this->id;
                            }
                        };
                    }
                }, [1, 2, 4, 5]);
            }
        };
        $fake->helpers['hierarchyHelper'] = static fn () => new class {
            public function itemSetCount($grouping, $all): ?string
            {
                return [10 => ' (1,234 items)', 11 => ' (56 items)', 12 => null, 13 => ' (7 items)', 20 => ' (89 items)'][$grouping->id()] ?? null;
            }
        };
        $fake->helpers['url'] = static fn (string $route, array $params = []): string => '/s/' . $params['site-slug']
            . ($route === 'site/hierarchy' ? '/hierarchy/' . $params['grouping-id'] : '/item-set/' . $params['id']);
        $fake->helpers['translatePlural'] = static fn (string $one, string $many, $n): string => $n == 1 ? $one : $many;

        $hierarchy = new class($label) {
            public function __construct(private string $label)
            {
            }

            public function getLabel(): string
            {
                return $this->label;
            }
        };
        $node = static fn (array $data, array $children = []): array => ['data' => $data, 'children' => $children];
        $hierarchyData = [
            $node(['groupingID' => 10, 'label' => 'Presse'], [
                $node(['groupingID' => 11, 'itemSet' => 1], [
                    $node(['groupingID' => 12, 'itemSet' => 3]),
                    $node(['groupingID' => 13, 'label' => 'Suppléments'], [
                        $node(['groupingID' => 14, 'itemSet' => 4]),
                    ]),
                ]),
                $node(['groupingID' => 15, 'itemSet' => 2]),
                $node(['groupingID' => 16, 'label' => 'privateHGset']),
                $node([]),
            ]),
            $node(['groupingID' => 20, 'itemSet' => 5]),
        ];
        return [$fake, ['hierarchy' => $hierarchy, 'hierarchyData' => $hierarchyData, 'allGroupings' => ['all']], $api];
    }

    test('HierarchyTree classifies a card by its label, then its section, specific keywords first', function () {
        $tree = \OmekaTheme\Helper\HierarchyTree::class;
        same('photo', $tree::categoryFor('Photographies du Bénin'));
        same('reference', $tree::categoryFor('Références & notices'));
        same('document', $tree::categoryFor('Documents divers'));
        same('publication', $tree::categoryFor('Publication islamique'));
        // "journal religieux" is a publication, though "journal" alone is press.
        same('publication', $tree::categoryFor('Journal religieux'));
        same('newspaper', $tree::categoryFor('Journal officiel'));
        // Nothing in the node's own label: the section decides.
        same('photo', $tree::categoryFor('Fonds Dupont', 'Photographies'));
        // Unmatched anywhere: the collection's bulk.
        same('newspaper', $tree::categoryFor('Fraternité Matin'));
        same('newspaper', $tree::categoryFor(''));
    });

    test('HierarchyTree reads the module count back out of its formatted string', function () {
        $tree = \OmekaTheme\Helper\HierarchyTree::class;
        same(1234, $tree::parseCount(' (1,234 items)'));
        same(1234, $tree::parseCount(' (1 234 éléments)'));
        same(7, $tree::parseCount('(7 items)'));
        same(null, $tree::parseCount(null));
        same(null, $tree::parseCount(''));
        same(null, $tree::parseCount('(no items)'));
    });

    test('HierarchyTree collects every id once, depth first, for two batched API reads', function () {
        [, $vars] = hierarchyFixture();
        same([[1, 3, 4, 2, 5], [10, 11, 12, 13, 14, 15, 16, 20]],
            \OmekaTheme\Helper\HierarchyTree::collectIds($vars['hierarchyData']));
        same([[], []], \OmekaTheme\Helper\HierarchyTree::collectIds([['data' => []]]));
    });

    test('HierarchyTree resolves privacy, labels and links from the site and its settings', function () {
        $tree = \OmekaTheme\Helper\HierarchyTree::class;
        $set = static fn (int $id) => new class($id) {
            public function __construct(private int $id)
            {
            }

            public function id(): int
            {
                return $this->id;
            }

            public function displayTitle($default = null, $lang = null): string
            {
                return "Set {$this->id}" . ($lang ? ' [' . implode(',', $lang) . ']' : '');
            }
        };
        $context = static fn (array $overrides = []): array => $overrides + [
            'itemSets' => [1 => $set(1), 3 => $set(3)],
            'groupings' => [7 => (object) ['id' => 7]],
            'siteItemSetIds' => [1],
            'linkItemSet' => false,
            'valueLang' => null,
            'translate' => static fn (string $s): string => "t($s)",
            'count' => static fn (object $grouping): ?int => 42,
            'url' => static fn (string $route, array $params): string => $route . '?' . http_build_query($params),
        ];
        $node = static fn (array $data): array => ['data' => $data];

        $inSite = $tree::resolveNode($node(['groupingID' => 7, 'itemSet' => 1]), $context());
        same('Set 1', $inSite['label']);
        same(42, $inSite['count']);
        same(false, $inSite['private']);
        same('site/hierarchy?grouping-id=7', $inSite['url'], 'links to the grouping by default');

        $linked = $tree::resolveNode($node(['groupingID' => 7, 'itemSet' => 1]), $context(['linkItemSet' => true]));
        same('site/resource-id?controller=item-set&id=1', $linked['url'], 'hierarchy_link_itemSet links the item set');

        $otherSite = $tree::resolveNode($node(['groupingID' => 7, 'itemSet' => 3]), $context());
        same([null, true, null, 't([Untitled])'], [$otherSite['itemSet'], $otherSite['private'], $otherSite['url'], $otherSite['label']],
            "another site's item set is private and unlinked");
        same(false, $tree::resolveNode($node(['itemSet' => 3]), $context(['siteItemSetIds' => []]))['private'],
            'a site with no item sets assigned admits every set');

        $missing = $tree::resolveNode($node(['groupingID' => 7, 'itemSet' => 99]), $context());
        same(true, $missing['private'], 'an item set the visitor cannot see');

        $marked = $tree::resolveNode($node(['groupingID' => 7, 'label' => 'privateHGset']), $context());
        same(['t((Private))', true, null], [$marked['label'], $marked['private'], $marked['url']]);

        $labelled = $tree::resolveNode($node(['groupingID' => 8, 'label' => 'Presse']), $context());
        same(['Presse', null, 'site/hierarchy?grouping-id=8'], [$labelled['label'], $labelled['count'], $labelled['url']],
            'a labelled grouping links even without an item set; no count without a grouping representation');

        same(null, $tree::resolveNode($node([]), $context())['url'], 'an empty node is an unlinked "[Untitled]"');
        same('Set 1 [en,]', $tree::resolveNode($node(['itemSet' => 1]), $context(['valueLang' => ['en', '']]))['label'],
            'filter_locale_values passes the language to displayTitle');
    });

    test('the hierarchy block renders sections, cards and chips from one batched read per kind', function () {
        [$fake, $vars, $api] = hierarchyFixture();
        $html = $fake->render('hierarchy/common/block-layout/hierarchy-public.phtml', $vars);
        same([['item_sets', ['id' => [1, 3, 4, 2, 5]]], ['hierarchy_grouping', ['id' => [10, 11, 12, 13, 14, 15, 16, 20]]]],
            $api->searches, 'two API reads for the whole tree');
        check(str_contains($html, '<h2 class="hierarchy-block__label">Collections</h2>'), 'block label');
        check(str_contains($html, '<h3 class="hierarchy-section__title">Presse</h3><span class="hierarchy-section__count">1' . "\u{202F}" . '234 items</span>'),
            'section head under the h2, its count grouped with U+202F');
        check(str_contains($html, '<li class="hierarchy-card hierarchy-card--newspaper"><a class="hierarchy-card__link" href="/s/westafrica/hierarchy/11"><span class="hierarchy-card__media" aria-hidden="true"><img src="/files/square/fm.jpg"'),
            'a card with its cover, linked to its grouping');
        check(str_contains($html, '<li class="hierarchy-card hierarchy-card--photo hierarchy-card--no-thumb">'), 'category from the label, icon without a cover');
        check(str_contains($html, 'hierarchy-card--private hierarchy-card--no-thumb hierarchy-card--nolink"><span class="hierarchy-card__link hierarchy-card__link--disabled">'),
            'a private grouping is an unlinked card');
        check(str_contains($html, '<ul class="hierarchy-card__children hierarchy-card__children--nested">'), 'nested chips');
        check(str_contains($html, '<section class="hierarchy-section hierarchy-section--leaf"><ul class="hierarchy-cards hierarchy-cards--single"><li class="hierarchy-card hierarchy-card--reference'),
            'a top-level leaf is a one-card section, classified by its own label');

        [$unlabelled, $vars2] = hierarchyFixture([], '');
        $flat = $unlabelled->render('hierarchy/common/block-layout/hierarchy-public.phtml', $vars2);
        check(!str_contains($flat, '<h2 class="hierarchy-block__label">') && str_contains($flat, '<h2 class="hierarchy-section__title">Presse</h2>'),
            'without a rendered block label, section heads are h2 (no skipped level)');

        [$filtered, $vars4] = hierarchyFixture(['filter_locale_values' => true]);
        $filtered->helpers['lang'] = static fn (): string => 'en-US';
        check(str_contains($filtered->render('hierarchy/common/block-layout/hierarchy-public.phtml', $vars4), 'Fraternité Matin [en-US,en_US,en,]'),
            'filter_locale_values looks card titles up in the locale, its primary language and untagged');

        [$linking, $vars3] = hierarchyFixture(['hierarchy_link_itemSet' => true]);
        check(str_contains($linking->render('hierarchy/common/block-layout/hierarchy-public.phtml', $vars3), 'href="/s/westafrica/item-set/1"'),
            'hierarchy_link_itemSet links cards to their item set');
    });

    test('LinkedResourcesPaging merges item relations into one chip per property, and keeps core ids for the rest', function () {
        $paging = \OmekaTheme\Helper\LinkedResourcesPaging::class;
        $relations = [
            'items' => [
                ['property_id' => 2, 'compound_id' => '2-5', 'label' => 'Author', 'label_is_translatable' => false],
                ['property_id' => 2, 'compound_id' => '2-9', 'label' => 'Director', 'label_is_translatable' => false],
                ['property_id' => 2, 'compound_id' => '2-12', 'label' => 'Author', 'label_is_translatable' => false],
                ['property_id' => 7, 'compound_id' => '7', 'label' => 'Subject', 'label_is_translatable' => true],
            ],
            'item_sets' => [],
            'media' => [
                ['property_id' => 3, 'compound_id' => '3-1', 'label' => 'Depicts', 'label_is_translatable' => false],
            ],
            'site_pages' => [
                ['property_id' => 4, 'compound_id' => '4', 'label' => 'Cites', 'label_is_translatable' => false],
            ],
        ];
        $translate = static fn (string $s): string => "t($s)";
        $types = ['items' => 'Items', 'item_sets' => 'Item sets', 'media' => 'Media'];

        $chips = $paging::facetChips($relations, $translate, $types, true, 7, 'items:7');
        // A plain numeric compound id becomes an int key, as it always did.
        same(['items:2', 'items:7', '3-1', 4], array_keys($chips));
        same(['Author', 'Director'], $chips['items:2']['labels'], 'labels merged, each once');
        same(['t(Subject)'], $chips['items:7']['labels'], 'translatable labels translated');
        same([false, true], [$chips['items:2']['active'], $chips['items:7']['active']]);
        same(['Media', 'site_pages'], [$chips['3-1']['type_label'], $chips['4']['type_label']], 'an unknown type names itself');

        // A media relation is active by core's compound id; no item chip is.
        $media = $paging::facetChips($relations, $translate, $types, false, 0, '3-1');
        same([false, false, true], [$media['items:2']['active'], $media['items:7']['active'], $media['3-1']['active']]);
        same([], $paging::facetChips(['items' => null, 'media' => []], $translate, $types, false, 0, null));
    });

    test('LinkedResourcesPaging counts pages, never fewer than one', function () {
        $paging = \OmekaTheme\Helper\LinkedResourcesPaging::class;
        same(1, $paging::pageCount(0, 25));
        same(1, $paging::pageCount(25, 25));
        same(2, $paging::pageCount(26, 25));
        same(10, $paging::pageCount(241, 25));
        same(5, $paging::pageCount(5, 0), 'a zero page size cannot divide by zero');
    });

    test("LinkedResourcesPaging reads the property out of core's compound relation id", function () {
        $paging = \OmekaTheme\Helper\LinkedResourcesPaging::class;
        same([3, 3, 0, 0], [$paging::propertyId('3-86,329'), $paging::propertyId('3'), $paging::propertyId(''), $paging::propertyId(null)]);
    });

    test('CssLength admits one plain length and nothing that could carry more CSS', function () {
        $css = \OmekaTheme\Helper\CssLength::class;
        foreach (['400px' => '400px', ' 50vh ' => '50vh', '32rem' => '32rem', '.5em' => '.5em', '60svh' => '60svh', '100%' => '100%'] as $in => $out) {
            same($out, $css::parse($in), "accepts '$in'");
        }
        foreach (['', '400', 'px', '-1px', '10px; background: url(https://x.test/a.png)', '10px}body{', 'calc(100vh - 2rem)', '1e3px', '10 px', '10PX'] as $bad) {
            same(null, $css::parse($bad), "refuses '$bad'");
        }
        same(null, $css::parse(null));
        same(null, $css::parse(['400px']));
        same('400px', (new FakeView())->CssLength('400px'), 'registered under its exact name');
    });

    test('BrandSeeds validates the two seeds and reads the pre-2.33 defaults as unset', function () {
        $seeds = \OmekaTheme\Helper\BrandSeeds::class;
        same('#1c2f9e', $seeds::primary(null), 'no setting: the press blue');
        same('#85253a', $seeds::secondary(null), 'no setting: claret');
        // Omeka stores every field on the first Save, so a site configured
        // before 2.33 holds the old defaults as if chosen. Those exact values
        // (in any case) are the new default; anything else is the admin's.
        foreach (['#e64a19', '#E64A19', ' #e64a19 '] as $legacy) {
            same('#1c2f9e', $seeds::primary($legacy), "legacy orange '$legacy'");
        }
        same('#85253a', $seeds::secondary('#394F68'), 'legacy slate');
        same('#e64a1a', $seeds::primary('#E64A1A'), 'one step off the legacy orange is a choice, kept');
        same('#0b6e4f', $seeds::primary('#0B6E4F'), 'a chosen colour is kept, lowercased');
        // Spliced into a <style> block: one #rrggbb hex, or the default.
        foreach (['', 'red', '#abc', '#12345g', '#1c2f9e; } body { display:none', ['#123456'], 42] as $bad) {
            same('#1c2f9e', $seeds::primary($bad), 'refuses ' . var_export($bad, true));
        }
        same(['primary' => '#1c2f9e', 'secondary' => '#85253a'], (new FakeView())->BrandSeeds('#e64a19', '#394f68'), 'registered under its exact name');
    });

    test('ProseSplit splits full-width HTML blocks opening on a single h2 into heading rail + body', function () {
        $ps = \OmekaTheme\Helper\ProseSplit::class;

        // Direct leading <h2> followed by prose or lists splits cleanly.
        $direct = $ps::split('<h2 data-heading="Project development">Project development</h2><p>First paragraph.</p><ul><li>One</li></ul>');
        check($direct !== null, 'direct leading h2 with body splits');
        same('<h2 data-heading="Project development">Project development</h2>', $direct['heading']);
        same('<p>First paragraph.</p><ul><li>One</li></ul>', $direct['body']);

        // Leading comment + whitespace before <h2> still splits.
        $commented = $ps::split("<!-- obsidian -->\n  <h2>Acknowledgments</h2>\n<p>Thanks.</p>");
        check($commented !== null, 'comment before h2 still splits');
        same('<h2>Acknowledgments</h2>', $commented['heading']);
        same('<p>Thanks.</p>', $commented['body']);

        // CKEditor bare <div> wrapper (homepage About block) keeps balanced tags.
        $wrapped = $ps::split("<div>\n<h2 dir=\"auto\">About the collection</h2>\n\n<p>First.</p>\n</div>\n<div><p>Second.</p></div>");
        check($wrapped !== null, 'leading bare div wrapping h2 + p splits');
        same('<h2 dir="auto">About the collection</h2>', $wrapped['heading']);
        same("<div>\n<p>First.</p>\n</div>\n<div><p>Second.</p></div>", $wrapped['body']);

        // Bare <div> wrapping ONLY the <h2> drops the empty wrapper pair.
        $divHeadingOnly = $ps::split('<div dir="auto"><h2>Title</h2></div><p>Body text.</p>');
        check($divHeadingOnly !== null, 'bare div holding only h2 splits without empty div');
        same('<h2>Title</h2>', $divHeadingOnly['heading']);
        same('<p>Body text.</p>', $divHeadingOnly['body']);

        // Numbered lists, blockquotes, preformatted blocks and h3/h4 subheads
        // stay inside the single-column body and do NOT block splitting.
        $procedure = $ps::split('<h2>Setup</h2><p>Follow these steps:</p><ol><li>Install</li></ol><h3>Notes</h3><blockquote><p>Note.</p></blockquote><pre>cmd</pre>');
        check($procedure !== null, 'lists, quotes, pre and subheads are allowed inside the split body');

        // Standalone heading blocks (no visible body text after h2) do NOT split.
        same(null, $ps::split('<h2>Funding</h2>'), 'lone h2 stays un-split');
        same(null, $ps::split('<div><h2>Project director</h2></div>'), 'lone h2 in div stays un-split');
        same(null, $ps::split('<h2>Empty</h2><p><!-- obsidian --></p>'), 'h2 followed only by comment/empty tag stays un-split');

        // A single section cannot contain multiple headings.
        same(null, $ps::split('<p>Intro without a heading.</p><p>Second paragraph.</p>'), 'no h2 stays un-split');
        same(null, $ps::split('<h2>One</h2><p>A.</p><h2>Two</h2><p>B.</p>'), 'multiple h2s stay un-split');
        same(null, $ps::split('<p>Lead before heading.</p><h2>Later</h2><p>Body.</p>'), 'non-leading h2 stays un-split');

        $guide = '<p><!-- obsidian --></p><h2 id="one">One</h2><p>A.</p><h2>Two</h2><ol><li>B.</li></ol>';
        same([
            ['heading' => '<h2 id="one">One</h2>', 'body' => '<p>A.</p>'],
            ['heading' => '<h2>Two</h2>', 'body' => '<ol><li>B.</li></ol>'],
        ], (new FakeView())->ProseSplit($guide), 'a guide gets one rail per section');
        foreach ([
            $guide . '<h2>Empty</h2>',
            $guide . '<img src="wide.jpg">',
            '<h2>One</h2><div><p>A.</p><h2>Nested</h2><p>B.</p></div>',
            '<h2>One</h2><ul><li><p>A.</p><h2>Nested</h2><p>B.</p></li></ul>',
        ] as $unsafe) {
            same(null, (new FakeView())->ProseSplit($unsafe), 'preserve the entire block when a section cannot split');
        }

        // Wide media / table / form elements keep the block un-split at full container width.
        foreach ([
            '<table><tr><td>1</td></tr></table>',
            '<figure><img src="a.jpg" alt=""></figure>',
            '<img src="a.jpg" alt="">',
            '<iframe src="https://x.test"></iframe>',
            '<video src="a.mp4"></video>',
            '<form><input type="text"></form>',
            '<TABLE></TABLE>',
        ] as $blocker) {
            same(null, $ps::split('<h2>Heading</h2><p>Intro.</p>' . $blocker), "blocked by $blocker");
        }
        // …but not elements whose name merely starts the same way.
        check($ps::split('<h2>Heading</h2><p><span class="tablet">x</span><a href="/preface">Preface</a></p>') !== null, 'no false positives on <tablet-like names');

        // Rendered fixtures: homepage About splits; About page's unheaded intro,
        // unheaded history and h3/h4 procedure stay un-split.
        $home = (string) file_get_contents(ROOT . '/test/fixtures/rendered/page-home.en.html');
        check(str_contains($home, '<div class="prose-split"><div class="prose-split__head"><h2'), 'the homepage About block uses the asymmetric heading rail');
        $about = (string) file_get_contents(ROOT . '/test/fixtures/rendered/page-about.en.html');
        same(0, substr_count($about, 'prose-split'), 'unheaded About blocks stay un-split');
        same(null, $ps::split(''), 'empty html returns null');
        same(null, (new FakeView())->ProseSplit(null), 'null html returns null through view helper');
    });

    test('MoveBlockingHeadScripts takes every parser-blocking script, inline ones in place (regression: Mapping "MappingBasemap is not defined")', function () {
        // What headScript()->getContainer() holds: one stdClass per script, in
        // the shape a live place record has — Mapping's inline credentials block
        // sits between mapping-basemap.js and the scripts after it.
        $item = static fn (string $type, array $attributes, ?string $source = null) => (object) [
            'type' => $type,
            'attributes' => $attributes,
            'source' => $source,
        ];
        $container = new \ArrayObject([
            $item('text/javascript', ['src' => '/application/asset/vendor/jquery/jquery.min.js']),
            $item('text/javascript', ['src' => '/application/asset/js/global.js']),
            $item('text/javascript', ['src' => '/modules/Mapping/asset/js/mapping-basemap.js']),
            $item('text/javascript', [], 'MappingBasemap.credentials.CartoDB.apikey = "";'),
            $item('module', ['src' => '/modules/Mirador/asset/js/mirador-4.mjs']),
            $item('text/javascript', ['src' => '/modules/Mapping/asset/js/mapping-show.js']),
            $item('text/javascript', ['src' => '/modules/IwacSearch/asset/dist/header.js', 'defer' => 'defer']),
            $item('text/javascript', ['src' => '/modules/Async/asset/js/a.js', 'async' => 'async']),
            $item('text/javascript', ['async' => 'async'], 'window.inlineAsync = 1;'),
            $item('application/ld+json', [], '{"@context":"https://schema.org"}'),
            $item('', ['src' => '/modules/Other/asset/js/other.js']),
            $item('text/javascript', ['src' => '/themes/IWAC-theme/asset/js/citation.js?v=2.23.0']),
            $item('text/javascript', ['src' => '/modules/Other/asset/js/citation.js']),
            'not a script',
        ]);
        $label = static fn ($i): string => $i instanceof \stdClass ? ($i->attributes['src'] ?? $i->source) : $i;
        $move = (new \OmekaTheme\Helper\MoveBlockingHeadScripts())->setView(new FakeView());
        $moved = $move($container);

        // Order is the whole point: the inline block travels between the two
        // files it sat between, and nothing is reordered on either side.
        same([
            '/application/asset/vendor/jquery/jquery.min.js',
            '/application/asset/js/global.js',
            '/modules/Mapping/asset/js/mapping-basemap.js',
            'MappingBasemap.credentials.CartoDB.apikey = "";',
            '/modules/Mapping/asset/js/mapping-show.js',
            'window.inlineAsync = 1;',
            '/modules/Other/asset/js/other.js',
            '/themes/IWAC-theme/asset/js/dist/citation.min.js?v=2.23.0',
            '/modules/Other/asset/js/citation.js',
        ], array_map($label, $moved));
        same([
            '/modules/Mirador/asset/js/mirador-4.mjs',
            '/modules/IwacSearch/asset/dist/header.js',
            '/modules/Async/asset/js/a.js',
            '{"@context":"https://schema.org"}',
            'not a script',
        ], array_map($label, array_values($container->getArrayCopy())));
        // Nothing moved is deferred: running synchronously is what keeps
        // jQuery's ready waiting for DOMContentLoaded.
        foreach ($moved as $script) {
            check(empty($script->attributes['defer']), $label($script) . ' must not be deferred');
        }
        // Idempotent: a second pass finds nothing left to move.
        same([], $move($container));
    });

    test('the layout moves the head scripts after view.layout and prints them ahead of the body scripts', function () {
        $layout = (string) file_get_contents(ROOT . '/view/layout/layout.phtml');
        $trigger = strpos($layout, "\$this->trigger('view.layout');");
        $pass = strpos($layout, '$bodyEndScripts = $this->MoveBlockingHeadScripts($this->headScript()->getContainer());');
        $head = strpos($layout, '<?php echo $this->headScript(); ?>');
        $headClose = strpos($layout, '</head>');
        $restore = strpos($layout, '$this->headScript()->getContainer()->exchangeArray($bodyEndScripts);');
        $footer = strpos($layout, "partial('common/footer')");
        $inline = strpos($layout, 'echo $this->inlineScript()');
        check($trigger !== false && $pass !== false, 'view.layout trigger or move pass missing from layout.phtml');
        check($pass > $trigger, 'the move pass must run after modules enqueue on view.layout');
        check($head !== false && $head > $pass && $head < $headClose, 'the <head> must print what the pass left in it');
        check($restore !== false && $restore > $footer && $restore < $inline, 'the moved scripts must print after the content, ahead of inlineScript()');
        $bodyEcho = strpos($layout, 'echo $this->headScript();', (int) $restore);
        check($bodyEcho !== false && $bodyEcho < $inline, 'the moved scripts must be echoed before inlineScript()');
        // A deferred jQuery fires `ready` before the deferred scripts behind it.
        check(!preg_match("/prependFile\\([^;]*jquery\\.min\\.js[^;]*defer/", $layout), 'jQuery must not be deferred');
        $ini = (string) file_get_contents(ROOT . '/config/theme.ini');
        check((bool) preg_match('/^helpers\[\] = "MoveBlockingHeadScripts"\r?$/m', $ini), 'MoveBlockingHeadScripts is not registered in theme.ini');
    });

    // ---- Templates ----------------------------------------------------------

    /** A site whose navigation records the options each renderMenu() got. */
    /** A site whose footer menu renders as the given HTML. */
    function fakeMenuSite(string $menuHtml): object
    {
        return new class($menuHtml) {
            public function __construct(private string $html)
            {
            }

            public function title(): string
            {
                return 'Collection Islam Afrique de l’Ouest';
            }

            public function siteUrl(): string
            {
                return '/s/afrique_ouest';
            }

            public function publicNav()
            {
                return $this;
            }

            public function menu()
            {
                return $this;
            }

            public function renderMenu($container, array $options): string
            {
                return $this->html;
            }
        };
    }

    function fakeSite(array &$menuCalls): object
    {
        return new class($menuCalls) {
            public function __construct(private array &$calls)
            {
            }

            public function title(): string
            {
                return 'Islam West Africa Collection';
            }

            public function siteUrl(): string
            {
                return '/s/westafrica';
            }

            public function publicNav()
            {
                $calls = &$this->calls;
                return new class($calls) {
                    public function __construct(private array &$calls)
                    {
                    }

                    public function menu()
                    {
                        return $this;
                    }

                    public function renderMenu($container, array $options): string
                    {
                        $this->calls[] = $options;
                        return '<ul class="navigation"></ul>';
                    }
                };
            }
        };
    }

    test('footer renders when the menu-depth field was cleared (regression: PHP 8 TypeError)', function () {
        $menuCalls = [];
        $fake = new FakeView([
            'footer_menu' => '1',
            // What Omeka stores for an emptied Number element.
            'footer_menu_depth' => '',
            'footer_site_info' => '<p>About</p>',
        ]);
        $html = $fake->render('common/footer.phtml', ['site' => fakeSite($menuCalls)]);
        check(str_contains($html, 'main-footer__menu'), 'footer menu missing');
        // Empty means "all levels", the same as 0.
        same([['maxDepth' => -1]], $menuCalls);
    });

    test('footer maps menu depth N to maxDepth N-1', function () {
        $menuCalls = [];
        $fake = new FakeView(['footer_menu' => '1', 'footer_menu_depth' => '2']);
        $fake->render('common/footer.phtml', ['site' => fakeSite($menuCalls)]);
        same([['maxDepth' => 1]], $menuCalls);
    });

    test('search form ignores an array q instead of printing "Array" (regression: ?q[]=x on any page)', function () {
        $render = static function (array $query): array {
            $fake = new FakeView([], [], $query);
            $fake->helpers['currentSite'] = static fn () => new class {
                public function siteUrl(): string
                {
                    return '/s/westafrica';
                }
            };
            $fake->helpers['getHelperPluginManager'] = static fn () => new class {
                public function has(string $name): bool
                {
                    return false;
                }
            };
            $warnings = [];
            set_error_handler(static function (int $no, string $msg) use (&$warnings): bool {
                $warnings[] = $msg;
                return true;
            });
            try {
                $html = $fake->render('common/search-form.phtml');
            } finally {
                restore_error_handler();
            }
            return [$html, $warnings];
        };
        [$html, $warnings] = $render(['fulltext_search' => ['x']]);
        same([], $warnings, 'no PHP warning');
        check(str_contains($html, 'name="fulltext_search" value=""'), 'array query must leave the field empty');
        [$html] = $render(['fulltext_search' => 'Tabaski']);
        check(str_contains($html, 'value="Tabaski"'), 'a string query is kept');
    });

    /** One literal value, optionally annotated; valueAnnotation() builds a fresh object per call, as Omeka's does. */
    function fakeValue(string $text, ?int $annotationId = null, string $lang = '', ?object $linked = null): object
    {
        return new class($text, $annotationId, $lang, $linked) {
            public function __construct(private string $text, private ?int $annotationId, private string $lang, private ?object $linked)
            {
            }

            public function type(): string
            {
                return $this->linked ? 'resource:item' : 'literal';
            }

            public function lang(): string
            {
                return $this->lang;
            }

            public function value(): string
            {
                return $this->text;
            }

            public function valueResource()
            {
                return $this->linked;
            }

            public function __toString(): string
            {
                return $this->text;
            }

            public function asHtml($lang = null): string
            {
                return htmlspecialchars($this->text, ENT_QUOTES);
            }

            public function isPublic(): bool
            {
                return true;
            }

            public function valueAnnotation()
            {
                return $this->annotationId === null ? null : new class($this->annotationId) {
                    public function __construct(private int $id)
                    {
                    }

                    public function id(): int
                    {
                        return $this->id;
                    }

                    /** Annotation 0 stands for one whose values were all deleted. */
                    public function values(): array
                    {
                        return $this->id === 0 ? [] : ['dcterms:source' => ['values' => ['note']]];
                    }

                    public function displayValues(): string
                    {
                        return '<dl><dd>note ' . $this->id . '</dd></dl>';
                    }
                };
            }
        };
    }

    function fakeProperty(string $label): object
    {
        return new class($label) {
            public function __construct(private string $label)
            {
            }

            public function label(): string
            {
                return $this->label;
            }
        };
    }

    test('value annotations get unique ids (regression: spl_object_id reuse)', function () {
        $fake = new FakeView([], ['show_value_annotations' => true]);
        $values = [];
        foreach (['dcterms:subject' => [101, 102], 'dcterms:spatial' => [103, 104]] as $term => $ids) {
            $values[$term] = [
                'property' => fakeProperty($term),
                'alternate_label' => null,
                'values' => array_map(static fn (int $id) => fakeValue("v$id", $id), $ids),
            ];
        }
        $html = $fake->render('common/resource-values.phtml', ['values' => $values, 'resource' => null]);

        preg_match_all('/\sid="(value-annotation-[^"]+)"/', $html, $m);
        same(8, count($m[1]), 'expected a region id and a heading id per annotation');
        same(count($m[1]), count(array_unique($m[1])), 'duplicate ids: ' . implode(', ', $m[1]));

        // Every trigger points at the region that holds its own note.
        preg_match_all('/aria-controls="([^"]+)"/', $html, $controls);
        foreach ([101, 102, 103, 104] as $i => $id) {
            same("value-annotation-$id", $controls[1][$i]);
        }
    });

    test('an annotation with nothing left in it shows no mark', function () {
        $fake = new FakeView([], ['show_value_annotations' => true]);
        $render = static fn (int $annotation): string => $fake->render('common/resource-values.phtml', [
            'values' => ['dcterms:subject' => [
                'property' => fakeProperty('dcterms:subject'), 'alternate_label' => null, 'values' => [fakeValue('Hajj', $annotation)],
            ]],
            'resource' => null,
        ]);
        check(str_contains($render(101), 'annotation-btn'), 'an annotated value has its mark');
        check(!str_contains($render(0), 'annotation-btn'), 'an empty annotation opens an empty panel');
    });

    test('ledger dates print the rendered value once-escaped (regression: double escape)', function () {
        $fake = new FakeView();
        $date = new class {
            public function asHtml(): string
            {
                return 'l&#039;an 2000';
            }

            public function __toString(): string
            {
                return "l'an 2000";
            }
        };
        $resource = new class($date) {
            public function __construct(private object $date)
            {
            }

            public function displayTitle($default = null, $lang = null): string
            {
                return 'Title';
            }

            public function url(): string
            {
                return '/s/westafrica/item/1';
            }

            public function value(string $term, array $options = [])
            {
                return $term === 'dcterms:date' ? $this->date : null;
            }

            public function resourceName(): string
            {
                return 'items';
            }

            public function created()
            {
                return null;
            }
        };
        $html = $fake->render('common/linked-resources-table.phtml', [
            'rows' => [['resource' => $resource, 'relationLabel' => null]],
            'showRelation' => false,
            'valueLang' => null,
        ]);
        check(str_contains($html, 'l&#039;an 2000'), 'rendered date missing');
        check(!str_contains($html, '&amp;#039;'), 'rendered date was escaped a second time');
    });

    /** A browse-card resource whose values are keyed by term. */
    function fakeCardResource(array $values): object
    {
        return new class($values) {
            public function __construct(private array $values)
            {
            }

            public function value(string $term, array $options = [])
            {
                return $this->values[$term] ?? ($options['default'] ?? null);
            }

            public function displayTitle($default = null, $lang = null): string
            {
                return 'The display title';
            }

            public function displayDescription($default = null, $lang = null)
            {
                return null;
            }

            public function primaryMedia()
            {
                return null;
            }

            public function link($text, $action = null, array $attributes = []): string
            {
                $attrs = '';
                foreach ($attributes as $name => $value) {
                    $attrs .= ' ' . $name . '="' . htmlspecialchars((string) $value) . '"';
                }
                return '<a href="/item/1"' . $attrs . '>' . htmlspecialchars((string) $text) . '</a>';
            }
        };
    }

    test("resource cards use the site's browse heading property", function () {
        $render = static fn (array $vars): string => (new FakeView())->render('common/resource-card.phtml', $vars + [
            'isGrid' => true,
            'valueLang' => null,
            'liClass' => 'item',
            'decorationClass' => '',
            'bodyTerm' => null,
            'bodyTruncate' => '',
        ]);

        $withTerm = $render([
            'resource' => fakeCardResource(['bibo:shortTitle' => 'Short title']),
            'headingTerm' => 'bibo:shortTitle',
        ]);
        check(str_contains($withTerm, '>Short title</a>'), 'heading property not used');

        // A resource without the property gets core's placeholder, not a blank link.
        $missing = $render(['resource' => fakeCardResource([]), 'headingTerm' => 'bibo:shortTitle']);
        check(str_contains($missing, '>[Untitled]</a>'), 'missing heading value not defaulted');

        $noTerm = $render(['resource' => fakeCardResource(['bibo:shortTitle' => 'Short title']), 'headingTerm' => '']);
        check(str_contains($noTerm, '>The display title</a>'), 'title fallback lost');

        // An explicit heading still wins over the term.
        $explicit = $render([
            'resource' => fakeCardResource(['bibo:shortTitle' => 'Short title']),
            'headingTerm' => 'bibo:shortTitle',
            'heading' => 'Explicit',
        ]);
        check(str_contains($explicit, '>Explicit</a>'), 'explicit heading overridden');
    });

    test('ValueLanguages lists the locale, its primary language and the untagged value', function () {
        $vl = \OmekaTheme\Helper\ValueLanguages::class;
        same(['en-US', 'en_US', 'en', ''], $vl::fromLocale('en-US'));
        same(['en_US', 'en-US', 'en', ''], $vl::fromLocale('en_US'));
        same(['fr', ''], $vl::fromLocale('fr'));
        same([''], $vl::fromLocale(''));

        same(null, (new FakeView())->ValueLanguages(), 'no filter unless the site setting is on');
        $filtered = new FakeView([], ['filter_locale_values' => true]);
        $filtered->helpers['lang'] = static fn (): string => 'en-US';
        same(['en-US', 'en_US', 'en', ''], $filtered->ValueLanguages());
    });

    test('a locale-filtered values list keeps a linked title tagged with the primary language', function () {
        require_once __DIR__ . '/fake-omeka.php';
        $site = new \IwacThemeTest\Fixtures\Site(1, 'westafrica', 'IWAC', '', [], [], '');
        $linked = (new \IwacThemeTest\Fixtures\Resource($site, 'items', 990002, 'fallback'))
            ->with('dcterms:title', [new \IwacThemeTest\Fixtures\Value('The linked title', 'en')]);
        $values = valueRows(['dcterms:subject' => ['Subject', [\IwacThemeTest\Fixtures\Value::link($linked)], null]]);
        $view = new FakeView([], ['filter_locale_values' => true]);
        $view->helpers['lang'] = static fn (): string => 'en-US';
        $html = $view->render('common/resource-values.phtml', ['values' => $values, 'resource' => null]);
        check(str_contains($html, 'The linked title'), 'an en-tagged linked title printed as [Untitled] on an en-US site');
    });

    test('a locale-filtered card keeps a heading tagged with the primary language', function () {
        require_once __DIR__ . '/fake-omeka.php';
        $site = new \IwacThemeTest\Fixtures\Site(1, 'westafrica', 'IWAC', '', [], [], '');
        $item = (new \IwacThemeTest\Fixtures\Resource($site, 'items', 990001, 'fallback'))
            ->with('dcterms:title', [new \IwacThemeTest\Fixtures\Value('The English title', 'en')]);
        $render = static fn (?array $valueLang): string => (new FakeView())->render('common/resource-card.phtml', [
            'resource' => $item,
            'isGrid' => true,
            'valueLang' => $valueLang,
            'liClass' => 'item',
            'decorationClass' => '',
            'headingTerm' => 'dcterms:title',
            'bodyTerm' => null,
            'bodyTruncate' => '',
            'showThumbnail' => false,
        ]);
        // What core's own templates pass: the fake now drops the `en` value,
        // as Omeka 4.2.1 does, so the regression is visible here.
        check(str_contains($render(['en-US', '']), '>[Untitled]</a>'), 'fake does not match core language filtering');
        check(str_contains($render(\OmekaTheme\Helper\ValueLanguages::fromLocale('en-US')), '>The English title</a>'), 'en title dropped on an en-US site');
    });

    test('the linked-resources search form and feedback come from one partial (T-25)', function () {
        $fake = new FakeView([], [], ['page' => '2', 'resource_property' => 'items:3', 'lr_q' => 'old']);
        $fake->helpers['queryToHiddenInputs'] = static function (array $skip = []) use ($fake): string {
            $html = '';
            foreach ($fake->query as $name => $value) {
                if (!in_array($name, $skip, true)) {
                    $html .= '<input type="hidden" name="' . $name . '" value="' . $value . '">';
                }
            }
            return $html;
        };
        $form = $fake->render('common/linked-resources-search.phtml', [
            'part' => 'form', 'action' => '/item/1#resources-linked', 'inputId' => 'linked-resources-search',
            'searchName' => 'lr_q', 'searchValue' => 'Tabaski "1966"', 'label' => 'Search the linked resources by title',
            'skip' => ['lr_page', 'page', 'lr_q', 'lr_sort'],
            'sortId' => 'linked-resources-sort', 'sortName' => 'lr_sort', 'sortValue' => 'title-asc',
            'sortOptions' => ['date-desc' => 'Newest first', 'title-asc' => 'Title (A-Z)'],
        ]);
        check(str_contains($form, '<form class="linked-resources__query" method="get" action="/item/1#resources-linked" role="search">'), 'a GET form: it works without JavaScript');
        check(str_contains($form, 'id="linked-resources-search"') && str_contains($form, 'name="lr_q"'), 'input id/name');
        check(str_contains($form, 'value="Tabaski &quot;1966&quot;"'), 'the current search, escaped');
        check(str_contains($form, 'aria-label="Search the linked resources by title"'), 'input name');
        check(str_contains($form, 'class="linked-resources__search-input"'), 'the class linked-resources.js binds');
        check(str_contains($form, '<option value="title-asc" selected>'), 'the current order is selected');
        check(str_contains($form, 'name="resource_property" value="items:3"'), 'the relation filter rides along');
        check(!str_contains($form, 'name="page"') && !str_contains($form, 'value="old"'), 'a new search resets the page and replaces the old search');
        check(str_contains($form, '<button type="submit" class="linked-resources__apply">'), 'the no-JS submit');

        // The ledger: no select, and hidden fields that qualify the search.
        $ledger = $fake->render('common/linked-resources-search.phtml', [
            'part' => 'form', 'action' => '/item-set/2', 'inputId' => 'item-set-resources-search',
            'searchName' => 'property[title][text]', 'searchValue' => '', 'label' => 'Search the items in this set by title',
            'skip' => ['page', 'property[title][text]'], 'hidden' => ['property[title][type]' => 'in'],
        ]);
        check(!str_contains($ledger, '<select'), 'no sort without options');
        check(str_contains($ledger, 'name="property[title][type]" value="in" data-requires="property[title][text]"'), 'a qualifying field names the search it qualifies');

        $feedback = $fake->render('common/linked-resources-search.phtml', ['part' => 'feedback', 'noResults' => true, 'noResultsText' => 'None <here>']);
        check(str_contains($feedback, 'class="linked-resources__status" role="status"'), 'status region');
        check(str_contains($feedback, '<p>None &lt;here&gt;</p>'), 'empty state escaped');
        $found = $fake->render('common/linked-resources-search.phtml', ['part' => 'feedback', 'noResults' => false, 'noResultsText' => 'None']);
        check(!str_contains($found, 'linked-resources__no-results'), 'no empty state when the search found rows');
        // Both ledgers use it, and neither keeps its own copy.
        foreach (['common/linked-resources.phtml', 'omeka/site/item/browse.phtml'] as $template) {
            $source = (string) file_get_contents(ROOT . '/view/' . $template);
            same(2, substr_count($source, "partial('common/linked-resources-search'"), $template);
            check(!str_contains($source, 'linked-resources__search-input'), "$template still has its own copy");
        }
    });

    test('a stale page on a media relation is clamped before its rows are fetched', function () {
        // 26 media pointing here, 25 a page: page 3 does not exist.
        $resource = new class {
            public array $asked = [];

            public function id(): int
            {
                return 7;
            }

            public function resourceName(): string
            {
                return 'items';
            }

            public function subjectValueTotalCount($property = null, $resourceType = null, $siteId = null): int
            {
                return 26;
            }

            public function subjectValues($page = null, $perPage = null, $propertyId = null, $resourceType = null, $siteId = null): array
            {
                $this->asked[] = (int) $page;
                $media = new class {
                    public function displayTitle($default = null, $lang = null): string
                    {
                        return 'Plate 26';
                    }
                };
                return (int) $page === 2
                    ? [[['val' => new class($media) {
                        public function __construct(private object $media)
                        {
                        }

                        public function resource(): object
                        {
                            return $this->media;
                        }
                    }, 'property_label' => 'Subject', 'property_alternate_label' => null]]]
                    : [];
            }
        };
        $fake = new FakeView([], [], ['lr_page' => '3', 'resource_property' => 'media:3']);
        $fake->helpers['url'] = static fn ($route = null, array $params = [], array $options = [], bool $reuse = false): string
            => '/item/7?' . http_build_query($options['query'] ?? []);
        $fake->helpers['inlineScript'] = static fn () => new class {
            public function appendFile(string $src): self
            {
                return $this;
            }
        };
        $fake->render('common/linked-resources.phtml', [
            'objectResource' => $resource,
            'resourcePropertiesAll' => ['items' => [], 'item_sets' => [], 'media' => [['compound_id' => 'media:3', 'property_id' => 3, 'label' => 'Subject', 'label_is_translatable' => true, 'term' => 'dcterms:subject']]],
        ]);
        same([2], $resource->asked, 'rows fetched for the last page, not the stale one');
        $table = array_values(array_filter($fake->partials, static fn (array $p): bool => $p[0] === 'common/linked-resources-table'));
        same(1, count($table[0][1]['rows']), 'the table lists the row the pager promises');
        $pager = array_values(array_filter($fake->partials, static fn (array $p): bool => $p[0] === 'common/pagination'));
        same(2, $pager[0][1]['currentPage'] ?? null, 'the pager names the same page');
    });

    test('item browse delegates to the shared listing unless it is an item set', function () {
        $fake = new FakeView();
        $fake->render('omeka/site/item/browse.phtml', ['items' => ['a', 'b']]);
        same(1, count($fake->partials));
        [$name, $vars] = $fake->partials[0];
        same('common/resource-browse', $name);
        same(['a', 'b'], $vars['resources']);
        same('items', $vars['resourceName']);
        same('item', $vars['liClass']);
    });

    /** A site with the given page slugs; counts how often its pages are loaded. */
    function fakePagedSite(array $slugs, int &$loads, bool $throws = false): object
    {
        return new class($slugs, $loads, $throws) {
            public function __construct(private array $slugs, private int &$loads, private bool $throws)
            {
            }

            public function id(): int
            {
                return 1;
            }

            public function siteUrl(): string
            {
                return '/s/westafrica';
            }

            public function pages(): array
            {
                $this->loads++;
                if ($this->throws) {
                    throw new \RuntimeException('page API down');
                }
                return array_map(static fn (string $slug) => new class($slug) {
                    public function __construct(private string $slug)
                    {
                    }

                    public function slug(): string
                    {
                        return $this->slug;
                    }

                    public function title(): string
                    {
                        return ucfirst($this->slug);
                    }

                    public function siteUrl(): string
                    {
                        return '/s/westafrica/page/' . $this->slug;
                    }
                }, $this->slugs);
            }
        };
    }

    test('SitePageBySlug returns the first candidate the site has, loading pages once', function () {
        $loads = 0;
        $fake = new FakeView();
        $site = fakePagedSite(['index', 'parcourir', 'vue-d-ensemble'], $loads);
        $fake->helpers['currentSite'] = static fn () => $site;
        $lookup = $fake->helpers['SitePageBySlug'];

        same(['browse', 'parcourir'], \OmekaTheme\Helper\SitePageBySlug::BROWSE);
        same(['index'], \OmekaTheme\Helper\SitePageBySlug::INDEX);
        same(['collection-overview', 'vue-d-ensemble'], \OmekaTheme\Helper\SitePageBySlug::OVERVIEW);
        same('parcourir', $lookup(\OmekaTheme\Helper\SitePageBySlug::BROWSE)->slug());
        same('index', $lookup(\OmekaTheme\Helper\SitePageBySlug::INDEX)->slug());
        same(null, $lookup(['collection-overview']));
        same('vue-d-ensemble', $lookup(\OmekaTheme\Helper\SitePageBySlug::OVERVIEW, $site)->slug());
        same(1, $loads, 'pages should load once per site per request');
    });

    test('SitePageBySlug degrades to null when the page API fails', function () {
        $loads = 0;
        $fake = new FakeView();
        same(null, $fake->helpers['SitePageBySlug'](['browse'], fakePagedSite(['browse'], $loads, true)));
        $fake->helpers['currentSite'] = static fn () => null;
        same(null, $fake->helpers['SitePageBySlug'](['browse']));
    });

    test('breadcrumbs lead Home / Browse / current title', function () {
        $loads = 0;
        $fake = new FakeView();
        $site = fakePagedSite(['browse', 'index'], $loads);
        $fake->helpers['currentSite'] = static fn () => $site;
        $resource = new class {
            public function displayTitle($default = null, $lang = null): string
            {
                return 'Gala : le Chamci';
            }
        };
        $html = $fake->render('common/breadcrumbs.phtml', ['resource' => $resource]);
        preg_match_all('/<a href="([^"]+)">([^<]+)<\/a>/', $html, $links);
        same(['/s/westafrica', '/s/westafrica/page/browse'], $links[1]);
        same(['Home', 'Browse'], $links[2]);
        check(str_contains($html, '<span aria-current="page">Gala : le Chamci</span>'), 'current crumb missing');
    });

    test('BannerStats counts items and index records, and survives a failing API', function () {
        $queries = [];
        $fake = new FakeView();
        $fake->helpers['api'] = static function () use (&$queries) {
            return new class($queries) {
                public function __construct(private array &$queries)
                {
                }

                public function search(string $resource, array $query)
                {
                    $this->queries[] = $query;
                    $total = count($query['resource_class_id']) * 100;
                    return new class($total) {
                        public function __construct(private int $total)
                        {
                        }

                        public function getTotalResults(): int
                        {
                            return $this->total;
                        }
                    };
                }
            };
        };
        $stats = $fake->helpers['BannerStats']();
        same(1400, $stats['counts']['items']);
        same(500, $stats['counts']['index']);
        same(6, $stats['counts']['countries']);
        same(2, count($queries));
        foreach ($queries as $query) {
            // Public records only, and a count — never a page of results.
            same(true, $query['is_public']);
            same(0, $query['limit']);
        }

        $fake->helpers['api'] = static fn () => throw new \RuntimeException('database away');
        $previousLog = ini_set('error_log', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null');
        try {
            same(null, $fake->helpers['BannerStats']()['counts']);
        } finally {
            ini_set('error_log', (string) $previousLog);
        }
    });

    test('BannerStats reads the eight snapshot figures IwacVisualizations publishes, and survives a bad file', function () {
        // OMEKA_PATH is only read by BannerStats, and this runs after the
        // counts test above, so defining it here changes nothing else.
        $root = sys_get_temp_dir() . '/iwac-theme-banner-' . getmypid();
        @mkdir($root . '/files/iwac-visualizations', 0777, true);
        if (!defined('OMEKA_PATH')) {
            define('OMEKA_PATH', $root);
        }
        $snapshot = OMEKA_PATH . '/files/iwac-visualizations/collection-overview.json';
        file_put_contents($snapshot, json_encode([
            'summary' => [
                'newspapers' => 41, 'references_count' => 1200, 'total_words' => 9876543,
                'total_pages' => 34567, 'unique_sources' => 88, 'document_types' => 7,
                'audiovisual_minutes' => 1234.5, 'languages' => 5,
                'not_a_banner_figure' => 1, 'total_articles' => 'n/a',
            ],
            'timeline' => [['year' => 1990, 'count' => 3]],
        ]));
        $fake = new FakeView();
        $fake->helpers['api'] = static fn () => throw new \RuntimeException('not under test');
        $previousLog = ini_set('error_log', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null');
        try {
            same([
                'newspapers' => 41, 'references_count' => 1200, 'total_words' => 9876543,
                'total_pages' => 34567, 'unique_sources' => 88, 'document_types' => 7,
                'audiovisual_minutes' => 1234.5, 'languages' => 5,
            ], $fake->helpers['BannerStats']()['summary']);

            file_put_contents($snapshot, '{"summary": ');
            same(null, $fake->helpers['BannerStats']()['summary']);
        } finally {
            ini_set('error_log', (string) $previousLog);
            @unlink($snapshot);
            if (OMEKA_PATH === $root) {
                @rmdir($root . '/files/iwac-visualizations');
                @rmdir($root . '/files');
                @rmdir($root);
            }
        }
    });

    test('the citation panel names its subject: an item, or a page for a webpage record', function () {
        $fake = new FakeView();
        $citation = static fn (string $kind): array => [
            'record' => ['id' => 11, 'kind' => $kind],
            'defaultStyle' => 'chicago',
            'styles' => ['chicago' => ['label' => 'Chicago', 'html' => 'Madore, Frédérick. “Hadj au Burkina Faso.”']],
            'downloads' => [['label' => 'BibTeX', 'url' => 'https://islam.zmo.de/cite/page/11/bibtex']],
            'zoteroRdf' => null,
        ];

        $page = $fake->render('common/citation.phtml', ['citation' => $citation('webpage')]);
        check(str_contains($page, '>How to cite this page</h2>'), 'a webpage record is headed as a page');
        check(str_contains($page, 'href="https://islam.zmo.de/cite/page/11/bibtex"'), 'the page downloads are linked');
        check(!str_contains($page, 'Zotero RDF'), 'a page offers no Zotero RDF link');

        $item = $fake->render('common/citation.phtml', ['citation' => $citation('newspaper')]);
        check(str_contains($item, '>How to cite this item</h2>'), 'any other kind is headed as an item');
    });

    test('web archive block: h2 section head, player sized by the stylesheet', function () {
        $fake = new FakeView();
        $sink = new class {
            public function __call(string $name, array $args)
            {
                return $this;
            }
        };
        $fake->helpers['headLink'] = static fn () => $sink;
        $fake->helpers['headScript'] = static fn () => $sink;
        $fake->helpers['translatePlural'] = static fn (string $one, string $many, int $n): string => $n === 1 ? $one : $many;
        $media = static fn (int $id, string $type) => new class($id, $type) {
            public function __construct(private int $id, private string $type)
            {
            }

            public function id(): int
            {
                return $this->id;
            }

            public function mediaType(): string
            {
                return $this->type;
            }

            public function mediaData(): array
            {
                return [];
            }

            public function originalUrl(): string
            {
                return '/files/original/' . $this->id . '.wacz';
            }
        };
        $item = new class([$media(1, 'image/jpeg'), $media(2, 'application/wacz'), $media(3, 'application/warc')]) {
            public function __construct(private array $media)
            {
            }

            public function media(): array
            {
                return $this->media;
            }
        };

        $html = $fake->render('common/resource-page-block-layout/web-archive.phtml', ['resource' => $item]);
        same(2, substr_count($html, '<replay-web-page'), 'one player per wacz/warc capture');
        check((bool) preg_match('/<h2 class="web-archive__heading">\s*Archived web pages\s*<\/h2>/', $html), 'section head is not an h2');
        check(!str_contains($html, 'style='), 'inline style on the player');
        same(2, substr_count($html, 'class="web-archive__player"'));

        $none = new class {
            public function media(): array
            {
                return [];
            }
        };
        same('', trim($fake->render('common/resource-page-block-layout/web-archive.phtml', ['resource' => $none])));
    });

    test('MediaKind assigns each media to one block: web archive, then YouTube, else the viewer', function () {
        $kind = \OmekaTheme\Helper\MediaKind::class;
        $media = static fn (string $type, string $renderer) => new class($type, $renderer) {
            public function __construct(private string $type, private string $renderer)
            {
            }

            public function mediaType(): string
            {
                return $this->type;
            }

            public function renderer(): string
            {
                return $this->renderer;
            }
        };
        same($kind::VIEWER, $kind::classify($media('image/jpeg', 'file')), 'a JPEG goes to the viewer');
        same($kind::VIEWER, $kind::classify($media('application/pdf', 'file')), 'a PDF goes to the viewer');
        same($kind::WEB_ARCHIVE, $kind::classify($media('application/wacz', 'file')), 'a WACZ goes to the web archive block');
        same($kind::WEB_ARCHIVE, $kind::classify($media('application/warc', 'file')), 'a WARC goes to the web archive block');
        same($kind::VIDEO, $kind::classify($media('', 'youtube')), 'a youtube-rendered media goes to the video block');
        same($kind::VIEWER, $kind::classify($media('', 'oembed')), 'oEmbed has no block of its own yet');
        same($kind::VIEWER, $kind::classify(new class {
        }), 'a media answering neither question falls to the viewer');
        same($kind::VIDEO, (new FakeView())->MediaKind($media('', 'youtube')), 'registered under its exact name');
    });

    test('the three media blocks partition an item\'s media: each is rendered by exactly one', function () {
        $fake = new FakeView();
        $sink = new class {
            public function __call(string $name, array $args)
            {
                return $this;
            }
        };
        $fake->helpers['headLink'] = static fn () => $sink;
        $fake->helpers['headScript'] = static fn () => $sink;
        $fake->helpers['translatePlural'] = static fn (string $one, string $many, int $n): string => $n === 1 ? $one : $many;
        // What core gives each block to print: the stored file's URL (what the
        // web archive player loads), the renderer's markup (what core's media
        // embed prints) and, for a YouTube ingest, the video id in mediaData.
        $media = static fn (int $id, string $type, string $renderer, array $data = []) => new class($id, $type, $renderer, $data) {
            public function __construct(private int $id, private string $type, private string $renderer, private array $data)
            {
            }

            public function id(): int
            {
                return $this->id;
            }

            public function mediaType(): string
            {
                return $this->type;
            }

            public function renderer(): string
            {
                return $this->renderer;
            }

            public function mediaData(): array
            {
                return $this->data;
            }

            public function originalUrl(): ?string
            {
                return $this->renderer === 'file' ? '/files/original/media-' . $this->id . '.bin' : null;
            }

            public function value(string $term, array $options = [])
            {
                return $options['default'] ?? null;
            }

            public function render(array $options = []): string
            {
                return $this->renderer === 'youtube'
                    ? '<div class="media-render youtube"><iframe src="https://www.youtube.com/embed/' . ($this->data['id'] ?? '') . '"></iframe></div>'
                    : '<div class="media-render file"><a href="/files/original/media-' . $this->id . '.bin">media-' . $this->id . '</a></div>';
            }
        };
        $item = static fn (array $media) => new class($media) {
            public function __construct(private array $media)
            {
            }

            public function media(): array
            {
                return $this->media;
            }

            public function displayTitle($default = null): string
            {
                return 'Prêche du vendredi';
            }
        };
        $fake->helpers['partial'] = static fn (string $name, array $vars = []): string => $fake->render($name . '.phtml', $vars);
        $templates = ['media-embeds', 'web-archive', 'video-embeds'];
        $render = static function (object $resource) use ($fake, $templates): array {
            $blocks = [];
            foreach ($templates as $block) {
                $blocks[$block] = $fake->render("common/resource-page-block-layout/$block.phtml", ['resource' => $resource]);
            }
            return $blocks;
        };

        $blocks = $render($item([
            $media(1, 'image/jpeg', 'file'),
            $media(2, 'application/wacz', 'file'),
            $media(3, '', 'youtube', ['id' => 'R3-2MuTCi7k']),
        ]));
        $owners = static fn (string $marker): array => array_keys(array_filter($blocks, static fn (string $html): bool => str_contains($html, $marker)));
        same(['media-embeds'], $owners('media-1'), 'the JPEG');
        same(['web-archive'], $owners('media-2'), 'the WACZ');
        same(['video-embeds'], $owners('R3-2MuTCi7k'), 'the YouTube media');

        // Without the WebArchive module (assetUrl() is null for an inactive
        // module), the capture falls back to core's embed instead of vanishing.
        $withoutModule = clone $fake;
        $withoutModule->helpers['assetUrl'] = static fn (string $file, $module = null): ?string
            => $module === 'WebArchive' ? null : '/themes/IWAC-theme/asset/' . $file;
        $withoutModule->helpers['MediaKind'] = (new \OmekaTheme\Helper\MediaKind())->setView($withoutModule);
        $orphan = $item([$media(2, 'application/wacz', 'file')]);
        same('', trim($withoutModule->render('common/resource-page-block-layout/web-archive.phtml', ['resource' => $orphan])), 'no player without the module');
        check(str_contains($withoutModule->render('common/resource-page-block-layout/media-embeds.phtml', ['resource' => $orphan]), 'media-2'),
            'the capture is left to the media embed');

        // A broken YouTube ingest (no video id) is claimed by the video block
        // and dropped there: it renders nowhere, rather than as core's frame.
        foreach ($render($item([$media(4, '', 'youtube')])) as $block => $html) {
            same('', trim($html), "$block: a YouTube media without an id");
        }

        // Omeka requires a theme helper's file the first time it is fetched,
        // so no template may name the class before fetching it (FakeView loads
        // every helper eagerly and would not notice).
        foreach ($templates as $block) {
            $source = (string) file_get_contents(ROOT . "/view/common/resource-page-block-layout/$block.phtml");
            $fetch = strpos($source, "\$this->plugin('MediaKind')");
            check($fetch !== false, "$block: does not fetch the MediaKind helper");
            $static = strpos($source, 'Helper\\MediaKind::');
            check($static === false || $static > $fetch, "$block: names MediaKind before fetching it");
        }
    });

    test('the footer gathers childless menu entries into one column of links (T-23)', function () {
        $menuHtml = '<ul class="navigation"><li><a href="/p/parcourir">Parcourir</a><ul><li><a href="/p/benin">Bénin</a></li></ul></li>'
            . '<li><a href="/p/references">Références</a></li><li class="active"><a href="/p/index">Index</a></li>'
            . '<li><a href="/p/expositions">Expositions</a><ul><li><a href="/p/hadj">Hadj</a></li></ul></li>'
            . '<li><a href="/p/a-propos">À propos</a></li></ul>';
        $html = (new FakeView(['footer_menu' => '1']))->render('common/footer.phtml', ['site' => fakeMenuSite($menuHtml)]);
        preg_match('/<nav class="main-footer__menu main-footer__menu--sitemap"[^>]*>(.*?)<\/nav>/s', $html, $nav);
        $menu = $nav[1] ?? '';
        // One links column, standing where Références stood, holding the three childless entries.
        check(str_contains($menu, '<li class="main-footer__menu-links"><ul><li><a href="/p/references">Références</a></li><li class="active"><a href="/p/index">Index</a></li><li><a href="/p/a-propos">À propos</a></li></ul></li>'), 'childless entries not grouped: ' . $menu);
        check(strpos($menu, 'Parcourir') < strpos($menu, 'main-footer__menu-links') && strpos($menu, 'main-footer__menu-links') < strpos($menu, 'Expositions'), 'column out of place');
        same(1, substr_count($menu, 'Bénin'), 'nested entries kept as they were');
        check(str_contains($html, 'main-footer__top-container--sitemap'), 'the band takes the sitemap layout');
    });

    test('a footer menu with no sub-pages is a row of section links, printed as rendered', function () {
        $fm = \OmekaTheme\Helper\FooterMenu::class;
        $flat = '<ul class="navigation"><li><a href="/p/parcourir">Parcourir</a></li><li class="active"><a href="/p/index">Index</a></li></ul>';
        same(['html' => $flat, 'layout' => 'index'], $fm::arrange($flat));
        // Every entry a parent: columns, and nothing to gather.
        $parents = '<ul class="navigation"><li><a href="/p/a">A</a><ul><li><a href="/p/b">B</a></li></ul></li></ul>';
        same(['html' => $parents, 'layout' => 'sitemap'], $fm::arrange($parents));
        // Nothing rendered, or not a list: returned untouched.
        same(['html' => '', 'layout' => 'index'], $fm::arrange(''));
        same(['html' => '<p>x</p>', 'layout' => 'index'], $fm::arrange('<p>x</p>'));
        same(['html' => '', 'layout' => 'index'], (new FakeView())->FooterMenu(null));

        $html = (new FakeView(['footer_menu' => '1', 'footer_menu_depth' => '1']))->render('common/footer.phtml', ['site' => fakeMenuSite($flat)]);
        check(str_contains($html, 'main-footer__top-container--index'), 'the band takes the index layout');
        check(str_contains($html, '<nav class="main-footer__menu main-footer__menu--index" aria-label="Footer">'), 'the menu is a named navigation landmark');
        check(!str_contains($html, 'main-footer__menu-links'), 'a flat menu is not regrouped');
    });

    test('footer social links print only http(s) addresses', function () {
        $fm = \OmekaTheme\Helper\FooterMenu::class;
        same('https://bsky.app/profile/iwac', $fm::webUrl(' https://bsky.app/profile/iwac '));
        same('http://example.org/x', $fm::webUrl('http://example.org/x'));
        same('HTTPS://EXAMPLE.ORG', $fm::webUrl('HTTPS://EXAMPLE.ORG'));
        same(null, $fm::webUrl('javascript:alert(1)'));
        same(null, $fm::webUrl('JavaScript://example.org/%0Aalert(1)'));
        same(null, $fm::webUrl('data:text/html,<script>alert(1)</script>'));
        same(null, $fm::webUrl('//example.org/protocol-relative'));
        same(null, $fm::webUrl('https://'));
        same(null, $fm::webUrl('https://exa mple.org'));
        same(null, $fm::webUrl(''));
        same(null, $fm::webUrl(null));

        $menuCalls = [];
        $html = (new FakeView([
            'facebook_url' => 'javascript:alert(1)',
            'bluesky_url' => 'https://bsky.app/profile/iwac',
        ]))->render('common/footer.phtml', ['site' => fakeSite($menuCalls)]);
        check(!str_contains($html, 'javascript'), 'a javascript: setting reached an href');
        check(str_contains($html, 'aria-label="Bluesky"') && !str_contains($html, 'aria-label="Facebook"'), 'only the valid link is printed');
    });

    test('the footer closes on the site wordmark, and has no menu landmark without a menu', function () {
        $menuCalls = [];
        $html = (new FakeView(['footer_site_info' => '<p>About</p>']))->render('common/footer.phtml', ['site' => fakeSite($menuCalls)]);
        check(str_contains($html, '<p class="main-footer__title"><a href="/s/westafrica">Islam West Africa Collection</a></p>'), 'wordmark missing');
        check(!str_contains($html, '<nav'), 'an empty nav landmark');
        check(str_contains($html, 'main-footer__top-container--no-menu'), 'no-menu layout');
        same([], $menuCalls, 'the menu is not rendered when the setting is off');
    });

    test('partner logos link in the page language where the partner has one, and say so where not (T-23)', function () {
        $menuCalls = [];
        $render = static function (string $locale) use (&$menuCalls): string {
            $fake = new FakeView(['footer_site_info' => '<p>About</p>']);
            $fake->helpers['lang'] = static fn (): string => $locale;
            return $fake->render('common/footer.phtml', ['site' => fakeSite($menuCalls)]);
        };
        $french = $render('fr');
        // No partner publishes French: English pages, marked hreflang="en"; the Senate is German only.
        check(str_contains($french, 'href="https://www.zmo.de/en" hreflang="en"'), 'ZMO on the French site');
        check(str_contains($french, 'href="https://www.berlin.de/sen/wgp/" hreflang="de"'), 'Senate is German');
        $english = $render('en_US');
        check(str_contains($english, 'href="https://www.zmo.de/en" target="_blank"'), 'no hreflang where it matches the page');
        same(4, substr_count($english, 'class="main-footer__logo"'));
    });

    test('social links are named with each network\'s own spelling', function () {
        $menuCalls = [];
        $fake = new FakeView([
            'youtube_url' => 'https://www.youtube.com/@iwac',
            'linkedin_url' => 'https://www.linkedin.com/company/zmo',
        ]);
        $html = $fake->render('common/footer.phtml', ['site' => fakeSite($menuCalls)]);
        check(str_contains($html, 'aria-label="YouTube"'), 'YouTube label');
        check(str_contains($html, 'aria-label="LinkedIn"'), 'LinkedIn label');
        check(!str_contains($html, '<!--'), 'HTML comments shipped in the footer');
    });

    test('pagination groups its figures with a narrow no-break space', function () {
        $fake = new FakeView();
        $fake->helpers['hyperlink'] = static fn ($text, $url, array $attrs = []): string => '<a href="' . $url . '"></a>';
        $fake->helpers['queryToHiddenInputs'] = static fn (...$args): string => '';
        $html = $fake->render('common/pagination.phtml', [
            'totalCount' => 12345,
            'offset' => 1000,
            'perPage' => 25,
            'currentPage' => 41,
            'pageCount' => 494,
            'firstPageUrl' => '?page=1',
            'lastPageUrl' => '?page=494',
            'previousPageUrl' => '?page=40',
            'nextPageUrl' => '?page=42',
        ]);
        $nnbsp = "\u{202F}";
        check(str_contains($html, "1{$nnbsp}001–1{$nnbsp}025 of 12{$nnbsp}345"), 'row count not grouped');
        check(str_contains($html, 'of 494'), 'page count missing');
        // The page field stays a plain number a reader can type over.
        check(str_contains($html, 'value="41"'), 'page input value altered');
        check(str_contains($html, 'inputmode="numeric"'), 'a phone gets its letter keyboard for a page number');
        // Hyperlink's fake prints no class, so read the four targets in order.
        preg_match_all('/<a href="([^"]+)"/', $html, $links);
        same(['?page=1', '?page=40', '?page=42', '?page=494'], $links[1]);
    });

    test('the Linked resources block pages through lr_page, never the ledger\'s page (regression: shared ?page=)', function () {
        $resource = static fn (string $name): object => new class($name) {
            public function __construct(private string $name)
            {
            }

            public function resourceName(): string
            {
                return $this->name;
            }
        };
        $paging = static fn (string $name, array $query): array => (new FakeView([], [], $query))->helpers['LinkedResourcesPaging']($resource($name));

        // On an item set's page, ?page= is the ledger's: never read, never dropped.
        $set = $paging('item_sets', ['page' => '2', 'sort_by' => 'title']);
        same(1, $set['page'], "the ledger's page 2 must not turn the block");
        same(['page' => '2', 'sort_by' => 'title'], $set['query'], "the ledger's page rides along in the block's URLs");
        same(['lr_page'], $set['drop']);
        same(3, $paging('item_sets', ['page' => '2', 'lr_page' => '3'])['page']);

        // Where the block is the only listing, a pre-rename ?page= still lands —
        // and is dropped from the URLs it builds, lr_page winning when both are there.
        foreach (['items', 'media'] as $name) {
            $item = $paging($name, ['page' => '3', 'resource_property' => 'items:5-86']);
            same(3, $item['page'], "$name: legacy ?page=");
            same(['resource_property' => 'items:5-86'], $item['query'], "$name: retired page dropped, filter kept");
            same(['lr_page', 'page'], $item['drop'], $name);
            same(2, $paging($name, ['page' => '3', 'lr_page' => '2'])['page'], "$name: lr_page wins");
        }

        foreach (['abc', '0', '-4', ['2']] as $hostile) {
            same(1, $paging('items', ['lr_page' => $hostile])['page'], 'lr_page=' . var_export($hostile, true));
        }
        foreach (['9999999999999999999', '1e1000'] as $huge) {
            same(1000000, $paging('items', ['lr_page' => $huge])['page'], "lr_page=$huge must not overflow the row offset");
        }
        same(['lr_page', 'resource_property', 'lr_q', 'lr_sort'], $paging('items', [])['params'], 'the root names its state for linked-resources.js');

        // The search and the sort: normalised, never trusted.
        $state = $paging('items', ['lr_q' => "  Côte \t d'Ivoire ", 'lr_sort' => 'title-desc', 'resource_property' => 'items:3-86']);
        same("Côte d'Ivoire", $state['q'], 'whitespace collapsed');
        same('title-desc', $state['sortKey']);
        same('items:3-86', $state['resourceProperty']);
        same(100, mb_strlen($paging('items', ['lr_q' => str_repeat('é', 300)])['q']), 'a search is cut at 100 characters');
        foreach ([['lr_q' => ['x']], ['lr_sort' => 'id; DROP'], ['lr_sort' => ['date-asc']], ['resource_property' => ['items:3']]] as $hostile) {
            $state = $paging('items', $hostile);
            same(['', 'date-desc', null], [$state['q'], $state['sortKey'], $state['resourceProperty']], var_export($hostile, true));
        }
    });

    test('a page of linked items is loaded by id, in the order asked for, never through the shared paginator', function () {
        $api = new class {
            /** @var list<array> */
            public array $asked = [];

            public function search(string $resource, array $query): object
            {
                $this->asked[] = [$resource, $query];
                // Core answers in id order, without what the reader may not see: here 8.
                return new class {
                    public function getContent(): array
                    {
                        return array_map(static fn (int $id): object => new class($id) {
                            public function __construct(private int $id)
                            {
                            }

                            public function id(): int
                            {
                                return $this->id;
                            }
                        }, [3, 5, 9]);
                    }
                };
            }
        };
        $fake = new FakeView();
        $fake->helpers['api'] = static fn (): object => $api;
        $linked = $fake->LinkedResourcesQuery();
        same([5, 9, 3], array_map(static fn (object $item): int => $item->id(), $linked->items([5, 8, 9, 3])));
        same([['items', ['id' => [5, 8, 9, 3]]]], $api->asked, "page/per_page reconfigure core's one Omeka\\Paginator — the ledger's pager");
        same([], $linked->items([]));
        same(1, count($api->asked), 'no ids is no condition to core: it would list the whole collection');
    });

    test('the linked items are paged from one list of ids, a page past the last being the last', function () {
        $render = static function (array $query, array $ids): array {
            $linked = new class($ids) {
                /** @var list<array> */
                public array $asked = [];

                public function __construct(private array $ids)
                {
                }

                public function itemIds(object $resource, int $propertyId, string $q, string $sortKey, ?int $siteId = null): array
                {
                    $this->asked[] = [$propertyId, $q, $sortKey, $siteId];
                    return $propertyId || $q !== '' ? array_slice($this->ids, 0, 30) : $this->ids;
                }

                public function items(array $ids): array
                {
                    return array_map(static fn (int $id): object => new class($id) {
                        public function __construct(public int $id)
                        {
                        }

                        public function values(): array
                        {
                            return [];
                        }
                    }, $ids);
                }
            };
            $fake = new FakeView([], ['exclude_resources_not_in_site' => '1'], $query);
            $fake->helpers['LinkedResourcesQuery'] = static fn (): object => $linked;
            $fake->helpers['currentSite'] = static fn (): object => new class {
                public function id(): int
                {
                    return 2;
                }
            };
            $fake->helpers['url'] = static fn (...$args): string => '/item/7';
            $fake->helpers['inlineScript'] = static fn (): object => new class {
                public function appendFile(string $src): void
                {
                }
            };
            $html = $fake->render('common/linked-resources.phtml', [
                'objectResource' => new class {
                    public function id(): int
                    {
                        return 7;
                    }

                    public function resourceName(): string
                    {
                        return 'items';
                    }
                },
                'resourcePropertiesAll' => ['items' => [['compound_id' => 'items:3-0', 'property_id' => 3, 'label' => 'Subject', 'label_is_translatable' => true, 'term' => 'dcterms:subject']], 'item_sets' => [], 'media' => []],
            ]);
            $vars = array_column($fake->partials, 1, 0);
            preg_match_all('/facet-count">(\d+)</', $html, $all);
            return [
                array_map(static fn (array $row): int => $row['resource']->id, $vars['common/linked-resources-table']['rows'] ?? []),
                $vars['common/pagination']['currentPage'] ?? null,
                (int) $all[1][0],
                $linked->asked,
            ];
        };
        $ids = range(160, 101);
        same([range(135, 111), 2, 60, [[0, '', 'date-desc', 2]]], $render(['lr_page' => '2'], $ids), 'the second page of 60');
        same([range(110, 101), 3, 60, [[0, '', 'date-desc', 2]]], $render(['lr_page' => '99'], $ids), 'a page past the last');
        same([[], null, 0, [[0, '', 'date-desc', 2]]], $render(['lr_page' => '5'], []), 'nothing to list');
        // Filtered, the list is counted again without the filter, for the "All" chip.
        [$rows, $current, $all, $asked] = $render(['resource_property' => 'items:3', 'lr_sort' => 'date-asc', 'lr_page' => '2'], $ids);
        same([range(135, 131), 2, 60], [$rows, $current, $all]);
        same([[3, '', 'date-asc', 2], [0, '', 'title-asc', 2]], $asked);
        same([0, 'gala', 'date-desc', 2], $render(['lr_q' => 'gala'], $ids)[3][0]);
    });

    test('the pager form writes the parameter its caller names (default: page)', function () {
        $skipped = [];
        $render = static function (array $extra) use (&$skipped): string {
            $fake = new FakeView();
            $fake->helpers['hyperlink'] = static fn ($text, $url, array $attrs = []): string => '<a href="' . $url . '"></a>';
            $fake->helpers['queryToHiddenInputs'] = static function (array $skip = []) use (&$skipped): string {
                $skipped = $skip;
                return '';
            };
            return $fake->render('common/pagination.phtml', $extra + [
                'totalCount' => 60, 'offset' => 25, 'perPage' => 25, 'currentPage' => 2, 'pageCount' => 3,
                'previousPageUrl' => '?p=1', 'nextPageUrl' => '?p=3', 'firstPageUrl' => '?p=1', 'lastPageUrl' => '?p=3',
            ]);
        };
        // Core's pagination() helper passes no $pageParam: the page's own listing.
        check(str_contains($render([]), 'name="page" class="page-input-top"'), 'default page field');
        same(['page', 'sort_by_default', 'sort_order_default'], $skipped);
        $block = $render(['pageParam' => 'lr_page', 'dropParams' => ['lr_page', 'page']]);
        check(str_contains($block, 'name="lr_page" class="page-input-top"'), 'the block\'s page field');
        check(!str_contains($block, 'name="page"'), 'the block\'s form must not write the ledger\'s page');
        same(['lr_page', 'lr_page', 'page', 'sort_by_default', 'sort_order_default'], $skipped);
    });

    test('a form keeps the sort the reader chose, never the default core wrote into the query', function () {
        $names = static function (array $query): array {
            $kept = [];
            $fake = new FakeView([], [], $query);
            $fake->helpers['queryToHiddenInputs'] = static function (array $skip = []) use ($query, &$kept): string {
                $kept = array_keys(array_diff_key($query, array_flip($skip)));
                return '';
            };
            $fake->QueryInputs(['page']);
            return $kept;
        };
        // /item?fulltext_search=hadj as SetBrowseDefaults leaves it (regression:
        // Go re-sorted the relevance ranking by the site's default).
        $default = ['fulltext_search' => 'hadj', 'page' => '1', 'sort_by_default' => '', 'sort_order_default' => '', 'sort_by' => 'title', 'sort_order' => 'asc'];
        same(['fulltext_search'], $names($default));
        same(['fulltext_search', 'sort_by', 'sort_order'], $names(['fulltext_search' => 'hadj', 'page' => '1', 'sort_by' => 'title', 'sort_order' => 'asc']));
        $resource = new class {
            public function resourceName(): string
            {
                return 'item_sets';
            }
        };
        same(['fulltext_search' => 'hadj', 'page' => '1'], (new FakeView([], [], $default))->LinkedResourcesPaging($resource)['query'], "the block's own links drop it too");
    });

    test('a card shows the description in the page language, and marks one that is not', function () {
        require_once __DIR__ . '/fake-omeka.php';
        $value = static fn (string $text, string $lang = ''): object => new \IwacThemeTest\Fixtures\Value($text, $lang);
        $site = new \IwacThemeTest\Fixtures\Site(1, 'westafrica', 'IWAC', '', [], [], '');
        $body = static function (array $values, ?array $valueLang = null, ?string $term = null, array $more = []) use ($site): ?array {
            $item = (new \IwacThemeTest\Fixtures\Resource($site, 'items', 990003, 'x'))->with($term ?? 'dcterms:description', $values);
            foreach ($more as $name => $list) {
                $item->with($name, $list);
            }
            return (new FakeView())->CardText($item, $term, $valueLang);
        };
        $fr = $value('Le texte', 'fr');
        $en = $value('The text', 'en');
        same(['text' => 'The text', 'attributes' => []], $body([$fr, $en]), 'the English one, though the French is stored first');
        same(['text' => 'Le texte', 'attributes' => ['lang' => 'fr', 'dir' => 'auto']], $body([$fr]), 'the only one, marked');
        same('Untagged', $body([$fr, $value('Untagged')])['text'], 'untagged before a foreign one');
        same('Le texte', $body([$fr], ['en', ''])['text'], 'a description falls back past the locale filter, as core does');
        same(null, $body([$fr], ['en', ''], 'bibo:abstract'), "the site's own body property does not");
        same('The text', $body([$fr, $en], ['en', ''], 'bibo:abstract')['text']);
        same(null, $body([]));
    });

    test('the pager under a listing core does not paginate counts every row (regression: 1–25 of 134)', function () {
        require_once __DIR__ . '/fake-omeka.php';
        $site = new \IwacThemeTest\Fixtures\Site(1, 'westafrica', 'IWAC', '', [], [], '');
        $counts = static function (int $listed) use ($site): string {
            $request = new \IwacThemeTest\Fixtures\Request($site, '/s/westafrica/item-set', []);
            $view = \IwacThemeTest\Fixtures\siteView($request, [
                'themeSettings' => [], 'siteSettings' => [], 'lang' => 'en', 'site' => $site, 'blocks' => [],
                'catalog' => \IwacThemeTest\Fixtures\Catalog::english(), 'browse' => [30, 1, 25],
                'searchUrl' => '/s/westafrica/page/search',
            ]);
            $sets = array_map(static fn (int $id): object => new \IwacThemeTest\Fixtures\Resource($site, 'item_sets', 990100 + $id, "Set $id"), range(1, $listed));
            $html = $view->render('omeka/site/item-set/browse.phtml', ['itemSets' => $sets]);
            preg_match('~\d+–\d+ of \d+~u', $html, $found);
            return $found[0] ?? $html;
        };
        same('1–30 of 30', $counts(30), 'core sends every item set at once');
        same('1–25 of 30', $counts(25), 'a listing it does paginate');
    });

    test('a record with nothing but its title prints no empty value list', function () {
        $values = ['dcterms:title' => ['property' => fakeProperty('Title'), 'alternate_label' => null, 'values' => [fakeValue('x')]]];
        same('', trim((new FakeView())->render('common/resource-values.phtml', ['values' => $values, 'resource' => null])));
    });

    test('TypeName says the shared name of a class, in the page language', function () {
        $record = static fn (string $term, array $sets = []): object => new class($term, $sets) {
            public function __construct(private string $term, private array $sets)
            {
            }

            public function resourceClass(): object
            {
                return new class($this->term) {
                    public function __construct(private string $term)
                    {
                    }

                    public function term(): string
                    {
                        return $this->term;
                    }
                };
            }

            public function displayResourceClassLabel(): string
            {
                return 'Vocabulary label';
            }

            public function itemSets(): array
            {
                return array_map(static fn (int $id): object => new class($id) {
                    public function __construct(private int $id)
                    {
                    }

                    public function id(): int
                    {
                        return $this->id;
                    }
                }, $this->sets);
            }
        };
        $en = new FakeView();
        $fr = new FakeView();
        $fr->helpers['lang'] = static fn (): string => 'fr';
        same(['News article', 'Article de presse'], [$en->TypeName($record('bibo:Article')), $fr->TypeName($record('bibo:Article'))]);
        // Not « Vérification », which is how core translates "Review".
        same('Compte rendu', $fr->TypeName($record('fabio:BookReview')));
        same('Subject', $en->TypeName($record('fabio:AuthorityFile', [5])));
        same('Authority record', $en->TypeName($record('fabio:AuthorityFile', [5, 267, 9])));
        same('Vocabulary label', $en->TypeName($record('fabio:Unlisted')));
        same('', $en->TypeName(null));
        foreach (\OmekaTheme\Helper\TypeName::names() as $term => $entry) {
            check(is_int($entry['class'] ?? null) && ($entry['en'] ?? '') !== '' && ($entry['fr'] ?? '') !== '', "$term: class id and both names");
        }
    });

    test('VideoEmbed plays on the cookie-less host, with the clip bounds', function () {
        $source = [\OmekaTheme\Helper\VideoEmbed::class, 'source'];
        same('https://www.youtube-nocookie.com/embed/R3-2MuTCi7k', $source(['id' => 'R3-2MuTCi7k']));
        same('https://www.youtube-nocookie.com/embed/x?start=0&end=9', $source(['id' => 'x', 'start' => 0, 'end' => 9]));
        same(null, $source([]));
    });

    test('a YouTube media plays cookie-less on its own page too, and a broken one prints nothing', function () {
        require_once __DIR__ . '/fake-omeka.php';
        $site = new \IwacThemeTest\Fixtures\Site(1, 'westafrica', 'IWAC', '', [], [], '');
        $item = new \IwacThemeTest\Fixtures\Resource($site, 'items', 990004, 'Le hadj 2026');
        $render = static function (string $id) use ($site, $item): string {
            $fake = new FakeView();
            $fake->helpers['partial'] = static fn (string $name, array $vars = []): string => $fake->render($name . '.phtml', $vars);
            $media = (new \IwacThemeTest\Fixtures\Resource($site, 'media', 990005, ''))->of($item)->youtube($id);
            return $fake->render('common/resource-page-block-layout/media-render.phtml', ['resource' => $media]);
        };
        $html = $render('R3-2MuTCi7k');
        check(str_contains($html, 'youtube-nocookie.com/embed/R3-2MuTCi7k'), $html);
        check(!str_contains($html, 'www.youtube.com'), 'core\'s frame is still there');
        check(str_contains($html, 'title="YouTube video: Le hadj 2026"'), 'the frame is named after the item');
        same('', trim($render('')));
    });

    test('asset images never take their alt text from the filename', function () {
        $fake = new FakeView();
        $fake->helpers['thumbnail'] = static fn ($asset, $type, array $attrs = []): string => '<img alt="' . htmlspecialchars($attrs['alt'] ?? 'MISSING') . '">';
        $asset = static fn (string $alt) => new class($alt) {
            public function __construct(private string $alt)
            {
            }

            public function altText(): string
            {
                return $this->alt;
            }

            public function name(): string
            {
                return 'IMG_2045-final.jpg';
            }
        };
        $attachment = static fn (object $a, string $caption) => ['asset' => $a, 'caption' => $caption, 'alt_link_title' => '', 'page' => null];
        $html = $fake->render('common/block-layout/asset.phtml', ['attachments' => [
            $attachment($asset('Conference hall, Lomé, 2019'), ''),
            $attachment($asset(''), 'Opening <em>session</em>'),
            $attachment($asset(''), ''),
        ]]);
        preg_match_all('/<img alt="([^"]*)">/', $html, $alts);
        same(['Conference hall, Lomé, 2019', 'Opening session', ''], $alts[1]);
    });

    test('the 404 page and the PWA shortcut open the browse page, not /item (T-16)', function () {
        $loads = 0;
        $site = fakePagedSite(['parcourir', 'index'], $loads);
        $sink = new class {
            public function __call(string $name, array $args)
            {
                return $this;
            }
        };
        // As Omeka renders it: from the exception listener, which gives the
        // template no $site. The test used to pass one, so it never saw that
        // the live 404 linked to the server's root and offered nothing else.
        $errorPage = static function (string $template, ?object $current) use ($sink): string {
            $fake = new FakeView();
            $fake->helpers['htmlElement'] = static fn () => $sink;
            $fake->helpers['headTitle'] = static fn () => $sink;
            $fake->helpers['currentSite'] = static fn () => $current;
            $fake->helpers['partial'] = static fn (string $name, array $vars = []): string => $fake->render($name . '.phtml', $vars);
            return (string) preg_replace('/\s+/', ' ', $fake->render($template));
        };
        $html = $errorPage('error/404.phtml', $site);
        check(str_contains($html, '<a href="/s/westafrica/page/parcourir" class="error-page__button">'), 'browse link not on the browse page');
        check(str_contains($html, '<a href="/s/westafrica" class="error-page__button">'), 'the homepage link leaves the site');
        check(str_contains($html, 'id="search-form-error"'), 'no search on the 404 page');
        // T-19: the numeral is decoration.
        check(str_contains($html, '<p class="error-page__code" aria-hidden="true">404</p>'), '404 numeral exposed to AT');

        $bare = $errorPage('error/404.phtml', fakePagedSite(['index'], $loads));
        check(str_contains($bare, '<a href="/s/westafrica/item" class="error-page__button">'), 'no browse page: /item fallback');

        // A request that matched no site has only the installation's root.
        $orphan = $errorPage('error/404.phtml', null);
        check(str_contains($orphan, '<a href="/" class="error-page__button">'), 'no way on from a siteless 404');
        check(!str_contains($orphan, '<form'), 'a siteless 404 has nothing to search');

        // The other errors: the homepage of the site, and nothing that may be
        // what failed.
        $failed = $errorPage('error/index.phtml', $site);
        check(str_contains($failed, '<a href="/s/westafrica" class="error-page__button">'), 'the error page leaves the site');
        check(!str_contains($failed, '<form') && !str_contains($failed, 'error-page__code'), 'the general error page stays bare');

        $fake = new FakeView();
        $manifest = (new \OmekaTheme\Helper\PwaManifest())->setView($fake);
        $siteWithTitle = new class($site) {
            public function __construct(private object $site)
            {
            }

            public function __call(string $name, array $args)
            {
                return $this->site->$name(...$args);
            }

            public function title(): string
            {
                return 'Collection Islam Afrique de l’Ouest';
            }
        };
        $shortcuts = $manifest($siteWithTitle)['shortcuts'];
        same('/s/westafrica/page/parcourir', $shortcuts[0]['url']);
        // Without IwacSearch, core's fulltext search — /search is no core route.
        same('/s/westafrica/index/search', $shortcuts[1]['url']);
    });

    // ---- Logic taken out of the templates and the layout ---------------------

    test('the resource pages hand the site to their blocks (regression: core blocks read $view->site and failed the page)', function () {
        $site = new \stdClass();
        foreach (['item/show' => 'item', 'media/show' => 'media'] as $template => $name) {
            $fake = new FakeView();
            $sink = new class {
                public function __call(string $method, array $args)
                {
                    return $this;
                }
            };
            $fake->helpers['headLink'] = static fn () => $sink;
            $fake->helpers['htmlElement'] = static fn () => $sink;
            $fake->helpers['pageTitle'] = static fn ($title, $level = 1): string => (string) $title;
            $fake->helpers['currentSite'] = static fn () => $site;
            $record = $name === 'media' ? fakeRecord([], 'media', fakeRecord([])) : fakeRecord([]);
            $fake->render("omeka/site/$template.phtml", [$name => $record]);
            $regions = array_values(array_filter($fake->partials, static fn (array $call): bool => $call[0] === 'common/resource-regions'));
            same(1, count($regions), $template);
            check(($regions[0][1]['site'] ?? null) === $site, "$template renders its blocks without the site");
        }
        // The item set's page needs a pagination and a browse to render; its call is the same.
        check(str_contains((string) file_get_contents(ROOT . '/view/omeka/site/item/browse.phtml'),
            "partial('common/resource-regions', ['resource' => \$itemSet, 'site' => \$this->currentSite()])"), 'item-set page');
    });

    test('ImageDecoration answers for media only, and only from a well-formed setting', function () {
        foreach ([[['media'], 'decoration'], [['asset', 'media'], 'decoration'], [['asset'], ''], ['media', ''], [null, '']] as [$setting, $class]) {
            $helper = (new FakeView(['image_decoration' => $setting]))->helpers['ImageDecoration'];
            same($class, $helper());
            same($class === '' ? '' : 'decoration decoration--thumbnail', $helper(true));
        }
    });

    test('CollectionSearch is the module\'s page, or null without the module', function () {
        $fake = new FakeView();
        same(null, $fake->helpers['CollectionSearch']());
        $fake->helpers['getHelperPluginManager'] = static fn () => new class {
            public function has(string $name): bool
            {
                return $name === 'iwacSearchUrl';
            }
        };
        $fake->helpers['iwacSearchUrl'] = static fn (): string => '/s/westafrica/search';
        same('/s/westafrica/search', $fake->helpers['CollectionSearch']());
    });

    test('SiteLanguages lists the homepages of the group, for the page the module lists nothing for', function () {
        $languages = static function (array $groups, ?string $slug = 'westafrica', bool $module = true): array {
            $fake = new FakeView();
            $fake->helpers['currentSite'] = static fn () => $slug === null ? null : new class($slug) {
                public function __construct(private string $slug)
                {
                }

                public function slug(): string
                {
                    return $this->slug;
                }
            };
            $fake->helpers['getHelperPluginManager'] = static fn () => new class($module) {
                public function __construct(private bool $module)
                {
                }

                public function has(string $name): bool
                {
                    return $this->module && $name === 'languageList';
                }
            };
            $fake->helpers['languageList'] = static fn (string $type): array => [
                'locale_sites' => ['westafrica' => 'en_US', 'afrique_ouest' => 'fr', 'elsewhere' => 'de'],
                'locale_labels' => ['en_US' => 'English (United States)'],
                'site_groups' => $groups,
            ][$type];
            $fake->helpers['url'] = static fn (string $route, array $params): string => "/s/{$params['site-slug']}";
            return $fake->helpers['SiteLanguages']();
        };
        $pair = [
            ['site' => 'westafrica', 'locale' => 'en_US', 'locale_label' => 'English (United States)', 'url' => '/s/westafrica'],
            // No label: the code.
            ['site' => 'afrique_ouest', 'locale' => 'fr', 'locale_label' => 'fr', 'url' => '/s/afrique_ouest'],
        ];
        same($pair, $languages(['westafrica' => ['westafrica', 'afrique_ouest']]));
        same($pair, $languages(['westafrica' => ['westafrica' => ['x'], 'afrique_ouest' => ['y']]]));
        same([], $languages([]), 'a site on its own has nothing to switch to');
        same([], $languages(['westafrica' => ['westafrica', 'afrique_ouest']], 'westafrica', false), 'no module');
        same([], $languages(['westafrica' => ['westafrica', 'afrique_ouest']], null), 'no site');
    });

    test('PruneHeadStyles drops the replaced switcher styles and nothing else', function () {
        $link = static fn (string $href): object => (object) ['rel' => 'stylesheet', 'href' => $href];
        $container = new \ArrayObject([
            $link('/themes/IWAC-theme/asset/css/style.css?v=2'),
            $link('/modules/Internationalisation/asset/vendor/flag-icon-css/css/flag-icon.min.css'),
            $link('/modules/Internationalisation/asset/css/language-switcher.css?v=3'),
            $link('/modules/Mapping/asset/css/mapping.css'),
            (object) ['rel' => 'canonical'],
        ]);
        (new FakeView())->helpers['PruneHeadStyles']($container);
        same(
            ['/themes/IWAC-theme/asset/css/style.css?v=2', '/modules/Mapping/asset/css/mapping.css', null],
            array_values(array_map(static fn (object $item) => $item->href ?? null, $container->getArrayCopy()))
        );
    });

    test('PageScripts loads a page-specific script only where its subject is', function () {
        $scripts = (new FakeView())->helpers['PageScripts'];
        $always = ['header', 'back-to-top', 'navigation', 'theme-toggle'];
        same($always, $scripts('<p>Text</p>', false));
        same([...$always, 'reading-guide'], $scripts('<div data-reading-guide="On this page">', false));
        same([...$always, 'pwa-install'], $scripts('<p>Text</p>', true));
        same([...$always, 'mirador-theme-sync', 'annotations'], $scripts('<div class="Mirador viewer"></div><div class="annotation-btn">', false));
        same([...$always, 'pagination-scroll', 'plate-viewer'], $scripts('<nav class="pagination" aria-label="Page"></nav><div class="block block-asset">', false));
        foreach ($scripts('mirador block-asset annotation-btn class="pagination"', true) as $script) {
            check(is_file(ROOT . "/asset/js/dist/$script.min.js"), "$script has no minified file to load");
        }
    });

    test('the footer partners link their site in the page language, and say so where they cannot', function () {
        $links = static function (string $lang): array {
            $fake = new FakeView();
            $fake->helpers['lang'] = static fn (): string => $lang;
            return array_column($fake->helpers['FooterPartners'](), 'hreflang', 'href');
        };
        same('', $links('en-US')['https://www.zmo.de/en']);
        same('en', $links('fr')['https://www.zmo.de/en']);
        same('de', $links('fr')['https://www.berlin.de/sen/wgp/']);
        same(['', '', '', ''], array_values($links('de')));
        foreach ((new FakeView())->helpers['FooterPartners']() as $partner) {
            check(is_file(ROOT . '/asset/img/' . $partner['logo']), $partner['logo'] . ' is missing');
        }
    });

    test('relationLabel names every relation of a row, and reads only the properties that can hold one', function () {
        $target = static fn (int $id): object => new class($id) {
            public function __construct(private int $id)
            {
            }

            public function id(): int
            {
                return $this->id;
            }
        };
        $unread = new class {
            public function valueResource()
            {
                throw new \RuntimeException('a property that is no relation was read');
            }
        };
        $row = static fn (string $term, ?string $label, array $values): array => [
            'property' => fakeProperty($term), 'alternate_label' => $label, 'values' => $values,
        ];
        $item = new class([
            'dcterms:creator' => $row('dcterms:creator', 'Author', [fakeValue('a', null, '', $target(9)), fakeValue('b', null, '', $target(7))]),
            'dcterms:subject' => $row('dcterms:subject', null, [fakeValue('c', null, '', $target(7)), fakeValue('d', null, '', $target(7))]),
            'dcterms:spatial' => $row('dcterms:spatial', null, [fakeValue('e', null, '', $target(8)), fakeValue('plain')]),
            'bibo:content' => $row('bibo:content', null, [$unread]),
        ]) {
            public function __construct(private array $values)
            {
            }

            public function values(): array
            {
                return $this->values;
            }
        };
        $relations = array_map(static fn (string $term): array => ['term' => $term], ['dcterms:subject', 'dcterms:creator', 'dcterms:spatial']);
        $label = \OmekaTheme\Helper\LinkedResourcesPaging::relationLabel($item, 7, $relations, static fn (string $s): string => strtoupper($s));
        same('Author, ' . strtoupper(fakeProperty('dcterms:subject')->label()), $label);
        same('', \OmekaTheme\Helper\LinkedResourcesPaging::relationLabel($item, 7, [], 'strtoupper'));
    });

    test('block titles, the dateline publisher and carousel slides carry the record language', function () {
        $record = fakeRecord(['dcterms:language' => [french()]]);
        $attachment = new class($record) {
            public function __construct(private object $record)
            {
            }

            public function item(): object
            {
                return $this->record;
            }

            public function media(): ?object
            {
                return null;
            }

            public function caption(): string
            {
                return '';
            }
        };
        $lang = 'lang="fr" dir="auto"';
        $fake = new FakeView();
        $fake->helpers['hyperlink'] = static fn (...$args): string => '';
        $file = $fake->render('common/block-layout/file.phtml', [
            'attachments' => [$attachment], 'mediaDisplay' => 'embed', 'thumbnailType' => 'medium', 'link' => 'item', 'showTitleOption' => 'item_title',
        ]);
        check((bool) preg_match('~<h3><a [^>]*' . $lang . '~', $file), 'file block title: ' . $file);

        $withMetadata = (new FakeView([], ['show_locale_label' => false]))
            ->render('common/block-layout/item-with-metadata.phtml', ['attachments' => [$attachment]]);
        check(str_contains($withMetadata, '<h3 class="item-with-metadata__heading" ' . $lang . '>'), 'item with metadata title');

        $fake->helpers['inlineScript'] = static fn () => new class {
            public function appendFile(string $file): void
            {
            }
        };
        $carousel = $fake->render('common/block-layout/item-carousel.phtml', ['attachments' => [$attachment], 'blockID' => 1]);
        check((bool) preg_match('~<div class="carousel__title">\s*<a [^>]*' . $lang . '~', $carousel), 'carousel title');

        $dateline = $fake->render('common/item-dateline.phtml', [
            'resource' => fakeRecord(['dcterms:publisher' => [fakeValue('x', null, '', $record)]]), 'valueLang' => null,
        ]);
        check((bool) preg_match('~<a [^>]*' . $lang . '>~', $dateline), 'dateline publisher: ' . $dateline);
    });

    // ---- AI table of contents and the value list (T-17) ---------------------

    test('AiTableOfContents parses entries without a template', function () {
        $parse = \OmekaTheme\Helper\AiTableOfContents::class;
        same([
            ['pages' => '1-2', 'title' => "L'islam au Togo", 'author' => 'Issa Moussa', 'summary' => 'Un résumé sur deux lignes.'],
            ['pages' => '3', 'title' => 'Suite du feuilleton (1)', 'author' => null, 'summary' => ''],
            ['pages' => null, 'title' => 'Éditorial', 'author' => null, 'summary' => 'Texte.'],
        ], $parse::parse("p. 1-2 : L'islam au Togo (Issa Moussa)\r\nUn résumé\r\nsur deux lignes.\r\n\r\n"
            . "p. 3 : Suite du feuilleton (1)\n \n\nÉditorial\nTexte."));
        // "()" holds no letter: not a byline.
        same('Titre ( )', $parse::parse('p. 4 : Titre ( )')[0]['title']);
        same([], $parse::parse("  \n\n "));
        same([], $parse::parse(['not', 'text']));
        same("a\nb", $parse::normalize(" a\r\nb \n"));
        // Registered under its exact name, returning the same entries.
        same($parse::parse('p. 9 : X'), (new FakeView())->AiTableOfContents('p. 9 : X'));
    });

    test('the AI table of contents parses into page / title / byline / summary entries', function () {
        $fake = new FakeView();
        $text = "p. 1-2 : L'islam au Togo (Issa Moussa)\nUn résumé\nsur deux lignes.\r\n\r\n"
            . "p. 3 : Suite du feuilleton (1)\nLa suite.\n\n\n"
            . "Éditorial sans page\nTexte <b>brut</b>.";
        $html = $fake->render('common/ai-toc.phtml', ['text' => $text]);
        same(3, substr_count($html, '<li class="ai-toc__entry">'));
        check(str_contains($html, '<span class="ai-toc__pages">p.&nbsp;1-2</span>'), 'page range');
        check(str_contains($html, '<span class="ai-toc__title">L&#039;islam au Togo</span>'), 'title, escaped, byline peeled');
        check(str_contains($html, '<span class="ai-toc__author">(Issa Moussa)</span>'), 'byline');
        // Soft wraps in a summary collapse to spaces.
        check(str_contains($html, '<p class="ai-toc__summary">Un résumé sur deux lignes.</p>'), 'summary joined');
        // "(1)" is a continuation marker, not an author.
        check(str_contains($html, '<span class="ai-toc__title">Suite du feuilleton (1)</span>'), 'numeric pair kept in title');
        same(1, substr_count($html, 'ai-toc__author'));
        // An entry without "p. … :" keeps its whole header as the title; markup is escaped.
        check(str_contains($html, '<span class="ai-toc__title">Éditorial sans page</span>'), 'unpaged entry');
        check(str_contains($html, 'Texte &lt;b&gt;brut&lt;/b&gt;.'), 'summary escaped');

        // Nothing to parse: the raw value, never swallowed.
        check(str_contains($fake->render('common/ai-toc.phtml', ['text' => ' ']), 'ai-toc--raw'), 'empty parse falls back to raw');
    });

    /** A values array for resource-values.phtml: term => [label, [values]]. */
    function valueRows(array $rows): array
    {
        $values = [];
        foreach ($rows as $term => [$label, $list, $alternate]) {
            $values[$term] = ['property' => fakeProperty($label), 'alternate_label' => $alternate, 'values' => $list];
        }
        return $values;
    }

    /** A literal whose value annotation carries $term (an AI provenance link), as core's ValueAnnotationRepresentation answers value(). */
    function annotatedValue(string $text, string $lang, ?string $term): object
    {
        return new class(fakeValue($text, null, $lang), $term) {
            public function __construct(private object $value, private ?string $term)
            {
            }

            public function __call(string $name, array $args)
            {
                return $this->value->$name(...$args);
            }

            public function __toString(): string
            {
                return (string) $this->value;
            }

            public function valueAnnotation()
            {
                return $this->term === null ? null : new class($this->term) {
                    public function __construct(private string $term)
                    {
                    }

                    public function id(): int
                    {
                        return 1;
                    }

                    public function value(string $term)
                    {
                        return $term === $this->term ? 'Claude Opus 5.0' : null;
                    }

                    public function displayValues(): string
                    {
                        return '';
                    }
                };
            }
        };
    }

    test('AiGeneratedTerms marks a row whose every value carries iwac:descriptionModel', function () {
        $ai = \OmekaTheme\Helper\AiGeneratedTerms::class;
        $drafted = annotatedValue('Une notice.', 'fr', 'iwac:descriptionModel');
        same(true, $ai::isAnnotatedAi($drafted));
        same(true, $ai::isAnnotatedAi(annotatedValue('Coulon (1983).', '', 'iwac:citationModel')));
        same(true, $ai::marksValues([$drafted, annotatedValue('A note.', 'en', 'iwac:descriptionModel')]));
        // Another annotation (a summary model on a lede, a curator's note) is not this mark.
        same(false, $ai::isAnnotatedAi(annotatedValue('Lien.', '', 'iwac:nerModel')));
        same(false, $ai::isAnnotatedAi(fakeValue('Sans annotation.')));
        same(false, $ai::isAnnotatedAi(fakeValue('Annotée autrement.', 7)), 'an annotation without value() is no provenance');
        // A curator's value beside a drafted one: no label mark that would claim both.
        same(false, $ai::marksValues([$drafted, fakeValue('Notice rédigée.', null, 'en')]));
        same(false, $ai::marksValues([]));
    });

    test('an AI-drafted authority description carries the EU mark; a curator-written one does not', function () {
        $render = static fn (array $list): string => (new FakeView())->render('common/resource-values.phtml', [
            'values' => valueRows(['dcterms:description' => ['Description', $list, null]]),
            'resource' => null,
        ]);
        $drafted = $render([
            annotatedValue('Une confrérie soufie.', 'fr', 'iwac:descriptionModel'),
            annotatedValue('A Sufi brotherhood.', 'en', 'iwac:descriptionModel'),
        ]);
        check(str_contains($drafted, 'class="property property--ai" data-property-term="dcterms:description"'), 'AI class missing');
        check(str_contains($drafted, 'class="property__ai-eu" role="img"'), 'EU mark missing');
        $written = $render([fakeValue('Une confrérie soufie.', null, 'fr')]);
        check(!str_contains($written, 'property--ai') && !str_contains($written, 'property__ai-eu'), 'a curator-written description is marked');
    });

    test('the AI lede narrows to the site language and carries the EU provenance mark', function () {
        $values = valueRows([
            'bibo:shortDescription' => ['Short description', [
                fakeValue('Résumé en français.', null, 'fr'),
                fakeValue('Summary in English.', null, 'en'),
            ], 'DescriptionAI'],
            'dcterms:description' => ['Description', [
                fakeValue('Description française.', null, 'fr'),
                fakeValue('English description.', null, 'en'),
            ], null],
        ]);
        $english = (new FakeView())->render('common/resource-values.phtml', ['values' => $values, 'resource' => null]);
        // The lede: the English rendering only, no "en" chip (it would restate <html lang>).
        check(str_contains($english, 'Summary in English.') && !str_contains($english, 'Résumé en français.'), 'lede not narrowed');
        check(!(bool) preg_match('/data-property-term="bibo:shortDescription".*?<span class="language">/s', explode('dcterms:description', $english)[0]), 'redundant language chip on the narrowed lede');
        // AI provenance: the class, the labelled EU mark, and "DescriptionAI" → "Description".
        check(str_contains($english, 'class="property property--ai" data-property-term="bibo:shortDescription"'), 'AI class missing');
        check(str_contains($english, 'class="property__ai-eu" role="img" aria-label="AI-generated content — verify against the original source."'), 'EU mark missing');
        check((bool) preg_match('/<dt>\s*Description\s*<span class="property__ai-eu"/', $english), 'trailing "AI" not stripped from the label');
        // Other fr/en pairs are genuine metadata: both kept, each with its chip.
        check(str_contains($english, 'Description française.') && str_contains($english, 'English description.'), 'description narrowed');
        check(str_contains($english, '<span class="language">fr</span>'), 'chip on a departing value');

        // On a regional French locale (fr_FR) the lede narrows to French.
        $french = new FakeView();
        $french->helpers['lang'] = static fn (): string => 'fr_FR';
        $onFrench = $french->render('common/resource-values.phtml', ['values' => $values, 'resource' => null]);
        check(str_contains($onFrench, 'Résumé en français.') && !str_contains($onFrench, 'Summary in English.'), 'lede not narrowed to French');

        // A lede with no value in the site language keeps what it has.
        $frenchOnly = valueRows(['bibo:shortDescription' => ['Short description', [fakeValue('Seulement en français.', null, 'fr')], null]]);
        check(str_contains((new FakeView())->render('common/resource-values.phtml', ['values' => $frenchOnly, 'resource' => null]), 'Seulement en français.'), 'lone French lede dropped');
    });

    test('a long transcript folds past its opening extract; a press article does not', function () {
        $paragraph = str_repeat('Le mot de la fin. ', 40) . "\n";
        $long = str_repeat($paragraph, 15); // ~10,800 characters
        $short = str_repeat($paragraph, 3);
        $render = static fn (string $text): string => (new FakeView())->render('common/resource-values.phtml', [
            'values' => valueRows(['bibo:content' => ['Content', [fakeValue($text)], null]]),
            'resource' => null,
        ]);

        $folded = $render($long);
        check(str_contains($folded, '<details class="transcript__rest">'), 'long transcript not folded');
        // The extract ends on a line break inside the first 1,200 characters.
        preg_match('/<div class="transcript__lede value-content" dir="auto">(.*?)<\/div>/s', $folded, $lede);
        check(isset($lede[1]) && mb_strlen(strip_tags($lede[1])) <= 1400, 'extract too long');
        // The remainder's word count — 3,000 words less the one-paragraph
        // extract's 200 — grouped with a narrow no-break space.
        same(200, preg_match_all('/\S+/u', strip_tags($lede[1])), 'extract should be the first paragraph');
        check(str_contains($folded, "Read the full text — 2\u{202F}800 more words"), 'word count missing or ungrouped');
        // The full text is all still in the page.
        same(15 * 40, substr_count($folded, 'Le mot de la fin.'));

        $plain = $render($short);
        check(!str_contains($plain, '<details'), 'short text folded');
    });

    // ---- Homepage hero --------------------------------------------------------

    /** Render common/banner.phtml with a snapshot of $summary figures (null: no snapshot). */
    function renderBanner(array $settings, ?array $summary = null): string
    {
        $root = sys_get_temp_dir() . '/iwac-theme-banner-' . getmypid();
        @mkdir($root . '/files/iwac-visualizations', 0777, true);
        if (!defined('OMEKA_PATH')) {
            define('OMEKA_PATH', $root);
        }
        $snapshot = OMEKA_PATH . '/files/iwac-visualizations/collection-overview.json';
        if ($summary !== null) {
            file_put_contents($snapshot, json_encode(['summary' => $summary]));
        }
        $fake = new FakeView($settings);
        $fake->helpers['themeSettingAsset'] = static fn () => null;
        $fake->helpers['currentSite'] = static fn () => null;
        $fake->helpers['api'] = static fn () => throw new \RuntimeException('no API in this test');
        $previousLog = ini_set('error_log', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null');
        try {
            return $fake->render('common/banner.phtml');
        } finally {
            ini_set('error_log', (string) $previousLog);
            @unlink($snapshot);
            if (OMEKA_PATH === $root) {
                @rmdir($root . '/files/iwac-visualizations');
                @rmdir($root . '/files');
                @rmdir($root);
            }
        }
    }

    test('the hero is a labelled region (T-08)', function () {
        $hero = renderBanner(['banner_heading' => 'Islam West Africa Collection']);
        check((bool) preg_match('/<section class="banner[^"]*"[^>]*aria-labelledby="banner-heading">/', $hero), 'hero is not a section named by its heading');
        check(str_contains($hero, '<h1 class="banner__heading" id="banner-heading">Islam West Africa Collection</h1>'), 'heading id missing');
        check(str_ends_with(rtrim($hero), '</section>'), 'hero section not closed');

        $unnamed = renderBanner([]);
        check((bool) preg_match('/<section class="banner[^"]*"[^>]*aria-label="Introduction">/', $unnamed), 'a hero without a heading needs a label');
    });

    test('inner pages carry no banner at all; only the homepage renders the hero (2.33)', function () {
        // The slim .banner--compact strip went in 2.33. A section page's
        // plate page head is its page-title block, not a banner (tested
        // below). The rendered fixtures are the real layout around real
        // pages — read them.
        $dir = ROOT . '/test/fixtures/rendered';
        foreach (glob($dir . '/*.html') ?: [] as $file) {
            $html = (string) file_get_contents($file);
            if (str_contains($html, '<html') === false) {
                continue; // an XHR fragment: no layout
            }
            $isHome = basename($file) === 'page-home.en.html';
            same($isHome ? 1 : 0, substr_count($html, '<section class="banner'), basename($file) . ': hero count');
            check(!str_contains($html, 'banner--compact') && !str_contains($html, 'banner-strip'), basename($file) . ': compact band is back');
            check($isHome === str_contains($html, 'rel="preload" as="image"'), basename($file) . ': the hero preload belongs to the homepage only');
        }
        check(!is_file(ROOT . '/asset/img/banner-strip-768.webp'), 'the compact band assets are no longer shipped');
    });

    test('the seven detailed measures belong to the overview, even when a snapshot is present', function () {
        $summary = [
            'total_words' => 9876543, 'total_pages' => 34567, 'references_count' => 1200,
            'unique_sources' => 88, 'document_types' => 7, 'audiovisual_minutes' => 1234, 'languages' => 5,
        ];
        $html = renderBanner([], $summary);
        check(!str_contains($html, 'banner__substat'), 'the secondary tier is back');
        check(!str_contains($html, '9 876 543'), 'word count escaped the overview');
        check(!str_contains(renderBanner([]), 'banner__substats'), 'no snapshot, no tier');
    });

    test('linked values show the uncropped medium thumbnail, keeping the rendered markup (T-09)', function () {
        $fake = new FakeView();
        $escape = static fn (string $s): string => str_replace('/', '&#x2F;', htmlspecialchars($s, ENT_QUOTES));
        $logo = new class {
            public function resourceName(): string
            {
                return 'items';
            }

            public function thumbnailDisplayUrl(string $type): ?string
            {
                return 'https://islam.zmo.de/files/' . $type . '/c586e3e7.jpg';
            }
        };
        // What core's linkPretty('square') renders, attribute-escaped, plus
        // something a module might append on rep.value.html.
        $linked = new class($logo, $escape) {
            public function __construct(private object $logo, private \Closure $escape)
            {
            }

            public function type(): string
            {
                return 'resource:item';
            }

            public function lang(): string
            {
                return '';
            }

            public function value(): string
            {
                return '';
            }

            public function valueResource()
            {
                return $this->logo;
            }

            public function asHtml($lang = null): string
            {
                return '<a class="resource-link" href="/s/westafrica/item/415"><img src="'
                    . ($this->escape)('https://islam.zmo.de/files/square/c586e3e7.jpg')
                    . '" alt=""><span class="resource-name">Bibliothèque du Congrès</span></a><span class="module-mark"></span>';
            }

            public function isPublic(): bool
            {
                return true;
            }

            public function valueAnnotation()
            {
                return null;
            }
        };
        // FakeView's escapeHtmlAttr leaves "/" alone; Laminas' encodes it. Use the real spelling.
        $fake->helpers['escapeHtmlAttr'] = $escape;
        $html = $fake->render('common/resource-values.phtml', ['values' => [
            'dcterms:source' => ['property' => fakeProperty('Source'), 'alternate_label' => null, 'values' => [$linked]],
        ], 'resource' => null]);
        check(str_contains($html, 'files&#x2F;medium&#x2F;c586e3e7.jpg'), 'medium derivative not swapped in');
        check(!str_contains($html, 'square'), 'square derivative left behind');
        check(str_contains($html, '<span class="module-mark"></span>'), "the value's rendered markup must be kept");
    });

    // ---- Record language (T-02) ---------------------------------------------

    /** A language authority as the IWAC index stores it: titles plus an ISO code as dcterms:alternative. */
    function fakeLanguage(int $id, string $title, array $alternatives): object
    {
        return new class($id, $title, $alternatives) {
            public function __construct(private int $id, private string $title, private array $alternatives)
            {
            }

            public function id(): int
            {
                return $this->id;
            }

            public function displayTitle($default = null, $lang = null): string
            {
                return $this->title;
            }

            public function value(string $term, array $options = [])
            {
                return $term === 'dcterms:alternative' ? $this->alternatives : null;
            }
        };
    }

    /** A record whose values are keyed by term; value(…, ['all' => true]) returns the list. */
    function fakeRecord(array $values, string $resourceName = 'items', ?object $item = null): object
    {
        return new class($values, $resourceName, $item) {
            public function __construct(private array $values, private string $resourceName, private ?object $item)
            {
            }

            public function value(string $term, array $options = [])
            {
                $values = $this->values[$term] ?? [];
                if (!empty($options['all'])) {
                    return $values;
                }
                return $values[0] ?? ($options['default'] ?? null);
            }

            public function resourceName(): string
            {
                return $this->resourceName;
            }

            public function item()
            {
                return $this->item;
            }

            public function displayTitle($default = null, $lang = null): string
            {
                return 'La Tabaski à Ouagadougou';
            }

            public function displayDescription($default = null, $lang = null)
            {
                return null;
            }

            public function primaryMedia()
            {
                return null;
            }

            public function media(): array
            {
                return [];
            }

            public function itemSets(): array
            {
                return [];
            }

            public function displayValues(array $options = []): string
            {
                return '';
            }

            public function resourceClass(): ?object
            {
                return null;
            }

            public function displayResourceClassLabel(): ?string
            {
                return null;
            }

            public function siteUrl($siteSlug = null, $canonical = false): string
            {
                return '/item/8558';
            }

            public function link($text, $action = null, array $attributes = []): string
            {
                $attrs = '';
                foreach ($attributes as $name => $value) {
                    $attrs .= ' ' . $name . '="' . htmlspecialchars((string) $value) . '"';
                }
                return '<a href="/item/8558"' . $attrs . '>' . htmlspecialchars((string) $text) . '</a>';
            }

            public function linkRaw($html, $action = null, array $attributes = []): string
            {
                $attrs = '';
                foreach ($attributes as $name => $value) {
                    $attrs .= ' ' . $name . '="' . htmlspecialchars((string) $value) . '"';
                }
                return '<a href="/item/8558"' . $attrs . '>' . $html . '</a>';
            }
        };
    }

    function french(): object
    {
        return fakeValue('Français', null, '', fakeLanguage(8355, 'Français', ['fr']));
    }

    test('ResourceLanguage reads the ISO code off the dcterms:language authority', function () {
        $fake = new FakeView();
        $language = $fake->helpers['ResourceLanguage'];
        same('fr', $language(fakeRecord(['dcterms:language' => [french()]])));
        // Authorities whose alternative is a name, or absent, fall back to the name map.
        $moore = fakeValue('Mooré', null, '', fakeLanguage(8384, 'Mooré', ['Moore']));
        same('mos', $language(fakeRecord(['dcterms:language' => [$moore]])));
        // The alternative's name is read too, so a renamed authority keeps its tag
        // (regression: Mooré and Kabyè resolved through their title alone).
        $renamed = fakeValue('Moore (Burkina Faso)', null, '', fakeLanguage(8384, 'Moore (Burkina Faso)', ['Moore']));
        same('mos', $language(fakeRecord(['dcterms:language' => [$renamed]])));
        $kabye = fakeValue('Langue kabyè', null, '', fakeLanguage(8390, 'Langue kabyè', ['Kabiye']));
        same('kbp', $language(fakeRecord(['dcterms:language' => [$kabye]])));
        // A real subtag wins over a name, whichever comes first.
        $both = fakeValue('Dioula', null, '', fakeLanguage(8391, 'Dioula', ['English', 'dyu']));
        same('dyu', $language(fakeRecord(['dcterms:language' => [$both]])));
        $spanish = fakeValue('Espagnol', null, '', fakeLanguage(26353, 'Espagnol', []));
        same('es', $language(fakeRecord(['dcterms:language' => [$spanish]])));
        // A literal language value reads the same way.
        same('ar', $language(fakeRecord(['dcterms:language' => [fakeValue('Arabe')]])));
        same('dyu', $language(fakeRecord(['dcterms:language' => [fakeValue('dyu')]])));
        // Two languages: which one the title is in is unknown, so nothing.
        $arabic = fakeValue('Arabe', null, '', fakeLanguage(8323, 'Arabe', ['ar']));
        same('', $language(fakeRecord(['dcterms:language' => [french(), $arabic]])));
        // …but the same language twice is still one.
        same('fr', $language(fakeRecord(['dcterms:language' => [french(), french()]])));
        // No language, an unknown one, or no record at all.
        same('', $language(fakeRecord([])));
        same('', $language(fakeRecord(['dcterms:language' => [fakeValue('Klingon')]])));
        same('', $language(null));
        // A media takes its item's language.
        same('fr', $language(fakeRecord([], 'media', fakeRecord(['dcterms:language' => [french()]]))));
    });

    test('ResourceLanguage marks only text that departs from the page language', function () {
        $fake = new FakeView();
        $language = $fake->helpers['ResourceLanguage'];
        $frenchRecord = fakeRecord(['dcterms:language' => [french()]]);
        same(' lang="fr" dir="auto"', $language($frenchRecord, true));
        same(['lang' => 'fr', 'dir' => 'auto'], $language->attributes($frenchRecord));
        same('', $language(fakeRecord(['dcterms:language' => [fakeValue('English')]]), true));
        same('', $language(fakeRecord([]), true));
        // On the French site (lang() "fr", or a regional "fr_FR"), French adds nothing.
        foreach (['fr', 'fr_FR'] as $siteLocale) {
            $frenchSite = new FakeView();
            $frenchSite->helpers['lang'] = static fn (): string => $siteLocale;
            same('', $frenchSite->helpers['ResourceLanguage']($frenchRecord, true), $siteLocale);
        }
        // A value's own tag follows the same rule (regression: resource-card
        // printed lang="en" on English titles on the English site).
        same([], $language->forTag('en'));
        same([], $language->forTag('en-GB'));
        same([], $language->forTag(''));
        same(['lang' => 'fr', 'dir' => 'auto'], $language->forTag('fr'));
    });

    test('item headline carries the record language on the English site', function () {
        $fake = new FakeView();
        $sink = new class {
            public function __call(string $name, array $args)
            {
                return $this;
            }
        };
        $titles = [];
        $fake->helpers['headLink'] = static fn () => $sink;
        $fake->helpers['htmlElement'] = static fn () => $sink;
        // Core's pageTitle(): at level 0 it records the <title> and returns the escaped text.
        $fake->helpers['pageTitle'] = static function ($title, $level = 1) use (&$titles): string {
            $titles[] = [$title, $level];
            return htmlspecialchars((string) $title);
        };
        $html = $fake->render('omeka/site/item/show.phtml', ['item' => fakeRecord(['dcterms:language' => [french()]])]);
        check(str_contains($html, '<h1 lang="fr" dir="auto"><span class="title">La Tabaski à Ouagadougou</span></h1>'), 'headline missing lang: ' . $html);
        same([['La Tabaski à Ouagadougou', 0]], $titles, 'the <title> must still come from pageTitle()');

        $english = $fake->render('omeka/site/item/show.phtml', ['item' => fakeRecord([])]);
        check(str_contains($english, '<h1><span class="title">'), 'an untagged record keeps the bare core markup');
    });

    test('media headline and its "Part of" link carry the item\'s language', function () {
        $fake = new FakeView();
        $sink = new class {
            public function __call(string $name, array $args)
            {
                return $this;
            }
        };
        $fake->helpers['headLink'] = static fn () => $sink;
        $fake->helpers['htmlElement'] = static fn () => $sink;
        $fake->helpers['pageTitle'] = static fn ($title, $level = 1): string => htmlspecialchars((string) $title);
        $item = fakeRecord(['dcterms:language' => [french()]]);
        $html = $fake->render('omeka/site/media/show.phtml', ['media' => fakeRecord([], 'media', $item)]);
        check((bool) preg_match('~<h1 lang="fr" dir="auto"><span class="title">~', $html), 'media headline missing lang: ' . $html);
        check((bool) preg_match('~media-parent-item.*?<a [^>]*lang="fr" dir="auto"~s', $html), '"Part of" link missing lang');
    });

    test('breadcrumb and card titles carry the record language', function () {
        $loads = 0;
        $fake = new FakeView();
        $site = fakePagedSite(['browse'], $loads);
        $fake->helpers['currentSite'] = static fn () => $site;
        $record = fakeRecord(['dcterms:language' => [french()]]);
        $crumbs = $fake->render('common/breadcrumbs.phtml', ['resource' => $record]);
        check(str_contains($crumbs, '<span aria-current="page" lang="fr" dir="auto">La Tabaski à Ouagadougou</span>'), 'current crumb missing lang');
        check(substr_count($crumbs, 'lang="fr"') === 1, 'only the current crumb is in the record language');

        $card = $fake->render('common/resource-card.phtml', [
            'resource' => $record, 'isGrid' => true, 'valueLang' => null, 'liClass' => 'item',
            'decorationClass' => '', 'bodyTerm' => null, 'bodyTruncate' => '', 'headingTerm' => '',
        ]);
        check(str_contains($card, '<a href="/item/8558" lang="fr" dir="auto">La Tabaski à Ouagadougou</a>'), 'card title missing lang');
        // A heading value with its own tag keeps it.
        $tagged = $fake->render('common/resource-card.phtml', [
            'resource' => $record, 'isGrid' => true, 'valueLang' => null, 'liClass' => 'item',
            'decorationClass' => '', 'bodyTerm' => null, 'bodyTruncate' => '',
            'heading' => fakeValue('Al-Tabaski', null, 'ar'),
        ]);
        check(str_contains($tagged, '<a href="/item/8558" lang="ar" dir="auto">Al-Tabaski</a>'), "heading value's own tag lost");
    });

    test('a card with a heading links its thumbnail once, silently (T-12)', function () {
        $fake = new FakeView();
        $fake->helpers['thumbnail'] = static fn ($resource, $type, array $attrs = []): string => '<img alt="' . htmlspecialchars($attrs['alt'] ?? 'MISSING') . '">';
        $vars = ['resource' => fakeRecord([]), 'isGrid' => true, 'valueLang' => null, 'liClass' => 'item',
            'decorationClass' => '', 'bodyTerm' => null, 'bodyTruncate' => '', 'headingTerm' => ''];
        $card = $fake->render('common/resource-card.phtml', $vars);
        check(str_contains($card, '<a href="/item/8558" tabindex="-1" aria-hidden="true"><img alt=""></a>'), 'thumbnail link is not a silent duplicate: ' . $card);
        same(1, substr_count($card, 'La Tabaski à Ouagadougou'), 'the title is announced once');

        // Without a heading the thumbnail is the only link, so it keeps a name.
        $bare = $fake->render('common/resource-card.phtml', ['showHeading' => false] + $vars);
        check(str_contains($bare, '<a href="/item/8558"><img alt="La Tabaski à Ouagadougou"></a>'), 'lone thumbnail link lost its name');
    });

    test('untagged full text and descriptions take the record language; chrome does not', function () {
        $fake = new FakeView();
        $values = [
            'bibo:content' => ['property' => fakeProperty('Content'), 'alternate_label' => null, 'values' => [fakeValue('Le texte intégral.')]],
            'dcterms:description' => ['property' => fakeProperty('Description'), 'alternate_label' => null, 'values' => [
                fakeValue('Une description.'),
                fakeValue('An English description.', null, 'en'),
            ]],
            'dcterms:subject' => ['property' => fakeProperty('Subject'), 'alternate_label' => null, 'values' => [fakeValue('Tabaski')]],
        ];
        $record = fakeRecord(['dcterms:language' => [french()]]);
        $html = $fake->render('common/resource-values.phtml', ['values' => $values, 'resource' => $record]);
        check(str_contains($html, '<span class="value-content" dir="auto" lang="fr">Le texte intégral.</span>'), 'content missing lang');
        check(str_contains($html, '<span class="value-content" dir="auto" lang="fr">Une description.</span>'), 'description missing lang');
        // A value's own tag wins, and goes on the <dd> as before.
        check(str_contains($html, '<span class="value-content" dir="auto">An English description.</span>'), 'tagged value relabelled');
        check(str_contains($html, '<dd class="value" lang="en">'), "tagged value's own lang lost");
        // Subjects are index terms, not the record's prose.
        check(str_contains($html, '<span class="value-content" dir="auto">Tabaski</span>'), 'subject relabelled');
        check(!str_contains($html, '<dd class="value" lang="fr"'), 'the record language must not go on the <dd> (it holds site chrome)');

        // On the French site the page language already covers it.
        $frenchSite = new FakeView();
        $frenchSite->helpers['lang'] = static fn (): string => 'fr';
        $onFrench = $frenchSite->render('common/resource-values.phtml', ['values' => $values, 'resource' => $record]);
        check(!str_contains($onFrench, 'lang="fr"'), 'redundant lang on the French site');
    });

    /** A URI value as core models it: the address, plus an optional label. */
    function fakeUri(string $uri, string $label = ''): object
    {
        return new class($uri, $label) {
            public function __construct(private string $uri, private string $label)
            {
            }

            public function type(): string
            {
                return 'uri';
            }

            public function uri(): string
            {
                return $this->uri;
            }

            public function value(): string
            {
                return $this->label;
            }

            public function lang(): string
            {
                return '';
            }

            public function valueResource()
            {
                return null;
            }

            public function valueAnnotation()
            {
                return null;
            }

            public function isPublic(): bool
            {
                return true;
            }

            /** Core's Uri data type: the label (else the address) in a link. */
            public function asHtml($lang = null): string
            {
                $text = $this->label !== '' ? $this->label : $this->uri;
                return '<a class="uri-value-link" target="_blank" href="' . htmlspecialchars($this->uri) . '">' . htmlspecialchars($text) . '</a>';
            }
        };
    }

    test('ExternalIdentifier reads a Wikidata entity or a DOI, and nothing else', function () {
        $id = (new FakeView())->helpers['ExternalIdentifier'];
        $wikidata = ['scheme' => 'wikidata', 'id' => 'Q141697087', 'url' => 'https://www.wikidata.org/wiki/Q141697087', 'label' => 'Wikidata'];
        same($wikidata, $id(fakeUri('https://www.wikidata.org/wiki/Q141697087', 'Q141697087'), 'dcterms:identifier'));
        // Every spelling lands on the one canonical page, whatever the label.
        same($wikidata, $id(fakeUri('http://www.wikidata.org/entity/Q141697087', 'Wikidata')));
        same($wikidata, $id(fakeUri('https://m.wikidata.org/wiki/q141697087')));
        // A property or a lexeme is not an entity the collection reconciles to.
        same(null, $id(fakeUri('https://www.wikidata.org/wiki/Property:P31')));

        $doi = ['scheme' => 'doi', 'id' => '10.48734/akofena.n018.vol.1.13.2025', 'url' => 'https://doi.org/10.48734/akofena.n018.vol.1.13.2025', 'label' => 'DOI'];
        same($doi, $id(fakeUri('https://doi.org/10.48734/akofena.n018.vol.1.13.2025', '10.48734/akofena.n018.vol.1.13.2025'), 'bibo:doi'));
        same($doi, $id(fakeUri('http://dx.doi.org/10.48734/akofena.n018.vol.1.13.2025')));
        // A typed DOI on bibo:doi, bare or prefixed; the same text elsewhere is just text.
        same($doi, $id(fakeValue('10.48734/akofena.n018.vol.1.13.2025'), 'bibo:doi'));
        same($doi, $id(fakeValue('doi: 10.48734/akofena.n018.vol.1.13.2025'), 'bibo:doi'));
        same(null, $id(fakeValue('10.48734/akofena.n018.vol.1.13.2025'), 'dcterms:identifier'));
        // An encoded DOI reads decoded, and only path-breaking characters are re-escaped.
        $sici = $id(fakeUri('https://doi.org/10.1002/%28SICI%291097-4571%28199806%2949%3A8%3C693%3A%3AAID-ASI4%3E3.0.CO%3B2-0'));
        same('10.1002/(SICI)1097-4571(199806)49:8<693::AID-ASI4>3.0.CO;2-0', $sici['id']);
        same('https://doi.org/10.1002/(SICI)1097-4571(199806)49:8%3C693::AID-ASI4%3E3.0.CO;2-0', $sici['url']);

        // A query or fragment on the resolver URL is not part of the DOI; an
        // encoded `?` inside the path is.
        $plain = ['scheme' => 'doi', 'id' => '10.1234/example', 'url' => 'https://doi.org/10.1234/example', 'label' => 'DOI'];
        same($plain, $id(fakeUri('https://doi.org/10.1234/example?utm_source=catalogue')));
        same($plain, $id(fakeUri('https://doi.org/10.1234/example#section-2')));
        same($plain, $id(fakeUri('https://doi.org/10.1234/example?a=1#b')));
        $encoded = $id(fakeUri('https://doi.org/10.1234/what%3Fnot'));
        same('10.1234/what?not', $encoded['id']);
        same('https://doi.org/10.1234/what%3Fnot', $encoded['url']);
        same(null, $id(fakeUri('https://doi.org/10.1234/?x=1')), 'nothing after the prefix');

        same(null, $id(fakeUri('https://example.org/10.1234/x')));
        same(null, $id(fakeValue('iwac-index-0000001'), 'dcterms:identifier'));
    });

    test('ExternalIdentifier reads an OpenAlex entity and an ORCID iD by their address', function () {
        $id = (new FakeView())->helpers['ExternalIdentifier'];
        $work = ['scheme' => 'openalex', 'id' => 'W4256569460', 'url' => 'https://openalex.org/W4256569460', 'label' => 'OpenAlex'];
        same($work, $id(fakeUri('https://openalex.org/W4256569460', 'W4256569460'), 'dcterms:identifier'));
        same($work, $id(fakeUri('https://api.openalex.org/works/w4256569460/')));
        same('A5027693883', $id(fakeUri('https://openalex.org/authors/A5027693883'))['id']);
        same(null, $id(fakeUri('https://openalex.org/works?filter=doi:10.1000/182')));

        $orcid = ['scheme' => 'orcid', 'id' => '0000-0002-4340-465X', 'url' => 'https://orcid.org/0000-0002-4340-465X', 'label' => 'ORCID'];
        same($orcid, $id(fakeUri('https://orcid.org/0000-0002-4340-465X', '0000-0002-4340-465X'), 'dcterms:identifier'));
        same($orcid, $id(fakeUri('http://www.orcid.org/0000-0002-4340-465x/')));
        same(null, $id(fakeUri('https://orcid.org/0000-0002-4340')));
        // A bare iD is text: only the address says which scheme it is.
        same(null, $id(fakeValue('0000-0002-4340-465X'), 'dcterms:identifier'));
    });

    test('a DOI, Wikidata, ORCID or OpenAlex value carries its mark; other links keep core markup', function () {
        $values = valueRows([
            'bibo:doi' => ['doi', [fakeUri('https://doi.org/10.48734/akofena.n018.vol.1.13.2025', '10.48734/akofena.n018.vol.1.13.2025')], null],
            'dcterms:identifier' => ['Identifier', [
                fakeUri('https://www.wikidata.org/wiki/Q216920', 'Q216920'),
                fakeUri('https://orcid.org/0000-0002-5768-2845', '0000-0002-5768-2845'),
                fakeUri('https://openalex.org/A5027693883', 'A5027693883'),
                fakeValue('iwac-index-0000001'),
            ], null],
            'fabio:hasURL' => ['URL', [fakeUri('https://example.org/article', 'Article')], null],
        ]);
        $html = (new FakeView())->render('common/resource-values.phtml', ['values' => $values, 'resource' => null]);

        check(str_contains($html, '<a class="uri-value-link ext-id ext-id--doi" href="https://doi.org/10.48734/akofena.n018.vol.1.13.2025" target="_blank" rel="noopener" dir="ltr"><span class="ext-id__mark" role="img" aria-label="DOI" title="DOI"></span><span class="ext-id__id" translate="no">10.48734/akofena.n018.vol.1.13.2025</span></a>'), 'DOI link');
        check(str_contains($html, 'class="uri-value-link ext-id ext-id--wikidata" href="https://www.wikidata.org/wiki/Q216920"'), 'Wikidata link');
        check(str_contains($html, 'aria-label="Wikidata"'), 'the scheme must name the Wikidata link');
        check(str_contains($html, 'class="uri-value-link ext-id ext-id--orcid" href="https://orcid.org/0000-0002-5768-2845"'), 'ORCID link');
        check(str_contains($html, 'class="uri-value-link ext-id ext-id--openalex" href="https://openalex.org/A5027693883"'), 'OpenAlex link');
        // The IWAC key beside it, and an ordinary URL, are untouched.
        check(str_contains($html, '<span class="value-content" dir="auto">iwac-index-0000001</span>'), 'literal identifier changed');
        check(str_contains($html, '<span class="value-content" dir="auto"><a class="uri-value-link" target="_blank" href="https://example.org/article">Article</a></span>'), 'plain URI lost core markup');
        same(4, substr_count($html, 'ext-id__mark'), 'one mark per recognised identifier');
    });

    test('ExternalIdentifier::citationLink preserves human citation labels on Wikidata, OpenAlex and DOI URIs', function () {
        $ext = \OmekaTheme\Helper\ExternalIdentifier::class;
        $wd = $ext::citationLink(fakeUri('https://www.wikidata.org/wiki/Q114056706', 'Heilbrunn (1993). Social Origins.'));
        same('wikidata', $wd['scheme'] ?? null);
        same('Q114056706', $wd['id'] ?? null);
        same('Heilbrunn (1993). Social Origins.', $wd['text'] ?? null);

        $oa = $ext::citationLink(fakeUri('https://openalex.org/W2910891603', 'Masquelier & Soares (2016). Introduction.'));
        same('openalex', $oa['scheme'] ?? null);
        same('Masquelier & Soares (2016). Introduction.', $oa['text'] ?? null);

        // Bare IDs or scheme names as labels fall back to standard .ext-id rendering.
        same(null, $ext::citationLink(fakeUri('https://www.wikidata.org/wiki/Q114056706', 'Q114056706')));
        same(null, $ext::citationLink(fakeUri('https://www.wikidata.org/wiki/Q114056706', 'Wikidata')));
        same(null, $ext::citationLink(fakeUri('https://example.org/article', 'Some article')));
        same(null, $ext::citationLink(fakeValue('Plain literal citation')));
    });

    test('bibo:cites renders collapsed by default with labelled external links, literals and AI mark', function () {
        $fake = new FakeView();
        $values = valueRows([
            'bibo:cites' => ['cites', [
                fakeUri('https://www.wikidata.org/wiki/Q114056706', 'Heilbrunn, John R. (1993). Social Origins.'),
                fakeUri('https://openalex.org/W2910891603', 'Masquelier & Soares (2016). Introduction.'),
                fakeValue('INSAE (2016). Principaux indicateurs.'),
            ], null],
        ]);
        $html = $fake->render('common/resource-values.phtml', ['values' => $values, 'resource' => null]);
        // Label harmonised via TERM_LABELS, closed <details> by default (no `open` attribute).
        check(str_contains($html, '<dt>') && str_contains($html, 'Cited works'), 'harmonised Cited works label');
        check(str_contains($html, '<details class="cites__panel">'), 'bibo:cites must be closed by default');
        check(str_contains($html, 'Show 3 cited works'), 'count summary label');
        check(str_contains($html, 'Hide cited works'), 'collapse label');
        // Human citation labels preserved alongside Wikidata/OpenAlex badges, not replaced with bare IDs.
        check(str_contains($html, '<span class="cites__text">Heilbrunn, John R. (1993). Social Origins.</span>'), 'Wikidata citation text preserved');
        check(str_contains($html, 'class="uri-value-link cites__link cites__link--wikidata" href="https://www.wikidata.org/wiki/Q114056706"'), 'Wikidata citation link');
        check(str_contains($html, 'aria-label="Wikidata Q114056706"'), 'Wikidata badge accessible name');
        check(str_contains($html, 'class="uri-value-link cites__link cites__link--openalex" href="https://openalex.org/W2910891603"'), 'OpenAlex citation link');
        check(str_contains($html, 'INSAE (2016). Principaux indicateurs.'), 'literal citation rendered');
        same(3, substr_count($html, '<li class="cites__item'), 'one list item per cited work');

        // Singular count + iwac:citationModel annotation sets the EU AI mark on the row.
        $aiValues = valueRows([
            'bibo:cites' => ['cites', [
                annotatedValue('Coulon (1983). Le réseau islamique.', '', 'iwac:citationModel'),
            ], null],
        ]);
        $aiHtml = $fake->render('common/resource-values.phtml', ['values' => $aiValues, 'resource' => null]);
        check(str_contains($aiHtml, 'Show 1 cited work<'), 'singular toggle wording');
        check(str_contains($aiHtml, 'class="property property--ai" data-property-term="bibo:cites"'), 'AI class on annotated bibo:cites');
    });

    // ---- RightsBadge: rights statements and licences (issue #13) ---------------

    /** A value stored by the RightsStatements module: its own data type, the same uri(). */
    function fakeRightsStatement(string $uri, string $label): object
    {
        return new class(fakeUri($uri, $label)) {
            public function __construct(private object $value)
            {
            }

            public function type(): string
            {
                return 'rights_statement';
            }

            /** Declared, as on core's ValueRepresentation: the helper asks method_exists(). */
            public function uri(): string
            {
                return $this->value->uri();
            }

            public function __call(string $name, array $args)
            {
                return $this->value->$name(...$args);
            }

            /** The module's badge: an English image, inline-styled. */
            public function asHtml($lang = null): string
            {
                return '<a class="rights-statements-link" href="' . htmlspecialchars($this->value->uri()) . '"><img class="rights-statements-img" style="height: 4em"></a>';
            }
        };
    }

    test('RightsBadge reads a RightsStatements.org statement by its address, whatever the spelling', function () {
        $badge = (new FakeView())->helpers['RightsBadge'];
        $edu = ['scheme' => 'rightsstatements', 'id' => 'InC-EDU', 'url' => 'https://rightsstatements.org/vocab/InC-EDU/1.0/', 'label' => 'In Copyright - Educational Use Permitted', 'icons' => ['inc']];
        // What IWAC stores today (the module, legacy http://) and after the migration (core uri, https).
        same($edu, $badge(fakeRightsStatement('http://rightsstatements.org/vocab/InC-EDU/1.0/', 'In Copyright - Educational Use Permitted'), 'dcterms:rights'));
        same($edu, $badge(fakeUri('https://rightsstatements.org/vocab/InC-EDU/1.0/', 'In Copyright - Educational Use Permitted'), 'dcterms:rights'));
        same($edu, $badge(fakeUri('https://rightsstatements.org/page/inc-edu/1.0/?language=fr'), 'dcterms:license'));
        same($edu, $badge(fakeUri('http://rightsstatements.org/vocab/InC-EDU/1.0'), 'dcterms:rights'));
        same(['noc'], $badge(fakeUri('https://rightsstatements.org/vocab/NoC-US/1.0/'), 'dcterms:rights')['icons']);
        same(['other'], $badge(fakeUri('https://rightsstatements.org/vocab/CNE/1.0/'), 'dcterms:rights')['icons']);
        same('InC-RUU', $badge(fakeUri('http://rightsstatements.org/vocab/InC-RUU/1.0/'), 'dcterms:rights')['id']);
        // An id the vocabulary does not have, another version, another host.
        same(null, $badge(fakeUri('https://rightsstatements.org/vocab/InC-XYZ/1.0/'), 'dcterms:rights'));
        same(null, $badge(fakeUri('https://rightsstatements.org/vocab/InC/2.0/'), 'dcterms:rights'));
        same(null, $badge(fakeUri('https://example.org/vocab/InC/1.0/'), 'dcterms:rights'));
        // Only the rights properties: the same address cited elsewhere is a link.
        same(null, $badge(fakeUri('https://rightsstatements.org/vocab/InC/1.0/'), 'dcterms:references'));
    });

    test('RightsBadge reads a Creative Commons licence, CC0 and the Public Domain Mark', function () {
        $badge = (new FakeView())->helpers['RightsBadge'];
        $bySa = ['scheme' => 'creativecommons', 'id' => 'by-nc-sa-4.0', 'url' => 'https://creativecommons.org/licenses/by-nc-sa/4.0/', 'label' => 'CC BY-NC-SA 4.0', 'icons' => ['cc', 'by', 'nc', 'sa']];
        same($bySa, $badge(fakeUri('https://creativecommons.org/licenses/by-nc-sa/4.0/'), 'dcterms:license'));
        same($bySa, $badge(fakeUri('http://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr'), 'dcterms:license'));
        same($bySa, $badge(fakeUri('https://creativecommons.org/licenses/BY-NC-SA/4.0/legalcode.fr'), 'dcterms:license'));
        same($bySa, $badge(fakeUri('https://creativecommons.org/licenses/by-nc-sa/4.0'), 'dcterms:license'));
        // A ported 3.0 licence keeps its jurisdiction; "deed" is not one.
        $ported = $badge(fakeUri('https://creativecommons.org/licenses/by/3.0/de/deed.en'), 'dcterms:license');
        same('https://creativecommons.org/licenses/by/3.0/de/', $ported['url']);
        same('CC BY 3.0 DE', $ported['label']);
        same(['cc', 'zero'], $badge(fakeUri('https://creativecommons.org/publicdomain/zero/1.0/deed.fr'), 'dcterms:license')['icons']);
        same('Public Domain Mark 1.0', $badge(fakeUri('https://creativecommons.org/publicdomain/mark/1.0/'), 'dcterms:rights')['label']);
        // Not a licence: an element combination CC never issued, a page about licences.
        same(null, $badge(fakeUri('https://creativecommons.org/licenses/nc-sa/4.0/'), 'dcterms:license'));
        same(null, $badge(fakeUri('https://creativecommons.org/about/cclicenses/'), 'dcterms:license'));
    });

    test('RightsBadge reads a legacy literal only by its exact name; free text gets no badge', function () {
        $badge = (new FakeView())->helpers['RightsBadge'];
        same('InC', $badge(fakeValue('In Copyright'), 'dcterms:rights')['id']);
        // The module's capital "Holder", and a typographic dash.
        same('InC-RUU', $badge(fakeValue('In Copyright – Rights-Holder(s) Unlocatable or Unidentifiable'), 'dcterms:rights')['id']);
        same('https://rightsstatements.org/vocab/InC/1.0/', $badge(fakeValue('http://rightsstatements.org/vocab/InC/1.0/'), 'dcterms:rights')['url']);
        same('by-nc-sa-4.0', $badge(fakeValue('CC BY-NC-SA 4.0'), 'dcterms:license')['id']);
        same('by-4.0', $badge(fakeValue('CC-BY-4.0'), 'dcterms:license')['id']);
        same('cc0-1.0', $badge(fakeValue('CC0'), 'dcterms:license')['id']);
        // "All rights reserved" is a notice, not a statement or a licence.
        same(null, $badge(fakeValue('All rights reserved'), 'dcterms:rights'));
        same(null, $badge(fakeValue('Tous droits réservés'), 'dcterms:rights'));
        same(null, $badge(fakeValue('In Copyright, more or less'), 'dcterms:rights'));
        // A linked record is never read as a statement.
        same(null, $badge(fakeValue('In Copyright', null, '', new \stdClass()), 'dcterms:rights'));
    });

    test('a rights statement prints its mark and translated name instead of the module badge', function () {
        $values = valueRows([
            'dcterms:rights' => ['Rights', [
                fakeRightsStatement('http://rightsstatements.org/vocab/InC-EDU/1.0/', 'In Copyright - Educational Use Permitted'),
                fakeValue('All rights reserved'),
            ], null],
            'dcterms:license' => ['License', [fakeUri('https://creativecommons.org/licenses/by-nc-sa/4.0/', 'CC BY-NC-SA 4.0')], null],
        ]);
        $view = new FakeView();
        $view->helpers['translate'] = static fn ($message): string => $message === 'In Copyright - Educational Use Permitted'
            ? 'Protégé par le droit d’auteur - Utilisation à des fins pédagogiques autorisée'
            : (string) $message;
        $html = $view->render('common/resource-values.phtml', ['values' => $values, 'resource' => null]);

        check(str_contains($html, '<a class="uri-value-link rights-mark rights-mark--rightsstatements" href="https://rightsstatements.org/vocab/InC-EDU/1.0/" target="_blank" rel="noopener"><span class="rights-mark__icons" aria-hidden="true"><span class="rights-mark__icon rights-mark__icon--inc"></span></span><span class="rights-mark__label">Protégé par le droit d’auteur - Utilisation à des fins pédagogiques autorisée</span></a>'), 'statement mark');
        check(str_contains($html, 'href="https://creativecommons.org/licenses/by-nc-sa/4.0/"'), 'licence link');
        same(5, substr_count($html, 'rights-mark__icon '), 'one icon for the statement, four for the licence');
        // The module's image is gone; free text stays text.
        check(!str_contains($html, 'rights-statements-img'), 'module badge still printed');
        check(str_contains($html, '<span class="value-content" dir="auto">All rights reserved</span>'), 'free text changed');
    });

    // ---- PageHead: the plate page head of section pages -----------------------

    test('the exhibition and essay layout follows both sites and leaves their indexes alone', function () {
        $head = \OmekaTheme\Helper\PageHead::class;
        foreach (['about', 'a-propos', 'why_newspapers', 'journaux', 'integrisme-cote-d-ivoire',
            'hajj-bf', 'hadj-bf', 'student-activism-bf', 'militantisme-islamique-etudiant',
            'secularism', 'laicite', 'albani-zaria-sermons', 'sermons-albani-zaria'] as $slug) {
            check($head::isEditorial($slug), "missing editorial page $slug");
        }
        foreach (['', 'home', 'exhibits', 'expositions', 'explore', 'team', 'about-extra'] as $slug) {
            check(!$head::isEditorial($slug), "unexpected editorial page $slug");
        }
    });

    test('only long pages with editorial blocks offer a reading guide', function () {
        $head = \OmekaTheme\Helper\PageHead::class;
        $section = '<div class="block-html"><h2>Section</h2></div>';
        check($head::needsGuide($section . $section, true), 'short editorial guide missing');
        check(!$head::needsGuide($section, true), 'a single section has no guide');
        check($head::needsGuide(str_repeat($section, 4)), 'unexpected reading guide eligibility');
        check(!$head::needsGuide(str_repeat($section, 3)), 'unexpected reading guide eligibility');
        check(!$head::needsGuide(str_repeat('<h2>Chart</h2>', 5)), 'unexpected reading guide eligibility');
    });

    /** A Laminas navigation page, or (no label) its container. */
    function fakeNavPage(?string $label, ?string $href = null, ?object $parent = null): object
    {
        if ($label === null) {
            return new \stdClass();
        }
        return new class($label, $href, $parent) {
            public function __construct(private string $label, private ?string $href, private ?object $parent)
            {
            }

            public function getLabel(): string
            {
                return $this->label;
            }

            public function getHref(): string
            {
                return (string) $this->href;
            }

            public function getParent(): ?object
            {
                return $this->parent;
            }

            public function hasPages(): bool
            {
                return false;
            }
        };
    }

    /**
     * A site page with blocks of the given layouts, the site it is on (homepage
     * $homeSlug) and, when $active is given, the navigation page the request is
     * on — as page-title.phtml and page/show.phtml reach them.
     *
     * @return array{0:FakeView,1:object} the view and the page
     */
    function plateView(string $slug, array $layouts, string $homeSlug = 'home', ?object $active = null): array
    {
        $page = new class($slug, $layouts) {
            public function __construct(private string $slug, private array $layouts)
            {
            }

            public function slug(): string
            {
                return $this->slug;
            }

            public function title(): string
            {
                return 'Vue d’ensemble de la collection';
            }

            public function blocks(): array
            {
                $page = $this;
                return array_map(static fn (string $layout, int $i) => new class($layout, $i + 1, $page) {
                    public function __construct(private string $layout, private int $id, private object $page)
                    {
                    }

                    public function layout(): string
                    {
                        return $this->layout;
                    }

                    public function id(): int
                    {
                        return $this->id;
                    }

                    public function page(): object
                    {
                        return $this->page;
                    }
                }, $this->layouts, array_keys($this->layouts));
            }
        };
        $container = fakeNavPage(null);
        $site = new class($homeSlug, $active, $container) {
            public function __construct(private string $homeSlug, private ?object $active, private object $container)
            {
            }

            public function homepage(): object
            {
                return new class($this->homeSlug) {
                    public function __construct(private string $slug)
                    {
                    }

                    public function slug(): string
                    {
                        return $this->slug;
                    }
                };
            }

            public function linkedPages(): array
            {
                return [];
            }

            public function publicNav(): object
            {
                return new class($this->active, $this->container) {
                    public function __construct(private ?object $active, private object $container)
                    {
                    }

                    public function getContainer(): object
                    {
                        return $this->container;
                    }

                    public function findActive($container): array
                    {
                        return $this->active ? ['page' => $this->active, 'depth' => 1] : [];
                    }
                };
            }
        };
        $fake = new FakeView();
        $body = new class {
            public string $class = '';

            public function appendAttribute(string $name, string $value): self
            {
                $this->class = trim($this->class . ' ' . $value);
                return $this;
            }
        };
        $fake->helpers['currentSite'] = static fn () => $site;
        $fake->helpers['htmlElement'] = static fn () => $body;
        $fake->helpers['partial'] = static fn (string $name, array $vars = []): string => $fake->render($name . '.phtml', $vars);
        $fake->helpers['headLink'] = static fn () => new class {
            public function appendStylesheet(...$args): self
            {
                return $this;
            }
        };
        $fake->helpers['pageTitle'] = static fn (...$args): string => '';
        $fake->helpers['sitePagePagination'] = static fn (): string => '';
        $fake->vars = ['site' => $site];
        return [$fake, $page];
    }

    test('PageHead: only a page that opens on its title, and never the homepage, gets the plate', function () {
        $opens = [\OmekaTheme\Helper\PageHead::class, 'opensWithTitle'];
        check($opens(['pageTitle', 'html'], false), 'a section page opening on its title');
        check(!$opens(['pageTitle', 'html'], true), 'the homepage carries the hero, not the plate');
        check(!$opens(['html', 'pageTitle'], false), 'a title further down keeps the section-head voice');
        check(!$opens(['blockGroup'], false), 'a page opening on a block group');
        check(!$opens([], false), 'a page with no blocks');
    });

    test('PageHead::trail is core\'s crumb trail: ancestors linked, the page last, nothing at depth 0', function () {
        $container = fakeNavPage(null);
        $explore = fakeNavPage('Explore', '/s/westafrica/page/explore', $container);
        $overview = fakeNavPage('Collection overview', '/s/westafrica/page/collection-overview', $explore);
        same([
            ['label' => 'Explore', 'url' => '/s/westafrica/page/explore'],
            ['label' => 'Collection overview', 'url' => null],
        ], \OmekaTheme\Helper\PageHead::trail($overview));
        same([], \OmekaTheme\Helper\PageHead::trail($explore), 'a top-level page has no trail');
        same([], \OmekaTheme\Helper\PageHead::trail(null), 'a page outside the navigation has no trail');
    });

    test('PageHead::imageValue accepts a plain asset URL and refuses anything that could leave url() or <style>', function () {
        $value = [\OmekaTheme\Helper\PageHead::class, 'imageValue'];
        same('url("/files/asset/banner.jpg")', $value('/files/asset/banner.jpg'));
        same('url("https://islam.zmo.de/files/asset/a1b2.webp")', $value('https://islam.zmo.de/files/asset/a1b2.webp'));
        foreach ([null, '', 'banner.jpg', '//evil.example/x.jpg', 'javascript:alert(1)', 'data:image/png;base64,AAAA',
            '/files/a.jpg"); background: red; x: url("', '/files/a.jpg)', "/files/a\n.jpg", '/files/</style><script>', '/files/a b.jpg', '/files/a\\.jpg',
        ] as $bad) {
            same(null, $value($bad), var_export($bad, true));
        }
    });

    test('the page-title block is the plate only when it opens the page, with the crumb above the title', function () {
        $active = fakeNavPage('Collection overview', '/p/overview', fakeNavPage('Explore', '/p/explore', fakeNavPage(null)));
        [$fake, $page] = plateView('collection-overview', ['pageTitle', 'html'], 'home', $active);
        $html = $fake->render('common/block-layout/page-title.phtml', ['block' => $page->blocks()[0], 'pageTitle' => $page->title()]);
        check(str_contains($html, '<header class="page-head">'), 'no plate');
        check((bool) preg_match('~<header class="page-head">\s*<nav class="breadcrumbs" aria-label="Breadcrumb"><span><a href="/p/explore">Explore</a></span><span aria-current="page">Collection overview</span></nav>\s*<h1 class="title page-head__title">Vue d’ensemble de la collection</h1>\s*</header>~', $html), "crumb then title inside the plate:\n$html");
        same('has-page-head', $fake->plugin('htmlElement')('body')->class, 'the body is marked for the full-bleed clip');

        // The same block placed second: today's section head, no plate.
        [$fake, $page] = plateView('collection-overview', ['html', 'pageTitle'], 'home', $active);
        $html = $fake->render('common/block-layout/page-title.phtml', ['block' => $page->blocks()[1], 'pageTitle' => $page->title()]);
        same('<h1 class="title">Vue d’ensemble de la collection</h1>', trim($html));
        same('', $fake->plugin('htmlElement')('body')->class);

        // The homepage keeps its hero and no plate, even opening on a title.
        [$fake, $page] = plateView('home', ['pageTitle', 'html']);
        $html = $fake->render('common/block-layout/page-title.phtml', ['block' => $page->blocks()[0], 'pageTitle' => $page->title()]);
        check(!str_contains($html, 'page-head'), 'plate on the homepage');

        // A template call without a block (an older core, a module) degrades to the section head.
        $html = $fake->render('common/block-layout/page-title.phtml', ['pageTitle' => 'Index']);
        same('<h1 class="title">Index</h1>', trim($html));
    });

    test('page/show.phtml prints the crumb above the blocks only when the page does not open on the plate', function () {
        $active = fakeNavPage('Team', '/p/team', fakeNavPage('About', '/p/about', fakeNavPage(null)));
        $render = static function (array $layouts) use ($active): string {
            [$fake, $page] = plateView('team', $layouts, 'home', $active);
            $fake->content = '<div class="blocks-inner"></div>';
            return $fake->render('omeka/site/page/show.phtml', $fake->vars + ['page' => $page, 'pageBodyClass' => 'page site-page-team', 'displayNavigation' => true]);
        };
        $html = $render(['html']);
        check((bool) preg_match('~<nav class="breadcrumbs" aria-label="Breadcrumb"><span><a href="/p/about">About</a></span><span aria-current="page">Team</span></nav>\s*<div class="blocks">~', $html), "crumb above the blocks:\n$html");
        $html = $render(['pageTitle', 'html']);
        check(!str_contains($html, 'breadcrumbs'), 'the plate prints the crumb; show.phtml must not print it twice');
        check(str_contains($html, '<div class="blocks">'), 'blocks wrapper');
    });

    test('rendered pages: the plate opens section pages, once, and nowhere else', function () {
        $dir = ROOT . '/test/fixtures/rendered';
        $expected = [
            // fixture => [plate?, crumb inside it?]
            'page-about.en' => [true, false],
            'page-about.fr' => [true, false],
            'page-exhibit.en' => [true, true],
            'page-overview.fr' => [true, false],
            'page-home.en' => [false, false],
            'item.en' => [false, false],
            'item-set.en' => [false, false],
            'items-browse.en' => [false, false],
        ];
        foreach ($expected as $name => [$plate, $crumb]) {
            $html = (string) file_get_contents("$dir/$name.html");
            same($plate ? 1 : 0, substr_count($html, '<header class="page-head">'), "$name: plate count");
            same($plate, str_contains($html, 'class="has-page-head '), "$name: body class");
            if ($plate) {
                // The crumb sits inside the plate, never between masthead and band.
                $head = substr($html, strpos($html, '<header class="page-head">'));
                $head = substr($head, 0, (int) strpos($head, '</header>'));
                same($crumb, str_contains($head, '<nav class="breadcrumbs"'), "$name: crumb in the plate");
                same($crumb ? 1 : 0, substr_count($html, '<nav class="breadcrumbs"'), "$name: crumb count");
            }
        }
    });

    test('an uploaded banner reaches the plate as a validated inline rule', function () {
        $layout = (string) file_get_contents(ROOT . '/view/layout/layout.phtml');
        check(str_contains($layout, '$pageHeadImage = $customBannerAsset ? $this->PageHead()::imageValue('), 'layout no longer validates the image URL');
        check(str_contains($layout, '.page-head::before { background-image: <?php echo $pageHeadImage; ?>; }'), 'layout no longer prints the rule');
        foreach (glob(ROOT . '/test/fixtures/rendered/*.html') ?: [] as $file) {
            check(!str_contains((string) file_get_contents($file), '.page-head::before'), basename($file) . ': no custom banner, no rule');
        }
    });

    // ---- Run ----------------------------------------------------------------

    $failed = 0;
    foreach ($tests as $name => $fn) {
        try {
            $fn();
            echo "ok - $name\n";
        } catch (\Throwable $e) {
            $failed++;
            echo "not ok - $name\n  " . get_class($e) . ': ' . str_replace("\n", "\n  ", $e->getMessage()) . "\n";
        }
    }
    echo sprintf("%d tests, %d failed\n", count($tests), $failed);
    exit($failed ? 1 : 0);
}
