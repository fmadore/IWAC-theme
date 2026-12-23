<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;
use Omeka\Api\Representation\AbstractResourceEntityRepresentation;

/**
 * What the site calls a record of this type: "News article" / « Article de
 * presse », not the vocabulary's own label for the class ("Article", "Issue",
 * "Personal Communication").
 *
 *     $this->TypeName($resource)   // unescaped, '' without a class
 *
 * The names are data, in config/type-names.json, keyed by class term.
 * `npm run build:tokens` publishes them in tokens.json (`typeNames`), and
 * IwacSearch and IwacVisualizations check their own labels against that: a
 * search result and the record it opens name the type alike.
 *
 * Both languages are in the file rather than in the gettext catalogue on
 * purpose. Omeka and every module share one text domain, where core already
 * owns "Review" (« Vérification », a job status) and "Edited Book"
 * (« Livré édité »).
 *
 * A class the file does not list keeps its vocabulary label, translated as
 * Omeka does.
 */
final class TypeName extends AbstractHelper
{
    private const FILE = __DIR__ . '/../config/type-names.json';

    /** @var array<string, array<string, mixed>>|null the file, read once per request */
    private static ?array $names = null;

    /** @param AbstractResourceEntityRepresentation|null $resource */
    public function __invoke(?object $resource): string
    {
        if (!$resource) {
            return '';
        }
        $class = $resource->resourceClass();
        if (!$class) {
            return '';
        }
        $view = $this->getView();
        $entry = self::names()[(string) $class->term()] ?? null;
        if ($entry === null) {
            return (string) $view->translate((string) $resource->displayResourceClassLabel());
        }
        // Authority files are subject headings, except those catalogued in one
        // item set; only that class pays for reading a record's item sets.
        if (isset($entry['inItemSet']) && method_exists($resource, 'itemSets')) {
            foreach ($resource->itemSets() as $itemSet) {
                if (isset($entry['inItemSet'][$itemSet->id()])) {
                    $entry = $entry['inItemSet'][$itemSet->id()];
                    break;
                }
            }
        }
        return self::pick($entry, (string) $view->lang());
    }

    /**
     * @param array<string, mixed> $entry one of the file's entries
     */
    public static function pick(array $entry, string $lang): string
    {
        return (string) $entry[str_starts_with(strtolower($lang), 'fr') ? 'fr' : 'en'];
    }

    /** @return array<string, array<string, mixed>> */
    public static function names(): array
    {
        if (self::$names === null) {
            $names = json_decode((string) file_get_contents(self::FILE), true);
            self::$names = is_array($names) ? $names : [];
        }
        return self::$names;
    }
}
