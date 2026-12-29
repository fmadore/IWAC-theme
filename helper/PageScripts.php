<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;

/**
 * Which of the theme's scripts layout.phtml loads on a page, in order, after
 * utils.js (which it prints first of all, see there).
 *
 * Page-specific scripts load only where their subject is on the page. Each
 * already does nothing without a target, but every one was downloaded and
 * parsed on every page. The content is rendered before the layout, so the
 * check is exact.
 */
final class PageScripts extends AbstractHelper
{
    /** On every page: the masthead, the back-to-top control, the menus, the theme toggle. */
    private const ALWAYS = ['header', 'back-to-top', 'navigation', 'theme-toggle'];

    /** Script => what a page's markup carries when it has work to do. */
    private const WHERE = [
        // common/pagination.phtml, on listings.
        'pagination-scroll' => 'class="pagination"',
        // Every Mirador mount carries "mirador" in its class or id.
        'mirador-theme-sync' => 'mirador',
        // It only ever binds `.block-asset .asset > img`.
        'plate-viewer' => 'block-asset',
        'reading-guide' => 'data-reading-guide=',
        // common/resource-values.phtml.
        'annotations' => 'annotation-btn',
    ];

    /** @return list<string> names under asset/js/dist/, without `.min.js` */
    public function __invoke(string $content, bool $pwaEnabled): array
    {
        $scripts = self::ALWAYS;
        foreach (self::WHERE as $script => $needle) {
            if (stripos($content, $needle) !== false) {
                $scripts[] = $script;
            }
        }
        if ($pwaEnabled) {
            $scripts[] = 'pwa-install';
        }
        return $scripts;
    }
}
