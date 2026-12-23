<?php
/**
 * The slice of Omeka S — and of the modules the live sites run — that the
 * theme's templates call, faked well enough to render whole pages for the
 * JavaScript behaviour suite. Loaded by render-fixtures.php; see its docblock
 * for why the fixtures exist.
 *
 * What is real and what is faked:
 *
 * - REAL: every template under view/ (layout.phtml included), every helper
 *   under helper/, and the French catalogue the theme ships (language/fr.mo).
 * - FAKED HERE: core's view helpers (url, hyperlink, pagination, thumbnail,
 *   pageTitle, the head containers…), its representations (site, page,
 *   resource, value…) and the markup core and modules print AROUND the
 *   theme's templates — the page-block grid, the Mirador block, the sort
 *   selector, the navigation menu. Each piece says what it imitates; the
 *   core- and module-owned markup was copied from the live site (October
 *   2026), trimmed where only its length differed.
 *
 * Deliberately left out, because each would churn every fixture without
 * changing a DOM a test can see: Laminas' attribute escaping (`&#x20;` for a
 * space — htmlspecialchars decodes to the same DOM and keeps the fixtures
 * readable), the `?v=` cache-buster on asset URLs (every version bump would
 * restale every file), and core's French catalogue (strings only core
 * translates — property labels, "Close" — stay English on the French pages).
 */
declare(strict_types=1);

namespace IwacThemeTest\Fixtures;

use IwacThemeTest\FakeView;

use const IwacThemeTest\ROOT;

/** The theme's gettext catalogue, read from the compiled .mo Omeka loads. */
final class Catalog
{
    /** @var array<string,string> */
    private array $messages = [];

    public static function english(): self
    {
        return new self();
    }

    public static function fromMo(string $file): self
    {
        $catalog = new self();
        $bytes = (string) file_get_contents($file);
        $header = unpack('Vmagic/Vrevision/Vcount/Voriginals/Vtranslations', substr($bytes, 0, 20));
        if (!$header || $header['magic'] !== 0x950412de) {
            throw new \RuntimeException("$file is not a little-endian .mo catalogue");
        }
        for ($i = 0; $i < $header['count']; $i++) {
            $original = unpack('Vlength/Voffset', substr($bytes, $header['originals'] + $i * 8, 8));
            $translation = unpack('Vlength/Voffset', substr($bytes, $header['translations'] + $i * 8, 8));
            $catalog->messages[substr($bytes, $original['offset'], $original['length'])]
                = substr($bytes, $translation['offset'], $translation['length']);
        }
        return $catalog;
    }

    public function translate(string $message): string
    {
        $translated = $this->messages[$message] ?? '';
        return $translated !== '' ? $translated : $message;
    }

    public function plural(string $singular, string $plural, int $count): string
    {
        $forms = $this->messages[$singular . "\0" . $plural] ?? null;
        if ($forms === null) {
            return $count === 1 ? $singular : $plural;
        }
        // fr.po: nplurals=2; plural=(n > 1).
        return explode("\0", $forms)[$count > 1 ? 1 : 0];
    }
}

/**
 * One rendering's request: which site, path and query the page answers, and
 * the view rendering it. Representations read it to build their URLs and to
 * render their partials, as Omeka's reach the service container.
 */
final class Request
{
    public static FakeView $view;

    public static Request $current;

    public function __construct(
        public readonly Site $site,
        public readonly string $path,
        /** @var array<string,string> */
        public readonly array $query = [],
        /** @var array<string,string> */
        public readonly array $route = [],
    ) {
    }

    /** Core's url(null, [], ['query' => …, 'fragment' => …], true): the current route. */
    public function url(array $query = [], string $fragment = ''): string
    {
        $url = $this->path;
        if ($query) {
            $url .= '?' . http_build_query($query);
        }
        return $fragment !== '' ? $url . '#' . $fragment : $url;
    }
}

/**
 * Core's SetBrowseDefaults (4.2.1), run by the browse controller before the
 * page renders: an address that names no sort gets the default written into
 * its query, and flagged.
 */
function withBrowseDefaults(array $query, string $sortBy = 'created', string $sortOrder = 'desc'): array
{
    return $query
        + (isset($query['sort_by']) ? [] : ['sort_by_default' => '', 'sort_by' => $sortBy])
        + (isset($query['sort_order']) ? [] : ['sort_order_default' => '', 'sort_order' => $sortOrder]);
}

/** The query core's own pagination links carry: Omeka\View\Helper\Pagination::getUrl(). */
function withoutDefaultSort(array $query): array
{
    foreach (['sort_by', 'sort_order'] as $name) {
        if (isset($query[$name . '_default'])) {
            unset($query[$name]);
        }
        unset($query[$name . '_default']);
    }
    return $query;
}

/**
 * A site page, as SitePageBySlug, breadcrumbs, the PWA manifest, page/show.phtml
 * and the page-title block read it. Its blocks are what withLayouts() gave it:
 * core's SitePageRepresentation::blocks(), in position order.
 */
final class Page
{
    /** @var list<string> */
    private array $layouts = [];

    public function __construct(private Site $site, private string $slug, private string $title)
    {
    }

    /** @param list<string> $layouts the page's block layouts, in order */
    public function withLayouts(array $layouts): self
    {
        $page = clone $this;
        $page->layouts = $layouts;
        return $page;
    }

    /** @return list<PageBlock> */
    public function blocks(): array
    {
        $blocks = [];
        foreach ($this->layouts as $i => $layout) {
            $blocks[] = new PageBlock($layout, [], $i + 1, $this);
        }
        return $blocks;
    }

    public function slug(): string
    {
        return $this->slug;
    }

    public function title(): string
    {
        return $this->title;
    }

    public function siteUrl(): string
    {
        return $this->site->siteUrl() . '/page/' . $this->slug;
    }
}

final class Site
{
    /**
     * @param array<string,string> $pages slug => title
     * @param list<array{0:string,1:list<string>}> $navigation [top-level slug, child slugs]
     */
    public function __construct(
        private int $id,
        private string $slug,
        private string $title,
        private string $summary,
        private array $pages,
        private array $navigation,
        private string $homepage,
    ) {
    }

    public function id(): int
    {
        return $this->id;
    }

    public function slug(): string
    {
        return $this->slug;
    }

    public function title(): string
    {
        return $this->title;
    }

    public function summary(): string
    {
        return $this->summary;
    }

    public function siteUrl(): string
    {
        return '/s/' . $this->slug;
    }

    /**
     * Core's inherited url() answers only when Omeka\Status takes the request
     * for a site request, and that answer is memoized; on IWAC SEO's clean
     * routes it was null for whole pages. Templates use siteUrl(), which
     * assembles the site route directly; null here keeps them honest.
     */
    public function url(): ?string
    {
        return null;
    }

    /** @return list<Page> */
    public function pages(): array
    {
        $pages = [];
        foreach ($this->pages as $slug => $title) {
            $pages[] = new Page($this, $slug, $title);
        }
        return $pages;
    }

    public function page(string $slug): Page
    {
        return new Page($this, $slug, $this->pages[$slug] ?? throw new \LogicException("no page '$slug'"));
    }

    public function homepage(): Page
    {
        return $this->page($this->homepage);
    }

    /** @return list<Page> */
    public function linkedPages(): array
    {
        return array_map(fn (array $entry): Page => $this->page($entry[0]), $this->navigation);
    }

    public function publicNav(): object
    {
        $site = $this;
        return new class($site) {
            private object $container;

            public function __construct(private Site $site)
            {
                $this->container = new \stdClass();
            }

            public function menu(): self
            {
                return $this;
            }

            public function renderMenu($container, array $options = []): string
            {
                return $this->site->renderMenu($options);
            }

            public function getContainer(): object
            {
                return $this->container;
            }

            /** Laminas' findActive(): the deepest page the request is on, else []. */
            public function findActive($container): array
            {
                return $this->site->findActive($container);
            }
        };
    }

    /**
     * Laminas' findActive() over the site navigation for the current request:
     * ['page' => the active page, 'depth' => 0 for a top-level entry, 1 for a
     * child], or [] for a page the navigation does not link.
     */
    public function findActive(object $container): array
    {
        $here = Request::$current->path;
        foreach ($this->navigation as [$slug, $children]) {
            $page = $this->page($slug);
            $top = new NavPage($page->title(), $page->siteUrl(), $container, (bool) $children);
            if ($page->siteUrl() === $here) {
                return ['page' => $top, 'depth' => 0];
            }
            foreach ($children as $child) {
                $childPage = $this->page($child);
                if ($childPage->siteUrl() === $here) {
                    return ['page' => new NavPage($childPage->title(), $childPage->siteUrl(), $top, false), 'depth' => 1];
                }
            }
        }
        return [];
    }

    /**
     * Laminas' Menu::renderNormalMenu() over the site navigation, in its own
     * layout (four-space steps, `class="navigation"` on the root list only).
     * Live markup marks the current page's branch `li.active` and its own
     * link aria-current="page" — in the header and the footer alike.
     */
    public function renderMenu(array $options): string
    {
        $maxDepth = (int) ($options['maxDepth'] ?? -1);
        $here = Request::$current->path;
        $item = function (string $slug, array $children, int $depth, string $pad) use (&$item, $maxDepth, $here): string {
            $page = $this->page($slug);
            $url = $page->siteUrl();
            $childUrls = array_map(fn (string $child): string => $this->page($child)->siteUrl(), $children);
            $active = $url === $here || in_array($here, $childUrls, true);
            $html = $pad . '<li' . ($active ? ' class="active"' : '') . ">\n"
                . $pad . '    <a href="' . htmlspecialchars($url) . '"' . ($url === $here ? ' aria-current="page"' : '') . '>'
                . htmlspecialchars($page->title()) . "</a>\n";
            if ($children && ($maxDepth < 0 || $depth < $maxDepth)) {
                $html .= $pad . "    <ul>\n";
                foreach ($children as $child) {
                    $html .= $item($child, [], $depth + 1, $pad . '        ');
                }
                $html .= $pad . "    </ul>\n";
            }
            return $html . $pad . "</li>\n";
        };
        $html = "<ul class=\"navigation\">\n";
        foreach ($this->navigation as [$slug, $children]) {
            $html .= $item($slug, $children, 0, '    ');
        }
        return $html . '</ul>';
    }
}

/**
 * A Laminas navigation page (Laminas\Navigation\Page\AbstractPage), as
 * PageHead::trail() and core's page/show.phtml read it. A top-level entry's
 * parent is the navigation container, which is not a page.
 */
final class NavPage
{
    public function __construct(private string $label, private string $href, private object $parent, private bool $hasPages)
    {
    }

    public function getLabel(): string
    {
        return $this->label;
    }

    public function getHref(): string
    {
        return $this->href;
    }

    public function getParent(): object
    {
        return $this->parent;
    }

    public function hasPages(): bool
    {
        return $this->hasPages;
    }
}

/** A property, as resource-values.phtml labels it. */
final class Property
{
    public function __construct(private string $term, private string $label)
    {
    }

    public function term(): string
    {
        return $this->term;
    }

    public function label(): string
    {
        return $this->label;
    }
}

/**
 * The properties the fixtures use: term => [label, alternate label]. The
 * alternate is what the IWAC resource templates rename a property to.
 */
const PROPERTIES = [
    'dcterms:title' => ['Title', null],
    'dcterms:type' => ['Type', null],
    'dcterms:publisher' => ['Publisher', null],
    'dcterms:date' => ['Date', null],
    'dcterms:language' => ['Language', null],
    'dcterms:subject' => ['Subject', null],
    'dcterms:spatial' => ['Spatial Coverage', null],
    'dcterms:description' => ['Description', null],
    'dcterms:alternative' => ['Alternative Title', null],
    'bibo:shortDescription' => ['Short Description', 'DescriptionAI'],
    'iwac:summaryModel' => ['AI Model - Summary', null],
    'dcterms:isPartOf' => ['Is Part Of', null],
    'iwac:descriptionModel' => ['AI Model - Description', null],
    'dcterms:identifier' => ['Identifier', null],
    'dcterms:rights' => ['Rights', null],
];

/** What resource-values.phtml takes: term => property, alternate label, values. */
function valueRows(array $values): array
{
    $rows = [];
    foreach ($values as $term => $list) {
        [$label, $alternate] = PROPERTIES[$term] ?? throw new \LogicException("no property '$term'");
        $rows[$term] = ['property' => new Property($term, $label), 'alternate_label' => $alternate, 'values' => $list];
    }
    return $rows;
}

/** A value annotation: its own values, rendered by core through common/resource-values. */
final class Annotation
{
    /** @param array<string,list<Value>> $values */
    public function __construct(private int $id, private array $values)
    {
    }

    public function id(): int
    {
        return $this->id;
    }

    /** Core's value(): the first value of a term, or null. */
    public function value(string $term): ?Value
    {
        return $this->values[$term][0] ?? null;
    }

    /** Core's values(): the property rows, empty when the annotation holds none. */
    public function values(): array
    {
        return valueRows($this->values);
    }

    public function displayValues(): string
    {
        // Core passes the annotation as $resource; it carries no language or
        // template of its own, which is what null tells the template too.
        return Request::$view->partial('common/resource-values', ['values' => valueRows($this->values), 'resource' => null]);
    }
}

final class Value
{
    public function __construct(
        private string $text,
        private string $lang = '',
        private ?Resource $linked = null,
        private ?string $html = null,
        private ?Annotation $annotation = null,
        private ?string $uri = null,
    ) {
    }

    public static function link(Resource $resource): self
    {
        return new self('', '', $resource);
    }

    /** Core's `uri` data type: an address, with an optional label as its value. */
    public static function fromUri(string $uri, string $label = ''): self
    {
        return new self($label, '', null, null, null, $uri);
    }

    public function uri(): string
    {
        return (string) $this->uri;
    }

    public function type(): string
    {
        if ($this->uri !== null) {
            return 'uri';
        }
        if (!$this->linked) {
            return 'literal';
        }
        return ['items' => 'resource:item', 'item_sets' => 'resource:itemset', 'media' => 'resource:media'][$this->linked->resourceName()];
    }

    public function lang(): string
    {
        return $this->lang;
    }

    public function value(): string
    {
        return $this->text;
    }

    public function valueResource(): ?Resource
    {
        return $this->linked;
    }

    public function valueAnnotation(): ?Annotation
    {
        return $this->annotation;
    }

    public function isPublic(): bool
    {
        return true;
    }

    public function __toString(): string
    {
        if ($this->uri !== null) {
            return $this->text !== '' ? $this->text : $this->uri;
        }
        return $this->linked ? $this->linked->displayTitle() : $this->text;
    }

    /**
     * Core's asHtml(): linkPretty('square') for a resource, escaped text
     * otherwise. Like 4.2.1, a string argument is shorthand for
     * ['lang' => $string], and the linked title is looked up in that language.
     */
    public function asHtml($options = []): string
    {
        $lang = is_array($options) ? ($options['lang'] ?? null) : $options;
        if ($this->html !== null) {
            return $this->html;
        }
        if ($this->uri !== null) {
            // Core's Uri data type: the label, or the address itself, as a link.
            return '<a class="uri-value-link" target="_blank" href="' . htmlspecialchars($this->uri) . '">'
                . htmlspecialchars($this->text !== '' ? $this->text : $this->uri) . '</a>';
        }
        if ($this->linked) {
            $thumbnail = $this->linked->thumbnailDisplayUrl('square');
            return '<a class="resource-link" href="' . htmlspecialchars($this->linked->url()) . '">'
                . ($thumbnail ? '<img src="' . htmlspecialchars($thumbnail) . '" alt="">' : '')
                . '<span class="resource-name">' . htmlspecialchars($this->linked->displayTitle(null, $lang)) . '</span></a>';
        }
        return nl2br(htmlspecialchars($this->text), false);
    }
}

/** An item, item set or media representation. */
final class Resource
{
    /** The class term behind each label the fixtures give a record. */
    private const CLASSES = [
        'Article' => 'bibo:Article', 'Islamic periodical' => 'bibo:Issue', 'Document' => 'bibo:Document',
        'Audio' => 'bibo:AudioVisualDocument', 'Moving image' => 'bibo:AudioVisualDocument', 'Image' => 'bibo:Image',
        'Book' => 'bibo:Book', 'Thesis' => 'bibo:Thesis', 'Place' => 'dcterms:Location', 'Organization' => 'foaf:Organization',
    ];

    private const PATHS = ['items' => 'item', 'item_sets' => 'item-set', 'media' => 'media'];

    /** @var array<string,list<Value>> */
    private array $values = [];

    /** @var list<array{0:string,1:Resource}> resources whose $term value points here */
    private array $subjects = [];

    /** A media's item: set by of(). */
    private ?Resource $parent = null;

    /** A YouTube media's video id: set by youtube(). */
    private ?string $youtubeId = null;

    /**
     * Every resource built, by site slug and id — what the fake API searches.
     * records() builds a site's records afresh for each page, so the latest
     * build of an id is the one a search finds, as it is the one the page
     * renders.
     *
     * @var array<string, array<int, Resource>>
     */
    public static array $all = [];

    public function __construct(
        private Site $site,
        private string $resourceName,
        private int $id,
        private string $title,
        private ?string $classLabel = null,
        private ?string $thumbnail = null,
        private ?string $description = null,
    ) {
        self::$all[$site->slug()][$id] = $this;
    }

    public function site(): Site
    {
        return $this->site;
    }

    /** @param list<Value|string> $values */
    public function with(string $term, array $values): self
    {
        $this->values[$term] = array_map(static fn ($v) => $v instanceof Value ? $v : new Value($v), $values);
        return $this;
    }

    /**
     * $subject's $term value points here. The value is written on $subject
     * too (unless it already carries it), because the API search core runs
     * for the block reads the relation from the subject's own values.
     */
    public function linkedFrom(string $term, Resource $subject): self
    {
        $this->subjects[] = [$term, $subject];
        if (!array_filter($subject->value($term, ['all' => true]), fn (Value $v): bool => $v->valueResource() === $this)) {
            $subject->values[$term][] = Value::link($this);
        }
        return $this;
    }

    public function id(): int
    {
        return $this->id;
    }

    public function resourceName(): string
    {
        return $this->resourceName;
    }

    /**
     * Core's displayTitle(): a `dcterms:title` value written with with() is
     * matched against $lang exactly as core matches it, so a locale filter
     * that leaves out the title's tag prints the default, as it does live.
     */
    public function displayTitle($default = null, $lang = null): string
    {
        if (isset($this->values['dcterms:title'])) {
            $title = $this->value('dcterms:title', ['lang' => $lang]);
            return $title ? $title->value() : (string) ($default ?? '[Untitled]');
        }
        return $this->title !== '' ? $this->title : (string) $default;
    }

    /** Core's: the first description $lang lets through, as text. */
    public function displayDescription($default = null, $lang = null)
    {
        $value = $this->value('dcterms:description', ['lang' => $lang]);
        return $value ? $value->value() : ($this->description ?? $default);
    }

    public function url($action = null): string
    {
        return $this->site->siteUrl() . '/' . self::PATHS[$this->resourceName] . '/' . $this->id;
    }

    public function siteUrl($siteSlug = null, $canonical = false, $action = null): string
    {
        return $this->url();
    }

    /** Core's link(): the hyperlink helper on this resource's URL. */
    public function link($text, $action = null, array $attributes = []): string
    {
        return $this->linkRaw(htmlspecialchars((string) $text), $action, $attributes);
    }

    public function linkRaw($html, $action = null, array $attributes = []): string
    {
        return '<a href="' . htmlspecialchars($this->url()) . '"' . attributes($attributes) . '>' . $html . '</a>';
    }

    public function value(string $term, array $options = [])
    {
        $values = $this->values[$term] ?? [];
        // Core (4.2.1) keeps a value only when its language is in the list,
        // compared exactly: 'en' does not match a filter of ['en-US', ''].
        if (isset($options['lang'])) {
            $langs = (array) $options['lang'];
            $values = array_values(array_filter($values, static fn (Value $v): bool => in_array($v->lang(), $langs, true)));
        }
        if (!empty($options['all'])) {
            return $values;
        }
        return $values[0] ?? ($options['default'] ?? null);
    }

    public function values(): array
    {
        return valueRows($this->values);
    }

    public function displayValues(): string
    {
        return Request::$view->partial('common/resource-values', ['values' => $this->values(), 'resource' => $this]);
    }

    public function resourceClass(): ?object
    {
        return $this->classLabel === null ? null : new class(self::CLASSES[$this->classLabel] ?? 'fake:' . $this->classLabel) {
            public function __construct(private string $term)
            {
            }

            public function term(): string
            {
                return $this->term;
            }
        };
    }

    public function displayResourceClassLabel(): ?string
    {
        return $this->classLabel;
    }

    public function resourceTemplate(): ?object
    {
        return null;
    }

    public function primaryMedia(): ?object
    {
        return null;
    }

    /** This media belongs to $item (what a media's item() returns). */
    public function of(Resource $item): self
    {
        $this->parent = $item;
        return $this;
    }

    /** This media was ingested from YouTube: core renders it with the Youtube renderer. */
    public function youtube(string $id): self
    {
        $this->youtubeId = $id;
        return $this;
    }

    /** What the ingester stored: the video id, for a YouTube media. */
    public function mediaData(): array
    {
        return $this->youtubeId === null ? [] : ['id' => $this->youtubeId];
    }

    public function item(): ?Resource
    {
        return $this->parent;
    }

    public function renderer(): string
    {
        return $this->youtubeId === null ? 'file' : 'youtube';
    }

    public function originalUrl(): ?string
    {
        return $this->thumbnail === null ? null : '/files/original/' . $this->thumbnail . '.jpg';
    }

    /**
     * Core's media view helper: the renderer's markup in
     * `<div class="media-render {renderer}">`. A file media goes through
     * ThumbnailRenderer — the thumbnail, linked to the original, the item or the
     * media as $options['link'] says, titled with the media's title. A YouTube
     * media goes through the Youtube renderer: a 420x315 iframe on the embed URL.
     */
    public function render(array $options = []): string
    {
        if ($this->youtubeId !== null) {
            $html = sprintf(
                '<iframe width="420" height="315" src="https://www.youtube.com/embed/%s" title="%s" frameborder="0" allowfullscreen></iframe>',
                htmlspecialchars($this->youtubeId),
                htmlspecialchars($this->title),
            );
        } else {
            $src = $this->thumbnailDisplayUrl($options['thumbnailType'] ?? 'large');
            $html = $src === null ? '' : '<img src="' . htmlspecialchars($src) . '" alt="">';
            $url = match ($options['link'] ?? 'original') {
                'original' => $this->originalUrl(),
                'item' => $this->parent?->url(),
                'media' => $this->url(),
                default => null,
            };
            if ($url !== null && $html !== '') {
                $html = sprintf('<a href="%s" title="%s">%s</a>', htmlspecialchars($url), htmlspecialchars($this->title), $html);
            }
        }
        return sprintf('<div class="media-render %s">%s</div>', $this->renderer(), $html);
    }

    public function thumbnailDisplayUrl(string $type): ?string
    {
        return $this->thumbnail === null ? null : '/files/' . $type . '/' . $this->thumbnail . '.jpg';
    }

    public function created(): \DateTimeImmutable
    {
        return new \DateTimeImmutable('2021-03-04T10:00:00+00:00');
    }

    /** The relation facets core offers for this resource's subject values. */
    private function relations(): array
    {
        $relations = [];
        foreach ($this->subjects as [$term]) {
            $relations[$term] = RELATIONS[$term] ?? throw new \LogicException("no relation for '$term'");
        }
        return $relations;
    }

    public function subjectValueTotalCount($property = null, $resourceType = null, $siteId = null): int
    {
        return count($this->subjectRows($property === null ? null : (string) $property));
    }

    /** The subject values core pages through, in core's order (relation, then title). */
    private function subjectRows(?string $propertyId): array
    {
        $rows = array_values(array_filter(
            $this->subjects,
            static fn (array $s): bool => !$propertyId || RELATIONS[$s[0]][1] === (int) strtok($propertyId, '-'),
        ));
        usort($rows, static fn (array $a, array $b): int => [RELATIONS[$a[0]][1], $a[1]->displayTitle()] <=> [RELATIONS[$b[0]][1], $b[1]->displayTitle()]);
        return $rows;
    }

    /** Core's subjectValues(): one page, grouped by property label. */
    public function subjectValues($page = null, $perPage = null, $propertyId = null, $resourceType = null, $siteId = null): array
    {
        $rows = $this->subjectRows($propertyId === null ? null : (string) $propertyId);
        if ($page && $perPage) {
            $rows = array_slice($rows, ((int) $page - 1) * (int) $perPage, (int) $perPage);
        }
        $grouped = [];
        foreach ($rows as [$term, $subject]) {
            $grouped[PROPERTIES[$term][0]][] = [
                'val' => new class($subject) {
                    public function __construct(private Resource $subject)
                    {
                    }

                    public function resource(): Resource
                    {
                        return $this->subject;
                    }
                },
                'property_label' => PROPERTIES[$term][0],
                'property_alternate_label' => null,
            ];
        }
        return $grouped;
    }

    /**
     * Core's displaySubjectValues(): the relations pointing here, the active
     * one parsed from ?resource_property=, its count and one page of it,
     * handed to the theme's common/linked-resources.
     */
    public function displaySubjectValues(array $options = []): string
    {
        if (!$this->subjects) {
            return '';
        }
        $properties = [];
        foreach ($this->relations() as $term => [$compoundId, $propertyId]) {
            [$label] = PROPERTIES[$term];
            $properties[] = ['compound_id' => $compoundId, 'property_id' => $propertyId, 'label' => $label, 'label_is_translatable' => true, 'term' => $term];
        }
        // Core sorts them by property id.
        usort($properties, static fn (array $a, array $b): int => $a['property_id'] <=> $b['property_id']);
        $resourceProperty = $options['resourceProperty'] ?? 'items:';
        [$resourceType, $propertyId] = explode(':', $resourceProperty) + [1 => ''];
        $page = $options['page'] ?? null;
        $perPage = $options['perPage'] ?? null;
        return Request::$view->partial('common/linked-resources', [
            'objectResource' => $this,
            'subjectValues' => $this->subjectValues($page, $perPage, $propertyId, $resourceType),
            'page' => $page,
            'perPage' => $perPage,
            'totalCount' => count($this->subjectRows($propertyId)),
            'resourceProperty' => $resourceProperty,
            'propertyId' => $propertyId,
            'resourceType' => $resourceType,
            'resourcePropertiesAll' => ['items' => $properties, 'item_sets' => [], 'media' => []],
        ]);
    }
}

/**
 * Subject-value relations: term => [core's compound facet id, property id].
 * The ids are Dublin Core's in a stock Omeka install.
 */
const RELATIONS = [
    'dcterms:publisher' => ['items:5-86', 5],
    'dcterms:subject' => ['items:3-86,329', 3],
];

/**
 * Core's api() helper, as far as the templates use it: an item search over
 * the records the site has built, understanding the query
 * LinkedResourcesPaging::apiQuery() writes — `res` (a value pointing at a
 * resource, through one property id or any) and `in` on a term (a value
 * containing the text, case- and accent-insensitive like the database
 * collation), sort_by `title` or a term, limit and offset. Anything else in a
 * query is refused rather than ignored, so a template asking for more than
 * the fake answers fails here instead of rendering a plausible wrong page.
 */
final class Api
{
    public function search(string $resourceName, array $query = []): object
    {
        if ($resourceName !== 'items') {
            throw new \LogicException("the fake API searches items only, not '$resourceName'");
        }
        // The homepage hero's two corpus counts (helper/BannerStats.php): a
        // COUNT over thousands of public items in a set of resource classes,
        // which the fake's handful of records cannot stand in for. Answer with
        // the live figures (2026-11), keyed by the class list's first id.
        if (isset($query['resource_class_id'])) {
            $unknown = array_diff(array_keys($query), ['resource_class_id', 'is_public', 'limit']);
            if ($unknown || ($query['limit'] ?? null) !== 0) {
                throw new \LogicException('the fake API counts resource classes with limit 0 only');
            }
            $total = match ($query['resource_class_id'][0] ?? null) {
                36 => 21031, // items: articles, publications, documents, …
                94 => 6056,  // index: authority records
                default => throw new \LogicException('the fake API has no count for these resource classes'),
            };
            return self::result([], $total);
        }
        $unknown = array_diff(array_keys($query), ['property', 'sort_by', 'sort_order', 'limit', 'offset', 'site_id']);
        if ($unknown) {
            throw new \LogicException('the fake API does not understand ' . implode(', ', $unknown));
        }
        $site = Request::$current->site->slug();
        $items = array_values(array_filter(
            Resource::$all[$site] ?? [],
            static fn (Resource $r): bool => $r->resourceName() === 'items'
                && array_reduce($query['property'] ?? [], static fn (bool $ok, array $row): bool => $ok && self::matches($r, $row), true),
        ));
        $sortBy = $query['sort_by'] ?? 'created';
        $key = static fn (Resource $r): string => $sortBy === 'title'
            ? self::fold($r->displayTitle())
            : (string) ($r->value($sortBy, ['default' => null]) ?? '');
        usort($items, static fn (Resource $a, Resource $b): int => [$key($a), $a->id()] <=> [$key($b), $b->id()]);
        if (strtolower((string) ($query['sort_order'] ?? 'asc')) === 'desc') {
            $items = array_reverse($items);
        }
        $total = count($items);
        $items = array_slice($items, (int) ($query['offset'] ?? 0), isset($query['limit']) ? (int) $query['limit'] : null);
        return self::result($items, $total);
    }

    /** What core's api()->search() returns: the page of records and the total. */
    private static function result(array $items, int $total): object
    {
        return new class($items, $total) {
            public function __construct(private array $items, private int $total)
            {
            }

            public function getContent(): array
            {
                return $this->items;
            }

            public function getTotalResults(): int
            {
                return $this->total;
            }
        };
    }

    private static function matches(Resource $resource, array $row): bool
    {
        $text = (string) $row['text'];
        $property = $row['property'];
        $terms = $property === '' ? array_keys(PROPERTIES) : [is_int($property) ? self::term($property) : $property];
        foreach ($terms as $term) {
            foreach ($resource->value($term, ['all' => true]) as $value) {
                $hit = match ($row['type']) {
                    'res' => $value->valueResource() && $value->valueResource()->id() === (int) $text,
                    'in' => str_contains(self::fold((string) $value), self::fold($text)),
                    default => throw new \LogicException("the fake API has no '{$row['type']}' query"),
                };
                if ($hit) {
                    return true;
                }
            }
        }
        return false;
    }

    private static function term(int $propertyId): string
    {
        foreach (RELATIONS as $term => [, $id]) {
            if ($id === $propertyId) {
                return $term;
            }
        }
        throw new \LogicException("no fake property $propertyId");
    }

    /** utf8mb4_unicode_ci, near enough: lowercase, accents off. */
    public static function fold(string $text): string
    {
        $text = mb_strtolower($text, 'UTF-8');
        return strtr($text, ['à' => 'a', 'â' => 'a', 'ä' => 'a', 'ç' => 'c', 'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e',
            'î' => 'i', 'ï' => 'i', 'ô' => 'o', 'ö' => 'o', 'ù' => 'u', 'û' => 'u', 'ü' => 'u', '’' => "'"]);
    }
}

/** An asset (page-block image), as core's thumbnail() and asset.phtml read it. */
final class Asset
{
    public function __construct(private string $hash, private string $altText = '')
    {
    }

    public function altText(): string
    {
        return $this->altText;
    }

    public function name(): string
    {
        return 'IMG_' . substr($this->hash, 0, 4) . '.jpg';
    }

    public function thumbnailDisplayUrl(string $type): string
    {
        return '/files/asset/' . $this->hash . '.webp';
    }
}

/**
 * A site page block, as a block layout's template reads it: core's
 * SitePageBlockRepresentation (layout, dataValue, id, page). Core's
 * blockLayout() helper prints the <div class="block block-…"> wrapper around
 * the template's output, which render-fixtures.php's blocks() reproduces.
 */
final class PageBlock
{
    public function __construct(private string $layout, private array $data = [], private int $id = 0, private ?Page $page = null)
    {
    }

    public function id(): int
    {
        return $this->id;
    }

    public function page(): Page
    {
        return $this->page ?? throw new \LogicException('this block was built without its page');
    }

    public function layout(): string
    {
        return $this->layout;
    }

    public function dataValue(string $key, mixed $default = null): mixed
    {
        return $this->data[$key] ?? $default;
    }
}

/** HTML attributes in the order given, values escaped. */
function attributes(array $attributes): string
{
    $html = '';
    foreach ($attributes as $name => $value) {
        $html .= ' ' . $name . '="' . htmlspecialchars((string) $value) . '"';
    }
    return $html;
}

/** headMeta(), headLink(), headScript(), headStyle(), headTitle(): accept everything, print nothing. */
final class HeadContainer
{
    private \ArrayObject $container;

    public function __construct()
    {
        $this->container = new \ArrayObject();
    }

    public function getContainer(): \ArrayObject
    {
        return $this->container;
    }

    public function __call(string $name, array $args): self
    {
        return $this;
    }

    public function __toString(): string
    {
        return '';
    }
}

/**
 * inlineScript(): the body-end scripts, which the fixtures keep as a record of
 * what a page loads. Like Laminas' HeadScript, a file already queued is not
 * queued again — a page with three blocks on one template loads its script once.
 */
final class InlineScript
{
    /** @var list<string> */
    private array $files = [];

    public function prependFile(string $src): self
    {
        if (!in_array($src, $this->files, true)) {
            array_unshift($this->files, $src);
        }
        return $this;
    }

    public function appendFile(string $src): self
    {
        if (!in_array($src, $this->files, true)) {
            $this->files[] = $src;
        }
        return $this;
    }

    public function __toString(): string
    {
        return implode("\n", array_map(static fn (string $src): string => '<script src="' . htmlspecialchars($src) . '"></script>', $this->files));
    }
}

/** htmlElement('html' | 'body'): attributes templates add, printed as the open tag. */
final class HtmlElement
{
    /** @var array<string,string> */
    private array $attributes = [];

    public function __construct(private string $tag)
    {
    }

    public function setAttribute(string $name, string $value): self
    {
        $this->attributes[$name] = $value;
        return $this;
    }

    public function appendAttribute(string $name, string $value): self
    {
        $this->attributes[$name] = trim(($this->attributes[$name] ?? '') . ' ' . $value);
        return $this;
    }

    public function __toString(): string
    {
        return '<' . $this->tag . attributes($this->attributes) . '>';
    }
}

/**
 * Core's pagination helper — and, like core's, ONE instance per request.
 * Laminas shares view helpers, so the paginator core's browse controller
 * configures (its paginator() plugin calls this helper with the listing's
 * figures before the view renders) is the same one every later
 * pagination() call reads: called with figures, the helper reconfigures it
 * for everything rendered after, and a fragment set on it sticks. Called
 * bare, it prints whatever it was last given.
 *
 * This fake used to hand each figures-call a fresh object, so a template
 * that configured the helper for its own listing could not be seen
 * spoiling the page's — which the Linked resources block did to an item
 * set's ledger until it stopped calling the helper.
 */
final class Pagination
{
    private ?string $fragment = null;

    private ?int $totalCount = null;

    private int $page = 1;

    private int $perPage = 25;

    public function __construct(private FakeView $view)
    {
    }

    /** Omeka\View\Helper\Pagination::__invoke(): each figure given replaces the paginator's. */
    public function __invoke($partialName = null, $totalCount = null, $currentPage = null, $perPage = null): self
    {
        if ($totalCount !== null) {
            $this->totalCount = (int) $totalCount;
        }
        if ($currentPage !== null) {
            $this->page = (int) $currentPage;
        }
        if ($perPage !== null) {
            $this->perPage = (int) $perPage;
        }
        if ($this->totalCount === null) {
            throw new \LogicException('this page has no browse paginator, and pagination() was given no figures');
        }
        return $this;
    }

    public function setFragment($fragment): void
    {
        $this->fragment = $fragment;
    }

    /** Core's Omeka\Stdlib\Paginator, read-only: what the browse controller configured. */
    public function getPaginator(): object
    {
        return new class($this->totalCount, $this->perPage) {
            public function __construct(private ?int $totalCount, private int $perPage)
            {
            }

            public function getPerPage(): int
            {
                return $this->perPage;
            }

            public function getTotalCount(): int
            {
                return (int) $this->totalCount;
            }
        };
    }

    private function pageUrl(int $page): string
    {
        // Core keeps the query, less a sort the reader did not choose, and
        // sets page in it.
        $query = withoutDefaultSort(Request::$current->query);
        $query['page'] = $page;
        return Request::$current->url($query, (string) $this->fragment);
    }

    public function __toString(): string
    {
        $pageCount = (int) max(1, ceil($this->totalCount / $this->perPage));
        $page = min($this->page, $pageCount);
        return $this->view->partial('common/pagination', [
            'totalCount' => $this->totalCount,
            'perPage' => $this->perPage,
            'currentPage' => $page,
            'previousPage' => $page > 1 ? $page - 1 : null,
            'nextPage' => $page < $pageCount ? $page + 1 : null,
            'pageCount' => $pageCount,
            'query' => Request::$current->query,
            'firstPageUrl' => $this->pageUrl(1),
            'previousPageUrl' => $this->pageUrl(max(1, $page - 1)),
            'nextPageUrl' => $this->pageUrl(min($pageCount, $page + 1)),
            'lastPageUrl' => $this->pageUrl($pageCount),
            'pagelessUrl' => Request::$current->url(array_diff_key(withoutDefaultSort(Request::$current->query), ['page' => 1])),
            'offset' => ($page - 1) * $this->perPage,
        ]);
    }
}

/**
 * Core's resourcePageBlocks($resource, $region): the blocks an admin stacked
 * on this resource type's page (Themes → Configure resource pages).
 *
 * @param list<callable(FakeView, object): string> $blocks
 */
function resourcePageBlocks(FakeView $view, object $resource, array $blocks): object
{
    return new class($view, $resource, $blocks) {
        public function __construct(private FakeView $view, private object $resource, private array $blocks)
        {
        }

        public function hasBlocks(): bool
        {
            return (bool) $this->blocks;
        }

        public function getBlocks(): string
        {
            return implode("\n", array_map(fn (callable $block): string => $block($this->view, $this->resource), $this->blocks));
        }
    };
}

/**
 * A FakeView wired as a site request on $request: real partials, the theme's
 * catalogue, and core's and the modules' helpers faked as above.
 *
 * @param array $page what the page definition supplies: themeSettings,
 *   siteSettings, lang, catalog, searchUrl, alternates (none: a missing page), browse, blocks,
 *   itemSetSearch (the IwacSearch surface's markup, when the module covers the set)
 */
function siteView(Request $request, array $page): FakeView
{
    $view = new FakeView($page['themeSettings'], $page['siteSettings'], $request->query);
    Request::$current = $request;
    Request::$view = $view;
    /** @var Catalog $catalog */
    $catalog = $page['catalog'];
    $html = new HtmlElement('html');
    $body = new HtmlElement('body');
    $head = [];
    $inline = new InlineScript();
    $none = static fn (...$args): string => '';
    // What core's browse controller does before the view renders.
    $pagination = new Pagination($view);
    if (isset($page['browse'])) {
        $pagination(null, ...$page['browse']);
    }

    $view->helpers = [
        // Laminas' partial(): a theme template, with only the variables passed —
        // or, passed none, the caller's. Anything core or a module would answer
        // is faked by name above, so a template reaching for an unfaked partial
        // fails here, loudly.
        'partial' => static function (string $name, ?array $vars = null) use ($view): string {
            $file = $name . '.phtml';
            if (!is_file(ROOT . '/view/' . $file)) {
                throw new \LogicException("'$name' is not a theme template, and render-fixtures.php fakes no core partial by that name");
            }
            return $view->render($file, $vars ?? $view->vars);
        },
        'translate' => static fn ($message): string => $catalog->translate((string) $message),
        'translatePlural' => static fn (string $one, string $many, int $n): string => $catalog->plural($one, $many, $n),
        'lang' => static fn (): string => $page['lang'],
        'assetUrl' => static fn (string $file, $module = null): string => $module === 'Omeka'
            ? '/application/asset/' . $file
            : ($module ? '/modules/' . $module . '/asset/' . $file : '/themes/IWAC-theme/asset/' . $file),
        'params' => static fn () => new class($request) {
            public function __construct(private Request $request)
            {
            }

            public function fromQuery($name = null, $default = null)
            {
                return $name === null ? $this->request->query : ($this->request->query[$name] ?? $default);
            }

            public function fromRoute($name = null, $default = null)
            {
                return $name === null ? $this->request->route : ($this->request->route[$name] ?? $default);
            }
        },
        'currentSite' => static fn (): Site => $request->site,
        // Laminas' url(): the current route (a bool third argument is
        // $reuseMatchedParams), with the query and fragment asked for.
        'url' => static fn ($route = null, array $params = [], $options = [], $reuse = false): string => match (true) {
            $route === 'site' => '/s/' . $params['site-slug'],
            is_array($options) => $request->url($options['query'] ?? [], (string) ($options['fragment'] ?? '')),
            default => $request->url(),
        },
        // Core's Hyperlink: invoked it escapes the text; raw() takes HTML (a
        // thumbnail, in the Media embed block's thumbnail display).
        'hyperlink' => new class {
            public function __invoke($text, $url, array $attributes = []): string
            {
                return $this->raw(htmlspecialchars((string) $text), $url, $attributes);
            }

            public function raw($html, $url, array $attributes = []): string
            {
                return '<a href="' . htmlspecialchars((string) $url) . '"' . attributes($attributes) . '>' . $html . '</a>';
            }
        },
        // Core's Thumbnail helper always prints an alt: the caller's, else the
        // representation's thumbnailAltText() — empty for media without alt
        // text, which is most of this corpus.
        'thumbnail' => static function ($representation, string $type, array $attributes = []): string {
            $src = $representation->thumbnailDisplayUrl($type);
            if (!$src) {
                return '';
            }
            $attributes['src'] = $src;
            $attributes['alt'] ??= method_exists($representation, 'thumbnailAltText') ? (string) $representation->thumbnailAltText() : '';
            return '<img' . attributes($attributes) . '>';
        },
        // Core's: every query parameter, nested ones flattened to their
        // bracketed names, except those named.
        'queryToHiddenInputs' => static function (array $skip = []) use ($request): string {
            $html = '';
            foreach (array_filter(explode('&', http_build_query($request->query))) as $pair) {
                [$name, $value] = array_map('urldecode', explode('=', $pair, 2) + [1 => '']);
                if (!in_array($name, $skip, true)) {
                    $html .= '<input type="hidden" name="' . htmlspecialchars($name) . '" value="' . htmlspecialchars($value) . '">';
                }
            }
            return $html;
        },
        'pagination' => static fn (...$args): Pagination => $pagination(...$args),
        'api' => static fn (): Api => new Api(),
        // Core's pageTitle(): level 0 feeds <title> and returns the text.
        'pageTitle' => static fn ($title, $level = 1): string => $level === 0
            ? htmlspecialchars((string) $title)
            : sprintf('<h%1$d><span class="title">%2$s</span></h%1$d>', $level, htmlspecialchars((string) $title)),
        'searchFilters' => $none,
        'browse' => static fn () => new class($request) {
            public function __construct(private Request $request)
            {
            }

            /** Core's common/sort-selector, as the live browse page prints it (options trimmed). */
            public function renderSortSelector(string $resourceType): string
            {
                $sortBy = $this->request->query['sort_by'] ?? 'created';
                $sortOrder = $this->request->query['sort_order'] ?? 'desc';
                $option = static fn (string $value, string $label, string $current): string => '            <option value="' . $value . '"' . ($value === $current ? ' selected' : '') . '>' . $label . "</option>\n";
                return "<form class=\"sorting\" action=\"\">\n"
                    . '    <input type="hidden" name="page" value="1">    <select name="sort_by" aria-label="Sort by">' . "\n"
                    . $option('created', 'Created', $sortBy)
                    . $option('title', 'Title', $sortBy)
                    . $option('numeric:timestamp:7', 'Date (numeric:timestamp)', $sortBy)
                    . "        </select>\n"
                    . "    <select name=\"sort_order\" aria-label=\"Sort order\">\n"
                    . str_replace('            ', '        ', $option('asc', 'Ascending', $sortOrder) . $option('desc', 'Descending', $sortOrder))
                    . "    </select>\n"
                    . "    <button type=\"submit\">Sort</button>\n"
                    . '</form>';
            }
        },
        'resourcePageBlocks' => static fn (object $resource, string $region = 'main') => resourcePageBlocks($view, $resource, $page['blocks'][$region] ?? []),
        // The modules both live sites run, by the helper names templates probe for.
        // iwacItemSetSearch only where the page definition supplies the
        // surface: a page without it renders as on a site whose IwacSearch
        // predates the helper, which is also how every fallback looks.
        'getHelperPluginManager' => static fn () => new class(isset($page['itemSetSearch'])) {
            public function __construct(private bool $itemSetSearch)
            {
            }

            public function has(string $name): bool
            {
                return in_array($name, ['languageSwitcher', 'languageList', 'iwacSearchUrl'], true)
                    || ($name === 'iwacItemSetSearch' && $this->itemSetSearch);
            }
        },
        'iwacSearchUrl' => static fn (): string => $page['searchUrl'],
        'iwacItemSetSearch' => static fn (object $itemSet): string => (string) ($page['itemSetSearch'] ?? ''),
        // Internationalisation: the module hands the theme's template its locale list.
        // It reads the page in the address first, so a missing one throws (3.4.20).
        'languageSwitcher' => static fn (): string => $page['alternates'] === []
            ? throw new \RuntimeException('Omeka\Entity\SitePage entity not found')
            : $view->partial('common/language-switcher', [
                'site' => $request->site,
                'locales' => $page['alternates'],
                'localeLabels' => array_column($page['alternates'], 'locale_label', 'locale'),
                'defaultLocale' => 'en_US',
                'displayLocale' => 'code',
            ]),
        'languageList' => static fn (string $type): array => [
            'locale_sites' => ['westafrica' => 'en_US', 'afrique_ouest' => 'fr'],
            'locale_labels' => ['en_US' => 'English (United States)', 'fr' => 'français'],
            'site_groups' => array_fill_keys(['westafrica', 'afrique_ouest'], ['westafrica', 'afrique_ouest']),
        ][$type],
        'userBar' => $none,
        'jsTranslate' => $none,
        'doctype' => static fn (): string => '<!DOCTYPE html>',
        'htmlElement' => static fn (string $tag): HtmlElement => $tag === 'html' ? $html : $body,
        'inlineScript' => static fn (): InlineScript => $inline,
        'themeSettingAsset' => static fn (...$args) => null,
    ] + $view->helpers;
    foreach (['headMeta', 'headTitle', 'headLink', 'headScript', 'headStyle'] as $container) {
        $head[$container] = new HeadContainer();
        $view->helpers[$container] = static fn (...$args): HeadContainer => $head[$container];
    }
    return $view;
}
