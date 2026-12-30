/**
 * Back to top: the control appears once the page has scrolled past about a
 * viewport.
 */
(function () {
    'use strict';

    IWACUtils.onReady(() => {
        const backToTop = document.getElementById('back-to-top');
        if (!backToTop) return;

        const header = document.querySelector('.main-header');
        const tabs = header?.querySelector('.section-tabs');
        const sections = header?.querySelector('.main-navigation__container');
        const desktop = window.matchMedia('(min-width: 1024px)');
        const origin = backToTop.parentElement;
        const next = backToTop.nextSibling;

        function sync() {
            const row = header?.querySelector('.reading-index--docked .reading-index__row');
            const visible = Boolean(row) || window.scrollY > Math.max(600, window.innerHeight * 0.75);
            const slot = row || (visible && (desktop.matches ? sections : tabs));
            // Share the sticky strip, so even the last words of a line are
            // readable. Keep one translated button and one focus destination.
            if (slot && backToTop.parentElement !== slot) slot.append(backToTop);
            if (!slot && backToTop.parentElement !== origin) origin.insertBefore(backToTop, next);
            backToTop.classList.toggle('is-visible', visible);
        }

        if (header) new MutationObserver(sync).observe(header, { childList: true });
        desktop.addEventListener('change', sync);

        let ticking = false;
        document.addEventListener('scroll', () => {
            if (ticking) return;
            ticking = true;
            window.requestAnimationFrame(() => {
                sync();
                ticking = false;
            });
        }, { passive: true });

        backToTop.addEventListener('click', () => {
            const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
            // Park focus on the page-top landmark so keyboard users don't
            // tab onward from a control that just hid itself.
            const content = document.getElementById('content');
            if (content) {
                content.focus({ preventScroll: true });
            }
        });

        sync();
    });
})();
