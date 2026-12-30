<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;
use Omeka\Api\Representation\AbstractResourceEntityRepresentation;

/**
 * Which resource-page block renders a media — the one rule behind the three
 * blocks that share an item's media, so each media is drawn by exactly one:
 *
 *     $mediaKind = $this->plugin('MediaKind');           // loads the class too
 *     if ($mediaKind($media) === $mediaKind::VIDEO) { … }
 *
 * - WEB_ARCHIVE → `webArchive` (web-archive.phtml): the ReplayWeb.page player.
 *   Two players over one .wacz mean two service-worker clients and twice the
 *   range traffic, so core's media embed must not mount its own.
 * - VIDEO → `videoEmbeds` (video-embeds.phtml): a responsive, cookie-less
 *   YouTube frame instead of core's fixed 420x315 youtube.com iframe.
 * - VIEWER → `mediaEmbeds` (media-embeds.phtml), or the Mirador block that
 *   replaces it on the live sites: everything else.
 *
 * Each template used to carry its own half of this rule ("keep in sync with
 * that template"); now each asks classify() and keeps only the kind it owns.
 *
 * A new fileless ingester (see AGENTS.md, "Mirador only shows file-backed
 * media") needs a kind here AND its own block: Mirador builds its manifest
 * from stored files, so a media it cannot show must be claimed by a block
 * that can, and excluded from VIEWER by being classified here.
 *
 * Templates must fetch the helper (as above) before naming the class
 * statically: Omeka requires a theme helper's file on demand, the first time
 * it is fetched — not at bootstrap.
 */
final class MediaKind extends AbstractHelper
{
    /** Core's media embed / the Mirador viewer: file-backed media. */
    public const VIEWER = 'viewer';

    /** The theme's videoEmbeds block: media ingested from YouTube. */
    public const VIDEO = 'video';

    /** The theme's webArchive block: WACZ/WARC captures. */
    public const WEB_ARCHIVE = 'webArchive';

    /**
     * Mirrors WebArchive\Module::MEDIA_TYPES. The module plays both formats
     * through the same viewer, so matching only 'application/wacz' would
     * silently drop a .warc upload.
     */
    public const WEB_ARCHIVE_TYPES = ['application/wacz', 'application/warc'];

    /** The renderer core's `youtube` ingester assigns. */
    public const YOUTUBE_RENDERER = 'youtube';

    /**
     * The kind of $media: one of VIEWER, VIDEO, WEB_ARCHIVE.
     *
     * @param \Omeka\Api\Representation\MediaRepresentation $media
     */
    public function __invoke(object $media): string
    {
        $kind = self::classify($media);
        // Without the WebArchive module there is no player to mount: the
        // capture stays with core's media embed (a file link) rather than
        // being dropped by both blocks. assetUrl() of an inactive module is
        // null in Omeka 4.2.1.
        if ($kind === self::WEB_ARCHIVE && !$this->webArchiveActive()) {
            return self::VIEWER;
        }
        return $kind;
    }

    private ?bool $webArchiveActive = null;

    /** Whether the WebArchive module (and its ReplayWeb.page player) is active. */
    public function webArchiveActive(): bool
    {
        if ($this->webArchiveActive === null) {
            $view = $this->getView();
            $this->webArchiveActive = $view !== null
                && (bool) $view->assetUrl('vendor/replaywebpage/', 'WebArchive', false, false);
        }
        return $this->webArchiveActive;
    }

    /**
     * Web-archive type first, then the YouTube renderer, else the viewer.
     *
     * @param \Omeka\Api\Representation\MediaRepresentation $media
     */
    public static function classify(object $media): string
    {
        return self::classifyObject($media);
    }

    private static function classifyObject(object $media): string
    {
        if (method_exists($media, 'mediaType') && in_array($media->mediaType(), self::WEB_ARCHIVE_TYPES, true)) {
            return self::WEB_ARCHIVE;
        }
        if (method_exists($media, 'renderer') && $media->renderer() === self::YOUTUBE_RENDERER) {
            return self::VIDEO;
        }
        return self::VIEWER;
    }

    /**
     * A single illustration on a place record can sit alongside its summary.
     * Multiple images, documents and players keep the full viewer first.
     */
    public static function placeIllustration(object $resource): ?object
    {
        if (!method_exists($resource, 'media')) {
            return null;
        }
        $media = $resource->media();
        if (!is_array($media) || count($media) !== 1) {
            return null;
        }
        $image = reset($media);
        if (!is_object($image) || !method_exists($image, 'mediaType')
            || !str_starts_with(strtolower((string) $image->mediaType()), 'image/')
            || self::classifyObject($image) !== self::VIEWER || self::portraitUrl($image) === '') {
            return null;
        }
        return $image;
    }

    /**
     * Pick a compact portrait image media for a person authority record:
     * prefers primaryMedia(), then scans media(), keeping only VIEWER-kind
     * image media that provide a thumbnail URL (never YouTube, web archives,
     * PDFs, or audio/video files).
     *
     * @param AbstractResourceEntityRepresentation $resource
     * @return object|null
     */
    public static function portraitMedia(object $resource): ?object
    {
        $candidates = [];
        if (method_exists($resource, 'primaryMedia')) {
            $primary = $resource->primaryMedia();
            if (is_object($primary)) {
                $candidates[] = $primary;
            }
        }
        if (method_exists($resource, 'media')) {
            $list = $resource->media();
            if (is_iterable($list)) {
                foreach ($list as $media) {
                    if (is_object($media) && !in_array($media, $candidates, true)) {
                        $candidates[] = $media;
                    }
                }
            }
        }

        foreach ($candidates as $media) {
            if (self::classifyObject($media) !== self::VIEWER) {
                continue;
            }
            if (method_exists($media, 'mediaType')) {
                $mediaType = trim((string) $media->mediaType());
                if ($mediaType !== '' && !str_starts_with(strtolower($mediaType), 'image/')) {
                    continue;
                }
            }
            if (self::portraitUrl($media) !== '') {
                return $media;
            }
        }

        return null;
    }

    /**
     * Derivative URL for a compact portrait (medium first, then large, then square).
     * Accepts a MediaRepresentation or test fake.
     */
    public static function portraitUrl(object $media): string
    {
        if (!method_exists($media, 'thumbnailDisplayUrl')) {
            return '';
        }
        foreach (['medium', 'large', 'square'] as $type) {
            $url = trim((string) $media->thumbnailDisplayUrl($type));
            if ($url !== '') {
                return $url;
            }
        }
        return '';
    }

    /**
     * Explicit alt text of a portrait media, or '' when none is authored
     * (never falls back to a filename or title).
     */
    public static function portraitAlt(object $media): string
    {
        if (!method_exists($media, 'altText')) {
            return '';
        }
        return trim((string) $media->altText());
    }

    /**
     * Build a concise HTML attribution line (creator · source · rights/licence)
     * for a person portrait media, escaping all text and validating URIs.
     *
     * @param callable(string): string $escape
     * @param callable(string): string $escapeAttr
     * @param callable(string): string $translate
     * @param (callable(object, string): ?array<string, mixed>)|null $rightsBadge
     */
    public static function portraitAttribution(
        object $media,
        callable $escape,
        callable $escapeAttr,
        callable $translate,
        ?callable $rightsBadge = null
    ): string {
        if (!method_exists($media, 'value')) {
            return '';
        }

        $parts = [];
        $seen = [];
        foreach (['dcterms:creator', 'dcterms:source', 'dcterms:rights', 'dcterms:license'] as $term) {
            $raw = $media->value($term, ['all' => true]);
            if (!is_array($raw)) {
                continue;
            }
            foreach ($raw as $value) {
                if (!is_object($value)) {
                    continue;
                }
                if ($rightsBadge !== null && in_array($term, ['dcterms:rights', 'dcterms:license'], true)) {
                    $badge = $rightsBadge($value, $term);
                    if (is_array($badge) && !empty($badge['url']) && !empty($badge['label'])) {
                        $plain = trim((string) $translate((string) $badge['label']));
                        $key = mb_strtolower($plain, 'UTF-8');
                        if ($plain !== '' && !isset($seen[$key])) {
                            $seen[$key] = true;
                            $parts[] = '<a href="' . $escapeAttr((string) $badge['url']) . '" target="_blank" rel="noopener">' . $escape($plain) . '</a>';
                        }
                        continue;
                    }
                }
                if (method_exists($value, 'valueResource')) {
                    $linked = $value->valueResource();
                    if (is_object($linked) && method_exists($linked, 'displayTitle')) {
                        $plain = trim((string) $linked->displayTitle());
                        $key = mb_strtolower($plain, 'UTF-8');
                        if ($plain !== '' && !isset($seen[$key])) {
                            $seen[$key] = true;
                            $href = method_exists($linked, 'siteUrl') ? trim((string) $linked->siteUrl()) : '';
                            $parts[] = $href !== ''
                                ? '<a href="' . $escapeAttr($href) . '">' . $escape($plain) . '</a>'
                                : $escape($plain);
                        }
                        continue;
                    }
                }
                $type = method_exists($value, 'type') ? (string) $value->type() : 'literal';
                if ($type === 'uri' && method_exists($value, 'uri')) {
                    $uri = trim((string) $value->uri());
                    $label = method_exists($value, 'value') ? trim((string) $value->value()) : '';
                    $plain = $label !== '' ? $label : $uri;
                    $key = mb_strtolower($plain, 'UTF-8');
                    if ($plain !== '' && !isset($seen[$key])) {
                        $seen[$key] = true;
                        $parts[] = preg_match('~^https?://~i', $uri) === 1
                            ? '<a href="' . $escapeAttr($uri) . '" target="_blank" rel="noopener">' . $escape($plain) . '</a>'
                            : $escape($plain);
                    }
                    continue;
                }
                $plain = trim(method_exists($value, 'value')
                    ? (string) $value->value()
                    : ($value instanceof \Stringable ? (string) $value : ''));
                $key = mb_strtolower($plain, 'UTF-8');
                if ($plain !== '' && !isset($seen[$key])) {
                    $seen[$key] = true;
                    $parts[] = $escape($plain);
                }
            }
        }

        return implode(' <span class="person-dossier__credit-sep" aria-hidden="true">·</span> ', $parts);
    }

    /**
     * Separate non-empty Mirador / media-embeds viewer blocks from a rendered
     * resource-region HTML string so person records can move the full viewer
     * below the opening dossier without mangling HTML5 elements or scripts.
     * Empty wrappers and unbalanced markup stay untouched in `remaining`.
     *
     * @return array{remaining: string, viewer: string}
     */
    public static function extractViewerBlocks(string $html): array
    {
        if ($html === '' || (!str_contains($html, 'block-mirador') && !str_contains($html, 'media-embeds'))) {
            return ['remaining' => $html, 'viewer' => ''];
        }

        $len = strlen($html);
        $cursor = 0;
        $remaining = '';
        $viewerParts = [];
        $scanPattern = '/<!--.*?-->|<script\b[^>]*>.*?<\/script\s*>|<div\b[^>]*>/is';

        while ($cursor < $len) {
            if (!preg_match($scanPattern, $html, $match, PREG_OFFSET_CAPTURE, $cursor)) {
                $remaining .= substr($html, $cursor);
                break;
            }
            [$token, $start] = $match[0];
            $afterToken = $start + strlen($token);
            $lower = strtolower($token);

            if (str_starts_with($lower, '<!--') || str_starts_with($lower, '<script') || !self::isViewerContainerTag($token)) {
                $remaining .= substr($html, $cursor, $afterToken - $cursor);
                $cursor = $afterToken;
                continue;
            }

            $end = self::findDivClose($html, $afterToken);
            if ($end === null) {
                $remaining .= substr($html, $cursor);
                break;
            }

            $innerEnd = strrpos(substr($html, 0, $end), '</');
            $inner = $innerEnd !== false && $innerEnd >= $afterToken
                ? substr($html, $afterToken, $innerEnd - $afterToken)
                : '';

            // Keep empty wrappers in place so _metadata.scss hides them cleanly.
            if (preg_match('/<[a-z]/i', $inner) !== 1) {
                $remaining .= substr($html, $cursor, $end - $cursor);
                $cursor = $end;
                continue;
            }

            $remaining .= substr($html, $cursor, $start - $cursor);
            $viewerParts[] = substr($html, $start, $end - $start);
            $cursor = $end;
        }

        return [
            'remaining' => $remaining,
            'viewer' => implode("\n", $viewerParts),
        ];
    }

    private static function isViewerContainerTag(string $tag): bool
    {
        if (str_ends_with(rtrim($tag), '/>')) {
            return false;
        }
        if (!preg_match('/\bclass\s*=\s*(?:"([^"]*)"|\'([^\']*)\')/i', $tag, $m)) {
            return false;
        }
        $classes = $m[1] !== '' ? $m[1] : ($m[2] ?? '');
        return preg_match('/(?:^|\s)(?:block-mirador|media-embeds)(?:\s|$)/', $classes) === 1;
    }

    private static function findDivClose(string $html, int $offset): ?int
    {
        $depth = 1;
        $pos = $offset;
        $pattern = '/<!--.*?-->|<script\b[^>]*>.*?<\/script\s*>|<div\b[^>]*>|<\/div\s*>/is';
        while (preg_match($pattern, $html, $m, PREG_OFFSET_CAPTURE, $pos)) {
            [$token, $at] = $m[0];
            $pos = $at + strlen($token);
            $lower = strtolower($token);
            if (str_starts_with($lower, '<!--') || str_starts_with($lower, '<script')) {
                continue;
            }
            if (str_starts_with($lower, '</div')) {
                $depth--;
                if ($depth === 0) {
                    return $pos;
                }
                continue;
            }
            if (!str_ends_with(rtrim($token), '/>')) {
                $depth++;
            }
        }
        return null;
    }
}
