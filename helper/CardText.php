<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;
use Omeka\Api\Representation\AbstractResourceEntityRepresentation;
use Omeka\Api\Representation\ValueRepresentation;

// Static calls below: see the same line in ResourceLanguage.php.
require_once __DIR__ . '/ResourceValues.php';

/**
 * The text under a browse card's title, in the reader's language when the
 * record has it, with the `lang` it needs when it does not.
 *
 *     $body = $this->CardText($resource, $bodyTerm, $valueLang);
 *     // ['text' => 'Attacks in…', 'attributes' => []], or null
 *
 * Core's displayDescription() returns the first description stored, whatever
 * its language, so the English site showed French text for records that carry
 * an English one, and nothing marked it as French (WCAG 3.1.2).
 */
final class CardText extends AbstractHelper
{
    /**
     * @param AbstractResourceEntityRepresentation $resource
     * @param string|null $term the site's "browse body property", or '' for the description
     * @param list<string>|null $valueLang the site's locale filter (ValueLanguages), or null
     * @return array{text: string, attributes: array<string, string>}|null
     */
    public function __invoke(object $resource, ?string $term, ?array $valueLang): ?array
    {
        $view = $this->getView();
        $siteLang = ResourceValues::primarySubtag($view->lang());
        $usesDescription = !$term;
        $term = $term ?: $this->descriptionTerm($resource);

        $value = null;
        // The locale filter leaves a property out when nothing matches it; a
        // description falls back to any language, as core's does.
        $filters = $usesDescription ? [$valueLang, null] : [$valueLang];
        foreach ($filters as $langs) {
            $options = ['all' => true] + ($langs === null ? [] : ['lang' => $langs]);
            $value = self::best((array) $resource->value($term, $options), $siteLang);
            if ($value) {
                break;
            }
        }

        $tag = $value ? (string) $value->lang() : '';
        if ($usesDescription) {
            // Through core, so what modules do to a description still applies.
            $text = (string) $resource->displayDescription(null, $value ? [$tag] : null);
        } else {
            $text = $value ? (string) $value : '';
        }
        if (trim($text) === '') {
            return null;
        }

        $language = $view->plugin('ResourceLanguage');
        if ($tag !== '') {
            $attributes = $language->forTag($tag);
        } else {
            // An untagged description is the record's own prose.
            $attributes = in_array($term, ResourceValues::RECORD_PROSE_TERMS, true) ? $language->attributes($resource) : [];
        }
        return ['text' => $text, 'attributes' => $attributes];
    }

    /**
     * The value to show: one tagged with the site's language, else an
     * untagged one, else the first.
     *
     * @param array<array-key, ValueRepresentation> $values
     * @return ValueRepresentation|null
     */
    public static function best(array $values, string $siteLang): ?object
    {
        $untagged = null;
        foreach ($values as $value) {
            $lang = ResourceValues::primarySubtag($value->lang());
            if ($lang !== '' && $lang === $siteLang) {
                return $value;
            }
            if ($lang === '') {
                $untagged ??= $value;
            }
        }
        return $untagged ?? (array_values($values)[0] ?? null);
    }

    /** The property core's displayDescription() reads: the template's choice, else dcterms:description. */
    private function descriptionTerm(object $resource): string
    {
        $template = method_exists($resource, 'resourceTemplate') ? $resource->resourceTemplate() : null;
        $property = $template ? $template->descriptionProperty() : null;
        return $property ? (string) $property->term() : 'dcterms:description';
    }
}
