/**
 * Value annotations: the note mark beside a value and the panel it opens
 * (common/resource-values.phtml). layout.phtml loads this only where the page
 * holds one.
 *
 * A panel shows for two reasons — the pointer is over the mark, or the reader
 * pinned it open with a click, a tap or the keyboard — and the attributes say
 * what is on screen whichever it is. Without this script the stylesheet still
 * shows it on hover.
 */
(function () {
    'use strict';

    const PINNED = 'is-active';
    // Put away while the pointer is still over it (or, after a tap, while a
    // touch screen still thinks it is): beats the stylesheet's :hover.
    const DISMISSED = 'is-dismissed';

    IWACUtils.onReady(() => {
        const header = document.querySelector('.main-header');
        const annotations = [];

        function bind(annotation) {
            const panel = annotation.querySelector('.annotation-tooltip');
            const wrapper = panel && panel.querySelector('.annotation-tooltip__wrapper');
            const trigger = annotation.querySelector('.annotation-trigger');
            if (!wrapper || !trigger) return;

            let hovered = false;
            const isPinned = () => annotation.classList.contains(PINNED);
            const isShown = () => isPinned() || (hovered && !annotation.classList.contains(DISMISSED));

            function sync() {
                const shown = isShown();
                trigger.setAttribute('aria-expanded', String(shown));
                panel.setAttribute('aria-hidden', String(!shown));
                if (shown) position();
            }

            function pin() {
                annotation.classList.remove(DISMISSED);
                annotation.classList.add(PINNED);
                sync();
            }

            function dismiss() {
                annotation.classList.remove(PINNED);
                annotation.classList.add(DISMISSED);
                sync();
            }

            trigger.addEventListener('click', () => {
                annotations.forEach((other) => {
                    if (other.annotation !== annotation) other.unpin();
                });
                if (isPinned()) dismiss();
                else pin();
            });

            // pointerenter/leave: once each, not per child, so no repeated
            // layout reads while the pointer moves over the panel. A tap is
            // the click handler's.
            annotation.addEventListener('pointerenter', (event) => {
                if (event.pointerType === 'touch') return;
                hovered = true;
                annotation.classList.remove(DISMISSED);
                sync();
            });
            annotation.addEventListener('pointerleave', (event) => {
                if (event.pointerType === 'touch') return;
                hovered = false;
                annotation.classList.remove(DISMISSED);
                sync();
            });

            function position() {
                const mark = annotation.getBoundingClientRect();
                const { top, left } = mark;
                const visualViewport = window.visualViewport;
                const viewportLeft = visualViewport ? visualViewport.offsetLeft : 0;
                const viewportWidth = (visualViewport && visualViewport.width)
                    || document.documentElement.clientWidth
                    || window.innerWidth;
                // The wrapper uses --space-4 as both padding and the intended
                // viewport gutter. Reading its computed padding resolves rem to px.
                const gutter = parseFloat(window.getComputedStyle(wrapper).paddingInlineStart) || 16;
                const panelWidth = wrapper.offsetWidth;
                const minimumLeft = viewportLeft + gutter;
                const maximumLeft = Math.max(
                    minimumLeft,
                    viewportLeft + viewportWidth - panelWidth - gutter
                );
                const panelLeft = Math.min(Math.max(left, minimumLeft), maximumLeft);

                // Every read before the first write, so positioning costs one
                // layout. Header chrome can be absent on minimal pages. Its
                // viewport bottom, like `top`: the sticky masthead's offsetTop is
                // document-relative and grows with the scroll, which once forced
                // every panel below its trigger and off the bottom of the screen.
                const headerClearance = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
                const panelHeight = wrapper.offsetHeight;

                // Convert the viewport-clamped coordinate back into the absolute
                // offset expected inside .annotation-btn.
                panel.style.left = (panelLeft - left) + 'px';

                if ((top - headerClearance) < (panelHeight + 15)) {
                    panel.style.bottom = (- panelHeight - 20) + 'px';
                } else {
                    // Above: the stylesheet's `bottom: calc(100% + --space-2)`
                    // clears the trigger. An inline 10px measured from the
                    // button's own bottom edge laid the panel over it.
                    panel.style.bottom = '';
                }
            }

            annotations.push({
                annotation,
                trigger,
                isPinned,
                isShown,
                position,
                dismiss,
                unpin() {
                    if (!isPinned()) return;
                    annotation.classList.remove(PINNED);
                    sync();
                },
            });
        }

        document.querySelectorAll('.annotation-btn').forEach(bind);
        if (!annotations.length) return;

        // Re-clamp an open panel after rotation, browser-chrome resizing, or
        // zoom. Closed panels remain display:none and cause no layout reads.
        function repositionOpen() {
            annotations.forEach((entry) => {
                if (entry.isShown()) entry.position();
            });
        }

        window.addEventListener('resize', repositionOpen, { passive: true });
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', repositionOpen, { passive: true });
        }

        // Close pinned panels when clicking outside.
        document.addEventListener('click', (event) => {
            if (!event.target.closest('.annotation-btn')) {
                annotations.forEach((entry) => entry.unpin());
            }
        });

        // Escape puts away whatever shows, hovered panels included (WCAG
        // 1.4.13). Focus goes back to the mark only from a pinned panel: a
        // reader whose pointer happens to rest on one is somewhere else.
        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            annotations.filter((entry) => entry.isShown()).forEach((entry) => {
                const pinned = entry.isPinned();
                entry.dismiss();
                if (pinned) entry.trigger.focus();
            });
        });
    });
})();
