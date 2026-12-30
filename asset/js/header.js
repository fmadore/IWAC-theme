/**
 * The masthead: it slides away on scroll-down and comes back on scroll-up,
 * anchor jumps land below it, the open menu drawer hangs from its bottom edge,
 * and its language switcher is a disclosure. (The menus themselves are
 * navigation.js's.)
 */
(function () {
'use strict';

function initHeader() {

    const mainHeader = document.querySelector('.main-header');
    const mainHeaderMainBar = document.querySelector('.main-header__main-bar');
    const navStrip = document.querySelector('.main-header .main-navigation');
    const menuDrawer = document.getElementById('menu-drawer');
    const userBar = document.getElementById('user-bar');

    // The section strip is only rendered from this breakpoint (see
    // _navigation.scss $lg); below it the drawer + hamburger live in the
    // masthead row, which must therefore never slide away.
    const stripVisible = window.matchMedia('(min-width: 1024px)');

    // Scrolling Events — masthead slides away on scroll-down so the section
    // strip stays pinned alone; scrolling up brings the wordmark back.

    let lastKnownScrollPosition = 0;
    let ticking = false;
    let scrollDirection = 'up';
    let scrollTurn = 0;
    const DIRECTION_SLOP = 8;

    // Keyboard focus, not a pointer's. A mouse press on a submenu link or a
    // strip button focuses it too (Chromium, Firefox), and treating that as
    // "the reader is tabbing through the masthead" dropped the slid-away
    // masthead back in under the pointer between press and release: the
    // menu moved, and the click landed on whatever slid beneath it. Text
    // fields match :focus-visible however they were focused, so typing in
    // the masthead search still holds it open. Without :focus-visible
    // support, every focus counts, as before.
    function hasKeyboardFocus(element) {
        try {
            return element.matches(':focus-visible');
        } catch (error) {
            return true;
        }
    }

    function onScroll(scrollPos) {
        // Header chrome can be absent on minimal pages; bail safely so the
        // rest of this file still binds.
        if (!mainHeader || !mainHeaderMainBar || !menuDrawer) {
            return;
        }

        const canCollapse = stripVisible.matches && navStrip;
        const activeElement = document.activeElement;
        // Keyboard focus inside the masthead must be able to see it: never
        // slide it away with focus there (WCAG 2.4.11).
        const focusInHeader = Boolean(activeElement && mainHeader.contains(activeElement)
            && hasKeyboardFocus(activeElement));

        // Skip header auto-hide when an input is focused to prevent scroll
        // jitter — but only while the bar could collapse at all; one that may
        // not (below $lg, no strip) is always restored.
        const isInputFocused = activeElement && (
            activeElement.tagName === 'INPUT' ||
            activeElement.tagName === 'TEXTAREA' ||
            activeElement.tagName === 'SELECT' ||
            activeElement.isContentEditable
        );

        if (canCollapse && isInputFocused && !focusInHeader) {
            return;
        }

        if (canCollapse && !focusInHeader && scrollPos > 60 && scrollDirection == 'down') {
            mainHeader.style.top = - (userBarHeight + mainHeaderMainBar.offsetHeight) + 'px';
        } else {
            mainHeader.style.top = 0;
        }
        syncMenuDrawer();
    }

    // Passive: this handler never calls preventDefault, and saying so lets the
    // browser start compositing the scroll without waiting on it.
    document.addEventListener('scroll', () => {
        // The direction flips only once the page has really moved the other
        // way: DIRECTION_SLOP px past the point where it turned. Firefox
        // nudges the scroll by a fraction of a pixel when a press focuses a
        // link (600 → 599.98), and smooth scrolls settle with zero-length
        // events; each read as "up" and dropped the masthead back in under
        // the pointer while the reader was still. Moving on in the current
        // direction carries the turning point along.
        const y = window.scrollY;
        const sinceTurn = y - scrollTurn;
        if (scrollDirection === 'down' ? sinceTurn > 0 : sinceTurn < 0) {
            scrollTurn = y;
        } else if (Math.abs(sinceTurn) >= DIRECTION_SLOP) {
            scrollDirection = sinceTurn > 0 ? 'down' : 'up';
            scrollTurn = y;
        }
        lastKnownScrollPosition = window.scrollY;

        if (!ticking) {
            window.requestAnimationFrame(() => {
                onScroll(lastKnownScrollPosition);
                ticking = false;
            });

            ticking = true;
        }
    }, { passive: true });

    // Resize Events

    let userBarHeight = 0;

    // Narrow-mobile (320px) expandable header search on non-home pages.
    const headerSearch = mainHeader ? mainHeader.querySelector('[data-header-search]') : null;
    const headerSearchToggle = headerSearch ? headerSearch.querySelector('[data-header-search-toggle]') : null;
    const headerSearchPanel = headerSearch ? headerSearch.querySelector('[data-header-search-panel]') : null;

    function setHeaderSearchOpen(open, options = {}) {
        if (!headerSearch || !headerSearchToggle) {
            return;
        }
        const wasOpen = headerSearch.classList.contains('is-open');
        headerSearch.classList.toggle('is-open', open);
        headerSearchToggle.setAttribute('aria-expanded', String(open));
        const openLabel = headerSearchToggle.dataset.labelOpen || 'Open search';
        const closeLabel = headerSearchToggle.dataset.labelClose || 'Close search';
        headerSearchToggle.setAttribute('aria-label', open ? closeLabel : openLabel);

        if (open) {
            const input = headerSearchPanel
                && headerSearchPanel.querySelector('input[type="text"], input[type="search"], input');
            if (input) {
                input.focus({ preventScroll: true });
            }
        } else if (wasOpen && options.restoreFocus) {
            headerSearchToggle.focus();
        }

        if (mainHeader && (!document.activeElement || !mainHeader.contains(document.activeElement))) {
            refreshScrollPadding();
        }
        syncMenuDrawer();
    }

    if (headerSearch && headerSearchToggle) {
        // Claim the disclosure so the no-JS :focus-within fallback stops
        // fighting click/Escape state (mirrors initLanguageSwitcher below).
        headerSearch.classList.add('js-enhanced');

        headerSearchToggle.addEventListener('click', () => {
            setHeaderSearchOpen(!headerSearch.classList.contains('is-open'));
        });

        // Capture phase: the language switcher's toggle calls stopPropagation(),
        // so listening in capture ensures opening it closes an open search bar.
        document.addEventListener('click', (event) => {
            if (headerSearch.classList.contains('is-open') && !headerSearch.contains(event.target)) {
                setHeaderSearchOpen(false);
            }
        }, true);

        document.addEventListener('keydown', (event) => {
            if ((event.key === 'Escape' || event.key === 'Esc')
                && !event.defaultPrevented
                && headerSearch.classList.contains('is-open')) {
                setHeaderSearchOpen(false, { restoreFocus: true });
            }
        });
    }

    // Homepage compact search loupe: scroll smoothly to the existing hero
    // search below the sticky header and move focus straight into the input.
    // If a custom homepage omits #fulltext-search-hero, point the link at the
    // collection search page so the control stays functional.
    const searchJump = mainHeader ? mainHeader.querySelector('[data-header-search-jump]') : null;
    if (searchJump) {
        if (!document.getElementById('fulltext-search-hero')) {
            if (searchJump.dataset.fallbackUrl) {
                searchJump.setAttribute('href', searchJump.dataset.fallbackUrl);
            }
        } else {
            searchJump.addEventListener('click', (event) => {
                const heroInput = document.getElementById('fulltext-search-hero');
                if (!heroInput) {
                    return;
                }
                event.preventDefault();
                const target = heroInput.closest('.banner__search') || heroInput;
                const headerOffset = mainHeader ? mainHeader.offsetHeight + 16 : 0;
                const rect = target.getBoundingClientRect();
                const needsScroll = rect.top < headerOffset || rect.bottom > window.innerHeight;
                if (needsScroll && typeof window.scrollTo === 'function') {
                    const reduceMotion = Boolean(
                        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
                    );
                    const top = Math.max(0, window.scrollY + rect.top - headerOffset);
                    try {
                        window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
                    } catch (error) {
                        // Environments without ScrollToOptions
                    }
                }
                heroInput.focus({ preventScroll: true });
            });
        }
    }

    function onResize() {
        if (!mainHeader || !mainHeaderMainBar) {
            return;
        }
        if (headerSearch && headerSearchToggle
            && headerSearch.classList.contains('is-open')
            && window.getComputedStyle
            && window.getComputedStyle(headerSearchToggle).display === 'none') {
            setHeaderSearchOpen(false);
        }
        getUserBarHeight();
        refreshScrollPadding();
        onScroll(lastKnownScrollPosition);
    }

    window.addEventListener('resize', IWACUtils.debounce(onResize, 250));

    // Anchor jumps must land below the sticky chrome. NOTE: this same
    // scroll-padding makes Chromium fight the caret when typing into an
    // input that sits INSIDE the sticky header (every keystroke nudges the
    // page up trying to clear the padding). Only suspend it for text entry:
    // Firefox and WebKit can jump to a section before the guide link blurs.
    function refreshScrollPadding() {
        document.documentElement.style.scrollPaddingTop = (mainHeader.offsetHeight + 16) + 'px';
    }

    if (mainHeader) {
        mainHeader.addEventListener('focusin', (event) => {
            if (event.target.matches('input, textarea') || event.target.isContentEditable) {
                document.documentElement.style.scrollPaddingTop = '0px';
            }
            // Tabbing (or Shift+Tabbing) into a masthead that slid away on
            // scroll brings it back, so the focused control is on screen.
            // A click does not: see hasKeyboardFocus().
            if (mainHeader.style.top && mainHeader.style.top !== '0px' && hasKeyboardFocus(event.target)) {
                mainHeader.style.top = 0;
                syncMenuDrawer();
            }
        });
        mainHeader.addEventListener('focusout', () => {
            refreshScrollPadding();
        });
    }

    // Keep the drawer pinned under whatever part of the header is visible.
    // Called from every scroll frame, so it stays cheap: the drawer only needs
    // pinning while it is actually open, and even then only when the header's
    // bottom edge has really moved. Previously this wrote three inline styles
    // to a display:none element on every single frame of every scroll.
    let lastMenuTop = null;

    function syncMenuDrawer() {
        if (!menuDrawer || !mainHeader) {
            return;
        }
        if (!menuDrawer.classList.contains('toggled')) {
            // Force a re-sync when it next opens.
            lastMenuTop = null;
            return;
        }
        const menuTop = Math.max(0, mainHeader.getBoundingClientRect().bottom);
        if (menuTop === lastMenuTop) {
            return;
        }
        lastMenuTop = menuTop;
        // The stylesheet places and sizes the drawer from this one figure
        // (_menu-drawer.scss), in dvh: an inline height in vh reached under a
        // phone's address bar and hid the last entries.
        menuDrawer.style.setProperty('--menu-drawer-top', menuTop + 'px');
    }

    // The drawer is opened by navigation.js (it adds .toggled). Watch for that
    // rather than reaching across files, so the first sync happens the moment
    // it opens instead of waiting for the next scroll frame — and close an open
    // mobile search bar first so the drawer docks beneath the resting masthead.
    if (menuDrawer) {
        new MutationObserver(() => {
            if (menuDrawer.classList.contains('toggled')
                && headerSearch
                && headerSearch.classList.contains('is-open')) {
                setHeaderSearchOpen(false);
            }
            syncMenuDrawer();
        }).observe(menuDrawer, {
            attributes: true,
            attributeFilter: ['class'],
        });
    }

    function getUserBarHeight() {
        if (userBar) {
            userBarHeight = userBar.offsetHeight;
        }
    }

    // The reading guide can dock without a viewport resize.
    if (mainHeader && window.ResizeObserver) {
        new ResizeObserver(() => {
            if (!mainHeader.contains(document.activeElement)) refreshScrollPadding();
            syncMenuDrawer();
        }).observe(mainHeader);
    }

    // Initial header sync. Must stay LAST: onResize() reaches through onScroll
    // into syncMenuDrawer, so every `let` above has to be past its temporal
    // dead zone before it runs. Only the `function` declarations hoist.
    onResize();
}

function initLanguageSwitcher() {
    const languageSwitcher = document.querySelector('[data-language-switcher]');

    if (languageSwitcher) {
        const toggleBtn = languageSwitcher.querySelector('.language-switcher__toggle');

        if (toggleBtn) {
            // Claim the component: the CSS reveals the panel on :focus-within
            // only while this class is absent. That fallback exists for the
            // no-JS case, and without the marker it fought this handler — the
            // panel opened on mere keyboard focus with aria-expanded still
            // "false", and Escape could not dismiss it, because closing
            // returns focus to a toggle that sits inside the component.
            // Added before the listeners so no frame renders the JS path with
            // the focus fallback still live.
            languageSwitcher.classList.add('js-enhanced');

            // Toggle dropdown on button click
            toggleBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const isOpen = languageSwitcher.classList.contains('is-open');

                if (isOpen) {
                    closeLanguageSwitcher();
                } else {
                    languageSwitcher.classList.add('is-open');
                    toggleBtn.setAttribute('aria-expanded', 'true');
                }
            });

            // Close dropdown when clicking outside
            document.addEventListener('click', (e) => {
                if (!languageSwitcher.contains(e.target)) {
                    closeLanguageSwitcher();
                }
            });

            // Close dropdown on Escape key
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && languageSwitcher.classList.contains('is-open')) {
                    closeLanguageSwitcher();
                    toggleBtn.focus();
                }
            });

            function closeLanguageSwitcher() {
                languageSwitcher.classList.remove('is-open');
                toggleBtn.setAttribute('aria-expanded', 'false');
            }
        }
    }
}

IWACUtils.onReady(() => {
    initHeader();
    initLanguageSwitcher();
});
})();
