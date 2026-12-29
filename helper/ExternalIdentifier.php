<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;
use Omeka\Api\Representation\ValueRepresentation;

/**
 * Recognises the external identifiers the collection links out to — a DOI, a
 * Wikidata entity, an OpenAlex entity and an ORCID iD — so
 * resource-values.phtml can print them with their scheme's mark instead of
 * core's bare `uri-value-link`.
 *
 * All are catalogued as URI values labelled with the bare identifier:
 * `bibo:doi` holds https://doi.org/10.…, and `dcterms:identifier` holds
 * https://www.wikidata.org/wiki/Q… (references, the journals and publishers
 * reconciled with them, the index entities), https://openalex.org/W… on a
 * reference or /A… on a researcher, and https://orcid.org/0000-… on a
 * researcher. A bare or `doi:` DOI typed as a literal on `bibo:doi` is read
 * too. IwacSearch's ExternalIds reads the same addresses for its cards; keep
 * the patterns in step.
 *
 * The link is rebuilt from the identifier rather than taken from the value, so
 * an http://, dx.doi.org or /entity/ spelling lands on the one canonical
 * address, and the text is the identifier itself whatever the value's label
 * says (the mark already names the scheme). Anything else returns null and
 * keeps core's markup.
 */
final class ExternalIdentifier extends AbstractHelper
{
    private const WIKIDATA = '~^https?://(?:www\.|m\.)?wikidata\.org/(?:wiki|entity)/(?:Special:EntityPage/)?(Q[1-9][0-9]*)/?$~i';

    /** Any OpenAlex entity: work, author, source, institution, publisher, funder, topic, concept. */
    private const OPENALEX = '~^https?://(?:api\.)?openalex\.org/(?:(?:works|authors|sources|institutions|publishers|funders|topics|concepts)/)?([WASIPFTC][1-9][0-9]*)/?$~i';

    private const ORCID = '~^https?://(?:www\.)?orcid\.org/([0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X])/?$~i';

    /**
     * The DOI is the resolver URL's path. A query or fragment (`?utm_source=…`,
     * `#section`) is not part of it, so the match stops there before the path
     * is decoded; a `?` that belongs to the DOI arrives encoded as `%3F`.
     */
    private const DOI_URL = '~^https?://(?:dx\.)?doi\.org/(10\.[0-9]{4,9}/[^\s?#]+)(?:[?#]\S*)?$~i';

    private const DOI_LITERAL = '~^(?:doi:\s*)?(10\.[0-9]{4,9}/\S+)$~i';

    /**
     * @param ValueRepresentation $value
     * @return array{scheme:'doi'|'orcid'|'openalex'|'wikidata', id:string, url:string, label:string}|null
     */
    public function __invoke(object $value, string $term = ''): ?array
    {
        $type = method_exists($value, 'type') ? (string) $value->type() : '';
        if ($type === 'uri' && method_exists($value, 'uri')) {
            return self::fromUri((string) $value->uri());
        }
        if ($type === 'literal' && $term === 'bibo:doi' && method_exists($value, 'value')) {
            return self::fromDoiLiteral((string) $value->value());
        }
        return null;
    }

    /**
     * Labelled external citation link for `bibo:cites`: keeps the human-readable
     * citation label (`o:label`, returned by `$value->value()`) beside the
     * recognised Wikidata / OpenAlex / DOI / ORCID scheme instead of collapsing
     * the link text to the bare identifier. Returns null when the value is not a
     * recognised URI or carries no distinct human label (falling back to `.ext-id`).
     *
     * @param ValueRepresentation|object $value
     * @return array{scheme:'doi'|'orcid'|'openalex'|'wikidata', id:string, url:string, label:string, text:string}|null
     */
    public static function citationLink(object $value): ?array
    {
        $type = method_exists($value, 'type') ? (string) $value->type() : '';
        if ($type !== 'uri' || !method_exists($value, 'uri')) {
            return null;
        }
        $ext = self::fromUri((string) $value->uri());
        if ($ext === null) {
            return null;
        }
        $text = method_exists($value, 'value') ? trim((string) $value->value()) : '';
        if (
            $text === ''
            || strcasecmp($text, $ext['id']) === 0
            || strcasecmp($text, $ext['label']) === 0
            || $text === $ext['url']
        ) {
            return null;
        }
        return $ext + ['text' => $text];
    }

    /** @return array{scheme:'doi'|'orcid'|'openalex'|'wikidata', id:string, url:string, label:string}|null */
    public static function fromUri(string $uri): ?array
    {
        $uri = trim($uri);
        if (preg_match(self::WIKIDATA, $uri, $m)) {
            $qid = strtoupper($m[1]);
            return ['scheme' => 'wikidata', 'id' => $qid, 'url' => 'https://www.wikidata.org/wiki/' . $qid, 'label' => 'Wikidata'];
        }
        if (preg_match(self::OPENALEX, $uri, $m)) {
            $id = strtoupper($m[1]);
            return ['scheme' => 'openalex', 'id' => $id, 'url' => 'https://openalex.org/' . $id, 'label' => 'OpenAlex'];
        }
        if (preg_match(self::ORCID, $uri, $m)) {
            $id = strtoupper($m[1]);
            return ['scheme' => 'orcid', 'id' => $id, 'url' => 'https://orcid.org/' . $id, 'label' => 'ORCID'];
        }
        if (preg_match(self::DOI_URL, $uri, $m)) {
            return self::doi(rawurldecode($m[1]));
        }
        return null;
    }

    /** @return array{scheme:'doi'|'orcid'|'openalex'|'wikidata', id:string, url:string, label:string}|null */
    public static function fromDoiLiteral(string $text): ?array
    {
        return preg_match(self::DOI_LITERAL, trim($text), $m) ? self::doi($m[1]) : null;
    }

    /**
     * A DOI may carry any printable character. doi.org resolves the common
     * ones (/ ( ) ; :) unencoded; only the characters that end or break a URL
     * path are escaped.
     *
     * @return array{scheme:'doi', id:string, url:string, label:string}
     */
    private static function doi(string $doi): array
    {
        $path = str_replace(['%', '#', '?', '"', '<', '>'], ['%25', '%23', '%3F', '%22', '%3C', '%3E'], $doi);
        return ['scheme' => 'doi', 'id' => $doi, 'url' => 'https://doi.org/' . $path, 'label' => 'DOI'];
    }
}
