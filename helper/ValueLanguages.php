<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;

/**
 * The language tags a locale-filtered value lookup accepts, or null when the
 * site does not filter by locale.
 *
 *     $valueLang = $this->ValueLanguages();   // ['en-US', 'en', ''] or null
 *     $item->displayTitle(null, $valueLang);
 *
 * Core matches a value's language against this list exactly
 * (AbstractResourceEntityRepresentation::values() in 4.2.1). Its own
 * templates pass `[$this->lang(), '']`, so with "Filter values based on site
 * locale" on, an `en-US` site drops a title tagged `en` and prints
 * "[Untitled]". The primary subtag is what catalogue values usually carry, so
 * it goes in the list beside the full locale and the untagged value.
 */
final class ValueLanguages extends AbstractHelper
{
    /** @return list<string>|null */
    public function __invoke(): ?array
    {
        $view = $this->getView();
        if (!$view || !(bool) $view->siteSetting('filter_locale_values')) {
            return null;
        }
        return self::fromLocale((string) $view->lang());
    }

    /**
     * The full locale in both spellings Omeka uses (`en-US`, `en_US`), its
     * primary language, and the empty tag, without duplicates.
     *
     * @return list<string>
     */
    public static function fromLocale(string $locale): array
    {
        $locale = trim($locale);
        $langs = [];
        if ($locale !== '') {
            $langs[] = $locale;
            $langs[] = str_replace('_', '-', $locale);
            $langs[] = str_replace('-', '_', $locale);
            $langs[] = explode('-', str_replace('_', '-', $locale))[0];
        }
        $langs[] = '';
        return array_values(array_unique($langs));
    }
}
