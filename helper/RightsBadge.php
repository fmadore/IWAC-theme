<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;
use Omeka\Api\Representation\ValueRepresentation;

/**
 * Recognises a record's rights statement or licence, so resource-values.phtml
 * can print it with its official mark, a translated label and a link to the
 * canonical statement — without the RightsStatements module (issue #13).
 *
 * Two vocabularies, both read by URI first:
 *
 * - the twelve RightsStatements.org statements
 *   (https://rightsstatements.org/vocab/InC-EDU/1.0/). On 2026-12-10 IWAC
 *   held 19,979 items and 126 item sets with one of three of them (InC,
 *   InC-EDU, InC-RUU), all stored by the module's `rights_statement` data
 *   type under the legacy http:// address. That type and core's `uri` both
 *   answer uri(), so the same values are read before and after the data
 *   moves to plain URI values;
 * - the Creative Commons licences, CC0 and the Public Domain Mark
 *   (https://creativecommons.org/licenses/by-nc-sa/4.0/), none of which a
 *   record carries yet.
 *
 * The link is rebuilt from the identifier: http://, /page/ instead of /vocab/,
 * a missing slash, a deed or legalcode suffix all land on the one canonical
 * https address. The label is the statement's official English name, a msgid
 * whose French is the official RightsStatements.org translation; a Creative
 * Commons short name (CC BY-NC-SA 4.0) is the same in both languages.
 *
 * A literal is read only as a migration fallback: a URL, a statement's exact
 * English name (what the module stores as the label), or a Creative Commons
 * short name. Anything else — "All rights reserved", an unknown address —
 * returns null and keeps core's markup: no badge is invented for it.
 */
final class RightsBadge extends AbstractHelper
{
    /** The properties a statement or a licence is read from. */
    public const TERMS = ['dcterms:rights', 'dcterms:license'];

    /**
     * Statement id → [mark, official English name] (the name last, where
     * `// @translate` reads it). The marks are the three
     * RightsStatements.org icons: In Copyright, No Copyright, Other.
     */
    private const STATEMENTS = [
        'InC' => ['inc', 'In Copyright'], // @translate
        'InC-OW-EU' => ['inc', 'In Copyright - EU Orphan Work'], // @translate
        'InC-EDU' => ['inc', 'In Copyright - Educational Use Permitted'], // @translate
        'InC-NC' => ['inc', 'In Copyright - Non-Commercial Use Permitted'], // @translate
        'InC-RUU' => ['inc', 'In Copyright - Rights-holder(s) Unlocatable or Unidentifiable'], // @translate
        'NoC-CR' => ['noc', 'No Copyright - Contractual Restrictions'], // @translate
        'NoC-NC' => ['noc', 'No Copyright - Non-Commercial Use Only'], // @translate
        'NoC-OKLR' => ['noc', 'No Copyright - Other Known Legal Restrictions'], // @translate
        'NoC-US' => ['noc', 'No Copyright - United States'], // @translate
        'CNE' => ['other', 'Copyright Not Evaluated'], // @translate
        'UND' => ['other', 'Copyright Undetermined'], // @translate
        'NKC' => ['other', 'No Known Copyright'], // @translate
    ];

    private const PUBLIC_DOMAIN_MARK = 'Public Domain Mark 1.0'; // @translate

    private const STATEMENT_URI = '~^https?://(?:www\.)?rightsstatements\.org/(?:vocab|page|data)/([a-z-]+)/1\.0/?(?:[?#]\S*)?$~i';

    /** Elements, version, and an optional jurisdiction port (…/3.0/de/). */
    private const CC_LICENCE_URI = '~^https?://(?:www\.)?creativecommons\.org/licenses/(by(?:-nc)?(?:-sa|-nd)?)/([1-4]\.[05])(?:/([a-z]{2}(?:-[a-z]{2})?)(?=/|$|[?#]))?(?:/(?:(?:deed|legalcode)(?:\.[a-z_-]+)?/?)?)?(?:[?#]\S*)?$~i';

    private const CC_PUBLIC_DOMAIN_URI = '~^https?://(?:www\.)?creativecommons\.org/publicdomain/(zero|mark)/1\.0(?:/(?:(?:deed|legalcode)(?:\.[a-z_-]+)?/?)?)?(?:[?#]\S*)?$~i';

    private const CC_SHORT_NAME = '~^CC[\s-]?(BY(?:-NC)?(?:-SA|-ND)?)[\s-]+([1-4]\.[05])$~i';

    /**
     * @param ValueRepresentation $value
     * @return array{scheme:'rightsstatements'|'creativecommons', id:string, url:string, label:string, icons:list<string>}|null
     */
    public function __invoke(object $value, string $term): ?array
    {
        if (!in_array($term, self::TERMS, true)) {
            return null;
        }
        $type = method_exists($value, 'type') ? (string) $value->type() : '';
        if (($type === 'uri' || $type === 'rights_statement') && method_exists($value, 'uri')) {
            return self::fromUri((string) $value->uri());
        }
        if ($type === 'literal' && method_exists($value, 'value')) {
            return self::fromLiteral((string) $value->value());
        }
        return null;
    }

    /** @return array{scheme:'rightsstatements'|'creativecommons', id:string, url:string, label:string, icons:list<string>}|null */
    public static function fromUri(string $uri): ?array
    {
        $uri = trim($uri);
        if (preg_match(self::STATEMENT_URI, $uri, $m)) {
            return self::statement($m[1]);
        }
        if (preg_match(self::CC_LICENCE_URI, $uri, $m)) {
            return self::ccLicence($m[1], $m[2], $m[3] ?? '');
        }
        if (preg_match(self::CC_PUBLIC_DOMAIN_URI, $uri, $m)) {
            return strtolower($m[1]) === 'zero'
                ? ['scheme' => 'creativecommons', 'id' => 'cc0-1.0', 'url' => 'https://creativecommons.org/publicdomain/zero/1.0/', 'label' => 'CC0 1.0', 'icons' => ['cc', 'zero']]
                : ['scheme' => 'creativecommons', 'id' => 'pdm-1.0', 'url' => 'https://creativecommons.org/publicdomain/mark/1.0/', 'label' => self::PUBLIC_DOMAIN_MARK, 'icons' => ['pd']];
        }
        return null;
    }

    /**
     * A legacy literal: a URL, a statement's English name, or a Creative
     * Commons short name. Only exact names: free-text matching is not the
     * data model, only a bridge to it.
     *
     * @return array{scheme:'rightsstatements'|'creativecommons', id:string, url:string, label:string, icons:list<string>}|null
     */
    public static function fromLiteral(string $text): ?array
    {
        $text = trim($text);
        if (preg_match('~^https?://~i', $text)) {
            return self::fromUri($text);
        }
        // Normalise dash and space variants, and the module's capital
        // "Rights-Holder(s)", before comparing names.
        $key = mb_strtolower((string) preg_replace('/\s+/u', ' ', str_replace(['–', '—'], '-', $text)));
        foreach (self::STATEMENTS as $id => [, $name]) {
            if (mb_strtolower($name) === $key) {
                return self::statement($id);
            }
        }
        if (preg_match(self::CC_SHORT_NAME, $text, $m)) {
            return self::ccLicence($m[1], $m[2], '');
        }
        if (preg_match('~^CC[\s-]?0(?:[\s-]+1\.0)?$~i', $text)) {
            return self::fromUri('https://creativecommons.org/publicdomain/zero/1.0/');
        }
        return null;
    }

    /** @return array{scheme:'rightsstatements', id:string, url:string, label:string, icons:list<string>}|null */
    private static function statement(string $id): ?array
    {
        foreach (self::STATEMENTS as $known => [$icon, $name]) {
            if (strcasecmp($known, $id) === 0) {
                return [
                    'scheme' => 'rightsstatements',
                    'id' => $known,
                    'url' => 'https://rightsstatements.org/vocab/' . $known . '/1.0/',
                    'label' => $name,
                    'icons' => [$icon],
                ];
            }
        }
        return null;
    }

    /** @return array{scheme:'creativecommons', id:string, url:string, label:string, icons:list<string>} */
    private static function ccLicence(string $elements, string $version, string $port): array
    {
        $elements = strtolower($elements);
        $port = strtolower($port);
        return [
            'scheme' => 'creativecommons',
            'id' => $elements . '-' . $version . ($port !== '' ? '-' . $port : ''),
            'url' => 'https://creativecommons.org/licenses/' . $elements . '/' . $version . '/' . ($port !== '' ? $port . '/' : ''),
            'label' => 'CC ' . strtoupper($elements) . ' ' . $version . ($port !== '' ? ' ' . strtoupper($port) : ''),
            'icons' => array_merge(['cc'], explode('-', $elements)),
        ];
    }
}
