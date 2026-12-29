<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;

/**
 * Splits a full-width HTML page block that opens on a single <h2> into a
 * heading rail and a single-column body.
 *
 *     <?php $sections = $this->ProseSplit($html); ?>
 *
 * At wide viewports (asset/sass/components/blocks/prose-split/) the <h2> sits
 * in a left rail aligned with the 3/12 asset track of neighbouring block
 * groups, while the body flows in one unbroken column capped at
 * --measure-base (52.5rem). Below $lg, and inside sub-span grid cells
 * (grid-span-1..11), the pair stacks as ordinary vertical flow.
 *
 * A block splits only when all four conditions hold:
 *
 *   1. No wide embedded media/tables (BLOCKING_ELEMENTS) that need the full
 *      1300px container. Lists (<ul>, <ol>), blockquotes, <pre> and subheads
 *      (<h3>–<h6>) all sit comfortably inside the single-column body.
 *   2. Exactly one <h2> in the block. Multiple <h2>s stay un-split so the
 *      first heading is never pulled into a rail while later ones remain in
 *      the body.
 *   3. That <h2> opens the block — either directly (after optional comments or
 *      whitespace) or as the first element of a bare leading <div> (the
 *      wrapper CKEditor emits on the homepage).
 *   4. Visible content follows the <h2>. Standalone heading blocks ("Funding",
 *      "Project director") stay untouched above the block group they title.
 *
 * Pure static so test/php/run.php can pin every rule without a view;
 * common/block-layout/html.phtml calls it through the invokable, which also
 * guarantees Omeka has required this file (AGENTS.md).
 */
final class ProseSplit extends AbstractHelper
{
    /** Only the standalone fallback list opts into the module's illustrated index.
     * Leave blocks with additional curatorial text intact.
     */
    public static function isExhibitionIndex(string $html): bool
    {
        $html = trim($html);
        return str_starts_with($html, '<ul class="exhibit-contents">')
            && str_ends_with($html, '</ul>')
            && substr_count($html, '</ul>') === 1;
    }

    /** Elements that keep a block un-split so they can claim the full container width. */
    public const BLOCKING_ELEMENTS = [
        'table', 'figure', 'img', 'picture', 'iframe', 'video', 'audio',
        'embed', 'object', 'canvas', 'svg', 'form', 'script', 'style',
    ];

    /**
     * A guide can contain several consecutive sections. Split only flat
     * prose, never across a wrapper, list item or quoted heading. Keep the
     * original markup if any section fails the single-section checks.
     *
     * @return list<array{heading: string, body: string}>|null
     */
    public function __invoke(mixed $html): ?array
    {
        if (!is_string($html)) {
            return null;
        }
        // Obsidian exports can begin with a comment-only paragraph.
        $html = preg_replace('/^\s*<p>\s*<!--\s*obsidian\s*-->\s*<\/p>\s*/i', '', $html) ?? $html;
        if (preg_match_all('/<h2\b/i', $html) < 2) {
            $section = self::split($html);
            return $section ? [$section] : null;
        }
        if (!preg_match('/^\s*<h2\b/i', $html) || self::hasBlockingElement($html)
            || preg_match('/<!--|<(?:div|section|article|aside|blockquote|details|header|footer|nav|main|pre)\b/i', $html)) {
            return null;
        }
        $parts = preg_split('~(?<=</p>|</ul>|</ol>)\s*(?=<h2\b)~i', $html);
        if (!$parts) {
            return null;
        }
        $sections = [];
        foreach ($parts as $part) {
            if (preg_match_all('/<[ou]l\b/i', $part) !== preg_match_all('~</[ou]l>~i', $part)) {
                return null;
            }
            $section = self::split($part);
            if (!$section) {
                return null;
            }
            $sections[] = $section;
        }
        return $sections;
    }

    /**
     * Extract a leading <h2> and the body following it, or null when the block
     * should render as-is.
     *
     * @return array{heading: string, body: string}|null
     */
    public static function split(string $html): ?array
    {
        if (trim($html) === '' || self::hasBlockingElement($html)) {
            return null;
        }
        if (preg_match_all('/<h2\b/i', $html) !== 1) {
            return null;
        }

        if (preg_match('/^\s*(?:<!--[\s\S]*?-->\s*)*(<h2\b[^>]*>[\s\S]*?<\/h2>)\s*([\s\S]*)$/i', $html, $m) === 1) {
            $heading = $m[1];
            $body = $m[2];
        } elseif (preg_match('/^\s*(<div(?:\s+dir="[^"]*")?\s*>)\s*(?:<!--[\s\S]*?-->\s*)*(<h2\b[^>]*>[\s\S]*?<\/h2>)\s*([\s\S]*)$/i', $html, $m) === 1) {
            $heading = $m[2];
            $rest = $m[3];
            // If the leading <div> held only the heading, drop the empty wrapper pair.
            if (preg_match('/^<\/div>\s*([\s\S]*)$/i', $rest, $close) === 1) {
                $body = $close[1];
            } else {
                $body = $m[1] . "\n" . $rest;
            }
        } else {
            return null;
        }

        if (self::textLength($body) === 0) {
            return null;
        }

        return [
            'heading' => $heading,
            'body' => $body,
        ];
    }

    /** Visible characters: comments and tags stripped, entities decoded, whitespace runs as one. */
    public static function textLength(string $html): int
    {
        $withoutComments = (string) preg_replace('/<!--[\s\S]*?-->/', '', $html);
        $text = strip_tags(str_replace('<', ' <', $withoutComments));
        $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = trim((string) preg_replace('/[\s\x{00A0}\x{202F}]+/u', ' ', $text));
        return mb_strlen($text, 'UTF-8');
    }

    public static function hasBlockingElement(string $html): bool
    {
        $names = implode('|', self::BLOCKING_ELEMENTS);
        return (bool) preg_match('/<(?:' . $names . ')\b/i', $html);
    }
}
