// ==UserScript==
// @name         Netskope MDM Token Quick Copy
// @namespace    https://github.com/pete-hayes/Netskope-Client-Parameter-Wizard
// @version      0.1
// @license MIT
// @description  Copies Tenant Host, Auth Token, Encryption Token, and Org ID on MDM Distribution page
// @match        https://*.goskope.com/ns*
// @run-at       document-idle
// @grant        GM_setClipboard
// ==/UserScript==

(function () {
    'use strict';

    const BUTTON_CLASS = 'tm-copy-all-tokens-btn';
    const TARGET_ROUTE = '/settings/mdm-distribution';

    let observer = null;
    let pollTimer = null;

    // Matches "#/settings/mdm-distribution"
    function isTargetRoute() {
        const hash = window.location.hash || '';
        return hash.startsWith(`#${TARGET_ROUTE}`);
    }

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    async function readTokenViaToggle(row, rowId, index) {
        const displayEl = row.querySelector(`[data-testid="mdm-token-display-${rowId}-${index}"]`);
        const toggleBtn = row.querySelector(`[data-testid="mdm-token-visibility-${rowId}-${index}"]`);
        if (!displayEl || !toggleBtn) return '';

        const initialText = displayEl.textContent.trim();
        if (!initialText.includes('•')) {
            return initialText;
        }

        toggleBtn.click();

        let token = '';
        for (let i = 0; i < 15; i++) {
            await sleep(50);
            const currentText = displayEl.textContent.trim();
            if (currentText && !currentText.includes('•')) {
                token = currentText;
                break;
            }
        }

        toggleBtn.click();
        return token;
    }

    async function handleCopyAll(row, triggerBtn) {
        const originalText = triggerBtn.textContent;
        triggerBtn.disabled = true;
        triggerBtn.textContent = 'Copying...';

        try {
            const tenantHost = window.location.hostname.split('.')[0] || '';
            const orgIdEl = document.querySelector('[data-testid="mdm-org-id"]');
            const orgId = orgIdEl ? orgIdEl.textContent.trim() : '';

            const rowId = (row.getAttribute('data-testid') || '').replace('mdm-tokenset-row-', '');
            const authToken = await readTokenViaToggle(row, rowId, 0);
            const encToken = await readTokenViaToggle(row, rowId, 1);

            const combined = `${tenantHost},${authToken},${encToken},${orgId}`;
            GM_setClipboard(combined, 'text');

            triggerBtn.textContent = 'Copied!';
            setTimeout(() => {
                triggerBtn.textContent = originalText;
                triggerBtn.disabled = false;
            }, 1500);
        } catch (err) {
            console.error('[TM Copy All] Failed:', err);
            triggerBtn.textContent = 'Error';
            setTimeout(() => {
                triggerBtn.textContent = originalText;
                triggerBtn.disabled = false;
            }, 1500);
        }
    }

    function injectButtons() {
        if (!isTargetRoute()) return;

        const rows = document.querySelectorAll('tr[data-testid^="mdm-tokenset-row-"]');
        if (!rows.length) return;

        rows.forEach((row) => {
            if (row.querySelector(`.${BUTTON_CLASS}`)) return;

            const rowId = row.getAttribute('data-testid').replace('mdm-tokenset-row-', '');
            const deleteBtn = row.querySelector(`[data-testid="mdm-tokenset-delete-${rowId}"]`);
            if (!deleteBtn) return;

            const actionContainer = deleteBtn.closest('div.flex') || deleteBtn.parentElement;
            if (!actionContainer) return;

            const copyAllBtn = document.createElement('button');
            copyAllBtn.type = 'button';
            copyAllBtn.className = `${BUTTON_CLASS} ntsk:cursor-pointer ntsk:inline-flex ntsk:items-center ntsk:justify-center ntsk:rounded-md ntsk:text-primary ntsk:hover:bg-accent ntsk:h-6 ntsk:px-2 ntsk:text-xs ntsk:font-bold`;
            copyAllBtn.textContent = 'Copy All';
            copyAllBtn.title = 'Copy Tenant Host, Auth Token, Encryption Token, and Org ID';

            copyAllBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                handleCopyAll(row, copyAllBtn);
            });

            const deleteWrapper = deleteBtn.parentElement;
            if (deleteWrapper && deleteWrapper.parentElement === actionContainer) {
                deleteWrapper.insertAdjacentElement('afterend', copyAllBtn);
            } else {
                actionContainer.appendChild(copyAllBtn);
            }
        });
    }

    function startWatching() {
        if (observer) return; // Already active

        injectButtons();

        // Debounced observer to avoid firing dozens of times per React render cycle
        let debounceTimer = null;
        observer = new MutationObserver(() => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(injectButtons, 150);
        });

        observer.observe(document.body, { childList: true, subtree: true });
        pollTimer = setInterval(injectButtons, 2000);
    }

    function stopWatching() {
        if (observer) {
            observer.disconnect();
            observer = null;
        }
        if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
    }

    function onRouteChange() {
        if (isTargetRoute()) {
            startWatching();
        } else {
            stopWatching();
        }
    }

    // Hook into both hash navigation and HTML5 History API route changes
    window.addEventListener('hashchange', onRouteChange);
    window.addEventListener('popstate', onRouteChange);

    const origPushState = history.pushState;
    history.pushState = function (...args) {
        origPushState.apply(this, args);
        onRouteChange();
    };

    const origReplaceState = history.replaceState;
    history.replaceState = function (...args) {
        origReplaceState.apply(this, args);
        onRouteChange();
    };

    // Initial evaluation on page load
    onRouteChange();
})();