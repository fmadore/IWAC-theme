/**
 * Shared utilities for the IWAC theme scripts.
 * Exposes window.IWACUtils.
 */
(function () {
    'use strict';

    /**
     * Run a callback when the DOM is ready.
     * If the DOM is already parsed, the callback runs synchronously.
     */
    function onReady(callback) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', callback, { once: true });
        } else {
            callback();
        }
    }

    /**
     * Trailing-edge debounce. Returns a wrapped function that only fires
     * `wait` ms after the last call.
     */
    function debounce(fn, wait) {
        let timeout = null;
        return function debounced(...args) {
            clearTimeout(timeout);
            timeout = setTimeout(() => {
                timeout = null;
                fn.apply(this, args);
            }, wait);
        };
    }

    /**
     * Storage wrapped in try/catch — any localStorage/sessionStorage access
     * can throw (blocked cookies, some private/embedded contexts). Features
     * degrade to per-pageview behaviour instead of dying on the first read.
     */
    function safeStorage(storageName) {
        return {
            get: function (key) {
                try { return window[storageName].getItem(key); } catch (e) { return null; }
            },
            set: function (key, value) {
                try { window[storageName].setItem(key, value); return true; } catch (e) { return false; }
            },
            remove: function (key) {
                try { window[storageName].removeItem(key); } catch (e) { /* unavailable */ }
            }
        };
    }

    /**
     * Copy text to the clipboard, resolving on success. The async Clipboard
     * API needs a secure context and permission; a hidden textarea and
     * execCommand cover the rest — where the API is missing, and where it is
     * there but refuses (a permissions policy, an embedding frame, a browser
     * that wants the document focused).
     */
    function copyText(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text).catch(function () {
                return copyWithCommand(text);
            });
        }
        return copyWithCommand(text);
    }

    function copyWithCommand(text) {
        return new Promise(function (resolve, reject) {
            const focused = document.activeElement;
            let field = null;
            try {
                field = document.createElement('textarea');
                field.value = text;
                field.setAttribute('readonly', '');
                field.style.position = 'absolute';
                field.style.left = '-9999px';
                document.body.appendChild(field);
                // select() alone does not take focus everywhere.
                field.focus({ preventScroll: true });
                field.select();
                if (document.execCommand('copy')) {
                    resolve();
                } else {
                    reject(new Error('execCommand failed'));
                }
            } catch (error) {
                reject(error);
            } finally {
                if (field && field.parentNode) field.parentNode.removeChild(field);
                // Selecting the field took focus from the button pressed.
                if (focused && focused.focus) focused.focus({ preventScroll: true });
            }
        });
    }

    window.IWACUtils = {
        onReady: onReady,
        debounce: debounce,
        copyText: copyText,
        localStore: safeStorage('localStorage'),
        sessionStore: safeStorage('sessionStorage')
    };
})();
