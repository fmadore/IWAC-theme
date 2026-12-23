<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;

/**
 * The current query as hidden inputs, for a GET form that must keep it: core's
 * queryToHiddenInputs(), minus the sort the reader never chose.
 *
 *     $this->QueryInputs(['page'])   // every parameter but `page` and a default sort
 *
 * When the address names no sort, core's browse controller writes the site's
 * default into the query and flags it (`sort_by_default`,
 * `sort_order_default`). A form that repeats that sort turns it into the
 * reader's own: on /item?fulltext_search=… the results are ranked by
 * relevance, and typing a page number re-sorted them by title. Core's own
 * pagination template and link builder drop the same four names.
 */
final class QueryInputs extends AbstractHelper
{
    /** @param list<string> $skip parameters the form writes itself */
    public function __invoke(array $skip = []): string
    {
        $view = $this->getView();
        return $view->queryToHiddenInputs(array_merge(
            $skip,
            self::defaultSort((array) $view->params()->fromQuery())
        ));
    }

    /**
     * The parameters that say only "this listing is in its default order".
     *
     * @param array<array-key, mixed> $query
     * @return list<string>
     */
    public static function defaultSort(array $query): array
    {
        $names = ['sort_by_default', 'sort_order_default'];
        if (isset($query['sort_by_default'])) {
            $names[] = 'sort_by';
        }
        if (isset($query['sort_order_default'])) {
            $names[] = 'sort_order';
        }
        return $names;
    }
}
