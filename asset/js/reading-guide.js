// Index the editor's prose only. Charts, carousels and their controls have
// headings of their own that do not belong in the page's table of contents.
(function () {
    'use strict';

    IWACUtils.onReady(() => {
        const page = document.querySelector('.blocks[data-reading-guide]');
        if (!page || page.querySelector('.reading-guide')) return;
        const intro = page.querySelector('.blocks-inner > .block-html');
        if (!intro || !intro.firstElementChild?.matches('p')) return;
        const headings = [...page.querySelectorAll('.block-html h2')]
            .filter(heading => heading.textContent.trim() && !heading.closest('nav, aside, [hidden]'));
        if (headings.length < 4) return;

        const guide = document.createElement('nav');
        guide.className = 'reading-guide';
        const title = document.createElement('h2');
        title.textContent = page.dataset.readingGuide;
        guide.setAttribute('aria-label', title.textContent);
        const list = document.createElement('ol');
        let next = 1;
        for (const heading of headings) {
            if (!heading.id) {
                let id;
                do {
                    id = 'reading-section-' + next++;
                } while (document.getElementById(id));
                heading.id = id;
            }
            const link = document.createElement('a');
            link.href = '#' + encodeURIComponent(heading.id);
            link.textContent = heading.textContent.trim();
            const entry = document.createElement('li');
            entry.append(link);
            list.append(entry);
        }
        guide.append(title, list);
        intro.prepend(guide);
    });
})();
