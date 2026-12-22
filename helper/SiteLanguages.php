<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;

/**
 * The homepages of this site and of its translations, as the Internationalisation
 * module lists them for its switcher — for the page where the module lists
 * nothing. Its languageSwitcher() looks up the translations of the page in the
 * address, and a page that does not exist has none: 3.4.20 throws, and later
 * versions print an empty switcher. Its languageList() still names the sites,
 * so the reader of a 404 can change language there too.
 *
 * Empty without the module, or on a site that is not in a group with another.
 */
final class SiteLanguages extends AbstractHelper
{
    /** @return list<array{site: string, locale: string, locale_label: string, url: string}> */
    public function __invoke(): array
    {
        $view = $this->getView();
        // Runs while an error page renders: a failure here would turn a 404
        // into a 500, for a control the page can do without.
        try {
            $site = $view->currentSite();
            if (!$site || !$view->getHelperPluginManager()->has('languageList')) {
                return [];
            }
            $slugs = self::groupOf($site->slug(), (array) $view->languageList('site_groups'));
            $labels = (array) $view->languageList('locale_labels');
            $languages = [];
            foreach ((array) $view->languageList('locale_sites') as $slug => $locale) {
                if (in_array((string) $slug, $slugs, true)) {
                    $languages[] = [
                        'site' => (string) $slug,
                        'locale' => (string) $locale,
                        'locale_label' => (string) ($labels[$locale] ?? $locale),
                        'url' => (string) $view->url('site', ['site-slug' => (string) $slug]),
                    ];
                }
            }
            return count($languages) > 1 ? $languages : [];
        } catch (\Throwable $e) {
            return [];
        }
    }

    /**
     * The slugs of the sites grouped with $slug. The module's setting maps each
     * slug to its group, either a list of slugs or an array keyed by them.
     *
     * @param array<mixed> $groups
     * @return list<string>
     */
    public static function groupOf(string $slug, array $groups): array
    {
        $group = (array) ($groups[$slug] ?? []);
        return array_values(array_map('strval', is_array(reset($group)) ? array_keys($group) : $group));
    }
}
