// Index the editor's prose only. Charts, carousels and their controls have
// headings of their own that do not belong in the page's table of contents.
(function () {
    'use strict';

    const DESKTOP_QUERY = '(min-width: 1024px)';
    const EDITORIAL_SKIP = 'nav, aside, figure, details:not([open]), [hidden], [aria-hidden="true"], .carousel, .iwac-vis, [data-iwac-vis], [data-iwac-search-root]';

    function formatFolio(index) {
        return String(index).padStart(2, '0');
    }

    function ensureHeadingIds(headings) {
        let next = 1;
        for (const heading of headings) {
            if (!heading.id) {
                let id;
                do {
                    id = 'reading-section-' + next++;
                } while (document.getElementById(id));
                heading.id = id;
            }
        }
    }

    function buildLinks(headings, listClass) {
        const list = document.createElement('ol');
        if (listClass) list.className = listClass;
        const links = [];
        for (const heading of headings) {
            const link = document.createElement('a');
            link.href = '#' + encodeURIComponent(heading.id);
            link.textContent = heading.textContent.trim();
            const entry = document.createElement('li');
            entry.append(link);
            list.append(entry);
            links.push(link);
        }
        return { list, links };
    }

    function isInlineHidden(node, root) {
        for (let el = node; el && el !== root; el = el.parentElement) {
            if (el.hidden || el.style?.display === 'none' || el.style?.visibility === 'hidden') {
                return true;
            }
        }
        return false;
    }

    function collectEditorialHeadings(page) {
        return [...page.querySelectorAll('.block-html h2')].filter((heading) => {
            if (!heading.textContent.trim()) return false;
            if (heading.closest(EDITORIAL_SKIP)) return false;
            if (isInlineHidden(heading, page)) return false;
            const block = heading.closest('.block');
            if (block && !block.classList.contains('block-html')) return false;
            return true;
        });
    }

    function initLegacyGuide(page) {
        if (page.querySelector('.reading-guide')) return;
        const intro = page.querySelector('.blocks-inner > .block-html');
        if (!intro || !intro.firstElementChild?.matches('p')) return;
        const headings = [...page.querySelectorAll('.block-html h2')]
            .filter((heading) => heading.textContent.trim() && !heading.closest('nav, aside, [hidden]'));
        if (headings.length < 4) return;

        ensureHeadingIds(headings);

        const guide = document.createElement('nav');
        guide.className = 'reading-guide';
        const title = document.createElement('h2');
        title.textContent = page.dataset.readingGuide;
        guide.setAttribute('aria-label', title.textContent);
        const { list } = buildLinks(headings, '');
        guide.append(title, list);
        intro.prepend(guide);
    }

    function initEditorialIndex(page) {
        if (page.querySelector('.reading-index')) return;
        const label = (page.dataset.readingGuide || '').trim();
        if (!label) return;

        const headings = collectEditorialHeadings(page);
        if (headings.length < 2) return;

        ensureHeadingIds(headings);

        // Omeka can put the opening text directly below the plate or in a
        // full-width group. Never turn a later paragraph or a bio into a lead.
        const opening = page.querySelector('.blocks-inner > .block-pageTitle + .block, .blocks-inner > .block:first-child:not(.block-pageTitle)');
        const first = opening?.matches('.block-blockGroup.grid-span-12')
            ? opening.firstElementChild : opening;
        const intro = first?.matches('.block-html.grid-span-12:has(> p:first-child)')
            && !first.querySelector('h2, figure, iframe, table, video') ? first : null;
        const isStandalone = !intro;

        let panelId = 'reading-index-panel';
        let suffix = 2;
        while (document.getElementById(panelId)) {
            panelId = 'reading-index-panel-' + suffix++;
        }

        const nav = document.createElement('nav');
        nav.className = isStandalone
            ? 'reading-index reading-index--standalone'
            : 'reading-index';
        nav.setAttribute('aria-label', label);

        const dock = document.createElement('div');
        dock.className = 'reading-index__dock';

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'reading-index__toggle';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-controls', panelId);

        const toggleLabel = document.createElement('span');
        toggleLabel.className = 'reading-index__toggle-label';
        toggleLabel.textContent = label;

        const toggleProgress = document.createElement('span');
        toggleProgress.className = 'reading-index__toggle-progress';
        toggleProgress.setAttribute('aria-hidden', 'true');

        const toggleCurrent = document.createElement('span');
        toggleCurrent.className = 'reading-index__toggle-current';
        toggleCurrent.textContent = formatFolio(1);

        const toggleTotal = document.createElement('span');
        toggleTotal.className = 'reading-index__toggle-total';
        toggleTotal.textContent = '/' + formatFolio(headings.length);

        toggleProgress.append(toggleCurrent, toggleTotal);
        toggle.append(toggleLabel, toggleProgress);

        const panel = document.createElement('div');
        panel.className = 'reading-index__panel';
        panel.id = panelId;

        const title = document.createElement('p');
        title.className = 'reading-index__title';
        title.setAttribute('aria-hidden', 'true');
        title.textContent = label;

        const { list, links } = buildLinks(headings, 'reading-index__list');
        panel.append(title, list);
        dock.append(toggle, panel);
        nav.append(dock);

        if (intro) {
            const copy = document.createElement('div');
            copy.className = 'editorial-copy';
            copy.append(...intro.childNodes);
            intro.classList.add('editorial-intro');
            intro.append(nav, copy);
        } else {
            const inner = page.querySelector('.blocks-inner') || page;
            const plateBlock = [...inner.children].find((el) => el.classList.contains('block-pageTitle'));
            if (plateBlock) {
                plateBlock.after(nav);
            } else {
                inner.prepend(nav);
            }
        }

        const header = document.querySelector('.main-header');
        const anchor = intro || nav;
        const desktopQuery = typeof window.matchMedia === 'function'
            ? window.matchMedia(DESKTOP_QUERY)
            : null;

        let isDesktop = Boolean(desktopQuery && desktopQuery.matches);
        let isFloating = false;
        let isOpen = false;
        let activeIndex = -1;
        let ticking = false;

        function isDisclosureMode() {
            return isStandalone || isFloating || !isDesktop;
        }

        function syncDisclosure() {
            const disclosure = isDisclosureMode();
            if (!disclosure) isOpen = false;
            nav.classList.toggle('is-open', disclosure && isOpen);
            toggle.setAttribute('aria-expanded', String(disclosure && isOpen));
            panel.hidden = disclosure && !isOpen;
        }

        function scrollActiveIntoPanel() {
            if (!isFloating || !isOpen || activeIndex < 0) return;
            if (panel.scrollHeight <= panel.clientHeight) return;
            const link = links[activeIndex];
            const top = link.offsetTop;
            const bottom = top + link.offsetHeight;
            if (top < panel.scrollTop) {
                panel.scrollTop = top;
            } else if (bottom > panel.scrollTop + panel.clientHeight) {
                panel.scrollTop = bottom - panel.clientHeight;
            }
        }

        function setOpen(open, options = {}) {
            const restore = isOpen && options.restoreFocus && dock.contains(document.activeElement);
            isOpen = Boolean(open) && isDisclosureMode();
            syncDisclosure();
            if (isOpen) {
                scrollActiveIntoPanel();
            } else if (restore) {
                toggle.focus({ preventScroll: true });
            }
        }

        function setFloating(nextFloating) {
            const floating = Boolean(nextFloating) && isDesktop;
            if (floating === isFloating) return;
            if (floating) {
                const height = nav.getBoundingClientRect().height;
                if (height > 0) {
                    nav.style.minBlockSize = height + 'px';
                }
                isFloating = true;
                isOpen = false;
                nav.classList.add('is-floating');
            } else {
                isFloating = false;
                isOpen = false;
                nav.classList.remove('is-floating');
                nav.style.minBlockSize = '';
            }
            syncDisclosure();
        }

        function setActive(index) {
            if (index < 0 || index >= links.length || index === activeIndex) return;
            if (activeIndex >= 0) {
                links[activeIndex].removeAttribute('aria-current');
            }
            activeIndex = index;
            links[activeIndex].setAttribute('aria-current', 'location');
            toggleCurrent.textContent = formatFolio(activeIndex + 1);
        }

        function headerClearance() {
            if (!header) return 0;
            const bottom = header.getBoundingClientRect().bottom;
            return bottom > 0 ? bottom : 0;
        }

        function findHashIndex() {
            const raw = window.location.hash;
            if (!raw || raw.length < 2) return -1;
            let id = raw.slice(1);
            try {
                id = decodeURIComponent(id);
            } catch {
                // Keep raw fragment if percent-decoding fails.
            }
            return headings.findIndex((heading) => heading.id === id);
        }

        function computeActiveIndex() {
            const rects = headings.map((heading) => heading.getBoundingClientRect());
            const hasLayout = rects.some((rect) => rect.height > 0 || rect.top !== 0 || rect.bottom !== 0);
            if (!hasLayout) {
                const hashIndex = findHashIndex();
                return hashIndex >= 0 ? hashIndex : 0;
            }

            const docEl = document.documentElement;
            const scrollHeight = Math.max(
                docEl ? docEl.scrollHeight : 0,
                document.body ? document.body.scrollHeight : 0
            );
            const viewportHeight = window.innerHeight || (docEl ? docEl.clientHeight : 0);
            const maxScroll = Math.max(0, scrollHeight - viewportHeight);
            const scrollPadding = docEl && typeof window.getComputedStyle === 'function'
                ? parseFloat(window.getComputedStyle(docEl).scrollPaddingTop) || 0
                : 0;
            const headingHeight = rects[0].height || 0;
            const line = Math.max(scrollPadding, headerClearance()) + headingHeight + 2;

            const lastRect = rects[rects.length - 1];
            if (maxScroll > 0 && window.scrollY > 0 && lastRect.top < viewportHeight) {
                const remaining = maxScroll - window.scrollY;
                const endMargin = Math.max(2, Math.min(line, maxScroll / 4));
                if (remaining <= endMargin) {
                    return headings.length - 1;
                }
            }

            let current = 0;
            for (let i = 0; i < rects.length; i++) {
                if (rects[i].top <= line) {
                    current = i;
                } else {
                    break;
                }
            }
            return current;
        }

        function sync() {
            if (desktopQuery && desktopQuery.matches !== isDesktop) {
                isDesktop = desktopQuery.matches;
                if (!isDesktop) {
                    setFloating(false);
                    setOpen(false);
                } else {
                    syncDisclosure();
                }
            }
            if (!isDesktop) {
                setFloating(false);
            } else {
                const rect = anchor.getBoundingClientRect();
                setFloating(rect.height > 0 && rect.bottom <= headerClearance());
            }
            setActive(computeActiveIndex());
        }

        function scheduleSync() {
            if (ticking) return;
            ticking = true;
            window.requestAnimationFrame(() => {
                ticking = false;
                sync();
            });
        }

        toggle.addEventListener('click', () => {
            setOpen(!isOpen);
        });

        list.addEventListener('click', (event) => {
            const link = event.target.closest('a');
            if (!link) return;
            const index = links.indexOf(link);
            if (index >= 0) setActive(index);
            if (isDisclosureMode() && isOpen) {
                setOpen(false);
            }
        });

        // Capture phase ensures opening another stopPropagation() control
        // (such as the header language switcher) still closes this disclosure.
        document.addEventListener('click', (event) => {
            if (isOpen && isDisclosureMode() && !dock.contains(event.target)) {
                setOpen(false);
            }
        }, true);

        document.addEventListener('keydown', (event) => {
            if ((event.key === 'Escape' || event.key === 'Esc')
                && !event.defaultPrevented
                && isOpen
                && isDisclosureMode()) {
                setOpen(false, { restoreFocus: true });
            }
        });

        window.addEventListener('scroll', scheduleSync, { passive: true });
        window.addEventListener('resize', scheduleSync, { passive: true });
        window.addEventListener('hashchange', () => {
            const hashIndex = findHashIndex();
            if (hashIndex >= 0) setActive(hashIndex);
            scheduleSync();
        });

        if (desktopQuery) {
            const onMediaChange = (event) => {
                isDesktop = event.matches;
                if (!isDesktop) {
                    setFloating(false);
                    setOpen(false);
                } else {
                    sync();
                    syncDisclosure();
                }
            };
            if (typeof desktopQuery.addEventListener === 'function') {
                desktopQuery.addEventListener('change', onMediaChange);
            } else if (typeof desktopQuery.addListener === 'function') {
                desktopQuery.addListener(onMediaChange);
            }
        }

        syncDisclosure();
        sync();
    }

    IWACUtils.onReady(() => {
        const page = document.querySelector('.blocks[data-reading-guide]');
        if (!page) return;
        if (page.hasAttribute('data-editorial')) {
            initEditorialIndex(page);
        } else {
            initLegacyGuide(page);
        }
    });
})();
