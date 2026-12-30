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

    function findHashTarget() {
        const fragment = window.location.hash.slice(1);
        if (!fragment) return null;
        try {
            return document.getElementById(decodeURIComponent(fragment));
        } catch {
            return document.getElementById(fragment);
        }
    }

    function scrollPadding(header) {
        const padding = parseFloat(window.getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
        return Math.max(padding, header ? header.offsetHeight + 16 : 0);
    }

    // Generated IDs may appear after the browser's fragment lookup. Align as
    // the page settles, including lazy plates and fonts that change its height.
    // Yield to the reader as soon as they interact or leave this fragment.
    function restoreInitialFragment(page, header) {
        const target = findHashTarget();
        if (!target || !/^reading-section-\d+$/.test(target.id)
            || !target.matches('h2') || !page.contains(target)) return;
        const navigation = window.performance.getEntriesByType?.('navigation')[0];
        if (navigation?.type === 'back_forward') return;

        const controller = new AbortController();
        const { signal } = controller;
        const fragment = window.location.hash;
        let frame = 0;
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;

        function align() {
            frame = 0;
            if (signal.aborted || window.location.hash !== fragment) return;
            const rect = target.getBoundingClientRect();
            if (!rect.height) return;
            const maxScroll = document.scrollingElement.scrollHeight - window.innerHeight;
            const top = Math.max(0, Math.min(maxScroll, window.scrollY + rect.top - scrollPadding(header)));
            if (Math.abs(window.scrollY - top) > 1) {
                window.scrollTo({ top, behavior: 'instant' });
            }
        }

        function schedule() {
            if (!frame && !signal.aborted) frame = window.requestAnimationFrame(align);
        }

        function stop() {
            controller.abort();
            observer?.disconnect();
            window.cancelAnimationFrame(frame);
        }

        for (const event of ['pointerdown', 'touchstart', 'wheel', 'keydown']) {
            window.addEventListener(event, stop, { capture: true, passive: true, signal });
        }
        for (const event of ['hashchange', 'pagehide']) {
            window.addEventListener(event, stop, { signal });
        }
        window.addEventListener('load', schedule, { capture: true, signal });
        document.fonts?.ready.then(schedule);
        observer?.observe(page);
        if (header) observer?.observe(header);
        // WebKit can defer the first animation frame until slow images finish.
        // Position the guide before its first synchronous section measurement.
        align();
        schedule();
    }

    function buildLinks(headings, listClass) {
        const list = document.createElement('ol');
        if (listClass) list.className = listClass;
        const links = [];
        for (const heading of headings) {
            const link = document.createElement('a');
            link.href = '#' + encodeURIComponent(heading.id);
            // WebKit on Windows otherwise tabs from the toggle straight to Back to top.
            link.tabIndex = 0;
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
        if (page.querySelector('.reading-index-slot, .reading-index')) return;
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
        nav.className = 'reading-index';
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
        const row = document.createElement('div');
        row.className = 'reading-index__row';
        row.append(toggle, panel);
        dock.append(row);
        nav.append(dock);
        const slot = document.createElement('div');
        slot.className = 'reading-index-slot';
        if (isStandalone) slot.classList.add('reading-index-slot--standalone');
        slot.append(nav);

        if (intro) {
            const copy = document.createElement('div');
            copy.className = 'editorial-copy';
            copy.append(...intro.childNodes);
            intro.classList.add('editorial-intro');
            intro.append(slot, copy);
        } else {
            const inner = page.querySelector('.blocks-inner') || page;
            const plateBlock = [...inner.children].find((el) => el.classList.contains('block-pageTitle'));
            if (plateBlock) {
                plateBlock.after(slot);
            } else {
                inner.prepend(slot);
            }
        }

        const header = document.querySelector('.main-header');
        const masthead = header?.querySelector('.main-header__main-bar');
        const userBar = header?.querySelector('#user-bar');
        const mobileTabs = header?.querySelector('.section-tabs');
        const desktopNav = header?.querySelector('.main-navigation');
        const anchor = intro || slot;
        const desktopQuery = typeof window.matchMedia === 'function'
            ? window.matchMedia(DESKTOP_QUERY)
            : null;

        let isDesktop = Boolean(desktopQuery && desktopQuery.matches);
        let isDocked = false;
        let isOpen = false;
        let activeIndex = -1;
        let ticking = false;

        function isDisclosureMode() {
            return isStandalone || isDocked || !isDesktop;
        }

        function syncDisclosure() {
            const disclosure = isDisclosureMode();
            if (!disclosure) isOpen = false;
            nav.classList.toggle('is-open', disclosure && isOpen);
            toggle.setAttribute('aria-expanded', String(disclosure && isOpen));
            panel.hidden = disclosure && !isOpen;
        }

        function scrollActiveIntoPanel() {
            if (!isDocked || !isOpen || activeIndex < 0) return;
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

        function setDocked(docked) {
            if (docked === isDocked) return;
            const active = document.activeElement;
            const restoreFocus = nav.contains(active) || (docked && !isDesktop && mobileTabs?.contains(active));
            // Hold the intro's used height while its contents are in the masthead.
            // Measure with the inline disclosure closed to avoid leaving a gap.
            setOpen(false);
            slot.style.blockSize = docked ? slot.getBoundingClientRect().height + 'px' : '';
            isDocked = docked;
            nav.classList.toggle('reading-index--docked', docked);
            row.classList.toggle('container', docked);
            header.classList.toggle('has-reading-index', docked);
            (docked ? header : slot).append(nav);
            syncDisclosure();
            if (restoreFocus) {
                let focusTarget = isDisclosureMode() ? toggle : links[Math.max(0, activeIndex)];
                if (!docked && focusTarget.getBoundingClientRect().top < header.getBoundingClientRect().bottom) {
                    const sections = isDesktop ? desktopNav : mobileTabs;
                    focusTarget = sections?.querySelector('[aria-current="page"]') || sections?.querySelector('a');
                }
                focusTarget?.focus({ preventScroll: true });
            }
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

        function computeActiveIndex() {
            const rects = headings.map((heading) => heading.getBoundingClientRect());
            const hasLayout = rects.some((rect) => rect.height > 0 || rect.top !== 0 || rect.bottom !== 0);
            if (!hasLayout) {
                const hashIndex = headings.indexOf(findHashTarget());
                return hashIndex >= 0 ? hashIndex : 0;
            }

            const docEl = document.documentElement;
            const scrollHeight = Math.max(
                docEl ? docEl.scrollHeight : 0,
                document.body ? document.body.scrollHeight : 0
            );
            const viewportHeight = window.innerHeight || (docEl ? docEl.clientHeight : 0);
            const maxScroll = Math.max(0, scrollHeight - viewportHeight);
            const headingHeight = rects[0].height || 0;
            const line = scrollPadding(header) + headingHeight + 2;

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
            if (header) {
                const rect = anchor.getBoundingClientRect();
                // Use the collapsed desktop masthead geometry so its scroll
                // animation cannot toggle the guide in and out near the intro.
                const slide = isDesktop ? (masthead?.offsetHeight || 0) + (userBar?.offsetHeight || 0) : 0;
                setDocked(rect.height > 0 && rect.bottom <= header.offsetHeight - slide);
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

        nav.addEventListener('focusout', (event) => {
            if (isOpen && !nav.contains(event.relatedTarget)) setOpen(false);
        });

        list.addEventListener('click', (event) => {
            const link = event.target.closest('a');
            if (!link || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
            const index = links.indexOf(link);
            if (index >= 0) {
                setActive(index);
                if (!headings[index].hasAttribute('tabindex')) headings[index].tabIndex = -1;
            }
            if (isDisclosureMode() && isOpen) {
                setOpen(false);
            }
        });

        // Capture phase ensures opening another stopPropagation() control
        // (such as the header language switcher) still closes this disclosure.
        document.addEventListener('click', (event) => {
            if (isOpen && isDisclosureMode() && !nav.contains(event.target)) {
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
            const hashIndex = headings.indexOf(findHashTarget());
            if (hashIndex >= 0) setActive(hashIndex);
            scheduleSync();
        });

        if (desktopQuery) {
            const onMediaChange = (event) => {
                isDesktop = event.matches;
                if (isDocked) setDocked(false);
                syncDisclosure();
                sync();
            };
            if (typeof desktopQuery.addEventListener === 'function') {
                desktopQuery.addEventListener('change', onMediaChange);
            } else if (typeof desktopQuery.addListener === 'function') {
                desktopQuery.addListener(onMediaChange);
            }
        }

        syncDisclosure();
        restoreInitialFragment(page, header);
        sync();
        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(scheduleSync);
            observer.observe(anchor);
            if (header) observer.observe(header);
        }
    }

    IWACUtils.onReady(() => {
        const page = document.querySelector('.blocks[data-reading-guide]');
        if (!page) return;
        if (page.hasAttribute('data-editorial')) {
            initEditorialIndex(page);
        } else {
            initLegacyGuide(page);
            restoreInitialFragment(page, document.querySelector('.main-header'));
        }
    });
})();
