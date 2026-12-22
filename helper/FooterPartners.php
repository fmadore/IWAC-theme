<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;

// The primary-subtag rule is ResourceValues'; see the note in SocialLinks.php.
require_once __DIR__ . '/ResourceValues.php';

/**
 * The partner logos in the footer. Each links to the partner's own site in the
 * page's language when it has one: none of the four publishes French, so the
 * French site links the English pages (as the English site does) — except the
 * Berlin Senate department, which is German only — and `hreflang` says so
 * wherever the destination's language is not the page's. The names are
 * translated in fr.po.
 */
final class FooterPartners extends AbstractHelper
{
    /** `urls`: by language, the one to fall back on first. */
    private const PARTNERS = [
        [
            'logo' => 'ZMO-logo.webp',
            'width' => 131,
            'name' => 'Leibniz-Zentrum Moderner Orient', // @translate
            'urls' => ['en' => 'https://www.zmo.de/en', 'de' => 'https://www.zmo.de/'],
        ],
        [
            'logo' => 'senate-logo.webp',
            'width' => 180,
            'name' => 'Berlin Senate Department', // @translate
            'urls' => ['de' => 'https://www.berlin.de/sen/wgp/'],
        ],
        [
            'logo' => 'uni-bayreuth-africa-multiple-logo.webp',
            'width' => 231,
            'name' => 'Africa Multiple Cluster of Excellence - University of Bayreuth', // @translate
            'urls' => [
                'en' => 'https://www.africamultiple.uni-bayreuth.de/en/index.html',
                'de' => 'https://www.africamultiple.uni-bayreuth.de/de/index.html',
            ],
        ],
        [
            'logo' => 'VWST-logo.webp',
            'width' => 372,
            'name' => 'Volkswagen Foundation', // @translate
            'urls' => ['en' => 'https://www.volkswagenstiftung.de/en', 'de' => 'https://www.volkswagenstiftung.de/de'],
        ],
    ];

    /**
     * @return list<array{logo: string, width: int, name: string, href: string, hreflang: string}>
     *   `hreflang` is '' when the destination is in the page's language
     */
    public function __invoke(): array
    {
        $view = $this->getView();
        $pageLang = ResourceValues::primarySubtag($view->lang());
        $partners = [];
        foreach (self::PARTNERS as $partner) {
            $urls = $partner['urls'];
            $partners[] = [
                'logo' => $partner['logo'],
                'width' => $partner['width'],
                'name' => (string) $view->translate($partner['name']),
                'href' => $urls[$pageLang] ?? $urls[array_key_first($urls)],
                'hreflang' => isset($urls[$pageLang]) ? '' : array_key_first($urls),
            ];
        }
        return $partners;
    }
}
