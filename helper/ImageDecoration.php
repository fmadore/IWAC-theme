<?php
declare(strict_types=1);

namespace OmekaTheme\Helper;

use Laminas\View\Helper\AbstractHelper;

/**
 * The frame class for media images, or '' when the admin has not asked for one
 * (theme setting `image_decoration`, a list that may hold "media"):
 *
 *     $this->ImageDecoration()      // 'decoration' around a full image
 *     $this->ImageDecoration(true)  // 'decoration decoration--thumbnail' around a thumbnail
 */
final class ImageDecoration extends AbstractHelper
{
    public function __invoke(bool $thumbnail = false): string
    {
        $setting = $this->getView()->themeSetting('image_decoration');
        if (!is_array($setting) || !in_array('media', $setting, true)) {
            return '';
        }
        return $thumbnail ? 'decoration decoration--thumbnail' : 'decoration';
    }
}
