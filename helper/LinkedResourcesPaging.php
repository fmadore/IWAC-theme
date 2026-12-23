<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;
use Omeka\Api\Representation\AbstractResourceEntityRepresentation;

// Static call below: see the same line in ResourceLanguage.php.
require_once __DIR__ . '/QueryInputs.php';

/**
 * Where the Linked resources block keeps its state in the query string — the
 * one place that decides it, read by the block's template (what to ask core
 * for) and by common/linked-resources (its query, its pager, its relation
 * chips, its search form, and the data-query-params linked-resources.js
 * composes addresses from).
 *
 * The block's state is four parameters:
 *
 * - `lr_page`: its page. Not core's `page`: an item set's page carries two
 *   paginated listings — this block and the ledger of the set's items, which
 *   core's browse pages through `page` — and while they shared the parameter,
 *   turning the ledger to page 2 also asked the block for its page 2: past
 *   its last row on nearly every set, so an empty table.
 * - `resource_property`: core's relation filter, a compound
 *   "<resource type>:<property ids>" id.
 * - `lr_q`: a title search over EVERY linked item, not the rows on screen.
 * - `lr_sort`: one of SORTS, again over every linked item.
 *
 * The last two exist because core's displaySubjectValues() takes neither a
 * search nor an order: it lists one page, grouped by relation, and through 2.24
 * the block's title filter and sort could only rearrange those 25 rows (241
 * linked resources on item/1023, so a tenth of them). The items that link here
 * are now listed through the API's item search instead — see apiQuery().
 *
 * `page` is still read where nothing else claims it — item and media pages,
 * where the block is the only listing — so a link or bookmark made before the
 * rename lands on the page it named. There `page` is the block's retired
 * spelling: dropped from every URL the block builds, so the first navigation
 * moves the address onto `lr_page`, and a relation chip (which resets the
 * block to its first page) cannot inherit a stale page number. On an item
 * set's page `page` is the ledger's, and the block neither reads nor drops it.
 */
final class LinkedResourcesPaging extends AbstractHelper
{
    /** The block's page number. */
    public const PAGE = 'lr_page';

    /** Core's relation filter: a compound "<resource type>:<property ids>" id. */
    public const FILTER = 'resource_property';

    /** The title search. */
    public const SEARCH = 'lr_q';

    /** The order, one of SORTS' keys. */
    public const SORT = 'lr_sort';

    /** The block's page number before the rename, honoured where unambiguous. */
    public const LEGACY_PAGE = 'page';

    /** Rows a page. */
    public const PER_PAGE = 25;

    /**
     * Sort key => [the API's sort_by, sort_order]. Newest first by default:
     * the order the collection's own search defaults to, and the one a reader of
     * a person's or a newspaper's record most often wants.
     */
    public const SORTS = [
        'date-desc' => ['dcterms:date', 'desc'],
        'date-asc' => ['dcterms:date', 'asc'],
        'title-asc' => ['title', 'asc'],
        'title-desc' => ['title', 'desc'],
    ];

    public const DEFAULT_SORT = 'date-desc';

    /**
     * The highest page read from the address. Far past any listing (the block
     * clamps it to its last page); without it ?page=9999999999999999999
     * overflowed the row offset into a float, and the page failed.
     */
    private const MAX_PAGE = 1000000;

    /** A search is a title fragment, not a document: anything longer is cut. */
    private const MAX_SEARCH = 100;

    /**
     * @return array{param: string, filter: string, search: string, sort: string,
     *     page: int, perPage: int, q: string, sortKey: string,
     *     resourceProperty: ?string, params: list<string>, drop: list<string>,
     *     query: array<string, mixed>}
     *   - param:  the query parameter the block's pager writes
     *   - filter: the query parameter its relation chips write
     *   - search / sort: the parameters its search form writes
     *   - page:   the page to render, 1 or more
     *   - perPage: rows a page
     *   - q:      the title search, trimmed ('' for none)
     *   - sortKey: the order, always a key of SORTS
     *   - resourceProperty: the relation filter as a string, or null
     *   - params: every query parameter that holds the block's state
     *   - drop:   what a block URL must not carry over from the current query
     *             (its page, and the retired spelling where it was read)
     *   - query:  the current query without `drop` — the base of every block
     *             URL, so the rest of the page's state (the ledger's page, its
     *             sort, the block's own search) rides along unchanged
     *
     * @param AbstractResourceEntityRepresentation $resource
     */
    public function __invoke(object $resource): array
    {
        $params = $this->getView()->params();
        $ownsLegacy = $resource->resourceName() !== 'item_sets';

        $page = $params->fromQuery(self::PAGE);
        if (($page === null || $page === '') && $ownsLegacy) {
            $page = $params->fromQuery(self::LEGACY_PAGE);
        }

        $drop = $ownsLegacy ? [self::PAGE, self::LEGACY_PAGE] : [self::PAGE];
        $query = (array) $params->fromQuery();
        // The ledger's default sort is not the reader's choice either
        // (helper/QueryInputs.php).
        foreach (array_merge($drop, QueryInputs::defaultSort($query)) as $name) {
            unset($query[$name]);
        }

        $q = $params->fromQuery(self::SEARCH);
        $q = is_string($q) ? trim((string) preg_replace('/\s+/u', ' ', $q)) : '';
        $q = mb_substr($q, 0, self::MAX_SEARCH);

        $sort = $params->fromQuery(self::SORT);
        $sortKey = is_string($sort) && isset(self::SORTS[$sort]) ? $sort : self::DEFAULT_SORT;

        // An array (?resource_property[]=…) is not a filter; core would
        // strpos() it and fail.
        $resourceProperty = $params->fromQuery(self::FILTER);
        $resourceProperty = is_string($resourceProperty) && $resourceProperty !== '' ? $resourceProperty : null;

        return [
            'param' => self::PAGE,
            'filter' => self::FILTER,
            'search' => self::SEARCH,
            'sort' => self::SORT,
            // An array (?lr_page[]=2) or a word is not a page; neither is 0.
            'page' => is_numeric($page) ? (int) max(1, min(self::MAX_PAGE, (float) $page)) : 1,
            'perPage' => self::PER_PAGE,
            'q' => $q,
            'sortKey' => $sortKey,
            'resourceProperty' => $resourceProperty,
            'params' => [self::PAGE, self::FILTER, self::SEARCH, self::SORT],
            'drop' => $drop,
            'query' => $query,
        ];
    }

    /**
     * The API item search for one page of the items linking to $objectId:
     * through $propertyId, or through any property when it is 0, their title
     * containing $q, in $sortKey's order.
     *
     * `res` with no property is core's "has any value pointing at this
     * resource", the same relation displaySubjectValues() lists — but as an
     * item search, so it filters, orders and pages over every item at once.
     * Core's search counts each item once, where displaySubjectValues()
     * counted values (an article linking a person as both subject and author
     * was two rows).
     *
     * The title is matched on dcterms:title, which every IWAC template uses
     * as its title property. `in` is a LIKE, which the database collation
     * makes case- and accent-insensitive: "cote" finds "Côte d'Ivoire".
     *
     * limit/offset, never page/per_page: the API sets page and per_page on
     * core's one shared Omeka\Paginator — the object the pagination() helper
     * renders from — so on an item set's page this query would reconfigure
     * the ledger's pager, exactly as the block's own pagination() call once
     * did (see common/linked-resources).
     *
     * @return array<string, mixed>
     */
    public static function apiQuery(
        int $objectId,
        int $propertyId,
        string $q,
        string $sortKey,
        int $page,
        int $perPage,
        ?int $siteId = null
    ): array {
        [$sortBy, $sortOrder] = self::SORTS[$sortKey] ?? self::SORTS[self::DEFAULT_SORT];
        $property = [[
            'joiner' => 'and',
            'property' => $propertyId > 0 ? $propertyId : '',
            'type' => 'res',
            'text' => (string) $objectId,
        ]];
        if ($q !== '') {
            $property[] = ['joiner' => 'and', 'property' => 'dcterms:title', 'type' => 'in', 'text' => $q];
        }
        $query = [
            'property' => $property,
            'sort_by' => $sortBy,
            'sort_order' => $sortOrder,
            'limit' => max(1, $perPage),
            'offset' => max(0, $page - 1) * max(1, $perPage),
        ];
        if ($siteId) {
            $query['site_id'] = $siteId;
        }
        return $query;
    }

    /**
     * The query that only counts the items linked to $objectId (the "All"
     * chip): no rows and no sort. With `limit` set, core still runs its own
     * COUNT for totalResults, without hydrating an item — the same
     * `limit => 0` count the homepage hero makes (BannerStats).
     *
     * @return array<string, mixed>
     */
    public static function countQuery(int $objectId, ?int $siteId = null): array
    {
        $query = self::apiQuery($objectId, 0, '', self::DEFAULT_SORT, 1, 1, $siteId);
        unset($query['sort_by'], $query['sort_order']);
        $query['limit'] = 0;
        $query['offset'] = 0;
        return $query;
    }

    /**
     * The property id in core's compound relation filter ("3-86,329" → 3,
     * "3" → 3, "" → 0).
     */
    public static function propertyId(?string $compound): int
    {
        return (int) strtok((string) $compound, '-');
    }

    /**
     * Pages a listing of $total rows needs: at least one, so an empty result
     * still has a page 1. The block clamps a stale or narrowed ?lr_page= to
     * it, as core's paginator does.
     */
    public static function pageCount(int $total, int $perPage): int
    {
        return max(1, (int) ceil($total / max(1, $perPage)));
    }

    /**
     * The Relation column of one row: the label of every property through which
     * $item points at $objectId, as its template labels it.
     *
     * Only the properties core lists as relations of this resource are read
     * ($relations: displaySubjectValues()' list for items, each with its
     * `term`); a record's other values cannot hold the link, and resolving the
     * target of each of them, for 25 records a page, was work for nothing.
     *
     * @param AbstractResourceEntityRepresentation $item
     * @param list<array<string, mixed>> $relations
     * @param callable(string): string $translate
     */
    public static function relationLabel(object $item, int $objectId, array $relations, callable $translate): string
    {
        $labels = [];
        foreach (array_intersect_key($item->values(), array_flip(array_column($relations, 'term'))) as $property) {
            foreach ($property['values'] as $value) {
                $linked = $value->valueResource();
                if ($linked && $linked->id() === $objectId) {
                    $labels[] = $property['alternate_label'] ?: $translate($property['property']->label());
                    break;
                }
            }
        }
        return implode(', ', array_unique($labels));
    }

    /**
     * The relation chips, from core's displaySubjectValues() relation list
     * ($resourcePropertiesAll: type => list of resource-template properties).
     *
     * Item relations filter the item search, which knows a property, not the
     * resource-template property core's compound id also names — so there is
     * one chip per property, carrying every distinct label the templates give
     * it ("Author / Director"), with the plain "items:<property>" id core also
     * accepts. Media and item-set relations keep core's compound ids.
     *
     * @param array<string, list<array<string, mixed>>|null> $resourcePropertiesAll
     * @param callable(string): string $translate
     * @param array<string, string> $typeLabels resource type => its translated name
     * @param bool $searching the active relation is one items hold
     * @param int $activeProperty its property id (0 = all)
     * @param mixed $resourceProperty core's active compound id, for the others
     * @return array<string, array{compound_id: string, labels: list<string>, type_label: string, active: bool}>
     */
    public static function facetChips(
        array $resourcePropertiesAll,
        callable $translate,
        array $typeLabels,
        bool $searching,
        int $activeProperty,
        mixed $resourceProperty
    ): array {
        $chips = [];
        foreach ($resourcePropertiesAll as $type => $resourceProperties) {
            if (!$resourceProperties) {
                continue;
            }
            foreach ($resourceProperties as $rp) {
                $label = $rp['label_is_translatable'] ? $translate($rp['label']) : $rp['label'];
                if ($type === 'items') {
                    $key = 'items:' . (int) $rp['property_id'];
                    if (isset($chips[$key])) {
                        if (!in_array($label, $chips[$key]['labels'], true)) {
                            $chips[$key]['labels'][] = $label;
                        }
                        continue;
                    }
                    $chips[$key] = [
                        'compound_id' => $key,
                        'labels' => [$label],
                        'type_label' => $typeLabels[$type],
                        'active' => $searching && $activeProperty === (int) $rp['property_id'],
                    ];
                } else {
                    $chips[$rp['compound_id']] = [
                        'compound_id' => $rp['compound_id'],
                        'labels' => [$label],
                        'type_label' => $typeLabels[$type] ?? $type,
                        'active' => $resourceProperty === $rp['compound_id'],
                    ];
                }
            }
        }
        return $chips;
    }
}
