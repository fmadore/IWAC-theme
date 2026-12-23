<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;

/**
 * What common/video-embed needs to print a YouTube media's player: the
 * address on the cookie-less host and the frame's accessible name.
 *
 *     $video = $this->VideoEmbed($media, $itemTitle);   // or null: not playable
 *
 * Core's Youtube renderer points at youtube.com, which sets cookies as soon as
 * the page loads, in a fixed 420x315 frame named after the raw watch URL. The
 * item page's Video embeds block avoided it; the media page and the Media
 * embed page block still printed it. All three now ask here.
 *
 * Whether a media IS a video is MediaKind's decision, not this helper's.
 */
final class VideoEmbed extends AbstractHelper
{
    private const PLAYER = 'https://www.youtube-nocookie.com/embed/';

    /**
     * @param \Omeka\Api\Representation\MediaRepresentation $media
     * @param string $fallbackTitle names the frame when the media has no title of its own
     * @return array{src: string, caption: string, title: string}|null null without a video id (a broken ingest)
     */
    public function __invoke(object $media, string $fallbackTitle = ''): ?array
    {
        $src = self::source((array) ($media->mediaData() ?: []));
        if ($src === null) {
            return null;
        }
        $view = $this->getView();

        // The media's own dcterms:title, when set, is a per-video caption on an
        // item that may hold several. $media->displayTitle() is deliberately not
        // used: it falls back to o:source, here the raw watch URL, and a screen
        // reader would announce the frame as "https://www.youtube.com/watch?v=…".
        $caption = trim((string) $media->value('dcterms:title', ['lang' => $view->ValueLanguages()]));
        $label = $caption !== '' ? $caption : $fallbackTitle;

        return [
            'src' => $src,
            'caption' => $caption,
            'title' => $label !== ''
                ? sprintf($view->translate('YouTube video: %s'), $label)
                : $view->translate('YouTube video'),
        ];
    }

    /**
     * The player's address, with the clip bounds core's ingester stores.
     *
     * @param array<string, mixed> $data the media's data: id, start, end
     */
    public static function source(array $data): ?string
    {
        $id = (string) ($data['id'] ?? '');
        if ($id === '') {
            return null;
        }
        $query = array_filter(
            ['start' => $data['start'] ?? null, 'end' => $data['end'] ?? null],
            static fn ($bound): bool => $bound !== null
        );
        return self::PLAYER . rawurlencode($id) . ($query ? '?' . http_build_query($query) : '');
    }
}
