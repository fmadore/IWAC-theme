<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Closure;
use Doctrine\ORM\EntityManager;
use Laminas\View\Helper\AbstractHelper;
use Omeka\Api\Representation\AbstractResourceEntityRepresentation;
use Omeka\Api\Representation\ItemRepresentation;
use Omeka\Entity\Item;
use Omeka\Entity\Resource;
use Omeka\Entity\Value;

// Constant below: see the same line in ResourceLanguage.php.
require_once __DIR__ . '/LinkedResourcesPaging.php';

/**
 * What links to a record, for the Linked resources block: the relations (its
 * chips) and the items in the reader's order.
 *
 * Asking core for both the usual way took 9.5 s on item/78048, which 10,989
 * items link to through 50,260 values. The API's item search was 6.5 s of it:
 * to sort by date it reads all of an item's values, once per link. itemIds()
 * asks the database directly, in 0.4 s, and the API loads the page's 25 items.
 * displaySubjectValues() was 2.4 s, half of it for a count and a row the block
 * does not use; relations() runs the other half.
 *
 * Omeka hides private records and values from whoever may not see them by
 * adding a condition to every query of its own. Direct SQL gets none, so each
 * `value` and `resource` that decides a result in itemIds() carries visible()'s:
 * the same condition, asked of the same filters. A new join on either needs it.
 */
final class LinkedResourcesQuery extends AbstractHelper
{
    public function __invoke(): self
    {
        return $this;
    }

    /**
     * The relations that point at $resource, by resource type: what core's
     * displaySubjectValues() gives its template as $resourcePropertiesAll.
     *
     * @param AbstractResourceEntityRepresentation $resource
     * @return array<string, list<array<string, mixed>>>
     */
    public function relations(object $resource, ?int $siteId = null): array
    {
        $services = $resource->getServiceLocator();
        $adapter = $services->get('Omeka\ApiAdapterManager')->get($resource->resourceName());
        $entity = $services->get('Omeka\EntityManager')->find(Resource::class, $resource->id());
        $relations = [];
        foreach (['items', 'item_sets', 'media'] as $type) {
            $relations[$type] = $adapter->getSubjectValueProperties($entity, $type, $siteId);
        }
        return $relations;
    }

    /**
     * The id of every item that links to $resource, in $sortKey's order:
     * through $propertyId, or any property when it is 0, and with $q in its
     * title. The caller slices its page out, so this one query gives the rows,
     * the total and the last page.
     *
     * An item counts once, however many of its values link here. $q is matched
     * on dcterms:title, which every IWAC template uses as its title property,
     * and the collation makes that case- and accent-insensitive: "cote" finds
     * "Côte d'Ivoire".
     *
     * Same items, same order as the API's item search for `res` and `in`
     * property rows and the sort, which test/php/omeka-render.php holds it to.
     * That includes the order within a day. Core joins the links, so its sort
     * key repeats the date once per link, and an item linked six times comes
     * before one linked once. Hence the join on `l` below: an IN would list the
     * same items and shuffle each day.
     *
     * The hints are for MySQL's planner. NO_INDEX_MERGE keeps it from reading
     * the whole is_public index to narrow a few thousand rows; NO_MERGE has the
     * dates fetched once, not once per link. MariaDB reads them as comments.
     *
     * @param AbstractResourceEntityRepresentation $resource
     * @return int[]
     */
    public function itemIds(object $resource, int $propertyId, string $q, string $sortKey, ?int $siteId = null): array
    {
        $entityManager = $resource->getServiceLocator()->get('Omeka\EntityManager');
        $visible = self::visible($entityManager);
        $id = (int) $resource->id();
        [$sortBy, $direction] = LinkedResourcesPaging::SORTS[$sortKey];

        // One Dublin Core property's values, on the records that link here. `k`
        // only narrows the search: which links count is for `l` to say, below.
        $values = static fn (string $property): string => "
            SELECT /*+ NO_INDEX_MERGE(v) */ v.id, v.resource_id, v.value
            FROM value v
            WHERE v.property_id = (
                    SELECT p.id FROM property p JOIN vocabulary vo ON vo.id = p.vocabulary_id
                    WHERE vo.prefix = 'dcterms' AND p.local_name = '$property'
                )
                AND v.resource_id IN (SELECT k.resource_id FROM value k WHERE k.value_resource_id = $id)
                AND {$visible(Value::class, 'v')}";

        $joins = '';
        $where = "l.value_resource_id = $id AND {$visible(Value::class, 'l')} AND {$visible(Resource::class, 'r')}";
        $params = [Item::class];
        if ($siteId) {
            $joins .= " JOIN item_site s ON s.item_id = r.id AND s.site_id = $siteId";
        }
        if ($propertyId) {
            $where .= " AND l.property_id = $propertyId";
        }
        // Not `$q !== ''`: core's search ignores "0" too.
        if ($q) {
            $joins .= " JOIN ({$values('title')} AND (v.value LIKE ? OR v.uri LIKE ? OR EXISTS (
                SELECT 1 FROM resource n WHERE n.id = v.value_resource_id AND n.title LIKE ? AND {$visible(Resource::class, 'n')}
            ))) t ON t.resource_id = r.id";
            array_push($params, ...array_fill(0, 3, '%' . addcslashes($q, '\\%_') . '%'));
        }
        $order = 'r.title';
        if ($sortBy === 'dcterms:date') {
            $joins .= " LEFT JOIN ({$values('date')}) d ON d.resource_id = r.id";
            $order = 'GROUP_CONCAT(d.value ORDER BY d.id)';
        }

        return array_map('intval', $entityManager->getConnection()->fetchFirstColumn(
            "SELECT /*+ NO_INDEX_MERGE(l) NO_MERGE() */ r.id
            FROM value l
            JOIN resource r ON r.id = l.resource_id AND r.resource_type = ?
            $joins
            WHERE $where
            GROUP BY r.id
            ORDER BY $order $direction, r.id $direction",
            $params
        ));
    }

    /**
     * The items with these ids, in this order: a page of itemIds(). The API
     * loads them, so one the reader may not see is left out here as well.
     *
     * By id, never page/per_page: the API sets those on core's one shared
     * Omeka\Paginator, the object the pagination() helper renders from, so on
     * an item set's page this would reconfigure the ledger's pager.
     *
     * @param int[] $ids
     * @return ItemRepresentation[]
     */
    public function items(array $ids): array
    {
        // No ids is no condition to core: it would list the whole collection.
        if (!$ids) {
            return [];
        }
        /** @var ItemRepresentation[] $items */
        $items = $this->getView()->api()->search('items', ['id' => $ids])->getContent();
        $position = array_flip($ids);
        usort($items, static fn ($a, $b): int => $position[$a->id()] <=> $position[$b->id()]);
        return $items;
    }

    /**
     * The condition Omeka puts on an entity's table in its own queries, for
     * whoever is asking: "public" for a visitor, "public or mine" for an
     * author, nothing for an editor. It comes from the filters Doctrine
     * applies (Omeka\Db\Filter), so it follows them when they change.
     *
     * @param EntityManager $entityManager
     * @return Closure(class-string, string): string entity, table alias => SQL
     */
    private static function visible(object $entityManager): Closure
    {
        return static function (string $entity, string $alias) use ($entityManager): string {
            $conditions = ['TRUE'];
            foreach ($entityManager->getFilters()->getEnabledFilters() as $filter) {
                $condition = $filter->addFilterConstraint($entityManager->getClassMetadata($entity), $alias);
                if ($condition !== '') {
                    $conditions[] = "($condition)";
                }
            }
            return implode(' AND ', $conditions);
        };
    }
}
