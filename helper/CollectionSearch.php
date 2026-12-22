<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;

/**
 * The address of the IwacSearch module's search page, or null on a site
 * without the module. Each caller names its own fallback — core's fulltext
 * form, or its advanced search carrying the current filters:
 *
 *     $url = $this->CollectionSearch() ?? $this->url(…);
 */
final class CollectionSearch extends AbstractHelper
{
    public function __invoke(): ?string
    {
        $view = $this->getView();
        return $view->getHelperPluginManager()->has('iwacSearchUrl')
            ? (string) $view->iwacSearchUrl()
            : null;
    }
}
