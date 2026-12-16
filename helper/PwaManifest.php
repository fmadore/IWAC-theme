<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;
use Omeka\Api\Representation\SiteRepresentation;

final class PwaManifest extends AbstractHelper
{
    /**
     * The web-app manifest for $site, as the JSON-ready array layout.phtml
     * emits into its data island.
     *
     * @param SiteRepresentation $site
     * @return array<string, mixed>
     */
    public function __invoke(object $site): array
    {
        $view = $this->getView();
        $siteTitle = (string) $site->title();
        $acronym = trim((string) $view->themeSetting('site_title_acronym'));
        $shortName = $acronym !== '' ? $acronym : $siteTitle;
        $description = '';
        if (method_exists($site, 'summary') && $site->summary()) {
            $description = (string) $site->summary();
        } elseif ($view->themeSetting('footer_site_info')) {
            // The setting is HTML: its entities (&amp;, &eacute;) would show
            // raw in the JSON manifest's plain-text description.
            $description = trim(html_entity_decode(
                strip_tags((string) $view->themeSetting('footer_site_info')),
                ENT_QUOTES | ENT_HTML5,
                'UTF-8'
            ));
        }

        $language = $view->lang() ?: 'en';
        $siteBase = rtrim($site->siteUrl(), '/') . '/';
        $icon = static fn (string $file): string => $view->assetUrl('img/pwa/' . $file);
        // Core's fulltext search lives at /index/search; a bare /search is
        // not a core route, so the old fallback opened a 404.
        $searchUrl = $view->getHelperPluginManager()->has('iwacSearchUrl')
            ? $view->iwacSearchUrl()
            : $siteBase . 'index/search';
        // "Browse items" opens the browse page the navigation, breadcrumbs
        // and hero all lead to (/page/browse, /page/parcourir on the French
        // site), not the legacy /item grid; /item only when the site has no
        // such page.
        // Fetch the helper before naming its constant: Omeka loads the class
        // on that first fetch, not at bootstrap.
        $pageBySlug = $view->plugin('SitePageBySlug');
        $browsePage = $pageBySlug(SitePageBySlug::BROWSE, $site);
        $browseUrl = $browsePage ? (string) $browsePage->siteUrl() : $siteBase . 'item';
        // Alt text for both install-dialog screenshots; they are two crops of
        // one image, so they describe the same thing.
        $screenshotLabel = $view->translate('Newspaper covers and archival documents from the collection');

        return [
            'id' => $siteBase,
            'name' => $siteTitle,
            'short_name' => $shortName,
            'description' => $description,
            'start_url' => $siteBase,
            'scope' => $siteBase,
            'display' => 'standalone',
            'display_override' => ['standalone', 'minimal-ui'],
            'orientation' => 'any',
            'lang' => $language,
            'dir' => str_starts_with(strtolower($language), 'ar') ? 'rtl' : 'ltr',
            'theme_color' => '#fdfcfb',
            'background_color' => '#f7f5f3',
            'categories' => ['education', 'books', 'news'],
            'prefer_related_applications' => false,
            'icons' => [
                ['src' => $icon('icon-192.png'), 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any'],
                ['src' => $icon('icon-512.png'), 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any'],
                ['src' => $icon('icon-maskable-192.png'), 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'maskable'],
                ['src' => $icon('icon-maskable-512.png'), 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'maskable'],
                ['src' => $icon('icon-monochrome-512.png'), 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'monochrome'],
            ],
            // Screenshots are what turn Chrome's terse install bar into the
            // richer dialog (a wide one for desktop, a narrow one for Android).
            // They are the homepage hero, duotoned offline by
            // scripts/gen-pwa-icons.js — the icon is a mark, so this is the one
            // place in the PWA where the collection's own material can show.
            // The `sizes` strings below must match the files that script emits;
            // it asserts they do, and fails the build if they drift.
            'screenshots' => [
                [
                    'src' => $icon('screenshot-wide.webp'),
                    'sizes' => '1280x720',
                    'type' => 'image/webp',
                    'form_factor' => 'wide',
                    'label' => $screenshotLabel,
                ],
                [
                    'src' => $icon('screenshot-narrow.webp'),
                    'sizes' => '540x960',
                    'type' => 'image/webp',
                    'form_factor' => 'narrow',
                    'label' => $screenshotLabel,
                ],
            ],
            'shortcuts' => [
                [
                    'name' => $view->translate('Browse items'),
                    'url' => $browseUrl,
                    'icons' => [['src' => $icon('icon-192.png'), 'sizes' => '192x192', 'type' => 'image/png']],
                ],
                [
                    'name' => $view->translate('Search'),
                    'url' => $searchUrl,
                    'icons' => [['src' => $icon('icon-192.png'), 'sizes' => '192x192', 'type' => 'image/png']],
                ],
            ],
        ];
    }
}
