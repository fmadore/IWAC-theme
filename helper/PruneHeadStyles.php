<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;

/**
 * Take the stylesheets this theme makes redundant out of the <head>.
 *
 * The theme fully owns the language switcher: a custom template (inline SVG +
 * text codes, no country flags) styled entirely from this theme's style.css.
 * So the Internationalisation module's render-blocking flag-icon sprite AND its
 * language-switcher.css (which styles the module's default markup we replaced)
 * are dead weight on every page.
 */
final class PruneHeadStyles extends AbstractHelper
{
    private const DEAD = [
        'flag-icon',
        'Internationalisation/asset/css/language-switcher',
    ];

    /**
     * @param \ArrayObject<array-key, mixed> $container headLink()->getContainer()
     */
    public function __invoke(\ArrayObject $container): void
    {
        $container->exchangeArray(array_filter(
            $container->getArrayCopy(),
            static fn (mixed $item): bool => !is_object($item) || !isset($item->href) || !self::isDead((string) $item->href)
        ));
    }

    private static function isDead(string $href): bool
    {
        foreach (self::DEAD as $needle) {
            if (str_contains($href, $needle)) {
                return true;
            }
        }
        return false;
    }
}
