<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;
use Omeka\Api\Representation\AbstractResourceEntityRepresentation;
use Omeka\Api\Representation\ValueRepresentation;

// Static calls below: Omeka loads theme helpers on demand.
require_once __DIR__ . '/AiGeneratedTerms.php';

/**
 * The decisions behind view/common/resource-values.phtml — which values of a
 * property are shown, in which language, under which label, and how a long
 * transcript is folded — so the template is markup and these are testable
 * (test/php/run.php) without rendering a page.
 *
 *     $context = $this->ResourceValues($resource);   // settings + languages, once per render
 *     ResourceValues::preferSiteLanguage($values, $context['siteLang'], $term);
 *
 * Every static method is pure. __invoke() is the only part that reads the
 * view (settings, the page language, the record's language).
 */
final class ResourceValues extends AbstractHelper
{
    /**
     * Properties whose values are translations of one another rather than
     * distinct data: the AI lede carries one "fr" and one "en" rendering of
     * the same summary, so printing both on a monolingual site doubles the row
     * for no gain. They are narrowed to the site's language whenever they
     * *have* a value in it.
     *
     * Scoped to a named list on purpose. Other properties also come in fr/en
     * pairs (dcterms:description, dcterms:alternative), but there a second
     * language can be genuine source metadata rather than a translation, so
     * they keep every value. Add a term only when its values are known to be
     * translations. Deliberately not Omeka's `filter_locale_values` site
     * setting either: that drops every non-matching value across every
     * property, which would hide French-only source metadata on the English
     * site.
     */
    public const LOCALE_PREFERRED_TERMS = ['bibo:shortDescription'];

    /**
     * The record's own prose — its full text and its descriptions — is written
     * in the record's language, but the corpus stores it untagged, so on the
     * English site a French transcript sat under <html lang="en-US"> and was
     * read with English rules (WCAG 3.1.2). Untagged literal values of these
     * terms take the language of the record's dcterms:language authority
     * (ResourceLanguage). A value's own tag always wins.
     */
    public const RECORD_PROSE_TERMS = ['bibo:content', 'dcterms:description'];

    /**
     * Long transcripts get progressive disclosure. A twelve-page issue's OCR
     * is one unbroken run (item/24073: 41,881 characters, 23,256px, 85% of the
     * page), which pushed "How to cite" 27 viewports down. Above the threshold
     * the value renders as an opening extract plus a native <details> with the
     * rest — <details>, not JS, so the full text stays in the DOM for
     * crawlers, find-in-page and print.
     *
     * 8,000 characters is an order of magnitude above a press article here
     * (item/74601 runs 2,631) and far below an issue transcript, so a piece
     * the reader came to read is never folded. The lede is cut at the last
     * line break inside the first 1,200 characters.
     */
    public const TRANSCRIPT_TERM = 'bibo:content';
    public const TRANSCRIPT_COLLAPSE_MIN = 8000;
    public const TRANSCRIPT_LEDE_MAX = 1200;

    /**
     * Bibliographic citations (`bibo:cites`) fold into a closed `<details>`
     * disclosure by default so a 30–100 reference list never bloats the
     * metadata ledger on initial load.
     */
    public const CITES_TERM = 'bibo:cites';

    /** Maximum characters shown in a person dossier's opening summary before trimming. */
    public const PERSON_SUMMARY_MAX = 420;

    /**
     * Canonical English labels (translated through gettext) for properties whose
     * vocabulary default is lowercase, awkward, or left untranslated in Omeka's
     * French catalogue. Applied only when the resource template provides no
     * custom `alternate_label`, so every admin-configured label is preserved.
     */
    public const TERM_LABELS = [
        'dcterms:creator' => 'Author(s)', // @translate
        'bibo:authorList' => 'Author(s)', // @translate
        'bibo:pages' => 'Pages', // @translate
        'bibo:numPages' => 'Pages', // @translate
        'bibo:pageStart' => 'First page', // @translate
        'bibo:pageEnd' => 'Last page', // @translate
        'bibo:doi' => 'DOI', // @translate
        'foaf:gender' => 'Gender', // @translate
        'foaf:birthday' => 'Date of birth', // @translate
        'bibo:editor' => 'Editor', // @translate
        'dcterms:publisher' => 'Publisher', // @translate
        'bibo:cites' => 'Cited works', // @translate
    ];

    /** @var array<int, array<string, true>> spl_object_id($resource) => [term => true] */
    private array $omittedTerms = [];

    /**
     * Temporarily omit a property row from a resource's values list when a
     * surrounding template (such as the person authority dossier) already
     * renders its full content above the ledger. Always pair with clearOmitted()
     * in a finally block.
     *
     * @param AbstractResourceEntityRepresentation $resource
     */
    public function markOmitted(object $resource, string $term): void
    {
        $this->omittedTerms[spl_object_id($resource)][$term] = true;
    }

    /** @param AbstractResourceEntityRepresentation $resource */
    public function clearOmitted(object $resource, ?string $term = null): void
    {
        $id = spl_object_id($resource);
        if ($term === null) {
            unset($this->omittedTerms[$id]);
            return;
        }
        unset($this->omittedTerms[$id][$term]);
        if (empty($this->omittedTerms[$id])) {
            unset($this->omittedTerms[$id]);
        }
    }

    /** @param AbstractResourceEntityRepresentation|null $resource */
    public function isOmitted(?object $resource, string $term): bool
    {
        return $resource !== null && isset($this->omittedTerms[spl_object_id($resource)][$term]);
    }


    /**
     * The settings and languages one render of the values list needs.
     *
     * @param AbstractResourceEntityRepresentation|null $resource
     * @return array{labelInfo: mixed, showLocale: bool, filterLocale: bool, lang: ?string,
     *     valueLang: list<string>|null, showValueAnnotations: bool, siteLang: string, aiGeneratedTerms: list<string>, recordLang: string}
     */
    public function __invoke(?object $resource = null): array
    {
        $view = $this->getView();
        if ($view->status()->isSiteRequest()) {
            $labelInfo = $view->siteSetting('property_label_information');
            $showLocale = (bool) $view->siteSetting('show_locale_label', true);
            $filterLocale = (bool) $view->siteSetting('filter_locale_values');
            $lang = $view->lang();
            $showValueAnnotations = (bool) $view->siteSetting('show_value_annotations', false);
        } else {
            $labelInfo = $view->setting('property_label_information');
            $showLocale = true;
            $filterLocale = false;
            $lang = null;
            $showValueAnnotations = true;
        }
        $siteLang = self::primarySubtag($lang);

        // The record's language, for its untagged prose — '' when unknown,
        // ambiguous, or the page's own.
        $recordLang = (string) $view->ResourceLanguage($resource);
        if ($recordLang === $siteLang) {
            $recordLang = '';
        }

        return [
            'labelInfo' => $labelInfo,
            'showLocale' => $showLocale,
            'filterLocale' => $filterLocale,
            'lang' => $lang === null ? null : (string) $lang,
            // What a linked resource's title may be tagged with, for
            // asHtml(['lang' => …]): the locale, its primary subtag and ''
            // (ValueLanguages). Core passes the bare locale, which on an
            // en-US site printed "[Untitled]" for every title tagged `en`.
            'valueLang' => $filterLocale ? $view->ValueLanguages() : null,
            'showValueAnnotations' => $showValueAnnotations,
            'siteLang' => $siteLang,
            // Properties produced by an AI pipeline, which get the EU "AI
            // generated" label (AiGeneratedTerms, gated by template id).
            'aiGeneratedTerms' => $view->AiGeneratedTerms($resource),
            'recordLang' => $recordLang,
        ];
    }

    /**
     * A language tag's primary subtag, lowercased: "en" for "en-US" or "en_US".
     *
     * Languages are compared by primary subtag, never by full string. Value
     * tags in this collection are bare ("fr", "en"), but lang() returns the
     * site locale — "en-US" on the English site — so core's exact strcasecmp
     * cannot match an "en" value against it. Omeka stores the locale with an
     * underscore.
     */
    public static function primarySubtag(mixed $lang): string
    {
        $lang = strtolower(trim((string) $lang));
        if ($lang === '') {
            return '';
        }
        return explode('-', str_replace('_', '-', $lang))[0];
    }

    /** True for an untagged value or one in the site's language. */
    public static function inSiteLanguage(mixed $valueLang, string $siteLang): bool
    {
        $valueLang = self::primarySubtag($valueLang);
        return $valueLang === '' || $valueLang === $siteLang;
    }

    /**
     * Core's `filter_locale_values`, by primary subtag: untagged values and
     * values in the site's language. Keys are preserved, as array_filter does.
     *
     * @param array<array-key, ValueRepresentation> $values
     * @return array<array-key, ValueRepresentation>
     */
    public static function filterToSiteLanguage(array $values, string $siteLang): array
    {
        return array_filter($values, static fn ($value): bool => self::inSiteLanguage($value->lang(), $siteLang));
    }

    /**
     * For a LOCALE_PREFERRED_TERMS property that has a value in the site's
     * language: keep untagged values and that language. Any other property,
     * or one with no value in the site language, keeps every value. Returns
     * the values and whether anything was narrowed — after which every
     * surviving language tag repeats <html lang>.
     *
     * @param array<array-key, ValueRepresentation> $values
     * @return array{0: array<array-key, ValueRepresentation>, 1: bool}
     */
    public static function preferSiteLanguage(array $values, string $siteLang, string $term): array
    {
        if (!in_array($term, self::LOCALE_PREFERRED_TERMS, true) || $siteLang === '') {
            return [$values, false];
        }
        $hasSiteLang = false;
        foreach ($values as $value) {
            if (self::primarySubtag($value->lang()) === $siteLang) {
                $hasSiteLang = true;
                break;
            }
        }
        if (!$hasSiteLang) {
            return [$values, false];
        }
        $preferred = self::filterToSiteLanguage($values, $siteLang);
        return [$preferred, count($preferred) !== count($values)];
    }

    /**
     * The label an AI-generated property shows: the EU "AI generated" mark
     * already signals provenance, so a trailing "AI" ("DescriptionAI") is
     * dropped to avoid reading "AI … AI generated".
     */
    public static function displayLabel(string $label, bool $isAiGenerated): string
    {
        return $isAiGenerated ? (string) preg_replace('/\s*AI\s*$/i', '', $label) : $label;
    }

    /**
     * Whether a value's language chip is shown: never on the parsed AI table
     * of contents, and not on a narrowed property where it would only restate
     * <html lang>. Everywhere else it marks a value that departs from the page.
     */
    public static function showLanguageChip(bool $showLocale, mixed $valueLang, bool $isAiToc, bool $narrowed, string $siteLang): bool
    {
        return $showLocale && (bool) $valueLang && !$isAiToc
            && !($narrowed && self::primarySubtag($valueLang) === $siteLang);
    }

    /**
     * The `lang` an untagged literal of the record's own prose takes: the
     * record's language, or '' (no attribute).
     */
    public static function proseLang(string $recordLang, mixed $valueLang, string $valueType, string $term): string
    {
        return ($recordLang !== '' && !$valueLang && 'literal' === $valueType && in_array($term, self::RECORD_PROSE_TERMS, true))
            ? $recordLang
            : '';
    }

    /**
     * A long transcript as [lede, rest, words in rest], or null when the value
     * is shown whole: another property, not a literal, at or under the
     * threshold, or no remainder after the cut.
     *
     * @return array{0: string, 1: string, 2: int}|null
     */
    public static function transcript(string $term, string $valueType, string $text): ?array
    {
        if ($term !== self::TRANSCRIPT_TERM || 'literal' !== $valueType || strlen($text) <= self::TRANSCRIPT_COLLAPSE_MIN) {
            return null;
        }
        [$lede, $rest] = self::splitTranscript($text);
        if ($rest === '') {
            return null;
        }
        return [$lede, $rest, self::countWords($rest)];
    }

    /**
     * Cut at the last line break inside the lede window (or, failing a line
     * break in its last two thirds, the last space). Both are ASCII bytes, so
     * the byte-wise UTF-8 split is safe; with no break opportunity at all the
     * cut is character-wise, so it cannot land mid-codepoint.
     *
     * @return array{0: string, 1: string}
     */
    public static function splitTranscript(string $text): array
    {
        $max = self::TRANSCRIPT_LEDE_MAX;
        $window = substr($text, 0, $max + 200);
        $cut = strrpos($window, "\n");
        if ($cut === false || $cut < (int) ($max / 3)) {
            $cut = strrpos($window, ' ');
        }
        if ($cut === false) {
            return [mb_substr($text, 0, $max), ltrim(mb_substr($text, $max))];
        }
        return [rtrim(substr($text, 0, $cut)), ltrim(substr($text, $cut))];
    }

    public static function countWords(string $text): int
    {
        return preg_match_all('/\S+/u', $text) ?: 0;
    }

    /**
     * Whether a property row should fold into the collapsed-by-default
     * cited-works disclosure (`bibo:cites` with at least one visible value).
     *
     * @param array<array-key, ValueRepresentation|mixed> $values
     */
    public static function isCollapsibleCitations(string $term, array $values): bool
    {
        return $term === self::CITES_TERM && count($values) > 0;
    }

    /**
     * Resolve a property row's label: keep any admin-configured alternate_label
     * untouched; otherwise harmonize the known bibliography/authority terms
     * through the site's translator, falling back to the translated vocabulary
     * label.
     *
     * @param callable(string): string $translate
     */
    public static function propertyLabel(
        string $term,
        ?string $alternateLabel,
        string $fallbackLabel,
        callable $translate
    ): string {
        if ($alternateLabel !== null && trim($alternateLabel) !== '') {
            return $alternateLabel;
        }
        if (isset(self::TERM_LABELS[$term])) {
            return (string) $translate(self::TERM_LABELS[$term]);
        }
        return (string) $translate($fallbackLabel);
    }

    /**
     * Pick a concise localized biographical summary for a person authority
     * dossier from its `dcterms:description` values.
     *
     * `absorbsRow` is true only when omitting the `dcterms:description` row
     * from the ledger loses no archival content: every visible value is a
     * literal, each language appears at most once (a single note or an FR/EN
     * translation pair), and the chosen text is a single paragraph within
     * PERSON_SUMMARY_MAX. Otherwise the dossier prints a trimmed excerpt and
     * keeps the full `dcterms:description` row in the ledger below.
     *
     * @param AbstractResourceEntityRepresentation $resource
     * @return array{
     *     text: string,
     *     lang: string,
     *     valueLang: string,
     *     isAi: bool,
     *     isPublic: bool,
     *     annotation: ?object,
     *     truncated: bool,
     *     absorbsRow: bool
     * }|null
     */
    public static function personSummary(object $resource, string $siteLang, bool $filterLocale = false): ?array
    {
        if (!method_exists($resource, 'value')) {
            return null;
        }
        $raw = $resource->value('dcterms:description', ['all' => true]);
        if (!is_array($raw) || !$raw) {
            return null;
        }
        $values = array_values(array_filter($raw, 'is_object'));
        if ($filterLocale && $siteLang !== '') {
            $values = array_values(array_filter(
                $values,
                static fn (object $value): bool => self::inSiteLanguage(
                    method_exists($value, 'lang') ? $value->lang() : '',
                    $siteLang
                )
            ));
        }
        if (!$values) {
            return null;
        }

        $siteMatch = null;
        $untagged = null;
        $firstLiteral = null;
        $allLiterals = true;
        $seenLangs = [];
        $duplicateLang = false;

        foreach ($values as $value) {
            $type = method_exists($value, 'type') ? (string) $value->type() : 'literal';
            if ($type !== 'literal') {
                $allLiterals = false;
                continue;
            }
            $text = trim(method_exists($value, 'value')
                ? (string) $value->value()
                : ($value instanceof \Stringable ? (string) $value : ''));
            if ($text === '') {
                continue;
            }
            $vLang = method_exists($value, 'lang') ? trim((string) $value->lang()) : '';
            $subtag = self::primarySubtag($vLang);
            if (isset($seenLangs[$subtag])) {
                $duplicateLang = true;
            }
            $seenLangs[$subtag] = true;

            if ($firstLiteral === null) {
                $firstLiteral = $value;
            }
            if ($siteMatch === null && $siteLang !== '' && $subtag === $siteLang) {
                $siteMatch = $value;
            } elseif ($untagged === null && $subtag === '') {
                $untagged = $value;
            }
        }

        $chosen = $siteMatch ?? $untagged ?? $firstLiteral;
        if ($chosen === null) {
            return null;
        }

        $fullText = trim(method_exists($chosen, 'value')
            ? (string) $chosen->value()
            : ($chosen instanceof \Stringable ? (string) $chosen : ''));
        $normalized = (string) preg_replace("/\r\n?/", "\n", $fullText);
        $multiParagraph = preg_match('/\n\s*\n/', $normalized) === 1;
        $parts = $multiParagraph ? preg_split('/\n\s*\n/', $normalized, 2) : null;
        $firstParagraph = (is_array($parts) && isset($parts[0])) ? trim($parts[0]) : $normalized;
        $singleLine = trim((string) preg_replace('/\s+/u', ' ', $firstParagraph));
        $excerpt = self::conciseExcerpt($singleLine, self::PERSON_SUMMARY_MAX);
        $truncated = $multiParagraph || $excerpt !== $singleLine;

        $valueLang = method_exists($chosen, 'lang') ? trim((string) $chosen->lang()) : '';
        $subtag = self::primarySubtag($valueLang);
        $departingLang = ($valueLang !== '' && $subtag !== $siteLang) ? $valueLang : '';

        $isPublic = method_exists($chosen, 'isPublic') ? (bool) $chosen->isPublic() : true;
        $annotation = method_exists($chosen, 'valueAnnotation') ? $chosen->valueAnnotation() : null;
        if (!is_object($annotation)) {
            $annotation = null;
        }

        return [
            'text' => $excerpt,
            'lang' => $departingLang,
            'valueLang' => $valueLang,
            'isAi' => AiGeneratedTerms::isAnnotatedAi($chosen),
            'isPublic' => $isPublic,
            'annotation' => $annotation,
            'truncated' => $truncated,
            'absorbsRow' => $allLiterals && !$duplicateLang && !$truncated,
        ];
    }

    /**
     * Trim prose to at most $max UTF-8 characters, preferring a sentence
     * boundary in the latter half of the budget, else a word boundary.
     */
    public static function conciseExcerpt(string $text, int $max): string
    {
        $text = trim((string) preg_replace('/\s+/u', ' ', $text));
        if ($max <= 0 || mb_strlen($text, 'UTF-8') <= $max) {
            return $text;
        }
        $slice = mb_substr($text, 0, $max, 'UTF-8');
        $minSentence = (int) floor($max * 0.5);
        if (preg_match_all('/[.!?…](?=\s|$)/u', $slice, $matches, PREG_OFFSET_CAPTURE)) {
            foreach (array_reverse($matches[0]) as $hit) {
                $punct = (string) $hit[0];
                $byteOffset = (int) $hit[1];
                $candidate = rtrim(substr($slice, 0, $byteOffset + strlen($punct)));
                if (mb_strlen($candidate, 'UTF-8') >= $minSentence) {
                    return $candidate;
                }
            }
        }
        $wordBound = mb_strrpos($slice, ' ', 0, 'UTF-8');
        if ($wordBound !== false && $wordBound >= (int) floor($max * 0.4)) {
            $slice = mb_substr($slice, 0, $wordBound, 'UTF-8');
        }
        return rtrim($slice, " \t\n\r\0\x0B,;:") . '…';
    }

    /**
     * Swap a linked resource's square thumbnail for the uncropped medium one
     * in its rendered HTML.
     *
     * Core renders a linked resource through linkPretty('square'): a
     * centre-cropped 200px square, so a wide logo lost both ends (the
     * "Bibliothèque du Congrès" source mark read "ARY"). The stylesheet sizes
     * these marks by height, so the medium derivative fits. Done on asHtml()'s
     * output rather than by calling linkPretty('medium'), so whatever modules
     * add on rep.value.html is kept. The URL appears attribute-escaped in the
     * <img>; both spellings are replaced.
     *
     * @param AbstractResourceEntityRepresentation|null $valueResource
     * @param callable(string): string $escapeAttr
     */
    public static function mediumThumbnails(string $html, ?object $valueResource, callable $escapeAttr): string
    {
        if (!$valueResource || !method_exists($valueResource, 'thumbnailDisplayUrl')) {
            return $html;
        }
        $square = (string) $valueResource->thumbnailDisplayUrl('square');
        $medium = (string) $valueResource->thumbnailDisplayUrl('medium');
        if ($square === '' || $medium === '' || $square === $medium) {
            return $html;
        }
        return str_replace([$escapeAttr($square), $square], [$escapeAttr($medium), $medium], $html);
    }
}
