/**
 * File navigation.js.
 *
 * Handles toggling the navigation menu for small screens and enables TAB key
 * navigation support for dropdown menus.
 *
 * Translated strings arrive as data-* attributes on #menu-drawer
 * (see view/common/menu-drawer.phtml) — never as globals.
 */

(function () {
	let mmToggli, mmBody, mmDrawer, mmBacker, mmClones, mmStrings, cleanupTrap;
	const desktopNavigation = window.matchMedia('(min-width: 1024px)');

	// The drawer overlays these regions; they are inert while it is open so
	// keyboard/AT focus can't wander behind the modal surface.
	const INERT_REGIONS = [
		'#content',
		'.main-footer',
		'.banner',
		'#back-to-top',
		'.main-header__site-title',
		'.main-header__search-form',
		'.main-header__utilities',
		'.main-navigation',
		'.section-tabs',
		'.reading-index--docked',
	].join(', ');

	const FOCUSABLE_SELECTOR = [
		'a[href]',
		'button:not([disabled])',
		'input:not([disabled])',
		'select:not([disabled])',
		'textarea:not([disabled])',
		'[tabindex]:not([tabindex="-1"])',
	].join(', ');

	// Match the two sites' actual destinations. Labels vary with language and
	// are editable, so guessing the subject from individual words is fragile.
	const exploreGroups = {
		overview: ['collection-overview', 'vue-d-ensemble'],
		entities: ['entity-index-explorer', 'explorateur-d-entites', 'entity-networks', 'reseaux-entites', 'spatial-exploration', 'exploration-spatiale'],
		themes: ['topic-modelling', 'words-over-time', 'mots-dans-le-temps', 'distinctive-words', 'mots-distinctifs'],
		comparisons: ['comparison', 'comparaison', 'press-language', 'langue-presse', 'sentiment-analysis', 'analyse-sentiment'],
		sources: ['islamic-publications', 'periodiques-islamiques', 'audiovisual', 'audiovisuel', 'references_visualisations'],
	};

	IWACUtils.onReady(function() {
		let collection, menu;

		// Runs before the early returns below (so it still lands on pages with
		// no hamburger) and before the drawer clone is taken (so the clone
		// inherits the attribute for free).
		markCurrentNavItems();
		initSectionTabs();

		// collect the menus for mobile
		collection = document.querySelectorAll( '.main-navigation' );

		// get the toggle menu item (li)
		mmToggli = document.querySelector( '.main-navigation__toggle' );

		// Exit early if collection is empty or the toggle button is absent
		if ( 0 === collection.length || null === mmToggli ) {
			return;
		}

		// the top-most element containing content (i.e. body)
		mmBody = document.getElementsByTagName( 'body' )[0];

		mmDrawer = document.getElementById( 'menu-drawer' );
		mmBacker = document.getElementById( 'menu-backer' );
		mmClones = document.getElementById( 'menu-clones' );
		if (!mmBody || !mmDrawer || !mmBacker || !mmClones) {
			return;
		}

		// Translated UI strings (with English fallbacks).
		mmStrings = {
			close: (mmDrawer && mmDrawer.dataset.closeText) || 'Close',
			openMenu: (mmDrawer && mmDrawer.dataset.openMenuText) || 'Open menu',
			// %s is replaced with the parent entry's name.
			showSubmenuFor: (mmDrawer && mmDrawer.dataset.showSubmenuText) || 'show submenu for “%s”',
		};

		// reverse the collection so .main-navigation renders first in the .menu-drawer
		collection = Array.prototype.slice.call( collection );
		collection.reverse();

		const mmToggleSrText = mmToggli.querySelector('.sr-only');

		mmToggli.onclick = toggleMenu;
		const closeAtDesktop = (event) => {
			if (event.matches && mmDrawer.classList.contains('toggled')) {
				closeMenuDrawer({ restoreFocus: false });
			}
		};
		desktopNavigation.addEventListener('change', closeAtDesktop);

		function toggleMenu() {
			if ( ! mmDrawer.classList.contains( 'toggled' ) ) {
				mmToggli.setAttribute('aria-expanded', 'true');
				if (mmToggleSrText) mmToggleSrText.textContent = mmStrings.close;
				openMenuDrawer();
			} else {
				mmToggli.setAttribute('aria-expanded', 'false');
				if (mmToggleSrText) mmToggleSrText.textContent = mmStrings.openMenu;
				closeMenuDrawer();
			}
		}

		collection.forEach( container => {
			menu = container.querySelector( 'ul' );
			if (!menu) return;

			menu.querySelectorAll('li').forEach(item => {
				for (const child of item.children) {
					if (child.tagName === 'UL') {
						item.classList.add('menu-item-has-children');
					}
				}
			});

			// Visually group the long IWAC Explorer dropdown in current page
			// order before cloning, so the drawer inherits the same groupings.
			groupExploreMenu(container, menu);

			// put a clone of the menu in the menu clones container
			let clone = menu.cloneNode( true );
			mmClones.appendChild( clone );

			if ( -1 === menu.className.indexOf( 'nav-menu' ) ) {
				menu.className += ' nav-menu';
			}
		} );

		document.querySelectorAll( '.main-navigation .nav-menu > li.menu-item-has-children' ).forEach( item => {
			const activatingA = item.querySelector('a');
			if (!activatingA) return;
			const btn = document.createElement('button');
			btn.className = 'submenu-btn';
			btn.type = 'button';
			const btnOuter = document.createElement('span');
			const btnLabel = document.createElement('span');
			btnLabel.className = 'screen-reader-text';
			btnLabel.textContent = mmStrings.showSubmenuFor.replace('%s', activatingA.text);
			btnOuter.appendChild(btnLabel);
			btn.appendChild(btnOuter);
			activatingA.after(btn);

			const itemButton = btn;
			const itemSubmenu = item.querySelector('ul');
			if (!itemSubmenu) return;

			// aria-expanded belongs on the control that toggles (the button);
			// putting it on the sibling link too confuses assistive tech.
			itemButton.setAttribute('aria-expanded', 'false');

			// Open by hover, and not yet claimed by a click.
			let openedByHover = false;

			function setOpen(open) {
				item.classList.toggle('open', open);
				itemButton.setAttribute('aria-expanded', String(open));
				if (!open) {
					openedByHover = false;
					itemSubmenu.style.opacity = '0';
					return;
				}
				// A frame after display:flex, so the fade has a start.
				requestAnimationFrame(() => {
					if (item.classList.contains('open')) itemSubmenu.style.opacity = '1';
				});
			}

			// Hover opens the submenu (the list is the desktop strip's own) — for
			// a pointer that can hover. A tap makes the browser emulate
			// mouseenter and then click, so a mouse listener opened the panel and
			// the click closed it again: on a tablet wide enough for the strip, no
			// submenu could be opened at all. Pointer events name the device.
			item.addEventListener('pointerenter', (event) => {
				if (event.pointerType === 'touch' || item.classList.contains('open')) return;
				setOpen(true);
				openedByHover = true;
			});

			item.addEventListener('pointerleave', (event) => {
				if (event.pointerType !== 'touch') setOpen(false);
			});

			item.addEventListener('focusout', () => {
				// Wait a tick to let focus settle
				requestAnimationFrame(() => {
					if (!item.contains(document.activeElement)) setOpen(false);
				});
			});

			// A tap elsewhere closes what a tap opened: iOS Safari does not focus
			// a tapped button, so there is no focusout to do it.
			document.addEventListener('pointerdown', (event) => {
				if (item.classList.contains('open') && !item.contains(event.target)) setOpen(false);
			});

			item.addEventListener('keydown', function (e) {
				if (e.key === 'Escape' || e.key === 'Esc') {
					setOpen(false);
					itemButton.focus(); // Return focus to button
				}
			});

			itemButton.addEventListener('click', function (event) {
				event.preventDefault();
				// Clicking the chevron of a panel that hovering has just opened
				// means "open", not "close": keep it, and let the next click close
				// it. A keyboard press (detail 0) always toggles what
				// aria-expanded says.
				if (openedByHover && event.detail > 0) {
					openedByHover = false;
					return;
				}
				setOpen(!item.classList.contains('open'));
			});
		});

		mmClones.querySelectorAll( '*' ).forEach( item => {
			if( item.id ) {
				item.id = item.id + "-drawer";
			}
		} );

		mmDrawer.querySelectorAll( '.menu-item-has-children' ).forEach( item => {
			const link = item.querySelector('a');
			if (!link) return;

			// Create toggle button. Named after its entry, like the desktop
			// toggles: four identical "Toggle submenu" buttons were
			// indistinguishable in a screen reader's list of buttons.
			const toggleBtn = document.createElement('button');
			toggleBtn.className = 'mobile-dropdown-toggle';
			toggleBtn.type = 'button';
			toggleBtn.setAttribute('aria-label', mmStrings.showSubmenuFor.replace('%s', link.textContent.trim()));
			toggleBtn.setAttribute('aria-expanded', 'false');

			// Insert after link
			link.after(toggleBtn);

			// Add click event to the button. The focus trap recomputes its
			// focusable list on every keystroke, so no re-arm is needed here.
			toggleBtn.addEventListener( 'click', function( event ) {
				event.stopPropagation();
				event.preventDefault();

				if (item.classList.contains('expanded')) {
					item.classList.remove('expanded');
					toggleBtn.setAttribute('aria-expanded', 'false');
				} else {
					item.classList.add('expanded');
					toggleBtn.setAttribute('aria-expanded', 'true');
				}
			});
		});

		mmBacker.addEventListener( 'click', function( event ) {
			event.preventDefault();
			closeMenuDrawer();
		} );
	} );

	// Progressive enhancement: announce the active section.
	//
	// Both nav regions are rendered by Laminas renderMenu with
	// addClassToListItem, which marks the active branch with `li.active` and
	// offers no hook for emitting aria-current — so "you are here" was carried
	// by the 2px primary tab in CSS and by nothing a screen reader can reach.
	//
	// Laminas marks EVERY li in the active branch, ancestors included, and only
	// one of them is the page you are on. So compare paths and reserve
	// aria-current="page" for that link; an ancestor section takes the weaker
	// aria-current="true" ("current item in a set") instead of claiming to be
	// the page. A path that cannot match — the site root rendering a page whose
	// nav href is /page/home, say — degrades to "true", not to silence.
	function normaliseNavPath(path) {
		return path.length > 1 ? path.replace(/\/+$/, '') : path;
	}

	function markCurrentNavItems() {
		const here = normaliseNavPath(window.location.pathname);
		document.querySelectorAll('.main-navigation li.active, .section-tabs li.active').forEach(item => {
			const link = item.querySelector(':scope > a[href]');
			if (!link) return;
			let path = null;
			try {
				path = normaliseNavPath(new URL(link.href, window.location.href).pathname);
			} catch (e) {
				// A malformed href is the renderer's problem, not a reason to
				// leave the item unannounced.
			}
			link.setAttribute('aria-current', path !== null && path === here ? 'page' : 'true');
		});
	}

	// Mobile section tabs: reveal the active tab on load (scrolling only the
	// horizontal strip, never the document) and toggle subtle edge overflow
	// cues when tabs extend past either side.
	function initSectionTabs() {
		const tabsNav = document.querySelector('.section-tabs');
		const scroller = tabsNav && tabsNav.querySelector('.section-tabs__scroll');
		if (!tabsNav || !scroller) return;

		const EPSILON = 2;
		let userScrolled = false;
		let scrollTicking = false;
		const links = [...scroller.querySelectorAll('.navigation > li > a')];

		function isRtl() {
			return Boolean(window.getComputedStyle && window.getComputedStyle(scroller).direction === 'rtl');
		}

		function syncOverflow() {
			if (!scroller.clientWidth) return;
			const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
			if (maxScroll <= EPSILON) {
				tabsNav.classList.remove('has-overflow-start', 'has-overflow-end');
				links.forEach(link => link.classList.remove('is-clipped'));
				return;
			}
			const offset = isRtl() ? Math.abs(scroller.scrollLeft) : scroller.scrollLeft;
			tabsNav.classList.toggle('has-overflow-start', offset > EPSILON);
			tabsNav.classList.toggle('has-overflow-end', offset < maxScroll - EPSILON);

			// A cue must never cut through the middle of a label. Allow the
			// padding to sit underneath, and leave the full hit area for focus.
			const edge = scroller.getBoundingClientRect();
			const start = tabsNav.querySelector('.section-tabs__cue--start')?.offsetWidth || 0;
			const end = tabsNav.querySelector('.section-tabs__cue--end')?.offsetWidth || 0;
			const left = edge.left + (isRtl() ? end : start);
			const right = edge.right - (isRtl() ? start : end);
			for (const link of links) {
				const box = link.getBoundingClientRect();
				const padding = parseFloat(getComputedStyle(link).paddingLeft) || 0;
				link.classList.toggle('is-clipped', box.left + padding < left - EPSILON
					|| box.right - padding > right + EPSILON);
			}
		}

		function revealActiveTab() {
			const activeLink = scroller.querySelector('li.active > a') || scroller.querySelector('li.active');
			const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
			if (activeLink && maxScroll > EPSILON) {
				const scrollerRect = scroller.getBoundingClientRect();
				const tabRect = activeLink.getBoundingClientRect();
				if (scrollerRect.width > 0 && tabRect.width > 0) {
					const edgePad = Math.min(24, Math.floor(scrollerRect.width * 0.1));
					const clippedStart = tabRect.left < scrollerRect.left + edgePad;
					const clippedEnd = tabRect.right > scrollerRect.right - edgePad;
					if (clippedStart || clippedEnd) {
						const delta = (tabRect.left + tabRect.width / 2)
							- (scrollerRect.left + scrollerRect.width / 2);
						const raw = scroller.scrollLeft + delta;
						scroller.scrollLeft = isRtl()
							? Math.min(0, Math.max(-maxScroll, Math.round(raw)))
							: Math.max(0, Math.min(maxScroll, Math.round(raw)));
					}
				}
			}
			syncOverflow();
		}

		['pointerdown', 'touchstart', 'wheel'].forEach((type) => {
			scroller.addEventListener(type, () => { userScrolled = true; }, { passive: true, once: true });
		});

		scroller.addEventListener('scroll', () => {
			if (scrollTicking) return;
			scrollTicking = true;
			requestAnimationFrame(() => {
				syncOverflow();
				scrollTicking = false;
			});
		}, { passive: true });

		scroller.addEventListener('focusin', ({ target }) => {
			if (!links.includes(target)) return;
			const edge = scroller.getBoundingClientRect();
			const box = target.getBoundingClientRect();
			if (box.left < edge.left + 24 || box.right > edge.right - 24) {
				scroller.scrollLeft += (box.left + box.right - edge.left - edge.right) / 2;
				syncOverflow();
			}
		});
		const refresh = () => userScrolled ? syncOverflow() : revealActiveTab();
		window.addEventListener('resize', IWACUtils.debounce(refresh, 150));
		if (window.ResizeObserver) new ResizeObserver(refresh).observe(scroller);
		desktopNavigation.addEventListener('change', (event) => {
			if (!event.matches) {
				if (!userScrolled) revealActiveTab();
				else syncOverflow();
			}
		});

		revealActiveTab();

		// Re-check once Fira Sans Condensed finishes loading, since the condensed
		// face changes tab widths relative to the fallback sans.
		if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
			document.fonts.ready.then(() => {
				if (!userScrolled) revealActiveTab();
				else syncOverflow();
			});
		}
	}

	function pageSlug(link) {
		return link?.pathname?.match(/\/page\/([^/]+)\/?$/)?.[1];
	}

	function classifyExploreLink(link) {
		const slug = pageSlug(link);
		return Object.keys(exploreGroups).find(key => exploreGroups[key].includes(slug));
	}

	function groupExploreMenu(navRoot, menu) {
		if (!navRoot || !menu) return;
		const labels = {
			overview: navRoot.dataset.exploreGroupOverview || 'Overview',
			entities: navRoot.dataset.exploreGroupEntities || 'Entities & geography',
			themes: navRoot.dataset.exploreGroupThemes || 'Themes & words',
			comparisons: navRoot.dataset.exploreGroupComparisons || 'Comparisons, language & sentiment',
			sources: navRoot.dataset.exploreGroupSources || 'Publications, audiovisual & references',
		};

		menu.querySelectorAll(':scope > li').forEach((topItem) => {
			if (!['explore', 'visualisations'].includes(pageSlug(topItem.querySelector(':scope > a')))) return;
			const submenu = topItem.querySelector(':scope > ul');
			if (!submenu || submenu.classList.contains('nav-menu__panel--grouped')) return;

			const entries = [...submenu.children].filter((child) => child.tagName === 'LI');
			if (entries.length < 5) return;

			const classified = entries.map((entry) => {
				const link = entry.querySelector(':scope > a');
				return { entry, group: link ? classifyExploreLink(link) : null };
			});
			const distinctGroups = new Set(classified.map((c) => c.group).filter(Boolean));
			if (distinctGroups.size < 3) return;

			submenu.classList.add('nav-menu__panel--grouped');
			let currentGroup = null;
			const seenGroups = new Set();
			classified.forEach(({ entry, group }) => {
				if (!group || group === currentGroup) return;
				currentGroup = group;
				if (seenGroups.has(group)) {
					entry.classList.add('nav-group-break');
					return;
				}
				seenGroups.add(group);
				entry.classList.add('nav-group-start');
				entry.dataset.navGroup = group;
				const heading = document.createElement('span');
				heading.className = 'nav-group-label';
				heading.textContent = labels[group];
				entry.insertBefore(heading, entry.firstChild);
			});
		});
	}

	// Trap focus. The drawer lives OUTSIDE <header> (backdrop-filter containing
	// block). While open it behaves as a modal navigation surface, so focus is
	// contained within the drawer itself.
	function getFocusableElements(containers) {
		const elements = [];
		containers.forEach((container) => {
			if (container) {
				elements.push(...container.querySelectorAll(FOCUSABLE_SELECTOR));
			}
		});
		return elements.filter(el => el.offsetParent !== null && !el.closest('[inert]'));
	}

	function trapFocus(containers) {
		function handleKey(e) {
			const focusable = getFocusableElements(containers); // Recalculate dynamically
			const first = focusable[0];
			const last = focusable[focusable.length - 1];

			if (e.key === 'Tab' && first && last) {
				if (e.shiftKey && document.activeElement === first) {
					e.preventDefault();
					last.focus();
				} else if (!e.shiftKey && document.activeElement === last) {
					e.preventDefault();
					first.focus();
				}
			}

			if (e.key === 'Escape') {
				e.preventDefault();
				closeMenuDrawer();
			}
		}

		document.addEventListener('keydown', handleKey);

		return () => {
			document.removeEventListener('keydown', handleKey);
		};
	}

	function setPageInert(state) {
		if (!state) {
			document.querySelectorAll('[data-menu-inert]').forEach((el) => {
				el.removeAttribute('inert');
				el.removeAttribute('data-menu-inert');
			});
			return;
		}
		document.querySelectorAll(INERT_REGIONS).forEach((el) => {
			if (!el.hasAttribute('inert')) {
				el.setAttribute('inert', '');
				el.setAttribute('data-menu-inert', '');
			}
		});
	}

	cleanupTrap = null;

	function openMenuDrawer() {
		if (desktopNavigation.matches) return;
		mmBacker.removeAttribute('aria-hidden');
		mmBacker.tabIndex = 0;
		mmDrawer.querySelectorAll( 'a' ).forEach( item => {
			item.tabIndex = 0;
		} );
		mmBody.classList.add( 'menu-drawer-toggled');
		mmDrawer.classList.add( 'toggled' );
		mmDrawer.removeAttribute('aria-hidden');
		mmDrawer.removeAttribute('inert');
		// Remove inline display:none that was set for progressive enhancement
		mmDrawer.style.display = '';
		mmToggli.classList.add( 'open' );

		setPageInert(true);

		if (typeof cleanupTrap === 'function') cleanupTrap();
		cleanupTrap = trapFocus([mmDrawer]);

		// The drawer animates in from `visibility: hidden`, and a hidden element
		// cannot take focus. One frame is not enough: at the first frame the
		// visibility transition has not advanced past 0, so the computed value is
		// still `hidden` and focus() is a silent no-op that strands the keyboard
		// on the hamburger. Retry until it lands rather than guess a frame count —
		// that also covers prefers-reduced-motion, where it lands immediately.
		let focusTries = 12;
		const focusBacker = () => {
			// The drawer closed again, or focus already reached it another way.
			if (!mmDrawer.classList.contains('toggled')) return;
			if (mmDrawer.contains(document.activeElement)) return;
			mmBacker.focus();
			if (document.activeElement !== mmBacker && --focusTries > 0) {
				requestAnimationFrame(focusBacker);
			}
		};
		requestAnimationFrame(focusBacker);
	}

	// A link followed from the drawer left the page with the drawer open, and
	// the back/forward cache keeps a page exactly as it was left: Back showed
	// the drawer again, over an inert page. Close it on the way out.
	window.addEventListener('pagehide', () => {
		if (mmDrawer.classList.contains('toggled')) closeMenuDrawer({ restoreFocus: false });
	});

	function closeMenuDrawer(options = {}) {
		// remove the expanded class from all menu items
		mmDrawer.querySelectorAll( '.expanded' ).forEach( item => {
			item.classList.remove( 'expanded' );
		} );
		// ...and say so on their toggles, or a reopened drawer announces
		// "expanded" over collapsed lists.
		mmDrawer.querySelectorAll( '.mobile-dropdown-toggle[aria-expanded="true"]' ).forEach( button => {
			button.setAttribute( 'aria-expanded', 'false' );
		} );

		// remove collapsed items from the tabindex
		mmDrawer.querySelectorAll( 'a' ).forEach( item => {
			item.tabIndex = -1;
		} );

		setPageInert(false);

		mmBacker.setAttribute('aria-hidden', 'true');
		mmBacker.tabIndex = -1;
		mmBody.classList.remove( 'menu-drawer-toggled');
		mmDrawer.classList.remove( 'toggled' );
		mmDrawer.setAttribute('aria-hidden', 'true');
		mmDrawer.setAttribute('inert', '');
		mmToggli.classList.remove( 'open' );
		mmToggli.setAttribute('aria-expanded', 'false');
		const srText = mmToggli.querySelector('.sr-only');
		if (srText) srText.textContent = mmStrings.openMenu;

		if (typeof cleanupTrap === 'function') {
			cleanupTrap();
			cleanupTrap = null;
		}
		if (options.restoreFocus !== false && !desktopNavigation.matches) {
			mmToggli.focus();
		}
	}
})();
