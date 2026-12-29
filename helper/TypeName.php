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

    /** The five IWAC authority / index classes (`index` subset). */
    public const AUTHORITY_CLASSES = [
        'foaf:Person',
        'dcterms:Location',
        'foaf:Organization',
        'bibo:Event',
        'fabio:AuthorityFile',
    ];

    /** The nine IWAC bibliographic reference classes (`references` subset). */
    public const REFERENCE_CLASSES = [
        'bibo:AcademicArticle',
        'bibo:Chapter',
        'bibo:Thesis',
        'bibo:Book',
        'bibo:Report',
        'fabio:BookReview',
        'bibo:PersonalCommunication',
        'bibo:EditedBook',
        'fabio:BlogPost',
    ];

    /** The person authority class. */
    public const PERSON_CLASS = 'foaf:Person';

    /** Character length at which a bibliographic reference headline steps down on mobile. */
    public const LONG_TITLE_MIN = 70;

    /** @var array<string, array<string, mixed>>|null the file, read once per request */
    private static ?array $names = null;

    /** @param AbstractResourceEntityRepresentation|null $resource */
    public function __invoke(?object $resource): string
    {
        if (!$resource || !method_exists($resource, 'resourceClass')) {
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
     * The resource's RDF class term (e.g. `foaf:Person`), or '' when untyped.
     * With $inheritFromItem, a media without its own class falls back to its
     * parent item's class so media breadcrumbs mirror their parent item.
     *
     * @param AbstractResourceEntityRepresentation|null $resource
     */
    public static function classTerm(?object $resource, bool $inheritFromItem = false): string
    {
        if (!$resource) {
            return '';
        }
        $term = self::ownClassTerm($resource);
        if ($term === '' && $inheritFromItem && method_exists($resource, 'item')) {
            $parent = $resource->item();
            if (is_object($parent)) {
                $term = self::ownClassTerm($parent);
            }
        }
        return $term;
    }

    /** @param AbstractResourceEntityRepresentation|null $resource */
    public static function isAuthority(?object $resource, bool $inheritFromItem = false): bool
    {
        return in_array(self::classTerm($resource, $inheritFromItem), self::AUTHORITY_CLASSES, true);
    }

    /** @param AbstractResourceEntityRepresentation|null $resource */
    public static function isReference(?object $resource, bool $inheritFromItem = false): bool
    {
        return in_array(self::classTerm($resource, $inheritFromItem), self::REFERENCE_CLASSES, true);
    }

    /** @param AbstractResourceEntityRepresentation|null $resource */
    public static function isPerson(?object $resource): bool
    {
        return self::classTerm($resource) === self::PERSON_CLASS;
    }

    /**
     * Whether a record's headline is a long bibliographic reference title that
     * should step down one type-scale size on narrow mobile screens.
     *
     * @param AbstractResourceEntityRepresentation|null $resource
     */
    public static function isLongBibliographicTitle(?object $resource, string $title): bool
    {
        if (!self::isReference($resource)) {
            return false;
        }
        $normalized = trim((string) preg_replace('/\s+/u', ' ', $title));
        return mb_strlen($normalized, 'UTF-8') >= self::LONG_TITLE_MIN;
    }

    private static function ownClassTerm(object $resource): string
    {
        if (!method_exists($resource, 'resourceClass')) {
            return '';
        }
        $class = $resource->resourceClass();
        if (!is_object($class) || !method_exists($class, 'term')) {
            return '';
        }
        return (string) $class->term();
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
