/**
 * Theme Toggle
 * Three-state theme control: system / light / dark.
 *
 * The button cycles system → light → dark → system. "system" means no
 * stored preference (follow the OS); "light"/"dark" are explicit overrides
 * persisted to localStorage. Two attributes are written to <body>:
 *   data-theme       resolved light|dark — drives all styling
 *   data-theme-mode  system|light|dark   — drives which toggle icon shows
 * Both are also set synchronously by the head-script in layout.phtml so the
 * correct theme AND icon paint on first frame with no flash.
 */
(function() {
    'use strict';

    const STORAGE_KEY = 'iwac-theme-preference';
    const THEME_ATTRIBUTE = 'data-theme';
    const MODE_ATTRIBUTE = 'data-theme-mode';
    // Cycle order. Keep in sync with the head-script + _theme-toggle.scss.
    const MODES = ['system', 'light', 'dark'];

    /**
     * The OS-level colour-scheme preference.
     */
    function systemTheme() {
        return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
            ? 'dark'
            : 'light';
    }

    // The mode this page shows. Read from storage once, then kept here: where
    // storage is unavailable (a private window, blocked site data) every read
    // came back empty, so the cycle restarted from "system" on each click and
    // never got past light.
    let currentMode = null;
    let storageWorks = true;

    /**
     * The user's explicit choice. No stored value = follow the system.
     */
    function getMode() {
        if (currentMode) return currentMode;
        const stored = IWACUtils.localStore.get(STORAGE_KEY);
        return (stored === 'light' || stored === 'dark') ? stored : 'system';
    }

    /**
     * Persist a mode ("system" = no stored value). Storage failures are
     * swallowed — the choice still applies for this pageview.
     */
    function storeMode(mode) {
        if (mode === 'system') {
            IWACUtils.localStore.remove(STORAGE_KEY);
        } else {
            storageWorks = IWACUtils.localStore.set(STORAGE_KEY, mode);
        }
    }

    /**
     * Take up the choice another page of the site stored: a second tab
     * (`storage` fires there, not here), or a page left through the
     * back/forward cache before the choice was made. Where nothing can be
     * stored, this page's own mode stands.
     */
    function adoptStoredMode() {
        if (!storageWorks) return;
        const shown = currentMode;
        currentMode = null;
        const stored = getMode();
        if (stored === shown) {
            currentMode = shown;
        } else {
            applyMode(stored);
        }
    }

    /**
     * Resolve a mode to the concrete light|dark theme used for styling.
     */
    function resolveTheme(mode) {
        return mode === 'system' ? systemTheme()
            : (mode === 'light' || mode === 'dark') ? mode
            : systemTheme();
    }

    /**
     * Apply a mode: set the resolved theme + the mode, and sync the button.
     * `announce` is forwarded to the live region (true only for user toggles,
     * so we stay silent on initial load and passive system-preference changes).
     */
    function applyMode(mode, announce) {
        currentMode = mode;
        document.body.setAttribute(THEME_ATTRIBUTE, resolveTheme(mode));
        document.body.setAttribute(MODE_ATTRIBUTE, mode);
        syncThemeColor(mode);
        updateToggleButton(mode, announce);
    }

    /**
     * The browser's own chrome (a phone's status and address bar) takes its
     * colour from the two theme-color metas, which answer to the system
     * preference, not to the site's toggle: a reader who chose dark on a light
     * phone kept a white bar over a dark page. An explicit choice gives both
     * metas its colour; "system" gives each its own back.
     */
    function syncThemeColor(mode) {
        const metas = [...document.querySelectorAll('meta[name="theme-color"][media]')];
        metas.forEach((meta) => {
            if (!meta.dataset.schemeColor) meta.dataset.schemeColor = meta.content;
        });
        const chosen = metas.find((meta) => meta.getAttribute('media').includes(mode));
        metas.forEach((meta) => {
            meta.content = (chosen || meta).dataset.schemeColor;
        });
    }

    /**
     * Update the toggle button's accessible label and, on user action,
     * announce the new state.
     *
     * Icon visibility is owned entirely by CSS via body[data-theme-mode]
     * (see _theme-toggle.scss). We deliberately do NOT write inline display
     * styles here — that clobbered the pre-paint CSS state previously.
     *
     * The accessible name states the CURRENT mode plus the action a click
     * performs, so a screen-reader user hears the active state on focus — the
     * previous label named only the *next* action, leaving "system" invisible
     * to assistive tech. When the user actually toggles (`announce`), the new
     * state is also pushed to a polite live region.
     */
    function updateToggleButton(mode, announce) {
        const toggle = document.querySelector('[data-theme-toggle]');
        if (!toggle) return;

        // Labels are injected (and translated) by the template; fall back to
        // English if the data attributes are absent.
        const labels = {
            system: toggle.dataset.labelSystem || 'System theme active. Activate to switch to light mode.',
            light: toggle.dataset.labelLight || 'Light theme active. Activate to switch to dark mode.',
            dark: toggle.dataset.labelDark || 'Dark theme active. Activate to switch to system theme.'
        };
        toggle.setAttribute('aria-label', labels[mode] || labels.system);

        if (!announce) return;
        const status = document.querySelector('[data-theme-status]');
        if (!status) return;
        const states = {
            system: toggle.dataset.stateSystem || 'System theme',
            light: toggle.dataset.stateLight || 'Light theme',
            dark: toggle.dataset.stateDark || 'Dark theme'
        };
        status.textContent = states[mode] || states.system;
    }

    /**
     * Advance to the next mode in the cycle and persist it.
     */
    function cycleTheme() {
        const next = MODES[(MODES.indexOf(getMode()) + 1) % MODES.length];
        storeMode(next);
        applyMode(next, true);
    }

    /**
     * Initialize theme toggle functionality
     */
    function init() {
        // Apply initial state immediately to prevent flash
        applyMode(getMode());

        // Set up toggle button click handler
        document.addEventListener('click', function(event) {
            const toggle = event.target.closest('[data-theme-toggle]');
            if (toggle) {
                event.preventDefault();
                cycleTheme();
            }
        });

        window.addEventListener('storage', (event) => {
            // A null key: the whole storage was cleared.
            if (event.key === STORAGE_KEY || event.key === null) adoptStoredMode();
        });
        window.addEventListener('pageshow', (event) => {
            if (event.persisted) adoptStoredMode();
        });

        // Follow OS changes live while in system mode.
        if (window.matchMedia) {
            window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function() {
                if (getMode() === 'system') {
                    applyMode('system');
                }
            });
        }
    }

    // Initialize when DOM is ready
    IWACUtils.onReady(init);

    // The toggle's public surface. Nothing in the theme calls it; the
    // behaviour tests drive set() through it (test/interactions.test.js), and
    // it is the supported way for a module or the console to change the mode.
    window.IWACTheme = {
        cycle: cycleTheme,
        toggle: cycleTheme, // back-compat alias (was light↔dark only)
        getMode: getMode,
        get: function() { return resolveTheme(getMode()); },
        set: function(mode) {
            if (!MODES.includes(mode)) return false;
            storeMode(mode);
            applyMode(mode);
            return true;
        }
    };
})();
