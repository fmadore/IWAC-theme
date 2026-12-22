/**
 * Back to top: the control appears once the page has scrolled past about a
 * viewport.
 */
(function () {
    'use strict';

    IWACUtils.onReady(() => {
        const backToTop = document.getElementById('back-to-top');
        if (!backToTop) return;

        function sync() {
            backToTop.classList.toggle('is-visible', window.scrollY > Math.max(600, window.innerHeight * 0.75));
        }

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
