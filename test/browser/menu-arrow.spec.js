'use strict';

// Desktop main menu submenu arrow toggles (.main-navigation .submenu-btn):
// must stay borderless and transparent across rest, hover, mouse press,
// mouse focus, leave and interpolated frames in light and dark themes, while
// preserving hover open, chevron rotation and the keyboard focus ring
// (including in forced colours).

const { test, expect } = require('@playwright/test');
const { openFixture } = require('./fixtures');

function readArrowChrome(locator) {
    return locator.evaluate((element) => {
        const style = getComputedStyle(element);
        const chevron = getComputedStyle(element, '::after');
        return {
            backgroundColor: style.backgroundColor,
            backgroundImage: style.backgroundImage,
            borderWidths: [
                style.borderTopWidth,
                style.borderRightWidth,
                style.borderBottomWidth,
                style.borderLeftWidth,
            ],
            borderStyles: [
                style.borderTopStyle,
                style.borderRightStyle,
                style.borderBottomStyle,
                style.borderLeftStyle,
            ],
            borderColors: [
                style.borderTopColor,
                style.borderRightColor,
                style.borderBottomColor,
                style.borderLeftColor,
            ],
            boxShadow: style.boxShadow,
            outlineStyle: style.outlineStyle,
            outlineWidth: parseFloat(style.outlineWidth),
            outlineOffset: style.outlineOffset,
            outlineColor: style.outlineColor,
            transitionProperty: style.transitionProperty,
            transitionDuration: style.transitionDuration,
            animations: element.getAnimations()
                .filter((animation) => !animation.effect || animation.effect.pseudoElement === null)
                .length,
            matchesFocusVisible: element.matches(':focus-visible'),
            chevronTransform: chevron.transform,
            chevronColor: chevron.color,
            chevronBg: chevron.backgroundColor,
        };
    });
}

function sampleFrames(locator, count = 8) {
    return locator.evaluate((element, frames) => new Promise((resolve) => {
        const samples = [];
        const capture = () => {
            const style = getComputedStyle(element);
            samples.push({
                backgroundColor: style.backgroundColor,
                backgroundImage: style.backgroundImage,
                borderWidths: [
                    style.borderTopWidth,
                    style.borderRightWidth,
                    style.borderBottomWidth,
                    style.borderLeftWidth,
                ],
                borderStyles: [
                    style.borderTopStyle,
                    style.borderRightStyle,
                    style.borderBottomStyle,
                    style.borderLeftStyle,
                ],
                borderColors: [
                    style.borderTopColor,
                    style.borderRightColor,
                    style.borderBottomColor,
                    style.borderLeftColor,
                ],
                boxShadow: style.boxShadow,
                outlineStyle: style.outlineStyle,
                outlineWidth: parseFloat(style.outlineWidth),
                transitionProperty: style.transitionProperty,
                transitionDuration: style.transitionDuration,
                animations: element.getAnimations()
                    .filter((animation) => !animation.effect || animation.effect.pseudoElement === null)
                    .length,
            });
            if (samples.length >= frames) {
                resolve(samples);
            } else {
                requestAnimationFrame(capture);
            }
        };
        capture();
    }), count);
}

function expectTransparentBox(chrome, label) {
    expect(chrome.backgroundColor, `${label}: backgroundColor`).toBe('rgba(0, 0, 0, 0)');
    expect(chrome.backgroundImage, `${label}: backgroundImage`).toBe('none');
    expect(chrome.borderWidths, `${label}: borderWidths`).toEqual(['0px', '0px', '0px', '0px']);
    expect(chrome.borderStyles, `${label}: borderStyles`).toEqual(['none', 'none', 'none', 'none']);
    expect(chrome.borderColors, `${label}: borderColors`).toEqual([
        'rgba(0, 0, 0, 0)',
        'rgba(0, 0, 0, 0)',
        'rgba(0, 0, 0, 0)',
        'rgba(0, 0, 0, 0)',
    ]);
    expect(chrome.boxShadow, `${label}: boxShadow`).toBe('none');
    expect(chrome.transitionProperty, `${label}: transitionProperty`).toBe('none');
    expect(chrome.transitionDuration, `${label}: transitionDuration`).toBe('0s');
    expect(chrome.animations, `${label}: animations`).toBe(0);
}

function expectNeutralPointerChrome(chrome, label) {
    expectTransparentBox(chrome, label);
    expect(chrome.outlineStyle, `${label}: outlineStyle`).toBe('none');
    expect(chrome.outlineWidth, `${label}: outlineWidth`).toBe(0);
}

for (const theme of ['light', 'dark']) {
    test(`desktop menu arrow stays borderless and transparent across hover, active, mouse focus and leave (${theme})`, async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.emulateMedia({ colorScheme: theme });
        await openFixture(page, 'item.en');
        await expect(page.locator('body')).toHaveAttribute('data-theme', theme);

        const item = page.locator('.main-navigation .nav-menu > li.menu-item-has-children').first();
        const button = item.locator('> button.submenu-btn');
        const submenu = item.locator('> ul');
        await expect(button).toBeVisible();

        const rest = await readArrowChrome(button);
        expectNeutralPointerChrome(rest, 'rest');

        const box = await button.boundingBox();
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;

        // Mouse hover opens the submenu and rotates/tints the chevron without boxing the button.
        await page.mouse.move(cx, cy);
        await expect(item).toHaveClass(/open/);
        await expect(button).toHaveAttribute('aria-expanded', 'true');
        await expect(submenu).toBeVisible();

        for (const [i, sample] of (await sampleFrames(button)).entries()) {
            expectNeutralPointerChrome(sample, `hover frame ${i}`);
        }
        await expect.poll(async () => (await readArrowChrome(button)).chevronTransform).not.toBe('none');
        await expect.poll(async () => (await readArrowChrome(button)).chevronColor).not.toBe(rest.chevronColor);

        // Mouse press (:active) and release (mouse focus) keep the box neutral and the submenu open.
        await page.mouse.down();
        expectNeutralPointerChrome(await readArrowChrome(button), 'mouse active');

        await page.mouse.up();
        await expect(item).toHaveClass(/open/);
        expectNeutralPointerChrome(await readArrowChrome(button), 'mouse focus');

        // Leaving closes the submenu; sampled frames during close stay borderless and unshaded.
        await page.mouse.move(10, 10);
        await expect(item).not.toHaveClass(/open/);
        await expect(button).toHaveAttribute('aria-expanded', 'false');
        for (const [i, sample] of (await sampleFrames(button)).entries()) {
            expectNeutralPointerChrome(sample, `leave frame ${i}`);
        }

        // Clicking outside clears mouse focus and leaves the rest state neutral.
        await page.locator('#content h1').first().click();
        expectNeutralPointerChrome(await readArrowChrome(button), 'blurred rest');
    });

    test(`desktop menu arrow keeps a transparent box and visible keyboard focus ring (${theme})`, async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.emulateMedia({ colorScheme: theme });
        await openFixture(page, 'item.en');
        await expect(page.locator('body')).toHaveAttribute('data-theme', theme);

        const item = page.locator('.main-navigation .nav-menu > li.menu-item-has-children').first();
        const button = item.locator('> button.submenu-btn');
        const submenu = item.locator('> ul');
        await expect(button).toBeVisible();

        // A key press before focus asks every engine (including WebKit, whose
        // Tab skips buttons without Full Keyboard Access) for keyboard modality.
        await page.keyboard.press('Shift');
        await button.focus();
        await expect(button).toBeFocused();

        const focused = await readArrowChrome(button);
        expect(focused.matchesFocusVisible).toBe(true);
        expectTransparentBox(focused, 'keyboard focus');
        expect(focused.outlineStyle).toBe('solid');
        expect(focused.outlineWidth).toBeGreaterThanOrEqual(2);
        expect(focused.outlineOffset).toBe('2px');
        expect(focused.outlineColor).not.toBe('rgba(0, 0, 0, 0)');

        // Keyboard toggle and Escape still operate cleanly and keep the ring.
        await page.keyboard.press('Enter');
        await expect(item).toHaveClass(/open/);
        await expect(submenu).toBeVisible();

        await page.keyboard.press('Escape');
        await expect(item).not.toHaveClass(/open/);
        await expect(button).toBeFocused();

        const returned = await readArrowChrome(button);
        expect(returned.matchesFocusVisible).toBe(true);
        expectTransparentBox(returned, 'Escape return focus');
        expect(returned.outlineStyle).toBe('solid');
        expect(returned.outlineWidth).toBeGreaterThanOrEqual(2);
    });
}

test('desktop menu arrow keeps forced-colours keyboard focus ring and chevron glyph without mouse strokes', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ forcedColors: 'active' });
    await openFixture(page, 'item.en');

    const item = page.locator('.main-navigation .nav-menu > li.menu-item-has-children').first();
    const button = item.locator('> button.submenu-btn');
    await expect(button).toBeVisible();

    const box = await button.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(item).toHaveClass(/open/);
    await page.mouse.down();
    const pressed = await readArrowChrome(button);
    expect(pressed.borderWidths).toEqual(['0px', '0px', '0px', '0px']);
    expect(pressed.borderStyles).toEqual(['none', 'none', 'none', 'none']);
    expect(pressed.outlineStyle).toBe('none');
    expect(pressed.outlineWidth).toBe(0);
    await page.mouse.up();
    await page.mouse.move(10, 10);
    await expect(item).not.toHaveClass(/open/);

    // Move focus away from the mouse-clicked button before entering via Tab
    // so Chromium evaluates keyboard :focus-visible on a fresh focus change.
    await page.locator('#content h1').first().click();
    await item.locator('> a').focus();
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();

    const focused = await readArrowChrome(button);
    expect(focused.matchesFocusVisible).toBe(true);
    expect(focused.borderWidths).toEqual(['0px', '0px', '0px', '0px']);
    expect(focused.borderStyles).toEqual(['none', 'none', 'none', 'none']);
    expect(focused.outlineStyle).not.toBe('none');
    expect(focused.outlineWidth).toBeGreaterThanOrEqual(2);

    const canvas = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(focused.chevronBg).not.toBe(canvas);
});
