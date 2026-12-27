// ==UserScript==
// @name               WME Addons
// @version            2.0.2
// @description        Addons for WME and other scripts
// @match              *://*.waze.com/*editor*
// @run-at             document-end
// @grant              GM_xmlhttpRequest
// @grant              unsafeWindow
// @connect            raw.githubusercontent.com
// @sandbox            raw
// @copyright          Miodeq, 2026-2027
// @downloadURL        https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/script.user.js
// @updateURL          https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/script.user.js
// @icon               https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/logo.png
// ==/UserScript==

/* global W */
/* global $ */
/* global getWmeSdk */
/* global OpenLayers */

const PAGE = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

if (PAGE !== window) {
    ['W', 'OpenLayers', 'getWmeSdk', '$'].forEach(name => {
        if (name in window) return;
        Object.defineProperty(window, name, { configurable: true, get: () => PAGE[name] });
    });
}

const SCRIPT_VERSION = '2.1.0';
const COLOR_STORAGE_KEY = 'wme-addons-primary-color';
const DEFAULT_COLOR = '#0099ff';
const DARK_MODE_STORAGE_KEY = 'wme-addons-dark-mode';
const SPEED_OVERLAY_STORAGE_KEY = 'wme-addons-speed-overlay-enabled';
const SPEED_CONFIG_STORAGE_KEY = 'wme-addons-speed-config';
const SPEED_OTHERS_COLOR_STORAGE_KEY = 'wme-addons-speed-others-color';
const COUNTRY_WARNING_STORAGE_KEY = 'wme-addons-country-warning-enabled';
const SHIELD_STORAGE_KEY = 'wme-addons-shield-overlay-enabled';
const STREET_SEARCH_STORAGE_KEY = 'wme-addons-street-search-enabled';
const PLACE_COLORS_STORAGE_KEY = 'wme-addons-place-colors-enabled';
const SEARCH_POSITION_STORAGE_KEY = 'wme-addons-search-position';
const MASTER_STORAGE_KEY = 'wme-addons-master-enabled';

function readFlag(key) {
    const v = localStorage.getItem(key);
    return v === null ? true : v === 'true';
}

let masterEnabled = readFlag(MASTER_STORAGE_KEY);

(function () {
    'use strict';

    let wmeSDK;
    let addonsTabLabel = null;
    let addonsTabPane = null;

     // ---- CHANGELOG ---- -----------------------------------------------------------------------------------

    const CHANGELOG = [
        "Added a new floating Script Menu for quick access to selected features",
        "Performance optimizations: faster map rendering and loading, with no slowdown from enabling multiple features",
        "Updated script logo",
        "Other bug fixes and improvements"
    ];

    // ---- --------------------------------------------------------------------------------------------------

    const UPDATE_URL = 'https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/script.user.js';
    const UPDATE_FIRST_CHECK_MS = 10000;
    const UPDATE_CHECK_EVERY_MS = 30 * 60 * 1000;
    let availableUpdate = null;
    let dismissedUpdate = null;

    const INSTALLED_VERSION =
        (typeof GM_info !== 'undefined' && GM_info?.script?.version) || SCRIPT_VERSION;

    const normalizeVersion = version => String(version).trim().toLowerCase().replace(/[\s-]+/g, '-');

    function applyRemoteVersion(source) {
        const match = source.match(/@version\s+([^\r\n]+)/);
        const remote = match && match[1].trim();
        if (!remote || !/^[\w. -]+$/.test(remote)) return;
        availableUpdate = normalizeVersion(remote) === normalizeVersion(INSTALLED_VERSION) ? null : remote;
        window.WME_ADDONS_SHOW_UPDATE?.();
    }

    function checkForNewVersion() {
        if (!masterEnabled) return;
        const fail = error => console.debug('[WME Addons] update check failed', error);
        GM_xmlhttpRequest({
            method: 'GET',
            url: `${UPDATE_URL}?t=${Date.now()}`,
            nocache: true,
            timeout: 15000,
            onload: response => {
                if (response.status !== 200) return fail(response.status);
                applyRemoteVersion(response.responseText);
            },
            onerror: fail,
            ontimeout: fail
        });
    }

    setTimeout(checkForNewVersion, UPDATE_FIRST_CHECK_MS);
    setInterval(checkForNewVersion, UPDATE_CHECK_EVERY_MS);

    const pendingJobs = new Set();
    let jobsFrame = null;
    function scheduleJob(job) {
        pendingJobs.add(job);
        if (jobsFrame !== null) return;
        jobsFrame = requestAnimationFrame(() => {
            jobsFrame = null;
            const jobs = Array.from(pendingJobs);
            pendingJobs.clear();
            jobs.forEach(j => {
                try { j(); } catch (e) { console.error('[WME Addons]', e); }
            });
        });
    }

    function getDrawArea() {
        try {
            let e = W.map.getExtent?.();
            if (!Number.isFinite(e?.left)) e = W.map.getOLMap?.().getExtent();
            if (!Number.isFinite(e?.left)) return null;
            const w = e.right - e.left;
            const h = e.top - e.bottom;
            return { left: e.left - w, right: e.right + w, bottom: e.bottom - h, top: e.top + h };
        } catch (err) {
            return null;
        }
    }

    function isInArea(geom, area) {
        if (!area) return true;
        const b = geom.getBounds?.();
        if (!b) return true;
        return b.right >= area.left && b.left <= area.right && b.top >= area.bottom && b.bottom <= area.top;
    }

    const polandByStreet = new Map();

    // ---  Dark Mode Sync ---
    function applyDarkMode(isEnabled, source = 'script') {
        localStorage.setItem(DARK_MODE_STORAGE_KEY, isEnabled);
        if (isEnabled && masterEnabled) {
            document.documentElement.setAttribute('wz-theme', 'dark');
        } else {
            document.documentElement.removeAttribute('wz-theme');
        }


        const settingsCheck = document.getElementById('dark-mode-toggle');
        if (settingsCheck && source !== 'settings') {
            settingsCheck.checked = isEnabled;

            settingsCheck.dispatchEvent(new Event('change', { bubbles: true }));
        }


        const profileCheck = document.getElementById('wme-addons-profile-dark-mode');
        if (profileCheck && source !== 'profile') {
            profileCheck.checked = isEnabled;
        }
        syncChatIframes();
    }

    // --- color sync ---
    function applyThemeColor(color, source = 'script') {
        localStorage.setItem(COLOR_STORAGE_KEY, color);
        if (masterEnabled) {
            document.documentElement.style.setProperty('--primary', color);
            document.documentElement.style.setProperty('--primary_variant', color);
            updateChipColor(color);
        }
        syncChatIframes();


        const settingsPicker = document.getElementById('wme-addons-color-picker');
        if (settingsPicker && source !== 'settings') {
            settingsPicker.value = color;
        }


        const profilePicker = document.getElementById('wme-addons-profile-color');
        if (profilePicker && source !== 'profile') {
            profilePicker.value = color;
        }
    }

    function initCssVariables() {
        if (!masterEnabled) return;
        const root = document.documentElement;
        const savedColor = localStorage.getItem(COLOR_STORAGE_KEY) || DEFAULT_COLOR;
        root.style.setProperty('--primary', savedColor);
        root.style.setProperty('--primary_variant', savedColor);
        updateChipColor(savedColor);
    }

    function restoreColorFromStorage() {
        const saved = localStorage.getItem(COLOR_STORAGE_KEY);
        if (saved && masterEnabled) {
            document.documentElement.style.setProperty('--primary', saved);
            document.documentElement.style.setProperty('--primary_variant', saved);
            updateChipColor(saved);
        }

        const darkEnabled = localStorage.getItem(DARK_MODE_STORAGE_KEY) === 'true';
        applyDarkMode(darkEnabled);
    }



    // ---------- STYLES ----------
    function addStyles() {
        if (document.getElementById('wme-addons-styles')) return;
        const style = document.createElement("style");
        style.id = 'wme-addons-styles';
        style.textContent = `


        /* --- SIDEBAR SCROLLBAR --- */

        /* --- FLOAT ISLAND --- */
.wme-addons-float {
    position: absolute;
    top: 24px;
    left: 24px;
    width: var(--wme-addons-float-width, 240px);
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    overflow: hidden;
    background: var(--background_default);
    color: var(--content_p1);
    border: 1px solid var(--primary);
    border-radius: 12px;
    box-shadow: 0 6px 24px rgba(0,0,0,0.35);
    z-index: 1;
    touch-action: none;
    animation: wmeAddonsFloatIn 0.55s cubic-bezier(0.16, 1, 0.3, 1);
    transition: box-shadow 0.25s ease;
}

@keyframes wmeAddonsFloatIn {
    0%   { opacity: 0; transform: translateY(18px) scale(0.96); }
    100% { opacity: 1; transform: translateY(0) scale(1); }
}

.wme-addons-float:hover { box-shadow: 0 8px 28px rgba(0,0,0,0.5); }

.wme-addons-float--dragging { transition: none; }

.wme-addons-float-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 40px;
    padding: 5px 7px 5px 10px;
    box-sizing: border-box;
    cursor: grab;
    user-select: none;
}

.wme-addons-float--dragging .wme-addons-float-header { cursor: grabbing; }

.wme-addons-float-title-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
}

.wme-addons-float-drag {
    flex-shrink: 0;
    font-size: 12px;
    opacity: 0.65;
    transition: opacity 0.2s ease, color 0.2s ease;
}

.wme-addons-float-header:hover .wme-addons-float-drag {
    opacity: 1;
    color: var(--primary);
}

.wme-addons-float-title {
    font-weight: 700;
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.wme-addons-float-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}

.wme-addons-float-actions button {
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--content_p1);
    font-size: 17px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background 0.2s ease, color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}

.wme-addons-float-actions button i {
    transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}

.wme-addons-float-actions button:hover {
    background: color-mix(in srgb, var(--primary) 16%, transparent);
    color: var(--primary);
    box-shadow: 0 0 5px var(--primary);
}

.wme-addons-float-actions button:active { transform: scale(0.92); }

#wme-addons-float button:focus { outline: none !important; }

#wme-addons-float button:focus-visible,
#wme-addons-float .wme-addons-float-actions button:focus-visible,
#wme-addons-float .wme-addons-float-fix:focus-visible {
    outline: none !important;
    background: color-mix(in srgb, var(--primary) 14%, transparent) !important;
    color: var(--primary) !important;
    box-shadow: 0 0 0 2px var(--background_default), 0 0 0 4px var(--primary), 0 0 8px var(--primary) !important;
}

/* płynne zwijanie: animujemy prawdziwą wysokość treści (1fr <-> 0fr) */
.wme-addons-float-collapse {
    display: grid;
    grid-template-rows: 1fr;
    opacity: 1;
    visibility: visible;
    transition:
        grid-template-rows 0.35s cubic-bezier(0.4, 0, 0.2, 1),
        opacity 0.25s ease,
        visibility 0s linear 0s;
}

.wme-addons-float-collapse-inner {
    min-height: 0;
    overflow: hidden;
}

.wme-addons-float-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    padding: 8px;
    border-top: 1px solid rgba(128,128,128,0.25);
}

.wme-addons-float--collapsed .wme-addons-float-collapse {
    grid-template-rows: 0fr;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transition:
        grid-template-rows 0.35s cubic-bezier(0.4, 0, 0.2, 1),
        opacity 0.25s ease,
        visibility 0s linear 0.35s;
}

/* przycisk ON/OFF w stylu przycisków z ustawień */
#wme-addons-float button.wme-addons-float-power {
    border: 2px solid #d32f2f;
    border-radius: 9px;
    background: rgba(255, 0, 0, 0.1);
    color: var(--content_p1);
}

/* obie ikony w nagłówku: ten sam kwadrat i idealne wyśrodkowanie */
#wme-addons-float .wme-addons-float-actions button {
    box-sizing: border-box;
    width: 28px;
    height: 28px;
    min-width: 28px;
    min-height: 28px;
    margin: 0;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
}

#wme-addons-float .wme-addons-float-actions button i {
    display: block;
    margin: 0;
    padding: 0;
    width: 1em;
    height: 1em;
    font-size: 15px;
    line-height: 1;
    text-align: center;
}

/* ramka i poświata pola szukania - odporne na style innych skryptów */
#wme-addons-float .wme-addons-float-search {
    border: 1px solid var(--primary) !important;
    border-radius: 9px !important;
}

#wme-addons-float .wme-addons-float-search:hover {
    box-shadow: 0 0 5px color-mix(in srgb, var(--primary) 55%, transparent) !important;
}

#wme-addons-float .wme-addons-float-search:focus-within {
    box-shadow: 0 0 0 1px var(--primary) inset, 0 0 6px var(--primary) !important;
}

#wme-addons-float .wme-addons-float-search input::before,
#wme-addons-float .wme-addons-float-search input::after { content: none !important; }

/* X: kwadrat 20x20 z glifem dokładnie na środku */
#wme-addons-float button.wme-addons-float-clear {
    box-sizing: border-box !important;
    width: 20px !important;
    height: 20px !important;
    min-width: 20px !important;
    min-height: 20px !important;
    margin: 0 -3px 0 0 !important;
    padding: 0 !important;
    border: none !important;
    border-radius: 50% !important;
    line-height: 1 !important;
    align-items: center !important;
    justify-content: center !important;
}

#wme-addons-float button.wme-addons-float-clear i {
    display: block;
    width: 1em;
    height: 1em;
    margin: 0;
    padding: 0;
    font-size: 12px;
    line-height: 1;
    text-align: center;
}

/* glif suwaków siedzi w czcionce trochę za nisko */
#wme-addons-float #wme-addons-float-settings i { position: relative; top: -1px; }

#wme-addons-float button.wme-addons-float-power:hover {
    background: rgba(255, 0, 0, 0.16);
    box-shadow: 0 0 5px #d32f2f;
}

#wme-addons-float button.wme-addons-float-power.wme-addons-feature-enabled {
    border-color: #1a995c;
    background: rgba(26, 153, 92, 0.1);
}

#wme-addons-float button.wme-addons-float-power.wme-addons-feature-enabled:hover {
    background: rgba(26, 153, 92, 0.16);
    box-shadow: 0 0 5px #1a995c;
}

#wme-addons-float button.wme-addons-float-power:focus-visible {
    box-shadow: 0 0 0 2px var(--background_default), 0 0 0 4px var(--primary) !important;
}

.wme-addons-float-fix {
    display: none;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 36px;
    min-width: 0;
    padding: 0;
    box-sizing: border-box;
    border: 1px solid var(--primary);
    border-radius: 9px;
    background: rgba(128,128,128,0.08);
    color: var(--primary);
    cursor: pointer;
    transition: background 0.2s ease, color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}

.wme-addons-float--lock .wme-addons-float-fix { display: flex; }

.wme-addons-float-fix:hover {
    background: color-mix(in srgb, var(--primary) 20%, transparent);
    color: #fff;
    box-shadow: 0 0 6px var(--primary);
}

.wme-addons-float-fix:active { transform: scale(0.96); }

.wme-addons-float-fix-icon {
    display: inline-block;
    width: 26px;
    height: 26px;
    flex-shrink: 0;
    background-color: var(--content_p1);
    -webkit-mask: url('https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/files/arrow-bars.svg') center / contain no-repeat;
    mask: url('https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/files/arrow-bars.svg') center / contain no-repeat;
}

.wme-addons-float-search {
    display: none;
    align-items: center;
    gap: 6px;
    height: 36px;
    min-width: 0;
    padding: 0 9px;
    box-sizing: border-box;
    border: 1px solid var(--primary);
    border-radius: 9px;
    background: rgba(128,128,128,0.08);
    transition: background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.wme-addons-float--street .wme-addons-float-search { display: flex; }

.wme-addons-float-search:hover {
    background: color-mix(in srgb, var(--primary) 10%, transparent);
    box-shadow: 0 0 5px color-mix(in srgb, var(--primary) 55%, transparent);
}

.wme-addons-float-search:focus-within {
    background: color-mix(in srgb, var(--primary) 8%, transparent);
    box-shadow: 0 0 0 1px var(--primary) inset, 0 0 6px var(--primary) !important;
}

.wme-addons-float-search i {
    color: var(--primary);
    font-size: 13px;
    flex-shrink: 0;
}

.wme-addons-float-search input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: none;
    outline: none !important;
    box-shadow: none !important;
    background: transparent;
    color: var(--content_p1) !important;
    font-size: 12px;
}

.wme-addons-float-search input::placeholder {
    color: var(--content_p1);
    opacity: 0.55;
}

.wme-addons-float-clear {
    display: none;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 20px;
    height: 20px;
    margin-right: -3px;
    padding: 0;
    border: none;
    border-radius: 10px;
    background: transparent;
    color: var(--content_p3, var(--content_p1));
    font-size: 11px;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
}

.wme-addons-float-search--has-text .wme-addons-float-clear { display: flex; }

.wme-addons-float-clear:hover {
    background: color-mix(in srgb, var(--primary) 18%, transparent);
    color: var(--primary);
}

#wme-addons-float .wme-addons-float-clear:focus-visible {
    box-shadow: 0 0 0 2px var(--primary) !important;
}

.wme-addons-float-message {
    max-height: 0;
    opacity: 0;
    padding: 0 8px;
    border-top: 1px solid transparent;
    overflow: hidden;
    box-sizing: border-box;
    font-size: 12px;
    text-align: center;
    color: var(--content_p1);
    transition:
        max-height 0.35s cubic-bezier(0.22, 1, 0.36, 1),
        opacity 0.25s ease,
        padding 0.35s cubic-bezier(0.22, 1, 0.36, 1),
        border-color 0.25s ease;
}

.wme-addons-float-address {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    visibility: hidden;
    transition:
        grid-template-rows 0.35s cubic-bezier(0.4, 0, 0.2, 1),
        opacity 0.25s ease,
        visibility 0s linear 0.35s;
}

.wme-addons-float-address--visible {
    grid-template-rows: 1fr;
    opacity: 1;
    visibility: visible;
    transition:
        grid-template-rows 0.35s cubic-bezier(0.4, 0, 0.2, 1),
        opacity 0.25s ease,
        visibility 0s linear 0s;
}

.wme-addons-float-address-inner { min-height: 0; overflow: hidden; }

.wme-addons-float-address-body {
    padding: 8px;
    border-top: 1px solid rgba(128,128,128,0.25);
}

#wme-addons-float .wme-addons-float-address .wme-addons-float-address-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
    font-weight: 700;
    font-size: 12px;
    color: var(--primary, #0099ff);
}
#wme-addons-float .wme-addons-float-address .wme-addons-float-address-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 190px;
    overflow-y: auto;
    scrollbar-width: thin;
}
#wme-addons-float .wme-addons-float-address .wme-addons-float-address-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    padding: 6px 6px 6px 8px;
    border-radius: 9px;
    background: rgba(128,128,128,0.12);
}
#wme-addons-float .wme-addons-float-address .wme-addons-float-address-number {
    flex-shrink: 0;
    max-width: 80px;
    overflow-wrap: anywhere;
    font-size: 18px;
    font-weight: 700;
    line-height: 1.1;
    color: var(--primary, #0099ff);
}
#wme-addons-float .wme-addons-float-address .wme-addons-float-address-text { flex: 1; min-width: 0; }
#wme-addons-float .wme-addons-float-address .wme-addons-float-address-main {
    font-size: 13px;
    font-weight: 600;
    line-height: 1.25;
    overflow-wrap: anywhere;
    user-select: text;
}
#wme-addons-float .wme-addons-float-address .wme-addons-float-address-sub { font-size: 11px; line-height: 1.3; opacity: 0.7; }
#wme-addons-float .wme-addons-float-address .wme-addons-float-address-empty { padding: 2px 0 4px; font-size: 12px; }
#wme-addons-float .wme-addons-float-address button.wme-addons-float-address-btn {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 26px;
    height: 26px;
    min-height: 26px;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--content_p1, #3c4043) !important;
    font-size: 18px;
    line-height: 1;
    cursor: pointer;
    transition: background 0.2s ease, color 0.2s ease;
}
#wme-addons-float .wme-addons-float-address button.wme-addons-float-address-btn:hover {
    background: color-mix(in srgb, var(--primary, #0099ff) 16%, transparent);
    color: var(--primary, #0099ff) !important;
}
#wme-addons-float .wme-addons-float-address .wme-addons-float-address-timer { height: 3px; background: rgba(128,128,128,0.25); }
#wme-addons-float .wme-addons-float-address .wme-addons-float-address-timer span {
    display: block;
    height: 100%;
    background: var(--primary, #0099ff);
    transform-origin: left;
}
#wme-addons-float .wme-addons-float-address .wme-addons-float-address-timer--run span { animation: wme-addons-float-address-timer 20s linear forwards; }
#wme-addons-float .wme-addons-float-address:hover .wme-addons-float-address-timer span { animation-play-state: paused; }
@keyframes wme-addons-float-address-timer { from { transform: scaleX(1); } to { transform: scaleX(0); } }

.wme-addons-float-update {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    visibility: hidden;
    transition:
        grid-template-rows 0.35s cubic-bezier(0.4, 0, 0.2, 1),
        opacity 0.25s ease,
        visibility 0s linear 0.35s;
}

.wme-addons-float-update--visible {
    grid-template-rows: 1fr;
    opacity: 1;
    visibility: visible;
    transition:
        grid-template-rows 0.35s cubic-bezier(0.4, 0, 0.2, 1),
        opacity 0.25s ease,
        visibility 0s linear 0s;
}

.wme-addons-float-update-inner {
    min-height: 0;
    overflow: hidden;
}

.wme-addons-float-update-body {
    padding: 8px;
    border-top: 1px solid rgba(128,128,128,0.25);
    background: color-mix(in srgb, var(--primary) 8%, transparent);
    font-size: 12px;
    text-align: center;
    color: var(--content_p1);
}

.wme-addons-float-update-title {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    line-height: 14px;
    font-weight: 700;
}

.wme-addons-float-update-title i {
    display: block;
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    font-size: 14px;
    line-height: 14px;
    text-align: center;
    color: var(--primary);
}

.wme-addons-float-update-version {
    margin-top: 2px;
    font-size: 11px;
    opacity: 0.7;
}

.wme-addons-float-update-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin-top: 8px;
}

#wme-addons-float button.wme-addons-btn,
#wme-addons-changelog button.wme-addons-btn {
    box-sizing: border-box;
    height: 30px;
    min-height: 30px;
    margin: 0;
    padding: 0 10px;
    border: 1px solid var(--primary);
    border-radius: 9px;
    background: transparent;
    color: var(--content_p1) !important;
    font-size: 12px;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    transition: box-shadow 0.2s ease, background 0.2s ease, transform 0.2s ease;
}

#wme-addons-float button.wme-addons-btn:hover,
#wme-addons-changelog button.wme-addons-btn:hover {
    background: color-mix(in srgb, var(--primary) 16%, transparent);
    box-shadow: 0 0 5px var(--primary);
}

#wme-addons-float button.wme-addons-btn:active,
#wme-addons-changelog button.wme-addons-btn:active {
    transform: scale(0.97);
}

#wme-addons-float button.wme-addons-btn--primary,
#wme-addons-changelog button.wme-addons-btn--primary {
    background: var(--primary);
    color: #fff !important;
}

#wme-addons-float button.wme-addons-btn--primary:hover,
#wme-addons-changelog button.wme-addons-btn--primary:hover {
    background: var(--primary);
    filter: brightness(1.1);
}

#wme-addons-changelog {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    z-index: 99999999;
}

.wme-addons-changelog-card {
    width: 360px;
    max-width: calc(100vw - 24px);
    max-height: calc(100vh - 24px);
    overflow-y: auto;
    box-sizing: border-box;
    pointer-events: auto;
    background: var(--background_default);
    color: var(--content_p1);
    border: 1px solid var(--primary);
    border-radius: 12px;
    box-shadow: 0 8px 28px rgba(0,0,0,0.5);
    animation: wmeAddonsFloatIn 0.55s cubic-bezier(0.16, 1, 0.3, 1);
}

.wme-addons-changelog-header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 12px 12px 14px;
    border-bottom: 1px solid rgba(128,128,128,0.25);
}

.wme-addons-changelog-badge {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    border: 1px solid var(--primary);
    background: color-mix(in srgb, var(--primary) 14%, transparent);
    color: var(--primary);
    font-size: 16px;
}

.wme-addons-changelog-heading {
    flex: 1;
    min-width: 0;
}

.wme-addons-changelog-title {
    font-size: 15px;
    font-weight: 700;
}

.wme-addons-changelog-version {
    font-size: 11px;
    opacity: 0.7;
}

#wme-addons-changelog button.wme-addons-changelog-close {
    align-self: flex-start;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    min-height: 28px;
    margin: 0;
    padding: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--content_p1) !important;
    cursor: pointer;
    outline: none;
    border: 1px solid transparent;
    transition: background 0.2s ease, color 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}

#wme-addons-changelog button.wme-addons-changelog-close i {
    transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}

#wme-addons-changelog button.wme-addons-changelog-close:hover,
#wme-addons-changelog button.wme-addons-changelog-close:focus-visible {
    background: color-mix(in srgb, var(--primary) 16%, transparent);
    border-color: var(--primary);
    color: var(--primary) !important;
    box-shadow: 0 0 5px var(--primary);
}

#wme-addons-changelog button.wme-addons-changelog-close:hover i {
    transform: rotate(90deg);
}

#wme-addons-changelog button.wme-addons-changelog-close:active {
    transform: scale(0.92);
}

@keyframes wmeAddonsHeadlineGlow {
    0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--primary) 0%, transparent); }
    50%      { box-shadow: 0 0 14px 2px color-mix(in srgb, var(--primary) 65%, transparent); }
}

.wme-addons-changelog-headline {
    margin: 14px 12px 0;
    padding: 12px 14px 14px;
    border: 2px solid var(--primary);
    border-radius: 12px;
    background: linear-gradient(135deg,
        color-mix(in srgb, var(--primary) 30%, transparent),
        color-mix(in srgb, var(--primary) 8%, transparent));
    animation: wmeAddonsHeadlineGlow 1.6s ease-in-out 0.5s 3;
}

.wme-addons-changelog-headline-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 999px;
    background: var(--primary);
    color: #fff;
    font-size: 10px;
    font-weight: 700;
    line-height: 14px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
}

.wme-addons-changelog-headline-text {
    margin-top: 8px;
    font-size: 16px;
    font-weight: 700;
    line-height: 1.35;
}

.wme-addons-changelog-subtitle {
    margin: 14px 14px 0;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    opacity: 0.6;
}

.wme-addons-changelog-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 6px 12px 12px;
    list-style: none;
}

.wme-addons-changelog-list li {
    display: flex;
    gap: 9px;
    padding: 6px 10px;
    border-radius: 9px;
    background: rgba(128,128,128,0.1);
    font-size: 12px;
    line-height: 1.4;
}

.wme-addons-changelog-list li i {
    flex-shrink: 0;
    margin-top: 2px;
    color: var(--primary);
}

.wme-addons-changelog-footer {
    padding: 0 12px 12px;
}

#wme-addons-changelog .wme-addons-changelog-footer button {
    width: 100%;
}

.wme-addons-float-message--visible {
    max-height: 80px;
    opacity: 1;
    padding: 7px 8px;
    border-top-color: rgba(128,128,128,0.25);
}

.wme-addons-float-message i {
    color: var(--primary);
    margin-right: 6px;
}

#addons-settings > p {
border-bottom: 1px solid var(--content_p1);
padding-bottom: 4px;
margin-bottom: 10px;
}
.wme-addons-author-link {
    color: var(--primary) !important;
    font-weight: bold;
    text-decoration: none;
}

.wme-addons-author-link:hover {
    text-decoration: underline;
}

.wme-addons-author-link:focus,
.wme-addons-author-link:focus-visible {
    outline: none !important;
    box-shadow: none !important;
}
#addons-settings
{
box-sizing: border-box;
padding: 5px;
width: 95%;
}

.auto-dom-help {
position: relative;
font-size: 17px;
cursor: help;
color: var(--primary);
display: inline-flex;
align-items: center;
}

.auto-dom-help:hover {
color: var(--content_p1);
}

.auto-dom-help::after {
content: "Enable the checkbox, select a segment, and set the delay (ms). The script will automatically place a new house number at the specified interval instead of repeatedly pressing H. Works better with WME Rapid House Numbers.";
position: absolute;
bottom: 125%;
left: 50%;
transform: translateX(-50%);

background: var(--background_default);
color: var(--content_p1);
padding: 6px 8px;
border-radius: 6px;

font-family: sans-serif;
font-weight: normal;
font-size: 12px;
text-transform: none;
letter-spacing: normal;

line-height: 1.4;
text-align: center;

white-space: normal;
width: max-content;
max-width: 230px;
overflow-wrap: break-word;
-webkit-box-shadow: 0px 0px 40px 5px rgba(0, 0, 0, 1);
-moz-box-shadow: 0px 0px 40px 5px rgba(0, 0, 0, 1);
box-shadow: 0px 0px 40px 5px rgba(0, 0, 0, 1);

border: 1px solid var(--primary);
opacity: 0;
pointer-events: none;
transition: opacity 0.2s ease;
z-index: 9999;
}

.auto-dom-help:hover::after {
opacity: 1;
}

.lock-help {
position: relative;
font-size: 20px !important;
cursor: help;

display: inline-flex;
align-items: center;
margin: 0px 0px 3px 7px;
}

.lock-help:hover {
color: var(--content_p1);
}

.lock-help .lock-help-tip {
position: absolute;
bottom: 100%;
right: -100%;

background: var(--background_default);
color: var(--content_p1);
padding: 6px 8px;
border-radius: 6px;

font-family: sans-serif;
font-weight: normal;
font-size: 13px;

line-height: 1.4;
text-align: center;

white-space: normal;
width: max-content;
max-width: 250px;
overflow-wrap: break-word;
-webkit-box-shadow: 0px 0px 40px 5px rgba(0, 0, 0, 1);
-moz-box-shadow: 0px 0px 40px 5px rgba(0, 0, 0, 1);
box-shadow: 0px 0px 40px 5px rgba(0, 0, 0, 1);

border: 1px solid var(--primary);
opacity: 0;
pointer-events: none;
transition: opacity 0.2s ease;
z-index: 9999;
}

.lock-help .lock-help-tip b {
font-weight: bold;
}

.lock-help:hover .lock-help-tip {
opacity: 1;
}



/*
.user-info, .user-avatar, .highlight, .user-level
{
    color: var(--primary-darker);
}
.highlight-title-icon.points {

    background-image: none !important;


    background-color: var(--primary) !important;


    -webkit-mask-image: url('URL_IKONKI') !important;
    mask-image: url('URL_IKONKI') !important;


    -webkit-mask-size: contain !important;
    mask-size: contain !important;
    -webkit-mask-repeat: no-repeat !important;
    mask-repeat: no-repeat !important;
    -webkit-mask-position: center !important;
    mask-position: center !important;
}
*/

.wme-addons-report-link {
    box-sizing: border-box;
    width: 100%;
    min-height: 44px;
    margin: 3px 0;
    padding: 6px 12px;

    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;

    border: 3px solid var(--primary);
    border-radius: 12px;
    background: color-mix(in srgb, var(--primary) 10%, transparent);
    color: var(--content_p1) !important;

    font-size: 14px;
    text-decoration: none !important;
    cursor: pointer;
    user-select: none;

    transition:
        border-color 0.15s ease,
        background-color 0.15s ease,
        box-shadow 0.15s ease,
        transform 0.1s ease;
}

.wme-addons-report-link:hover {
    background: color-mix(in srgb, var(--primary) 16%, transparent);
    box-shadow: 0 0 5px var(--primary);
}

.wme-addons-report-link:active {
    transform: scale(0.99);
}
.wme-addons-report-link:focus,
.wme-addons-report-link:focus-visible {
    outline: none !important;
    box-shadow: none !important;
}
.wme-addons-report-link-title {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    font-size: 14px;
}

.wme-addons-report-link-title > i {
    width: 22px;
    text-align: center;
    font-size: 16px;
}

.wme-addons-report-link > i {
    font-size: 13px;
    opacity: 0.6;
}

.wme-addons-feature-button:hover {
    background: rgba(255, 0, 0, 0.16);
    box-shadow: 0 0 5px #d32f2f;
}

.wme-addons-feature-button.wme-addons-feature-enabled:hover {
    background: rgba(26, 153, 92, 0.16);
    box-shadow: 0 0 5px #1a995c;
}

/* --- DARK MODE CSS START --- */
[wz-theme="dark"] {
--alarming: #ff9090;
--alarming_variant: #ff9090;
--always_white: #fefefe;
--always_black: #010101;
--always_dark: #1b1e24;
--always_dark_background_default: #1b1e24;
--always_dark_background_variant: #010101 !important;
--always_dark_content_default: #e7e9ec;
--always_dark_content_p1: #d4d6da;
--always_dark_content_p2: #b8bbbE;
--always_dark_inactive: #565a5f;
--always_dark_surface_default: #3d4144;
--background_default: #1b1e24 !important;
--background_modal: rgba(33,34,37,0.6);
--background_table_overlay: rgba(145,150,157,0.6);
--background_variant: #010101 !important;
--brand_carpool: #1fe493;
--brand_waze: #34cefe;
--cautious: #fbe255;
--cautious_variant: #ffc500;
--content_default: #e7e9ec;
--content_p1: #d4d6da;
--content_p2: #b8bbbe;
--content_p3: #91969d;
--disabled_text: #73777e;
--hairline: #565a5f;
--hairline_strong: #73777e;
--handle: #d4d6da;
--hint_text: #91969d;
--ink_elevation: #e7e9ec;
--ink_on_primary: #fefefe !important;
--ink_on_primary_focused: hsla(0,0%,99%,0.12) !important;
--ink_on_primary_hovered: hsla(0,0%,99%,0.04) !important;
--ink_on_primary_pressed: hsla(0,0%,99%,0.1) !important;
--leading_icon: #73777e;
--on_primary: #1b1e24;
--promotion_variant: #c189fe;
--report_chat: #1fe493;
--report_closure: #fdb97e;
--report_crash: #d4d6da;
--report_gas: #1cab51;
--report_hazard: #ffc500;
--report_jam: #ff5353;
--report_place: #c189fe;
--report_police: #1bb4fe;
--safe: #1fe493;
--safe_variant: #1fe493;
--separator_default: #3d4144;
--shadow_default: #010101;
--surface_alt: var(--primary-darker, #19437d) !important;
--surface_default: #3d4144;
--surface_variant: #3d4144;
--surface_variant_blue: #1b3a51;
--surface_variant_green: #204330;
--surface_variant_yellow: #4e431e;
--surface_variant_orange: #4d352d;
--surface_variant_red: #472a2d;
--surface_variant_purple: #3e295c;
background-color: var(--background_default);
color: var(--content_default);
color-scheme: dark;
}
#logo-waze-dark {
    height: 24px;
    width: auto;
    display: block;
    width: 175px;
}
[wz-theme="dark"] #logo-waze-dark {
    filter: invert(1);
}

[wz-theme="dark"] .menu--eBus8
{
background-color: var(--background_default);
}

[wz-theme="dark"] .leaflet-control-copyright {
    background-color: var(--background_default) !important;
    color: var(--content_p2) !important;
}
[wz-theme="dark"] .leaflet-control-zoom, [wz-theme="dark"] .leaflet-control-zoom a {
    background-color: var(--background_default) !important;
    border: 1px solid var(--hairline) !important;
    color: var(--primary-darker) !important;
}
 [wz-theme="dark"] .leaflet-control-zoom a:hover
{
background-color: #25282e !important;
}
[wz-theme="dark"] .issuesTrackerFooter--aPynT, [wz-theme="dark"] loadSection--ccfnj { background-color: var(--background_default)}
[wz-theme="dark"] body { background-color: var(--background_default); color: var(--content_p1); }
[wz-theme="dark"] .tab-content, [wz-theme="dark"] .layer-switcher .menu { background: var(--background_default); }
[wz-theme="dark"] h1, [wz-theme="dark"] h2, [wz-theme="dark"] h3, [wz-theme="dark"] h4, [wz-theme="dark"] h5, [wz-theme="dark"] h6, [wz-theme="dark"] .h1, [wz-theme="dark"] .h2, [wz-theme="dark"] .h3, [wz-theme="dark"] .h4, [wz-theme="dark"] .h5, [wz-theme="dark"] .h6 { color: var(--content_p1) !important; }
[wz-theme="dark"] .label-text { color: var(--content_p1) !important; }
[wz-theme="dark"] .mteListViewFooter--u_CxF, [wz-theme="dark"] .wz-map-ol-footer { background: var(--background_default); }
[wz-theme="dark"] a, [wz-theme="dark"] a.wz-map-black-link, [wz-theme="dark"] .wz-map-ol-control-span-mouse-position, [wz-theme="dark"] .wz-map-ol-control-attribution { color: var(--content_p1); }
[wz-theme="dark"] #sidebar .nav-tabs { background: var(--background_default); }
[wz-theme="dark"] #sidebar .nav-tabs li.active a { background: var(--always_dark_surface_default); }
[wz-theme="dark"] .nav>li>a:hover { background: var(--always_dark_inactive); }
[wz-theme="dark"] #sidebar .nav-tabs li a { color: var(--content_p1); }
[wz-theme="dark"] .issues-tracker-wrapper .issues-tracker-footer { background: var(--background_default); }
[wz-theme="dark"] #sidepanel-routespeeds, [wz-theme="dark"] #routespeeds-passes-label { color: var(--content_p1) !important; }
[w-theme="dark"] .waze-btn.waze-btn-blue { color: white !important; }
[wz-theme="dark"] input[type=text], [wz-theme="dark"] input[type=email], [wz-theme="dark"] input[type=number], [wz-theme="dark"] input[type=password], [wz-theme="dark"] select, [wz-theme="dark"] button, [wz-theme="dark"] textarea, [wz-theme="dark"] .form-control { color: var(--content_p2) !important; }
[wz-theme="dark"] .tts-playback .tippy-box[data-theme=tts-playback-tooltip] { background: var(--background_default); box-shadow: rgb(213, 215, 219) 0px 0px 0px 1px; }
[wz-theme="dark"] #environmentSelect, [wz-theme="dark"] .leaflet-control-layers-expanded { background-color: var(--background_default) !important; color: var(--content_p1); }
[wz-theme="dark"] .problem-edit .section .title { background-color: var(--always_dark_inactive); color: var(--content_p1); border-bottom: 1px solid var(--always_dark_surface_default); border-top: 1px solid var(--always_dark_surface_default); }
[wz-theme="dark"] .issue-panel-header .sub-title-and-actions { color: var(--content_p2); }
[wz-theme="dark"] .conversation-view .comment-list { border: 1px solid var(--always_dark_surface_default); }
[wz-theme="dark"] #filter-panel-region .issue-tracker-date-range-picker { background-color: black !important; }
[wz-theme="dark"] .container--wzXTu, [wz-theme="dark"] #filter-panel-region { background: var(--background_default); }
[wz-theme="dark"] #filter-panel-region { border: 1px solid var(--always_dark_surface_default); }
[wz-theme="dark"] [class^="container"]::after { background: var(--always_dark_surface_default); height: 2px; }
[wz-theme="dark"] [class^="changesLogContainer"] { background: var(--background_default); }
[wz-theme="dark"] .online-editors-bubble { --wz-button-background-color: var(--always_dark_surface_default); --wz-button-border: var(--always_dark_surface_default); }
[wz-theme="dark"] .online-editors-bubble:hover { --wz-button-background-color: var(--always_dark_inactive); --wz-button-border: var(--always_dark_surface_default); }
[wz-theme="dark"] .navigation-point-actions>wz-button { --wz-button-background-color: var(--always_dark_surface_default); --wz-button-border: var(--always_dark_surface_default); }
[wz-theme="dark"] .disallow-connections, [wz-theme="dark"] .allow-connections { --wz-button-background-color: var(--always_dark_surface_default); }
[wz-theme="dark"] [class^="bordered"] * { background-color: var(--background_default); }
[wz-theme="dark"] #sidebar .direction-lanes-edit input[name=laneCount] { background-color: black !important; }
[wz-theme="dark"] .lt-add-lanes.fwd, [wz-theme="dark"] .lt-add-lanes.rev { border: 1px solid #ffffff !important; color: var(--content_p2) !important; }
[wz-theme="dark"] .turn-angle-icon:after { filter: invert(1); }
[wz-theme="dark"] .nav-history-container, [wz-theme="dark"] .nav-history-container > div { background-color: var(--background_default) !important; }
[wz-theme="dark"] .history-header { background-color: var(--always_dark_background_default) !important; }
[wz-theme="dark"] .history-section { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .history-item-location { color: var(--content_p1) !important; }
[wz-theme="dark"] .history-item-time { color: var(--content_p2) !important; }
[wz-theme="dark"] .history-item-coords { color: var(--content_p3) !important; }
[wz-theme="dark"] .history-item:hover { background-color: var(--always_dark_background_default); }
[wz-theme="dark"] .history-item.current { background-color:rgb(0, 0, 0) !important; }
[wz-theme="dark"] [class*="header--"] {background-color: var(--background_default) !important;}
[wz-theme="dark"] .nav-history-container > div > b, [wz-theme="dark"] .nav-history-container > div > ul { color: var(--content_p1) !important; }
[wz-theme="dark"] .nav-tabs>li.active>a { background-color: var(--always_dark_inactive) !important; color: var(--content_p1) !important; }
[wz-theme="dark"] .s-button.s-button--mercury { background-color: var(--always_dark_surface_default); }
[wz-theme="dark"] #wpeWKT { background-color: var(--background_default) !important; box-shadow: var(--always_dark_inactive) 5px 5px 10px 4px !important; }
[wz-theme="dark"] #recent-edits .recent-edits-list .recent-edits-load-more { background-color: var(--background_default) !important; }
[wz-theme="dark"] .modal-content { background-color: var(--background_default) !important; border: 1px solid #999 !important; }
[wz-theme="dark"] .restriction-editing-region .restriction-editing-section .restriction-editing-container { background-color: var(--always_dark_surface_default); }
[wz-theme="dark"] .form-control { background: var(--always_dark_surface_default); }
[wz-theme="dark"] .timeframe-hours-controls { --background_variant: var(--always_dark_inactive); }
[wz-theme="dark"] .restriction-editing-region .timeframe-editing-region .timeframe-section-dates .datepicker { color: black !important; }
[wz-theme="dark"] .restrictions-summary .restrictions-table tr { background: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .restrictions-summary .restrictions-table th { background: var(--always_dark_inactive) !important; }
[wz-theme="dark"] .restrictions-summary .restriction-list-item:hover td { background: var(--always_dark_inactive) !important; }
[wz-theme="dark"] .turn-instructions-panel .exit-signs, [wz-theme="dark"] .turn-instructions-panel .turn-instructions, [wz-theme="dark"] .turn-instructions-panel .towards-instructions { background: var(--always_dark_surface_default); }
[wz-theme="dark"] .turn-instructions-panel .exit-sign-item, [wz-theme="dark"] .turn-instructions-panel .turn-instruction-item { background: var(--always_dark_surface_default); border: 1px dashed var(--always_dark_inactive); }
[wz-theme="dark"] .wz-tooltip-content-holder { background-color: var(--background_default); }
[wz-theme="dark"] .daterangepicker { background-color: var(--background_default) !important; border: 1px solid black; }
[wz-theme="dark"] .daterangepicker .calendar-table { background-color: var(--background_default); }
[wz-theme="dark"] .daterangepicker td.off { background-color: var(--background_default); color: var(--content_p1); }
[wz-theme="dark"] .daterangepicker td.active { background-color: #357ebd !important; }
[wz-theme="dark"] .daterangepicker .available { background-color: var(--always_dark_surface_default); }
[wz-theme="dark"] .daterangepicker td.today { background-color: var(--always_dark_surface_default); border: 2px solid var(--safe); }
[wz-theme="dark"] .daterangepicker .calendar-table .next span, [wz-theme="dark"] .daterangepicker .calendar-table .prev span { border: solid var(--content_p1); border-width: 0 2px 2px 0; }
/*
[wz-theme="dark"] .house-number-marker { background: var(--background_default) !important; }
[wz-theme="dark"] .house-numbers-layer .house-number .content .input-wrapper { background-color: var(--background_default) !important; }
*/
[wz-theme="dark"] #urceDiv { background-color: var(--background_default) !important; box-shadow: 5px 5px 10px black !important; }
[wz-theme="dark"] .urceDivCloseButton { background-color: var(--surface_default) !important; box-shadow: 5px 5px 10px black !important; }
[wz-theme="dark"] .btn.btn-default { color: var(--content_p1); background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] #sidepanel-urc-e #panel-urce-comments .URCE-openLink { color: var(--content_p3) !important; }
[wz-theme="dark"] .URCE-span { color: var(--content_p1); }
[wz-theme="dark"] .urceToolsButton { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] #zoomOutLink1, [wz-theme="dark"] #zoomOutLink2, [wz-theme="dark"] #zoomOutLink3 { color: var(--content_p1) !important; }
[wz-theme="dark"] #map-viewport-overlay { background-color: var(--background_default); }
[wz-theme="dark"] #sidebar .overlay.editingDisabled { background-color: black; }
[wz-theme="dark"] .notifications-empty-container .centered-content .text, [wz-theme="dark"] .notification-content-container .notification-content-text-container .body { color: var(--content_p1) !important; }
[wz-theme="dark"] .city-name-marker, [wz-theme="dark"] #edit-panel .city-feature-editor .feature-editor-header { background-color: var(--background_default); }
[wz-theme="dark"] .city-name-marker:hover, [wz-theme="dark"] .city-name-marker.selected { color: black; }
[wz-theme="dark"] #WMEPH_services { background-color: white; }
[wz-theme="dark"] #WMEPH_banner .banner-row.gray { color: var(--content_p1) !important; background-color: var(--surface_default) !important; }
[wz-theme="dark"] #wmeph-hours-list { color: var(--content_p1) !important; background-color: var(--background_default) !important; }
[wz-theme="dark"] #WMEPH_banner .wmeph-btn { background-color: var(--background_default) !important; }
[wz-theme="dark"] .lock-edit-view>wz-label { background-color: var(--background_default); }
[wz-theme="dark"] .cs-group-label { color: var(--content_p1) !important; }
[wz-theme="dark"] .closure, [wz-theme="dark"] .closure-node-item { background: var(--background_default) !important; }
[wz-theme="dark"] .closure-item .dates { color: var(--content_p1) !important; }
[wz-theme="dark"] [class^="welcome_popup_container"] { background-color: var(--background_default); }
[wz-theme="dark"] [class^="welcome_popup_image"] { filter: invert(87%); }
[wz-theme="dark"] #map-message-container .snapshot-message .snapshot-mode-message { background: var(--background_default) !important; }
[wz-theme="dark"] #WWSU-Container, [wz-theme="dark"] .WWSU-script-item, [wz-theme="dark"] #WWSU-script-update-info { background-color: var(--background_default) !important; }
[wz-theme="dark"] .tb-tabContainer, [wz-theme="dark"] .tb-tab-tab { background-color: var(--background_default) !important; }
[wz-theme="dark"] .tb-tab-tab>img { filter: invert(100%); }
[wz-theme="dark"] .tb-feature-label-image { filter: invert(87%); }
[wz-theme="dark"] .ToolboxMeasurementTool { background-color: var(--background_default) !important; }
[wz-theme="dark"] #Country, [wz-theme="dark"] #State, [wz-theme="dark"] #City, [wz-theme="dark"] #Street { color: var(--content_p1) !important; }
[wz-theme="dark"] .ui-dialog-buttonset>button { background-color: var(--background_default) !important; color: var(--content_p1) !important; }
[wz-theme="dark"] .ui-widget-content, [wz-theme="dark"] .ui-state-default, [wz-theme="dark"] .ui-widget-content .ui-state-default, [wz-theme="dark"] .ui-widget-header .ui-state-default { color: var(--content_p1) !important; background: rgba(32, 33, 36, 0.60) !important; }
[wz-theme="dark"] .ui-widget-content a { color: var(--content_p1) !important; }
[wz-theme="dark"] .ui-widget-header, [wz-theme="dark"] #WMETB_NewVersionPanel { color: var(--content_p1) !important; background: var(--background_default) !important; }
[wz-theme="dark"] .ui-button.ui-widget.ui-state-default.ui-corner-all.ui-button-icon-only.ui-dialog-titlebar-close { background-color: var(--background_default) !important; color: var(--content_p1) !important; border: 1px solid var(--always_dark_inactive) !important; }
[wz-theme="dark"] .ui-widget-overlay { background: black !important; }
[wz-theme="dark"] #header { background-color: var(--background_default); }
[wz-theme="dark"] #header .user-headline .header-info { background-color: var(--always_dark_surface_default); }
[wz-theme="dark"] #recent-edits .recent-edits-list .recent-edits-list-header { background-color: var(--background_default); }
[wz-theme="dark"] #recent-edits .recent-edits-list .recent-edits-list-items .transaction-header { background-color: var(--always_dark_surface_default); }
[wz-theme="dark"] #recent-edits .recent-edits-list .recent-edits-list-items .transaction-header.active, [wz-theme="dark"] #recent-edits .recent-edits-list .recent-edits-list-items .transaction-header:hover { background-color: var(--always_dark_background_default); }
[wz-theme="dark"] #recent-edits .recent-edits-list .recent-edits-list-items .transaction-content { background-color: var(--always_black); }
[wz-theme="dark"] .type-icon { filter: invert(100%); }
[wz-theme="dark"] .map .leaflet-tile-pane { filter: grayscale(100%) brightness(0.8) contrast(160%) invert(77%); }
[wz-theme="dark"] #recent-edits .recent-edits-map-polygon { fill: white; }
[wz-theme="dark"] .sandbox .links a { color: var(--content_p1); }
[wz-theme="dark"] .sandbox .welcome-container { background-color: var(--background_default); }
[wz-theme="dark"] .list-item-card-title { color: var(--content_p1) !important; }
[wz-theme="dark"] .list-item-card wz-caption { color: var(--content_p2) !important; }
[wz-theme="dark"] .table-striped>tbody>tr:nth-of-type(odd) { background-color: var(--always_dark_surface_default); }
[wz-theme="dark"] .table-hover>tbody>tr:hover { background-color: var(--always_dark_inactive); }
[wz-theme="dark"] #outRSExpr { color: var(--content_p2); }
[wz-theme="dark"] #RSoperations>button, [wz-theme="dark"] #RSselection>button, [wz-theme="dark"] #btnRSSave { color: white !important; }
[wz-theme="dark"] .popup-pannel-trigger-class-FilterUR, [wz-theme="dark"] .popup-pannel-contents-closed-class-FilterUR, [wz-theme="dark"] .popup-pannel-contents-open-class-FilterUR, [wz-theme="dark"] .popup-pannel-trigger-class-FilterMP, [wz-theme="dark"] .popup-pannel-contents-closed-class-FilterM, [wz-theme="dark"] .popup-pannel-contents-open-class-FilterMP, [wz-theme="dark"] .popup-pannel-trigger-class-FilterMC, [wz-theme="dark"] .popup-pannel-contents-closed-class-FilterMC, [wz-theme="dark"] .popup-pannel-contents-open-class-FilterMC, [wz-theme="dark"] .popup-pannel-trigger-class-FilterPUR, [wz-theme="dark"] .popup-pannel-contents-closed-class-FilterPUR, [wz-theme="dark"] .popup-pannel-contents-open-class-FilterPUR { color: black !important; }
[wz-theme="dark"] .urt-table { color: var(--content_p1); }
[wz-theme="dark"] .urt-table thead, [wz-theme="dark"] .urt-table thead a, [wz-theme="dark"] .urt-table thead a:hover { color: black !important; }
[wz-theme="dark"] .urt-bg-highlighted, [wz-theme="dark"] .urt-bg-highlighted a, [wz-theme="dark"] .urt-bg-highlighted a:hover { color: black !important; }
[wz-theme="dark"] .urt-bg-ifollow { color: var(--content_p1); background-color: var(--always_dark_inactive) !important; }
[wz-theme="dark"] .urt-bg-selected, [wz-theme="dark"] .urt-bg-selected a, [wz-theme="dark"] .urt-bg-selected a:hover { color: black !important; }
[wz-theme="dark"] .urt-bg-newcomments { color: black !important; }
[wz-theme="dark"] #urt-a-export>img, [wz-theme="dark"] #urt-a-export-csv>img { filter: invert(100%); }
[wz-theme="dark"] #urt-progressBarInfo { color: black !important; }
[wz-theme="dark"] .wmeac-closuredialog, [wz-theme="dark"] .wmeac-closuredialog h1, [wz-theme="dark"] #wmeac-csv-closures-log:before, [wz-theme="dark"] #wmeac-csv-closures-preview:before { background-color: var(--background_default) !important; }
[wz-theme="dark"] .wmeac-closuredialog, [wz-theme="dark"] .wmeac-tab-pane, [wz-theme="dark"] .wmeac-nav-tabs>li>a, [wz-theme="dark"] .wmeac-nav-tabs>li:not(.active)>a, [wz-theme="dark"] #wmeac-csv-closures-preview, [wz-theme="dark"] #wmeac-csv-closures-log { border: 1px solid black !important; }
[wz-theme="dark"] .wmeac-nav-tabs>li:not(.active)>a { background-color: var(--always_dark_inactive) !important; }
[wz-theme="dark"] .wmeac-closuredialog button { background-color: var(--always_dark_inactive) !important; }
[wz-theme="dark"] .uroAlerts * { background-color: var(--background_default) !important; }
[wz-theme="dark"] #_tabURs, [wz-theme="dark"] #_tabMPs, [wz-theme="dark"] #_tabMCs, [wz-theme="dark"] #_tabRTCs, [wz-theme="dark"] #_tabRAs, [wz-theme="dark"] #_tabPlaces, [wz-theme="dark"] #_tabMisc, [wz-theme="dark"] #uroDiv { background-color: var(--background_default) !important; }
[wz-theme="dark"] #uroCommentCount>div { color: black !important; filter: invert(1); }
[wz-theme="dark"] #uroDiv { box-shadow: 5px 5px 10px black !important; }
[wz-theme="dark"] #gmPopupContainer { background-color: var(--background_default) !important; }
[wz-theme="dark"] .secondary-toolbar .toolbar-button { background-color: var(--background_default) !important; }
[wz-theme="dark"] #wecm-time-history-table { background: var(--always_dark_background_default); border: 1px solid var(--always_dark_inactive) !important; }
[wz-theme="dark"] #wecm-time-history-table table { background: var(--always_dark_background_default); color: white; border-collapse: collapse; }
[wz-theme="dark"] #wecm-time-history-table thead { background: var(--always_dark_inactive) !important; color: white !important; border-bottom: 1px solid var(--always_dark_inactive) !important; }
[wz-theme="dark"] #wecm-time-history-table th, [wz-theme="dark"] #wecm-time-history-table td { border-bottom: 1px solid var(--always_dark_inactive) !important; color: white !important; }
[wz-theme="dark"] #wecm-time-history-table tbody tr { background: var(--always_dark_background_default) !important; }
[wz-theme="dark"] #wecm-time-history-table tbody tr:nth-child(odd) { background: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] #wecm-time-history-table tbody tr:hover > td, [wz-theme="dark"] #wecm-time-history-table tbody tr:hover > th { background: var(--always_dark_inactive) !important; cursor: pointer; }
[wz-theme="dark"] #wecm-time-history-table .wecm-delete-session-btn { color: white !important; border: 1px solid var(--always_dark_surface_default) !important; transition: background 0.2s ease; }
[wz-theme="dark"] .wecm-total-summary { background: var(--always_dark_surface_default) !important; color: white !important; border: 1px solid var(--always_dark_inactive) !important; box-shadow: 0 1px 3px rgba(255, 255, 255, 0.1) !important; }
[wz-theme="dark"] #wecm-save-time-btn, [wz-theme="dark"] #wecm-clear-history-btn { color: white !important; }
[wz-theme="dark"] #wecm-count { color: var(--content_p1) !important; }
[wz-theme="dark"] #waze-logo {filter: invert(100%);}
[wz-theme="dark"] .external-provider-action { --wz-button-background-color: var(--always_dark_surface_default); }
[wz-theme="dark"] .aliases .alias-item-actions { --wz-button-background-color: var(--always_dark_surface_default); }
[wz-theme="dark"] .direction-lanes .lane-instruction .drawing .letter-circle { background-color: var(--background_default) !important; }
[wz-theme="dark"] #wmesct-container .ts-control, [wz-theme="dark"] .ts-control input, [wz-theme="dark"] .ts-dropdown { color: var(--content_p1) !important; }
[wz-theme="dark"] #wmesct-container .ts-dropdown { background-color: var(--background_default) !important; }
[wz-theme="dark"] .wmesct-clear-cities-button, [wz-theme="dark"] .waze-btn.waze-btn-green { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] #wmesct-container .ts-dropdown .option.active { background-color: black !important; }
[wz-theme="dark"] #WMEFUzoom, [wz-theme="dark"] #WMEFUzoom_zoomin, [wz-theme="dark"] #WMEFUzoom_zoomout { background-color: var(--background_default) !important; }
[wz-theme="dark"] #OpenLayers_Control_PanZoomBar_ZoombarOpenLayers_Map_136, [wz-theme="dark"] #WMEFUzoom_OpenLayers_Map_136 { background-color: var(--background_default) !important; }
[wz-theme="dark"] #abAlerts, [wz-theme="dark"] #abAlerts #header, [wz-theme="dark"] #abAlerts #content { background-color: var(--background_default) !important; box-shadow: black 5px 5px 10px !important; border-color: black !important; }
[wz-theme="dark"] #abAlertTickBtn { background-color: #3c4043 !important; }
[wz-theme="dark"] #RAUtilWindow, [wz-theme="dark"] #SSUtilWindow { background-color: var(--background_default) !important; }
[wz-theme="dark"] #rotationAmount, [wz-theme="dark"] #shiftAmount { color: white !important; }
[wz-theme="dark"] .e50 fieldset legend, [wz-theme="dark"] .e50 li a:hover, [wz-theme="dark"] .e50 li a.noaddress:hover { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .wme-ui-panel-container, [wz-theme="dark"] .wme-ui-close-panel, [wz-theme="dark"] .e50 li a.noaddress, [wz-theme="dark"] .e50 .wme-ui-body { background-color: var(--background_default) !important; }
[wz-theme="dark"] .wme-ui-close-panel:after { filter: invert(1.0); }
[wz-theme="dark"] legend { color: var(--content_p1) !important; }
[wz-theme="dark"] .waze-btn.waze-btn-white { background-color: var(--background_default) !important; }
[wz-theme="dark"] #edit-panel .control-label, [wz-theme="dark"] .edit-panel .control-label { color: var(--content_p1) !important; }
[wz-theme="dark"] #oslDragBar { background-color: var(--background_default) !important; box-shadow: black 5px 5px 10px !important; }
[wz-theme="dark"] #oslWindow { box-shadow: black 5px 5px 10px !important; border: 1px solid black !important; }
[wz-theme="dark"] #oslOSLDiv { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] #oslSelect, [wz-theme="dark"] #oslSegGeoUIDiv { background-color: var(--background_default) !important; }
[wz-theme="dark"] #oslGazTagsDiv, [wz-theme="dark"] #oslMLCDiv { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .geometries-cb-label { color: var(--content_p1) !important; }
[wz-theme="dark"] #routeTest>p>b { color: white !important; }
[wz-theme="dark"] a#goroutes { color: var(--content_p1) !important; }
[wz-theme="dark"] #routeTest a.step:hover { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] #routeTest p.route { background-color: var(--background_default) !important; }
[wz-theme="dark"] a.step span { color: white !important; }
[wz-theme="dark"] #routeTest a.step { color: var(--content_p1) !important; }
[wz-theme="dark"] c2821834349>input:disabled+label, [wz-theme="dark"] .c2821834349>input:disabled+label { color: var(--content_p1) !important; }
[wz-theme="dark"] .c3584528711>span, [wz-theme="dark"] .c2952996808, [wz-theme="dark"] .c2821834349>input:checked+label { background-color: var(--background_default) !important; }
[wz-theme="dark"] .c3336571891>span { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .c2821834349>label { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .c3210313671>button:disabled { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .tg .tg-header { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .ls-Wrapper { background-color: var(--background_default) !important; }
[wz-theme="dark"] .ls-Options-Dropdown-Menu { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .ls-Options-Dropdown-Menu li:hover, [wz-theme="dark"] .ls-Options-Menu:hover { background-color: var(--always_dark_inactive) !important; border: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .ls-Button { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] label.ls-Attr-Label { color: black; }
[wz-theme="dark"] a#lsConnectionStatus { background-color: var(--always_dark_inactive) !important; }
[wz-theme="dark"] .btn.btn-primary { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .wmech_closurebutton.wmech_presetdeletebutton { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .wmech_closurebutton.wmech_presetsavebutton { background-color: var(--background_default) !important; }
[wz-theme="dark"] .wmech-alert { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .nav-tabs>li>a:hover { background-color: var(--always_dark_inactive) !important; }
[wz-theme="dark"] #wmech_mteradiosdiv { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] div[id^="wmech_presetrow"] input[type="text"], [wz-theme="dark"] #wmech-settings-boxes input, [wz-theme="dark"] #wmech-settings-boxes #wmech_settingcustomcs { color: var(--content_p2) !important; }
[wz-theme="dark"] #uroAlerts, [wz-theme="dark"] #content { background-color: var(--background_default) !important; }
[wz-theme="dark"] wz-image-chip img { filter: invert(100%); }
[wz-theme="dark"] #WazeBarSettings, [wz-theme="dark"] .flex-column, [wz-theme="dark"] #Wazebar { background-color: var(--background_default) !important; color: var(--content_p2) !important; }
[wz-theme="dark"] #WazeBarAddCustomLink { background-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] #WazeBarSettings label, [wz-theme="dark"] .WazeBarText { color: var(--content_p2) !important; }
[wz-theme="dark"] #WazeBarSettings input[type='number'], [wz-theme="dark"] #WazeBarSettings input[type='text'], [wz-theme="dark"] #WazeBarSettings textarea, [wz-theme="dark"] #colorPickerForumFont, [wz-theme="dark"] #colorPickerWikiFont { background-color: var(--background_default) !important; border: 1px solid var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .styled-select, [wz-theme="dark"] .state-header { background: var(--always_dark_inactive) !important; }
[wz-theme="dark"] #WazeBarFavorites { background: var(--always_dark_inactive) !important; }
[wz-theme="dark"] .favorite-item, [wz-theme="dark"] .favorite-item a { background: var(--always_dark_surface_default) !important; color: var(--content_p2) !important; }
[wz-theme="dark"] #WazeBarFavoritesAddContainer input { background-color: var(--background_default) !important; }
[wz-theme="dark"] #WazeBarAddFavorite { background-color: var(--always_dark_surface_default) !important; border: 2px solid var(--always_dark_inactive) !important; }
[wz-theme="dark"] #WazeBarAddFavorite:hover { color: var(--content_p1) !important; background-color: var(--background_default) !important; border-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] #WazeBarAddCustomLink:hover { color: var(--content_p1) !important; background-color: var(--always_dark_inactive) !important; border-color: var(--always_dark_surface_default) !important; }
[wz-theme="dark"] .favorite-item i, [wz-theme="dark"] .custom-item i { color: var(--content_p1) !important; }
[wz-theme="dark"] .custom-item, [wz-theme="dark"] .custom-item a { background: var(--always_dark_inactive) !important; color: var(--content_p2) !important; }
[wz-theme="dark"] #editing-activity .mercury-bg { opacity: .03; }
[wz-theme="dark"] .wz-chat-header-btn { filter: invert(1); }
[wz-theme="dark"] .wz-chat-header-btn .icon:hover { background-color: white !important; }


/* numery domów zostają w jasnym wyglądzie (bez dark mode) */
[wz-theme="dark"] .house-number-marker {
--content_default: #202124;
--content_p1: #3c4043;
--content_p2: #5f6368;
--content_p3: #80868b;
--background_default: #ffffff !important;
--background_variant: #f2f4f7 !important;
--surface_default: #ffffff;
--hairline: #e8eaed;
color: var(--content_p1);
color-scheme: light;
}

/* --- DARK MODE CSS END --- */


        .wme-addons-feature-button {
            box-sizing: border-box;
            width: 100%;
            min-height: 44px;

            margin: 3px 0;
            padding: 6px 12px;

            display: flex;
            align-items: center;
            justify-content: space-between;

            gap: 12px;

            border: 3px solid #d32f2f;
            border-radius: 12px;

            background: rgba(255,0,0,0.1);
            color: var(--content_p1);

            cursor: pointer;
            user-select: none;

            transition:
                border-color 0.15s ease,
                background-color 0.15s ease,
                box-shadow 0.15s ease,
                transform 0.1s ease;
        }


        .wme-addons-feature-button:active {
            transform: scale(0.99);
        }

        .wme-addons-feature-button-title {
            display: flex;
            align-items: center;

            gap: 10px;
            min-width: 0;
            font-size: 14px;
        }

        .wme-addons-feature-button-title > i:first-child {
            width: 22px;

            text-align: center;
            font-size: 16px;
        }

        .wme-addons-feature-button-title .lock-help {
            width: auto;

            margin-left: 2px;
            font-size: 13px;
        }

        .wme-addons-feature-button-status {
            flex-shrink: 0;
            min-width: 33px;
            padding: 2px;
            border-radius: 8px;
            text-align: center;
            font-size: 10px;
            font-weight: bold;
            background: #d32f2f;
            color: #ffffff;
        }

        .wme-addons-feature-button.wme-addons-feature-enabled {
            border-color: #1a995c;
            background: rgba(26,153,92,0.1)
        }

        .wme-addons-feature-button.wme-addons-feature-enabled
        .wme-addons-feature-button-status {
            background: #1a995c;
        }


/* --- PANELS (theme row + speed colors) --- */
.wme-addons-panel {
    box-sizing: border-box;
    padding: 10px;
    border: 2px solid color-mix(in srgb, var(--content_p3) 45%, transparent);
    border-radius: 12px;
    background: rgba(128, 128, 128, 0.1);
}

.wme-addons-theme-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 15px;
    margin-bottom: 10px;
}

/* speed rows */
#speed-list > div {
    box-sizing: border-box;
    height: 30px;
    padding: 0 8px !important;
    border: 1px solid transparent !important;
    border-radius: 8px !important;
    background: transparent !important;
    transition: background-color 0.15s ease, border-color 0.15s ease;
}
#speed-list > div:hover {
    background: rgba(128, 128, 128, 0.14) !important;
}

/* "Others" row (first) */
#speed-list > div:first-child {
    border: 1px solid var(--primary) !important;
    background: color-mix(in srgb, var(--primary) 10%, transparent) !important;
}

#speed-list > div:first-child:hover {
    background: color-mix(in srgb, var(--primary) 16%, transparent) !important;
}

/* color swatches */
#speed-config-container input[type="color"]::-webkit-color-swatch-wrapper { padding: 0; }
#speed-config-container input[type="color"]::-webkit-color-swatch {
    border: 1px solid var(--content_p3);
    border-radius: 4px;
}
#speed-config-container input[type="color"]::-moz-color-swatch {
    border: 1px solid var(--content_p3);
    border-radius: 4px;
}

/* delete X */
#speed-config-container .btn-del-speed {
    width: 22px;
    height: 22px;
    min-height: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    display: flex;
    align-items: center;
    justify-content: center;
    line-height: 1 !important;
    font-size: 14px;
    color: var(--content_p3) !important;
    transition: color 0.15s ease;
}

#speed-config-container .btn-del-speed:hover {
    color: #d32f2f !important;
}

#speed-config-container .btn-del-speed:focus,
#speed-config-container .btn-del-speed:focus-visible {
    outline: none !important;
    box-shadow: none !important;
}

/* + Add Speed */
#speed-config-container > button {
    box-sizing: border-box;
    width: 100%;
    min-height: 34px;
    margin-top: 8px !important;
    padding: 4px 12px;

    border: 2px solid var(--content_p3) !important;
    border-radius: 8px;
    background: var(--background_default) !important;
    color: var(--content_p1) !important;

    font-size: 12px !important;
    cursor: pointer;

    transition:
        border-color 0.15s ease,
        background-color 0.15s ease,
        transform 0.1s ease;
}

#speed-config-container > button:hover {
    border-color: var(--primary) !important;
    background: color-mix(in srgb, var(--primary) 10%, var(--background_default)) !important;
}

#speed-config-container > button:active {
    transform: scale(0.99);
}

#speed-config-container > button:focus,
#speed-config-container > button:focus-visible {
    outline: none !important;
    box-shadow: none !important;
}



/* --- THEME MODE SWITCH --- */

.wme-addons-theme-switch {
    position: relative;
    display: block;
    width: 76px;
    height: 38px;
    flex-shrink: 0;
    cursor: pointer;
    margin: 0;
}

.wme-addons-theme-switch input {
    position: absolute;
    opacity: 0;
    width: 0;
    height: 0;
}

.wme-addons-theme-slider {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    border: 2px solid var(--content_p3);
    padding: 4px;
    box-sizing: border-box;

    background: rgba(255, 207, 0, 0.2);
    border-radius: 999px;

    transition:
        background 0.3s ease,
        box-shadow 0.3s ease;
}

.wme-addons-theme-icon {
    display: flex;
    align-items: center;
    justify-content: center;

    width: 30px;
    height: 30px;

    border-radius: 50%;

    background: #ffb217;
    color: #ffffff;

    font-size: 17px;

    transform: translateX(0);

    transition:
        transform 0.3s ease,
        background 0.3s ease,
        color 0.3s ease;
}

/* DARK MODE */

.wme-addons-theme-switch input:checked + .wme-addons-theme-slider {
    background: rgba(18, 68, 184, 0.2);
}

.wme-addons-theme-switch input:checked + .wme-addons-theme-slider .wme-addons-theme-icon {
    background: #1244b8;
    color: #ffffff;

    transform: translateX(34px);
}

/* HOVER */

.wme-addons-theme-switch:hover .wme-addons-theme-slider {
    filter: brightness(1.05);
}

.wme-addons-theme-switch:hover .wme-addons-theme-icon {
    transform: translateX(0) scale(1.05);
}

.wme-addons-theme-switch:hover input:checked + .wme-addons-theme-slider .wme-addons-theme-icon {
    transform: translateX(34px) scale(1.05);
}



.default-button-color
{
     padding:2px 6px;
     cursor:pointer;
     font-size:12px;
     height: 31px;
     box-sizing: border-box;
     border: 2px solid var(--content_p3);
     border-radius: 8px;
     background: var(--background_default);
     transition: border-color 0.15s ease, background-color 0.15s ease;
     color: var(--content_p1);
}
.default-button-color:hover
{
     border: 2px solid var(--primary);
     background: color-mix(in srgb, var(--primary) 10%, var(--background_default));
}

`;
        document.head.appendChild(style);

        const siteStyle = document.createElement('style');
        siteStyle.id = 'wme-addons-site-styles';
        siteStyle.textContent = `
#sidebar {
    overflow: hidden !important;
}

#sidebar,
#sidebar .tab-content,
#sidebar .tab-pane,
#sidebar #edit-panel,
#sidebar .side-panel-section {
    scrollbar-width: thin;                                   /* Firefox */
    scrollbar-color: var(--content_p1) transparent;             /* Firefox */
}

/* Chrome, Edge, Opera, Safari */
#sidebar ::-webkit-scrollbar {
    width: 8px;
    height: 8px;
}

#sidebar ::-webkit-scrollbar-track {
    background: transparent;
    border-radius: 999px;
}

#sidebar ::-webkit-scrollbar-thumb {
    background-color: var(--content_p1);
    border-radius: 999px;
    border: 2px solid transparent;
    background-clip: padding-box;
    transition: background-color 0.2s ease;
}

#sidebar ::-webkit-scrollbar-thumb:hover {
    background-color: var(--always_dark_content_default);
    border: 1px solid transparent;
    background-clip: padding-box;
}

#sidebar ::-webkit-scrollbar-corner {
    background: transparent;
}

.counter--ZcIEX {
background: var(--wz-chip-checked-background-color) !important;
}
/*
.list-item-card-icon {
background: var(--primary);
}
*/
.list-item-card-icon-yellow-500
{
background-color: #ffc400;
}
.list-item-card-icon-orange-500 {
background-color: #fd804b;
}
.list-item-card-icon-red-500 {
background-color: #ff5252;
}
.titleWithIcon--Bxgz8>div:first-child {
background: var(--primary) !important;
}

wz-user-box wz-caption {
color: var(--primary) !important;
}
.container--wzXTu
{
display: none !important;
}

.leaflet-control-copyright a,.header-info a {
    color: var(--primary-darker) !important;
}
.leaflet-container .leaflet-control.leaflet-control-layers input[type=checkbox]:checked+span::before
{
background-color: var(--primary-darker) !important;
border-color: var(--primary-darker) !important;
}
.leaflet-container .leaflet-control.leaflet-control-layers label>span::before
{
background-color: var(--background_default) !important;
border-color: var(--content_p2) !important;
}
.autocomplete--Od4Qq
{
    margin-top: 4px;
    }

`;
        document.head.appendChild(siteStyle);
        siteStyle.disabled = !masterEnabled;
    }

let originalWazeLogo = null;

function replaceWazeLogo() {
    if (!masterEnabled) return;

    const oldLogo = document.querySelector('img[slot="product-icon"][src*="waze-map-editor"]');
    if (oldLogo && !document.getElementById('logo-waze-dark')) {
        const newLogo = document.createElement('img');
        newLogo.id = 'logo-waze-dark';
        newLogo.slot = 'product-icon';
        newLogo.src = 'https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/files/logo-waze.png';
        oldLogo.parentNode.replaceChild(newLogo, oldLogo);
        originalWazeLogo = oldLogo;
    }
}

function restoreWazeLogo() {
    const newLogo = document.getElementById('logo-waze-dark');
    if (newLogo && originalWazeLogo) newLogo.parentNode.replaceChild(originalWazeLogo, newLogo);
}

function applyMasterAppearance() {
    const root = document.documentElement;
    const siteStyle = document.getElementById('wme-addons-site-styles');
    if (siteStyle) siteStyle.disabled = !masterEnabled;

    const profileItem = document.getElementById('wme-addons-profile-container');
    if (profileItem) profileItem.style.display = masterEnabled ? '' : 'none';

    if (masterEnabled) {
        restoreColorFromStorage();
        initCssVariables();
        replaceWazeLogo();
    } else {
        ['--primary', '--primary_variant', '--primary-darker', '--wz-chip-checked-background-color']
            .forEach(name => root.style.removeProperty(name));
        root.removeAttribute('wz-theme');
        restoreWazeLogo();
        document.getElementById('wme-addons-country-warning')?.remove();
    }
    syncChatIframes();
}

addStyles();
restoreColorFromStorage();
setTimeout(replaceWazeLogo, 300);

    function shiftGeometry(points, distance, isLeft) {
        if (!isLeft) distance = -distance;
        const shiftedPoints = [];

        for (let i = 0; i < points.length; i++) {
            let pCurrent = points[i];
            let v1 = null;
            let v2 = null;

            if (i > 0) {
                let pPrev = points[i - 1];
                let dx = pCurrent.x - pPrev.x;
                let dy = pCurrent.y - pPrev.y;
                let len = Math.sqrt(dx * dx + dy * dy);
                if (len !== 0) v1 = { x: -dy / len, y: dx / len };
            }

            if (i < points.length - 1) {
                let pNext = points[i + 1];
                let dx = pNext.x - pCurrent.x;
                let dy = pNext.y - pCurrent.y;
                let len = Math.sqrt(dx * dx + dy * dy);
                if (len !== 0) v2 = { x: -dy / len, y: dx / len };
            }

            let finalNormal;
            if (v1 && v2) {
                let avgX = (v1.x + v2.x) / 2;
                let avgY = (v1.y + v2.y) / 2;
                let avgLen = Math.sqrt(avgX * avgX + avgY * avgY);
                finalNormal = { x: avgX / avgLen, y: avgY / avgLen };
            } else if (v1) {
                finalNormal = v1;
            } else if (v2) {
                finalNormal = v2;
            } else {
                finalNormal = { x: 0, y: 0 };
            }

            shiftedPoints.push(new OpenLayers.Geometry.Point(
                pCurrent.x + finalNormal.x * distance,
                pCurrent.y + finalNormal.y * distance
            ));
        }
        return shiftedPoints;
    }

    function isSegmentInPoland(seg) {
        const streetId = seg.attributes.primaryStreetID;
        const cached = polandByStreet.get(streetId);
        if (cached !== undefined) return cached;
        try {
            const addr = wmeSDK.DataModel.Segments.getAddress({ segmentId: seg.attributes.id });
            const abbr = addr?.country?.abbr;
            if (abbr && streetId > 0) polandByStreet.set(streetId, abbr === 'PL');
            return abbr === 'PL';
        } catch (e) {
            return false;
        }
    }
    function isPoland() {
        const c = getCurrentCountrySafe();
        if (c && c.abbr) return c.abbr === 'PL';
        return lastKnownCountryAbbr === 'PL';
    }

    function getIconPositions(points, step) {
    if (!points || points.length < 2) return [];

    const lengths = [];
    let total = 0;
    for (let i = 0; i < points.length - 1; i++) {
        const dx = points[i + 1].x - points[i].x;
        const dy = points[i + 1].y - points[i].y;
        const len = Math.sqrt(dx * dx + dy * dy);
        lengths.push(len);
        total += len;
    }
    if (total === 0) return [];

    function pointAt(dist) {
        let acc = 0;
        for (let i = 0; i < lengths.length; i++) {
            if (acc + lengths[i] >= dist || i === lengths.length - 1) {
                const t = lengths[i] === 0 ? 0 : (dist - acc) / lengths[i];
                return new OpenLayers.Geometry.Point(
                    points[i].x + (points[i + 1].x - points[i].x) * t,
                    points[i].y + (points[i + 1].y - points[i].y) * t
                );
            }
            acc += lengths[i];
        }
        return null;
    }

    const mid = total / 2;
    const distances = [mid];
    for (let k = 1; mid - k * step >= step * 0.5; k++) {
        distances.push(mid - k * step);
        distances.push(mid + k * step);
    }

    return distances.map(pointAt).filter(Boolean);
}

    let lastKnownCountryAbbr = null;
    let lastKnownCountryName = null;

    function getCurrentCountrySafe() {
        try {
            return wmeSDK.DataModel.Countries.getTopCountry() || null;
        } catch (e) {
            return null;
        }
    }

function showCountryWarning(fromName, toName) {
    const old = document.getElementById('wme-addons-country-warning');
    if (old) old.remove();

    const DURATION = 5000;
    const ANIM = 350;

    if (!document.getElementById('wme-addons-country-warning-style')) {
        const st = document.createElement('style');
        st.id = 'wme-addons-country-warning-style';
        st.textContent = `
            @keyframes wmeAddonsWarnIn {
                0%   { opacity: 0; transform: translate(-50%, -30px) scale(0.9); }
                60%  { opacity: 1; transform: translate(-50%, 6px) scale(1.02); }
                100% { opacity: 1; transform: translate(-50%, 0) scale(1); }
            }
            @keyframes wmeAddonsWarnOut {
                0%   { opacity: 1; transform: translate(-50%, 0) scale(1); }
                100% { opacity: 0; transform: translate(-50%, -30px) scale(0.9); }
            }
            @keyframes wmeAddonsWarnPulse {
                0%, 100% { transform: scale(1); }
                50%      { transform: scale(1.18); }
            }
            #wme-addons-country-warning.wme-warn-in {
                animation: wmeAddonsWarnIn ${ANIM}ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
            }
            #wme-addons-country-warning.wme-warn-out {
                animation: wmeAddonsWarnOut ${ANIM}ms ease-in forwards;
            }
            #wme-addons-country-warning .wme-warn-icon {
                animation: wmeAddonsWarnPulse 1s ease-in-out infinite;
            }
        `;
        document.head.appendChild(st);
    }

    const box = document.createElement('div');
    box.id = 'wme-addons-country-warning';
    box.className = 'wme-warn-in';
    box.style.cssText = `
        position: fixed;
        top: 70px;
        left: 50%;
        transform: translateX(-50%);
        overflow: hidden;
        background: var(--background_default);
        color: var(--content_p1);
        border: 2px solid #ffc400;
        border-radius: 10px;
        font-size: 14px;
        cursor: pointer;
        z-index: 9999999;
        box-shadow: 0px 0px 40px 5px rgba(0, 0, 0, 1);
    `;

    box.innerHTML = `
        <div style="display:flex; align-items:center; gap:12px; padding:10px 16px;">
            <i class="fa fa-exclamation-triangle wme-warn-icon" style="font-size:22px; color:#ffc400;"></i>
            <div>
                <strong>Country changed</strong><br>
                ${fromName} → <b>${toName}</b>
            </div>
        </div>
        <div style="height:4px; width:100%; background:rgba(128,128,128,0.25);">
            <div class="wme-addons-country-warning-bar" style="
                height:100%;
                width:100%;
                background:#ffc400;
                transition:width ${DURATION}ms linear;
            "></div>
        </div>
    `;

    let closing = false;
    function closeBox() {
        if (closing) return;
        closing = true;
        box.classList.remove('wme-warn-in');
        box.classList.add('wme-warn-out');
        setTimeout(() => box.remove(), ANIM);
    }

    box.onclick = closeBox;
    document.body.appendChild(box);

    const bar = box.querySelector('.wme-addons-country-warning-bar');
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            bar.style.width = '0%';
        });
    });

    setTimeout(closeBox, DURATION);
}

    function checkCountryChange() {
        const c = getCurrentCountrySafe();

        if (!c || !c.abbr) return;

        const enabled = masterEnabled && readFlag(COUNTRY_WARNING_STORAGE_KEY);

        if (enabled && lastKnownCountryAbbr && lastKnownCountryAbbr !== c.abbr) {
            showCountryWarning(lastKnownCountryName || lastKnownCountryAbbr, c.name || c.abbr);
        }

        lastKnownCountryAbbr = c.abbr;
        lastKnownCountryName = c.name;
    }

    function shouldHighlight(seg) {
        const attr = seg.attributes;
        const required = getRequiredLock(attr);
        if (required === null) return false;

        const rank = attr.rank ?? 0;
        const lock = attr.lockRank ?? (rank === 1 || rank === 2 ? rank : 0);

        return lock < required && isSegmentInPoland(seg);
    }
        function getSpeedConfig() {
        const saved = localStorage.getItem(SPEED_CONFIG_STORAGE_KEY);
        if (saved) return JSON.parse(saved);

        const defaults = [];
        const colors = ['#ff0000', '#ff4500', '#ff8c00', '#ffd700', '#adff2f', '#00ff00', '#00fa9a', '#00ffff', '#00bfff', '#0000ff', '#8a2be2', '#a020f0', '#ff00ff', '#ff1493'];
        for (let i = 1; i <= 14; i++) {
            defaults.push({ speed: i * 10, color: colors[(i - 1) % colors.length] });
        }
        return defaults;
    }

    function saveSpeedConfig(config) {
        localStorage.setItem(SPEED_CONFIG_STORAGE_KEY, JSON.stringify(config));
    }

    // ---------- OPEN SETTINGS TAB ----------
    function getUserscriptsNavItem() {
        return document.querySelector('wz-navigation-item[data-for="userscript_tab"]');
    }

    function isUserscriptsTabOpen() {
        const item = getUserscriptsNavItem();
        if (!item) return false;
        return item.hasAttribute('selected') && item.getAttribute('selected') !== 'false';
    }

    function openAddonsSettingsTab() {
        if (!isUserscriptsTabOpen()) {
            const navItem = getUserscriptsNavItem();
            if (navItem) {
                const navButton = navItem.shadowRoot?.querySelector('button.navigation-button') || navItem;
                navButton.click();
            }
        }

        let tries = 0;
        const tryOpen = () => {
            tries++;
            const paneActive = addonsTabPane && addonsTabPane.isConnected &&
                (addonsTabPane.classList.contains('active') || addonsTabPane.getClientRects().length > 0);
            if (paneActive) return;

            if (isUserscriptsTabOpen() && addonsTabLabel && addonsTabLabel.isConnected) {
                addonsTabLabel.click();
            }

            if (tries < 20) setTimeout(tryOpen, 300);
        };
        setTimeout(tryOpen, 150);
    }

    // ---------- SETTINGS TAB ----------
    function constructSettings() {
        if (!wmeSDK) return;

        wmeSDK.Sidebar.registerScriptTab().then(({ tabLabel, tabPane }) => {
            tabLabel.innerText = 'WME Addons';
            tabLabel.title = 'WME Addons Settings';
            addonsTabLabel = tabLabel;
            addonsTabPane = tabPane;

            tabPane.innerHTML = '<div id="addons-settings"></div>';
            const scriptContentPane = $('#addons-settings');

            scriptContentPane.append('<h2 style="margin-top:0;">WME Addons</h2>');
            scriptContentPane.append(`<p>Version: ${SCRIPT_VERSION} · by <a class="wme-addons-author-link" href="https://www.waze.com/pl/user/editor/miodeq" target="_blank" rel="noopener noreferrer">Miodeq</a></p>`);

            const settingsDiv = $('<div style="margin-top:10px;"></div>');

            // --- Theme Settings Row (Color + Dark Mode) ---
            const themeSettingsRow = $('<div class="wme-addons-panel wme-addons-theme-row"></div>');

            const colorGroup = $('<div style="display:flex; align-items:center; gap:8px;"></div>');
            //colorGroup.append('<strong style="font-size:13px;">Theme</strong>');

            const currentColor = localStorage.getItem(COLOR_STORAGE_KEY) || DEFAULT_COLOR;
            const colorInput = $(`<input type="color" id="wme-addons-color-picker" value="${currentColor}" style="width:38px; height:38px; cursor:pointer; border:none; background:none;">`);
            const resetButton = $('<button type="button" class="default-button-color">Default</button>');

            colorInput.on('input', () => {
                applyThemeColor(colorInput.val(), 'settings');
            });

            resetButton.on('click', () => {
                applyThemeColor(DEFAULT_COLOR, 'settings');
                colorInput.val(DEFAULT_COLOR);
            });

            colorGroup.append(colorInput).append(resetButton);

            const darkGroup = $(`
    <label class="wme-addons-theme-switch">
        <input type="checkbox" id="dark-mode-toggle">
        <span class="wme-addons-theme-slider">
            <i class="fa fa-sun-o wme-addons-theme-icon"></i>
        </span>
    </label>
`);

            const darkModeCheckbox = darkGroup.find('#dark-mode-toggle');

            darkModeCheckbox.prop(
                'checked',
                localStorage.getItem(DARK_MODE_STORAGE_KEY) === 'true'
            );

            function updateThemeSwitchIcon() {
                const icon = darkGroup.find('.wme-addons-theme-icon');

                if (darkModeCheckbox.prop('checked')) {
                    icon.removeClass('fa-sun-o').addClass('fa-moon-o');
                } else {
                    icon.removeClass('fa-moon-o').addClass('fa-sun-o');
                }
            }

            updateThemeSwitchIcon();

            darkModeCheckbox.on('change', () => {
                applyDarkMode(darkModeCheckbox.prop('checked'), 'settings');
                updateThemeSwitchIcon();
            });

            themeSettingsRow.append(colorGroup).append(darkGroup);
            settingsDiv.append(themeSettingsRow);

            themeSettingsRow.append(colorGroup).append(darkGroup);
            settingsDiv.append(themeSettingsRow);

                        scriptContentPane.append(`
                <a class="wme-addons-report-link" style="margin:0 0 10px 0;"
                   href="https://github.com/miodeq-ofc/waze-addons/issues"
                   target="_blank" rel="noopener noreferrer">
                    <span class="wme-addons-report-link-title">
                        <i class="fa fa-bug"></i>
                        <span>Report bug / Suggestion</span>
                    </span>
                </a>
            `);


            settingsDiv.append('<h4>Settings</h4>');
            const toolboxDiv = $('<div style="margin-top:5px; display:flex; flex-direction:column; gap:6px;"></div>');


            const oppOverlayCheckbox = $(`
    <div
        id="opp-overlay-toggle"
        class="wme-addons-feature-button"
        role="checkbox"
        aria-checked="false"
        tabindex="0"
    >
        <div class="wme-addons-feature-button-title">
            <i class="fa fa-camera"></i>
            <span>Show Average Speed Camera</span>
        </div>

        <!--<div class="wme-addons-feature-button-status">OFF</div>-->
    </div>
`);

            const lockOverlayCheckbox = $(`
    <div
        id="lock-overlay-toggle"
        class="wme-addons-feature-button"
        role="checkbox"
        aria-checked="false"
        tabindex="0"
    >
        <div class="wme-addons-feature-button-title">
            <i class="fa fa-lock"></i>
            <span>Show Low Locks Segments</span>
            <i class="fa fa-question-circle lock-help">
               <span class="lock-help-tip">
                    <b>PL: Działa tylko w Polsce!</b><br>Podświetla segmenty, których poziom blokady jest niższy niż wymagany dla danego typu drogi. Kliknij przycisk strzałki w dodatkowym oknie WME Addons, aby naprawić wszystkie widoczne na mapie.
                    <hr/>
                    <b>EN: Works in Poland only!</b><br>Highlights segments whose lock level is lower than required for the given road type. Click the arrow button in the additional WME Addons window to fix all visible segments on the map.
               </span>

            </i>
        </div>

        <!--<div class="wme-addons-feature-button-status">OFF</div>-->
    </div>
`);
            const countryWarningCheckbox = $(`
    <div
        id="country-warning-toggle"
        class="wme-addons-feature-button"
        role="checkbox"
        aria-checked="false"
        tabindex="0"
    >
        <div class="wme-addons-feature-button-title">
            <i class="fa fa-globe"></i>
            <span>Country Change Warning</span>
        </div>
    </div>
`);
            const shieldOverlayCheckbox = $(`
    <div
        id="shield-overlay-toggle"
        class="wme-addons-feature-button"
        role="checkbox"
        aria-checked="false"
        tabindex="0"
    >
        <div class="wme-addons-feature-button-title">
            <i class="fa fa-shield"></i>
            <span>Show Road Shields</span>
        </div>
    </div>
`);
            const streetSearchCheckbox = $(`
    <div
        id="street-search-toggle"
        class="wme-addons-feature-button"
        role="checkbox"
        aria-checked="false"
        tabindex="0"
    >
        <div class="wme-addons-feature-button-title">
            <i class="fa fa-search"></i>
            <span>Highlight by Street Name</span>
        </div>
    </div>
`);

            const speedOverlayCheckbox = $(`
    <div
        id="speed-overlay-toggle"
        class="wme-addons-feature-button"
        role="checkbox"
        aria-checked="false"
        tabindex="0"
    >
        <div class="wme-addons-feature-button-title">
            <i class="fa fa-tachometer"></i>
            <span>Highlight Speed Limits</span>
        </div>

        <!--<div class="wme-addons-feature-button-status">OFF</div>-->
    </div>
`);

            const placeColorCheckbox = $(
    '<div id="place-color-toggle" class="wme-addons-feature-button" role="checkbox" aria-checked="false" tabindex="0">' +
    '<div class="wme-addons-feature-button-title">' +
    '<i class="fa fa-map-o"></i>' +
    '<span>Place Type Colorizer</span>' +
    '</div></div>'
);
            toolboxDiv.append(oppOverlayCheckbox);
            toolboxDiv.append(lockOverlayCheckbox);
            toolboxDiv.append(countryWarningCheckbox);
            toolboxDiv.append(shieldOverlayCheckbox);
            toolboxDiv.append(streetSearchCheckbox);
toolboxDiv.append(placeColorCheckbox);

            toolboxDiv.append(speedOverlayCheckbox);

            // hide div low locks on !Poland
            function updateLockButtonVisibility() {
                lockOverlayCheckbox.css('display', isPoland() ? '' : 'none');
            }

            updateLockButtonVisibility();
            setTimeout(updateLockButtonVisibility, 200);
            W.map.events.register("moveend", null, updateLockButtonVisibility);

            if (!document.getElementById('wme-addons-feature-button-style')) {
                const style = document.createElement('style');

                style.id = 'wme-addons-feature-button-style';

                document.head.appendChild(style);
            }


            function updateFeatureButtonState(button, enabled) {
                button
                    .prop('checked', enabled)
                    .attr('aria-checked', enabled ? 'true' : 'false')
                    .toggleClass('wme-addons-feature-enabled', enabled);

                button
                    .find('.wme-addons-feature-button-status')
                    .text(enabled ? 'ON' : 'OFF');
            }

            oppOverlayCheckbox.on('click', function (e) {

                if ($(e.target).closest('.lock-help').length) {
                    return;
                }

                const enabled = !$(this).prop('checked');

                updateFeatureButtonState($(this), enabled);

                $(this).trigger('change');
            });


            lockOverlayCheckbox.on('click', function (e) {

                if ($(e.target).closest('.lock-help').length) {
                    return;
                }

                const enabled = !$(this).prop('checked');

                updateFeatureButtonState($(this), enabled);

                $(this).trigger('change');
            });

            countryWarningCheckbox.on('click', function () {
                const enabled = !$(this).prop('checked');

                updateFeatureButtonState($(this), enabled);
                localStorage.setItem(COUNTRY_WARNING_STORAGE_KEY, enabled ? 'true' : 'false');
            });

            updateFeatureButtonState(
                countryWarningCheckbox,
                readFlag(COUNTRY_WARNING_STORAGE_KEY)
            );


            speedOverlayCheckbox.on('click', function () {

                const enabled = !$(this).prop('checked');

                updateFeatureButtonState($(this), enabled);

                $(this).trigger('change');
            });

            shieldOverlayCheckbox.on('click', function () {
                const enabled = !$(this).prop('checked');
                updateFeatureButtonState($(this), enabled);
                $(this).trigger('change');
            });

            updateFeatureButtonState(
                shieldOverlayCheckbox,
                readFlag(SHIELD_STORAGE_KEY)
            );

            streetSearchCheckbox.on('click', function () {
                const enabled = !$(this).prop('checked');
                updateFeatureButtonState($(this), enabled);
                $(this).trigger('change');
            });

            placeColorCheckbox.on('click', function () {
                const enabled = !$(this).prop('checked');
                updateFeatureButtonState($(this), enabled);
                $(this).trigger('change');
            });

            placeColorCheckbox.on('change', () => {
                PLACE_COLORS_ENABLED = placeColorCheckbox.prop('checked');
                localStorage.setItem(PLACE_COLORS_STORAGE_KEY, PLACE_COLORS_ENABLED ? 'true' : 'false');

                PAGE.SDK_INITIALIZED.then(() => {
                    initPlaceColors();
                });
            });

            updateFeatureButtonState(
                streetSearchCheckbox,
                readFlag(STREET_SEARCH_STORAGE_KEY)
            );

            updateFeatureButtonState(placeColorCheckbox, readFlag(PLACE_COLORS_STORAGE_KEY));




            const oppInitialState =
                  readFlag('wme-opp-overlay-enabled');

            const lockInitialState =
                  readFlag('wme-lock-overlay-enabled');

            const speedInitialState =
                  readFlag(SPEED_OVERLAY_STORAGE_KEY);

            updateFeatureButtonState(
                oppOverlayCheckbox,
                oppInitialState
            );

            updateFeatureButtonState(
                lockOverlayCheckbox,
                lockInitialState
            );

            updateFeatureButtonState(
                speedOverlayCheckbox,
                speedInitialState
            );




            const speedConfigContainer = $('<div id="speed-config-container" class="wme-addons-panel" style="display:none; margin-top:10px; font-size:12px;"></div>');
            toolboxDiv.append(speedConfigContainer);

            function renderSpeedConfig() {
                const config = getSpeedConfig();
                speedConfigContainer.empty();
                speedConfigContainer.append('<strong style="display:block; margin-bottom:5px;">Speed Colors:</strong>');
                const list = $('<div id="speed-list" style="display:flex; flex-direction:column; gap:4px;"></div>');
                speedConfigContainer.append(list);

                const othersColor = localStorage.getItem(SPEED_OTHERS_COLOR_STORAGE_KEY) || '#000000';
                const othersRow = $(`<div style="display:flex; align-items:center; gap:5px; justify-content:space-between; background:rgba(0,0,0,0.2); padding:2px 5px; border-radius:4px; border: 1px solid var(--primary);">
                    <span style="font-weight:bold;">Others</span>
                    <input type="color" value="${othersColor}" style="width:25px; height:20px; border:none; background:none; cursor:pointer;">
                </div>`);

                othersRow.find('input').on('input', function() {
                    localStorage.setItem(SPEED_OTHERS_COLOR_STORAGE_KEY, $(this).val());
                    if (window.SPEED_LAYER_INSTANCE) scheduleJob(scanJobs.speed);
                });
                list.append(othersRow);

                config.forEach((item, index) => {
                    const row = $(`<div style="display:flex; align-items:center; gap:5px; justify-content:space-between; background:rgba(0,0,0,0.1); padding:2px 5px; border-radius:4px;">
                        <span style="width: 65px">${item.speed} km/h</span>
                        <input type="color" value="${item.color}" style="width:25px; height:20px; border:none; background:none; cursor:pointer;">
                        <button type="button" class="btn-del-speed" style="color:red; border:none; background:none; cursor:pointer; font-weight:bold;">✕</button>
                    </div>`);

                    row.find('input').on('input', function() {
                        config[index].color = $(this).val();
                        saveSpeedConfig(config);
                        if (window.SPEED_LAYER_INSTANCE) scheduleJob(scanJobs.speed);
                    });

                    row.find('.btn-del-speed').on('click', function() {
                        config.splice(index, 1);
                        saveSpeedConfig(config);
                        renderSpeedConfig();
                        if (window.SPEED_LAYER_INSTANCE) scheduleJob(scanJobs.speed);
                    });
                    list.append(row);
                });

                const addBtn = $('<button type="button" style="margin-top:8px; width:100%; cursor:pointer; font-size:11px;">+ Add Speed</button>');
                addBtn.on('click', () => {
                    const newSpeed = prompt("Enter speed (km/h):", "100");
                    if (newSpeed && !isNaN(newSpeed)) {
                        config.push({ speed: parseInt(newSpeed), color: '#ffffff' });
                        saveSpeedConfig(config);
                        renderSpeedConfig();
                        if (window.SPEED_LAYER_INSTANCE) scheduleJob(scanJobs.speed);
                    }
                });
                speedConfigContainer.append(addBtn);
            }

            speedOverlayCheckbox.on('change', () => {
                const isEnabled = speedOverlayCheckbox.prop('checked');
                localStorage.setItem(SPEED_OVERLAY_STORAGE_KEY, isEnabled ? 'true' : 'false');
                speedConfigContainer.toggle(isEnabled);

                if (isEnabled) {
                    renderSpeedConfig();
                    PAGE.SDK_INITIALIZED.then(() => {
                        initSpeedOverlay();
                    });
                } else {
                    if (window.SPEED_LAYER_INSTANCE) {
                        window.SPEED_LAYER_INSTANCE.removeAllFeatures();
                    }
                }
            });

            const isSpeedEnabled = readFlag(SPEED_OVERLAY_STORAGE_KEY);
            speedOverlayCheckbox.prop('checked', isSpeedEnabled);
            if (isSpeedEnabled) {
                speedConfigContainer.show();
                renderSpeedConfig();
                PAGE.SDK_INITIALIZED.then(() => {
                    initSpeedOverlay();
                });
            }




            if (!window.COUNTRY_WARNING_EVENTS_REGISTERED) {
                checkCountryChange();
                W.map.events.register("moveend", null, checkCountryChange);
                window.COUNTRY_WARNING_EVENTS_REGISTERED = true;
            }


            settingsDiv.append(toolboxDiv);


            const OPP_STORAGE_KEY = 'wme-opp-overlay-enabled';
            let OPP_ENABLED = readFlag(OPP_STORAGE_KEY);
            const LOCK_STORAGE_KEY = 'wme-lock-overlay-enabled';
            let LOCK_ENABLED = readFlag(LOCK_STORAGE_KEY);
            oppOverlayCheckbox.prop('checked', OPP_ENABLED);
            lockOverlayCheckbox.prop('checked', LOCK_ENABLED);

            const scanJobs = {
                opp: () => window.OPP_SCAN?.(),
                lock: () => window.LOCK_SCAN?.(),
                speed: () => window.SPEED_SCAN?.(),
                shield: () => window.SHIELD_SCAN?.(),
                street: () => window.STREET_SEARCH_SCAN?.()
            };

            function registerScanEvents() {
                if (window.SCAN_EVENTS_REGISTERED) return;
                window.SCAN_EVENTS_REGISTERED = true;

                const scanAll = () => Object.values(scanJobs).forEach(scheduleJob);
                W.map.events.register("moveend", null, scanAll);
                W.map.events.register("zoomend", null, scanAll);
                let firstLoadDrawn = false;
                wmeSDK.Events.on({
                    eventName: 'wme-map-data-loaded',
                    eventHandler: () => {
                        if (firstLoadDrawn) return;
                        firstLoadDrawn = true;
                        scanAll();
                    }
                });
            }

            // ---------- OPP Overlay Function ----------
            function initOPPOverlay() {
                if (!window.W || !W.map || !W.model) {
                    setTimeout(initOPPOverlay, 500);
                    return;
                }

                if (!OPP_ENABLED || !masterEnabled) {
                    window.OPP_LAYER_INSTANCE?.removeAllFeatures();
                    return;
                }

                if (!window.OPP_LAYER_INSTANCE) {
                    window.OPP_LAYER_INSTANCE = new OpenLayers.Layer.Vector("OPP Overlay Layer");
                    W.map.addLayer(window.OPP_LAYER_INSTANCE);
                }

                const layer = window.OPP_LAYER_INSTANCE;

     function scan() {
        if (!layer || !OPP_ENABLED || !masterEnabled) {
            layer?.removeAllFeatures();
            return;
        }

        layer.removeAllFeatures();

        const zoom = W.map.getZoom();
        const iconSize = zoom >= 17 ? 50 : 40;

        const segments = Object.values(W.model.segments.objects);
        const area = getDrawArea();
        const features = [];

        segments.forEach(seg => {
            const attr = seg.attributes;

            const isOPP =
                ((attr.fwdFlags === 1 || attr.fwdFlags === 5) && attr.fwdDirection) ||
                ((attr.revFlags === 1 || attr.revFlags === 5) && attr.revDirection);
            if (!isOPP) return;

            const geom = seg.getOLGeometry();
            if (!geom || !isInArea(geom, area)) return;
            const points = geom.getVertices();

            // LINES OPP
            const lineFeature = new OpenLayers.Feature.Vector(
                new OpenLayers.Geometry.LineString(points),
                null,
                { strokeColor: "#0000FF", strokeWidth: 15, strokeOpacity: 0.4, graphicZIndex: 3000 }
            );
            features.push(lineFeature);


            // IMG  OPP
            const step = Math.max(700, iconSize * 4 * W.map.getResolution());
            getIconPositions(points, step).forEach(pos => {
                const pointFeature = new OpenLayers.Feature.Vector(
                    pos,
                    null,
                    {
                        externalGraphic: "https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/files/opp.png",
                        graphicWidth: iconSize,
                        graphicHeight: iconSize,
                        graphicXOffset: -iconSize / 2,
                        graphicYOffset: -iconSize / 2,
                        graphicOpacity: 1,
                        graphicZIndex: 9999995
                    }
                );
                features.push(pointFeature);
            });
        });

        layer.addFeatures(features);
    }

    window.OPP_SCAN = scan;
    scan();
    registerScanEvents();
}


            let blinkingFeatures = [];

            function initLockOverlay() {
                if (!window.W || !W.map || !W.model) {
                    setTimeout(initLockOverlay, 500);
                    return;
                }

                if (!LOCK_ENABLED || !masterEnabled) {
                    if (window.LOCK_LAYER_INSTANCE) {
                        window.LOCK_LAYER_INSTANCE.removeAllFeatures();
                    }

                    if (window.LOCK_BLINK_ANIMATION) {
                        clearTimeout(window.LOCK_BLINK_ANIMATION);
                        window.LOCK_BLINK_ANIMATION = null;
                    }

                    return;
                }

                if (!window.LOCK_LAYER_INSTANCE) {
                    window.LOCK_LAYER_INSTANCE =
                        new OpenLayers.Layer.Vector("LOCK Overlay Layer");

                    W.map.addLayer(window.LOCK_LAYER_INSTANCE);
                }

                const layer = window.LOCK_LAYER_INSTANCE;

    function scan() {
        if (!layer || !LOCK_ENABLED || !masterEnabled) {
            layer?.removeAllFeatures();
            blinkingFeatures = [];
            return;
        }

        layer.removeAllFeatures();
        blinkingFeatures = [];

        const segments = Object.values(W.model.segments.objects);
        const area = getDrawArea();
        const features = [];

        segments.forEach(seg => {
            const geom = seg.getOLGeometry();

            if (!geom || !isInArea(geom, area)) return;

            if (!shouldHighlight(seg)) return;

            const points = geom.getVertices();

            if (!points || points.length < 2) return;

            const attr = seg.attributes;

            let lockValue = attr.lockRank;

            if (lockValue === null || lockValue === undefined) {
                const rank = attr.rank ?? 0;

                if (rank === 0) {
                    lockValue = 0;
                } else if (rank === 1) {
                    lockValue = 1;
                } else if (rank === 2) {
                    lockValue = 2;
                } else {
                    lockValue = 0;
                }
            }

            // more value road types
            const bigRoadTypes = [2, 3, 4, 6, 7];

            const shouldBlink =
                bigRoadTypes.includes(attr.roadType) &&
                lockValue === 0;

            // ==========================================
            // RED OVERLAY
            // ==========================================

            const lineFeature = new OpenLayers.Feature.Vector(
                new OpenLayers.Geometry.LineString(points),
                null,
                {
                    strokeColor: "#ff0000",
                    strokeWidth: 15,

                    strokeOpacity: 0.4,

                    graphicZIndex: 3000
                }
            );

            features.push(lineFeature);

            if (shouldBlink) {
                lineFeature.style.strokeOpacity = blinkOpacity();
                blinkingFeatures.push(lineFeature);
            }

            // ==========================================
            // ICON LOCK
            // ==========================================

            const zoom = W.map.getZoom();

            const iconSize = zoom >= 17 ? 50 : 40;

            const step = Math.max(300, iconSize * 4 * W.map.getResolution());

            getIconPositions(points, step).forEach(pos => {
                const pointFeature = new OpenLayers.Feature.Vector(
                    pos,
                    null,
                    {
                        externalGraphic:
                            "https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/files/lock.png",

                        graphicWidth: iconSize,
                        graphicHeight: iconSize,

                        graphicXOffset: -iconSize / 2,
                        graphicYOffset: -iconSize / 2,

                        graphicOpacity: 0.9,

                        graphicZIndex: 9999996
                    }
                );

                features.push(pointFeature);
            });
        });

        layer.addFeatures(features);
    }


    function blinkOpacity() {
        return Math.floor(Date.now() / 400) % 2 === 0 ? 0.4 : 0;
    }

    function animateBlink() {
        if (!LOCK_ENABLED || !masterEnabled || !layer) {
            window.LOCK_BLINK_ANIMATION = null;
            return;
        }


        const opacity = blinkOpacity();

        blinkingFeatures.forEach(feature => {
            if (feature.style && feature.style.strokeOpacity !== opacity) {
                feature.style.strokeOpacity = opacity;
                layer.drawFeature(feature);
            }
        });

        window.LOCK_BLINK_ANIMATION =
            setTimeout(animateBlink, 400 - (Date.now() % 400) + 5);
    }

    scan();


    window.LOCK_SCAN = scan;

    if (!window.LOCK_BLINK_ANIMATION) {
        animateBlink();
    }


    registerScanEvents();
}

        // ---------- Speed Overlay Function ----------
            function initSpeedOverlay() {
                if (!window.W || !W.map || !W.model) {
                    setTimeout(initSpeedOverlay, 500);
                    return;
                }

                const SPEED_ENABLED = masterEnabled && readFlag(SPEED_OVERLAY_STORAGE_KEY);
                if (!SPEED_ENABLED) {
                    if (window.SPEED_LAYER_INSTANCE) {
                        window.SPEED_LAYER_INSTANCE.removeAllFeatures();
                    }
                    return;
                }

                if (!window.SPEED_LAYER_INSTANCE) {
                    window.SPEED_LAYER_INSTANCE = new OpenLayers.Layer.Vector("Speed Overlay Layer");
                    W.map.addLayer(window.SPEED_LAYER_INSTANCE);
                }

                const layer = window.SPEED_LAYER_INSTANCE;

                function scan() {
                    const currentEnabled = masterEnabled && readFlag(SPEED_OVERLAY_STORAGE_KEY);
                    if (!layer || !currentEnabled) {
                        layer?.removeAllFeatures();
                        return;
                    }
                    layer.removeAllFeatures();

                    const zoom = W.map.getZoom();

                    let dynamicPixelOffset = 8;

                    if (zoom >= 18) {
                        dynamicPixelOffset = 12;
                    } else if (zoom <= 15) {
                        dynamicPixelOffset = 6;
                    } else {
                        dynamicPixelOffset = 8;
                    }

                    const coordinateOffset = dynamicPixelOffset * W.map.getResolution();
                    const config = getSpeedConfig();
                    const othersColor = localStorage.getItem(SPEED_OTHERS_COLOR_STORAGE_KEY) || '#000000';
                    const segments = Object.values(W.model.segments.objects);
                    const area = getDrawArea();
                    const colorBySpeed = new Map();
                    config.forEach(c => { if (!colorBySpeed.has(c.speed)) colorBySpeed.set(c.speed, c.color); });
                    const features = [];

                    segments.forEach(seg => {
                        const geom = seg.getOLGeometry();
                        if (!geom || !isInArea(geom, area)) return;
                        const points = geom.getVertices();
                        const attr = seg.attributes;

                        // FWD
                        if (attr.fwdDirection && attr.fwdMaxSpeed !== null && attr.fwdMaxSpeed !== undefined) {
                            const colorToUse = colorBySpeed.get(attr.fwdMaxSpeed) ?? othersColor;
                            const fwdPoints = shiftGeometry(points, coordinateOffset, false);
                            const fwdLine = new OpenLayers.Feature.Vector(
                                new OpenLayers.Geometry.LineString(fwdPoints),
                                null,
                                { strokeColor: colorToUse, strokeWidth: 3, strokeOpacity: 0.7, graphicZIndex: 3001 }
                            );
                            features.push(fwdLine);
                        }

                        // REV
                        if (attr.revDirection && attr.revMaxSpeed !== null && attr.revMaxSpeed !== undefined) {
                            const colorToUse = colorBySpeed.get(attr.revMaxSpeed) ?? othersColor;
                            const revPoints = shiftGeometry(points, coordinateOffset, true);
                            const revLine = new OpenLayers.Feature.Vector(
                                new OpenLayers.Geometry.LineString(revPoints),
                                null,
                                { strokeColor: colorToUse, strokeWidth: 3, strokeOpacity: 0.7, graphicZIndex: 3001 }
                            );
                            features.push(revLine);
                        }
                    });

                    layer.addFeatures(features);
                }

                window.SPEED_SCAN = scan;
                scan();
                registerScanEvents();
            }

            let SHIELD_ENABLED = readFlag(SHIELD_STORAGE_KEY);
            const SHIELD_RENDERER_URL = 'https://renderer-am.waze.com/renderer/v1/signs/';
            const shieldSizeCache = {};
            let shieldRescanTimer = null;

            function getShieldUrl(signType, signText) {
                return `${SHIELD_RENDERER_URL}${signType}?text=${encodeURIComponent(signText)}`;
            }

            function getShieldPositions(points, step, alongOffset, minEdge) {
                if (!points || points.length < 2) return [];

                const lengths = [];
                let total = 0;
                for (let i = 0; i < points.length - 1; i++) {
                    const dx = points[i + 1].x - points[i].x;
                    const dy = points[i + 1].y - points[i].y;
                    const len = Math.sqrt(dx * dx + dy * dy);
                    lengths.push(len);
                    total += len;
                }
                if (total === 0) return [];

                function pointAt(dist) {
                    let acc = 0;
                    for (let i = 0; i < lengths.length; i++) {
                        if (acc + lengths[i] >= dist || i === lengths.length - 1) {
                            const t = lengths[i] === 0 ? 0 : (dist - acc) / lengths[i];
                            return new OpenLayers.Geometry.Point(
                                points[i].x + (points[i + 1].x - points[i].x) * t,
                                points[i].y + (points[i + 1].y - points[i].y) * t
                            );
                        }
                        acc += lengths[i];
                    }
                    return null;
                }

                const half = total / 2;
                const edge = Math.min(minEdge, total * 0.2);
                const offset = Math.min(alongOffset, half - edge);
                const start = half + offset;

                const distances = [];
                for (let d = start; d >= edge; d -= step) distances.push(d);
                for (let d = start + step; d <= total - edge; d += step) distances.push(d);

                return distances.map(pointAt).filter(Boolean);
            }

            function getShieldRatio(url) {
                const cached = shieldSizeCache[url];
                if (cached) return cached.w / cached.h;
                if (cached === undefined) {
                    shieldSizeCache[url] = null;
                    const img = new Image();
                    img.onload = () => {
                        shieldSizeCache[url] = {
                            w: img.naturalWidth || 1,
                            h: img.naturalHeight || 1
                        };
                        clearTimeout(shieldRescanTimer);
                        shieldRescanTimer = setTimeout(() => window.SHIELD_SCAN?.(), 150);
                    };
                    img.onerror = () => { shieldSizeCache[url] = { w: 1, h: 1 }; };
                    img.src = url;
                }
                return 1;
            }

            function initShieldOverlay() {
                if (!window.W || !W.map || !W.model) {
                    setTimeout(initShieldOverlay, 500);
                    return;
                }

                if (!SHIELD_ENABLED || !masterEnabled) {
                    window.SHIELD_LAYER_INSTANCE?.removeAllFeatures();
                    return;
                }

                if (!window.SHIELD_LAYER_INSTANCE) {
                    window.SHIELD_LAYER_INSTANCE = new OpenLayers.Layer.Vector("Shield Overlay Layer");
                    W.map.addLayer(window.SHIELD_LAYER_INSTANCE);
                }

                const layer = window.SHIELD_LAYER_INSTANCE;

                function getSegmentShieldUrls(attr) {
                    const ids = [attr.primaryStreetID, ...(attr.streetIDs || [])];
                    const urls = [];

                    ids.forEach(id => {
                        if (!id) return;
                        const street = W.model.streets.objects[id];
                        if (!street) return;

                        const signType = street.attributes.signType;
                        const signText = street.attributes.signText;
                        if (signType == null || !signText) return;

                        const url = getShieldUrl(signType, signText);
                        if (!urls.includes(url)) urls.push(url);
                    });

                    return urls;
                }

                function scan() {
                    if (!layer || !SHIELD_ENABLED || !masterEnabled) {
                        layer?.removeAllFeatures();
                        return;
                    }

                    layer.removeAllFeatures();

                    const zoom = W.map.getZoom();
                    if (zoom < 15) return;

                    const iconHeight = zoom >= 17 ? 36 : 28;
                    const gap = 2;
                    const resolution = W.map.getResolution();
                    const features = [];
                    const shieldAlongPx = zoom >= 17 ? 70 : 55;
                    const shieldAlong = shieldAlongPx * resolution;

                    const area = getDrawArea();

                    Object.values(W.model.segments.objects).forEach(seg => {
                        const urls = getSegmentShieldUrls(seg.attributes);
                        if (urls.length === 0) return;

                        const geom = seg.getOLGeometry();
                        if (!geom || !isInArea(geom, area)) return;
                        const points = geom.getVertices();
                        if (!points || points.length < 2) return;

                        const segLen = geom.getLength();

                        const SHORT_SEGMENT_LIMIT = 200;
                        if (zoom < 17 && segLen < SHORT_SEGMENT_LIMIT) return;

                        const sizes = urls.map(url => ({
                            url,
                            width: Math.round(iconHeight * getShieldRatio(url))
                        }));
                        const totalWidth = sizes.reduce((sum, s) => sum + s.width, 0) + gap * (sizes.length - 1);

                        const step = Math.max(900, totalWidth * 5 * resolution);

                        getShieldPositions(points, step, shieldAlong, iconHeight * 0.6 * resolution).forEach(pos => {
                            let xStart = -totalWidth / 2;

                            sizes.forEach(s => {
                                features.push(new OpenLayers.Feature.Vector(
                                    pos.clone(),
                                    null,
                                    {
                                        externalGraphic: s.url,
                                        graphicWidth: s.width,
                                        graphicHeight: iconHeight,
                                        graphicXOffset: xStart,
                                        graphicYOffset: -iconHeight / 2,
                                        graphicOpacity: 1,
                                        graphicZIndex: 9999997
                                    }
                                ));
                                xStart += s.width + gap;
                            });
                        });
                    });

                    layer.addFeatures(features);
                }

                window.SHIELD_SCAN = scan;
                scan();

                registerScanEvents();
            }

            // ---------- Street Search ----------
            let STREET_SEARCH_ENABLED = readFlag(STREET_SEARCH_STORAGE_KEY);
            let streetSearchQuery = '';
            let streetSearchDebounce = null;
            // ---------- Place colors ----------
            let PLACE_COLORS_ENABLED = readFlag(PLACE_COLORS_STORAGE_KEY);

            const PLACE_COLOR_MAP = {
                SWAMP_MARSH:   '#9e5611',
                FARM:          '#2ecc40',
                FOREST_GROVE:  '#2ecc40',
                ISLAND:        '#2ecc40',
                NATURAL_FEATURES: '#2ecc40',
                PARK:          '#2ecc40',
                PLAYGROUND:    '#2ecc40',
//               PLAZA:         '#2ecc40',
                SEA_LAKE_POOL: '#1e90ff',
                RIVER_STREAM:  '#1e90ff',
                CANAL:         '#1e90ff',
                GAS_STATION:             '#a200eb',
                CHARGING_STATION:        '#a200eb',
                EV_CHARGING_STATION:     '#a200eb',
                GARAGE_AUTOMOTIVE_SHOP:  '#a200eb',
                CAR_WASH:                '#a200eb',
                CAR_REPAIR_SHOP:         '#a200eb',
                SCHOOL:             '#c2185b',
                COLLEGE_UNIVERSITY: '#c2185b',
                KINDERGARTEN:       '#c2185b',
                TRASH_AND_RECYCLING_FACILITIES: '#9e5611',
                PARKING_LOT:   'url(#wme-addons-parking-v3)'
            };

            function getVenuePlaceColor(venue) {
                const cats = venue.attributes.categories || [];
                for (const c of cats) {
                    if (PLACE_COLOR_MAP[c]) return PLACE_COLOR_MAP[c];
                }
                return null;
            }

            function getPlaceStyleEl() {
                let st = document.getElementById('wme-addons-place-style');
                if (!st) {
                    st = document.createElement('style');
                    st.id = 'wme-addons-place-style';
                    document.head.appendChild(st);
                }
                return st;
            }

            const VENUE_SHAPE_SEL = ':is(path,polygon,rect,circle,ellipse,line,polyline)';
            const VENUE_SVG_ATTR = 'data-wme-addons-venues-svg';

            const VENUE_LABEL_BG = true;
            const VENUE_LABEL_PATTERN_BG = '#4b5563';

            function isLightHexColor(hex) {
                const rgb = hexToRgb(hex || '');
                if (!rgb) return false;
                return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) > 165;
            }

            function markVenueSvg(svg) {
                if (!svg) return false;
                if (!svg.hasAttribute(VENUE_SVG_ATTR)) svg.setAttribute(VENUE_SVG_ATTR, '');
                return true;
            }

            function ensureParkingPattern(svg) {
                if (!svg || svg.querySelector('#wme-addons-parking-v3')) return;
                const NS = 'http://www.w3.org/2000/svg';

                let defs = svg.querySelector('defs');
                if (!defs) {
                    defs = document.createElementNS(NS, 'defs');
                    svg.insertBefore(defs, svg.firstChild);
                }

                const pattern = document.createElementNS(NS, 'pattern');
                pattern.setAttribute('id', 'wme-addons-parking-v3');
                pattern.setAttribute('patternUnits', 'userSpaceOnUse');
                pattern.setAttribute('width', '16');
                pattern.setAttribute('height', '16');
                pattern.setAttribute('patternTransform', 'rotate(60)');

                const asphalt = document.createElementNS(NS, 'rect');
                asphalt.setAttribute('width', '16');
                asphalt.setAttribute('height', '16');
                asphalt.setAttribute('fill', '#353536');

                const line = document.createElementNS(NS, 'rect');
                line.setAttribute('x', '0');
                line.setAttribute('width', '3');
                line.setAttribute('height', '16');
                line.setAttribute('fill', '#d1d5db');

                pattern.appendChild(asphalt);
                pattern.appendChild(line);
                defs.appendChild(pattern);
            }

            function getSelectedVenueIds() {
                const ids = new Set();
                try {
                    const sel = W.selectionManager.getSelectedDataModelObjects() || [];
                    sel.forEach(o => {
                        const id = o.getID ? o.getID() : o.attributes?.id;
                        if (id != null) ids.add(String(id));
                    });
                } catch (e) {}
                return ids;
            }

            const LABEL_RECT_ATTR = 'data-wme-addons-label-bg';
            let labelRectTimer = null;

            function getVenueLabelRoots() {
                const roots = [];
                try {
                    const layer = W.map.getLayerByUniqueName('landmarks');
                    const div = layer && layer.div;
                    if (div && div.querySelector('text')) roots.push(div);
                } catch (e) {}
                if (roots.length === 0 && W.map && W.map.div) roots.push(W.map.div);
                return roots;
            }

            function collectVenueLabelColors(selectedIds, searching) {
                const colors = new Map();

                Object.values(W.model.venues.objects).forEach(venue => {
                    if (selectedIds.has(String(venue.getID()))) return;

                    const geom = venue.getOLGeometry?.();
                    if (!geom || geom.CLASS_NAME === 'OpenLayers.Geometry.Point') return;

                    let fill = null;
                    if (searching && venueMatchesQuery(venue, streetSearchQuery)) fill = '#ffe600';
                    else if (PLACE_COLORS_ENABLED) fill = getVenuePlaceColor(venue);
                    if (!fill) return;

                    const name = (venue.attributes.name || '').trim();
                    if (!name) return;

                    const bg = fill.startsWith('url(') ? VENUE_LABEL_PATTERN_BG : fill;
                    if (!colors.has(name)) colors.set(name, bg);
                });

                return colors;
            }

            function paintVenueLabelRects() {
                if (!window.W || !W.map || !W.model || !W.model.venues) return;
                if (!VENUE_LABEL_BG || !masterEnabled) return;
                if (!PLACE_COLORS_ENABLED && !(STREET_SEARCH_ENABLED && streetSearchQuery)) return;

                const searching = STREET_SEARCH_ENABLED && !!streetSearchQuery;
                const colors = collectVenueLabelColors(getSelectedVenueIds(), searching);
                if (colors.size === 0) return;

                const NS = 'http://www.w3.org/2000/svg';
                let scanned = 0;
                let painted = 0;

                const toPaint = [];

                getVenueLabelRoots().forEach(root => {
                    root.querySelectorAll('text').forEach(textEl => {
                        scanned++;

                        const bg = colors.get((textEl.textContent || '').trim());
                        if (!bg) return;

                        let box;
                        try {
                            box = textEl.getBBox();
                        } catch (e) {
                            return;
                        }
                        if (!box || box.width <= 0 || box.height <= 0) return;

                        toPaint.push({ textEl, box, bg });
                    });
                });

                toPaint.forEach(({ textEl, box, bg }) => {
                        const parent = textEl.parentNode;
                        if (!parent) return;

                        let rect = textEl.previousElementSibling;
                        if (!rect || !rect.hasAttribute(LABEL_RECT_ATTR)) {
                            rect = document.createElementNS(NS, 'rect');
                            rect.setAttribute(LABEL_RECT_ATTR, '');
                            parent.insertBefore(rect, textEl);
                        }

                        const pad = 1.5;

                        rect.setAttribute('x', String(box.x - pad));
                        rect.setAttribute('y', String(box.y - pad));
                        rect.setAttribute('width', String(box.width + pad * 2));
                        rect.setAttribute('height', String(box.height + pad * 2));
                        rect.setAttribute('rx', '2');
                        rect.setAttribute('ry', '2');
                        rect.setAttribute('fill', bg);
                        rect.setAttribute('fill-opacity', '1');
                        rect.setAttribute('stroke', 'none');
                        rect.setAttribute('pointer-events', 'none');

                        const transform = textEl.getAttribute('transform');
                        if (transform) rect.setAttribute('transform', transform);
                        else rect.removeAttribute('transform');

                        textEl.style.setProperty('fill', isLightHexColor(bg) ? '#101010' : '#ffffff', 'important');
                        textEl.style.setProperty('fill-opacity', '1', 'important');
                        textEl.style.setProperty('stroke', 'none', 'important');

                        painted++;
                });

                if (painted === 0) {
                    console.debug('[WME Addons] tło nazw: <text> znalezione =', scanned, ', dopasowane do nazw miejsc =', painted);
                }
            }

            function clearVenueLabelRects() {
                clearTimeout(labelRectTimer);
                getVenueLabelRoots().forEach(root => {
                    root.querySelectorAll(`[${LABEL_RECT_ATTR}]`).forEach(rect => {
                        const textEl = rect.nextElementSibling;
                        if (textEl) ['fill', 'fill-opacity', 'stroke'].forEach(p => textEl.style.removeProperty(p));
                        rect.remove();
                    });
                });
            }

            function scheduleLabelRects() {
                clearTimeout(labelRectTimer);
                labelRectTimer = setTimeout(paintVenueLabelRects, 120);
            }

            function registerLabelRectEvents() {
                if (window.LABEL_RECT_EVENTS_REGISTERED) return;
                window.LABEL_RECT_EVENTS_REGISTERED = true;

                W.map.events.register('moveend', null, scheduleLabelRects);
                W.map.events.register('zoomend', null, scheduleLabelRects);
                wmeSDK.Events.on({ eventName: 'wme-map-data-loaded', eventHandler: scheduleLabelRects });

                try {
                    W.selectionManager.events.register('selectionchanged', null, scheduleLabelRects);
                } catch (e) {}
            }

            function applyVenueAreaStyles() {
                if (!window.W || !W.map || !W.model || !W.model.venues || !wmeSDK) return;
                if (!masterEnabled || (!PLACE_COLORS_ENABLED && !(STREET_SEARCH_ENABLED && streetSearchQuery))) {
                    const st0 = document.getElementById('wme-addons-place-style');
                    if (st0 && st0.textContent) st0.textContent = '';
                    return;
                }

                const searching = STREET_SEARCH_ENABLED && !!streetSearchQuery;
                const selectedIds = getSelectedVenueIds();
                let css = '';
                let labelsGuarded = false;

                if (searching || PLACE_COLORS_ENABLED) {
                    Object.values(W.model.venues.objects).forEach(venue => {
                        if (selectedIds.has(String(venue.getID()))) return;
                        const geom = venue.getOLGeometry?.();
                        if (!geom || geom.CLASS_NAME === 'OpenLayers.Geometry.Point') return;

                        let s = null;
                        if (searching && venueMatchesQuery(venue, streetSearchQuery)) {
                            s = { fill: '#ffe600', fo: 0.5, stroke: '#ffcc00', w: 4 };
                        } else if (PLACE_COLORS_ENABLED) {
                            const c = getVenuePlaceColor(venue);
                            if (c) {
                                const isPattern = c.startsWith('url(');
                                s = {
                                    fill: c,
                                    fo: isPattern ? 0.45 : 0.25,
                                    stroke: isPattern ? '#6b7280' : c,
                                    w: 2
                                };
                            }
                        }
                        if (!s) return;

                        let el = null;
                        try {
                            el = wmeSDK.Map.getFeatureDomElement({ featureId: venue.getID(), layerName: 'venues' });
                        } catch (e) {}
                        if (!el || !el.id) return;

                        if (markVenueSvg(el.ownerSVGElement)) labelsGuarded = true;
                        if (s.fill.startsWith('url(')) ensureParkingPattern(el.ownerSVGElement);

                        const id = String(el.id).replace(/["\\]/g, '\\$&');

                        css += `[id="${id}"]${VENUE_SHAPE_SEL},[id="${id}"] ${VENUE_SHAPE_SEL}{` +
                            `fill:${s.fill} !important;fill-opacity:${s.fo} !important;` +
                            `stroke:${s.stroke} !important;stroke-opacity:1 !important;stroke-width:${s.w}px !important;}\n`;
                    });
                }

                if (labelsGuarded) {
                    css += `[${VENUE_SVG_ATTR}] text{fill-opacity:1 !important;opacity:1 !important;}\n`;
                }

                const st = getPlaceStyleEl();
                if (st.textContent !== css) st.textContent = css;
            }

            function scheduleVenueAreaStyles() {
                scheduleJob(applyVenueAreaStyles);
            }

            function onVenueMutations(mutations) {
                const isOwn = node => node.nodeType === 1 && node.hasAttribute(LABEL_RECT_ATTR);
                const external = mutations.some(m =>
                    Array.from(m.addedNodes).some(n => !isOwn(n)) ||
                    Array.from(m.removedNodes).some(n => !isOwn(n)));
                if (external) scheduleVenueAreaStyles();
            }

            function registerPlaceAreaEvents() {
                if (window.PLACE_AREA_EVENTS_REGISTERED) return;
                window.PLACE_AREA_EVENTS_REGISTERED = true;

                W.map.events.register("moveend", null, scheduleVenueAreaStyles);
                W.map.events.register("zoomend", null, scheduleVenueAreaStyles);

                try {
                    W.model.venues.on('objectsadded', scheduleVenueAreaStyles);
                    W.model.venues.on('objectschanged', scheduleVenueAreaStyles);
                    W.model.venues.on('objectsremoved', scheduleVenueAreaStyles);
                } catch (e) {}

                wmeSDK.Events.on({ eventName: 'wme-map-data-loaded', eventHandler: scheduleVenueAreaStyles });
                try {
                    wmeSDK.Events.on({ eventName: 'wme-selection-changed', eventHandler: scheduleVenueAreaStyles });
                } catch (e) {}
                try {
                    W.selectionManager.events.register('selectionchanged', null, scheduleVenueAreaStyles);
                } catch (e) {}

                try {
                    const layer = W.map.getLayerByUniqueName('landmarks');
                    const target = layer?.div || layer?.renderer?.rendererRoot || W.map.div;
                    new MutationObserver(onVenueMutations).observe(target, {
                        childList: true,
                        subtree: true
                    });
                } catch (e) {}
            }

            function initPlaceColors() {
                if (!window.W || !W.map || !W.model) {
                    setTimeout(initPlaceColors, 500);
                    return;
                }
                registerPlaceAreaEvents();
                applyVenueAreaStyles();

                registerLabelRectEvents();
                scheduleLabelRects();
            }

            function getSegmentStreetNames(attr) {
                const ids = [attr.primaryStreetID, ...(attr.streetIDs || [])];
                const names = [];
                ids.forEach(id => {
                    if (!id) return;
                    const street = W.model.streets.objects[id];
                    const name = street?.attributes?.name;
                    if (name) names.push(name);
                });
                return names;
            }

            const normalizedNames = new Map();

            function normalizeStreetName(s) {
                let result = normalizedNames.get(s);
                if (result === undefined) {
                    result = (s || '')
                        .toLocaleLowerCase('pl')
                        .replace(/^(ul|al|pl|os)\.\s*/, '')
                        .replace(/^(ulica|aleja|plac|osiedle)\s+/, '');
                    if (normalizedNames.size > 5000) normalizedNames.clear();
                    normalizedNames.set(s, result);
                }
                return result;
            }

            function segmentMatchesQuery(attr, query) {
                const q = normalizeStreetName(query);
                return getSegmentStreetNames(attr).some(n => normalizeStreetName(n) === q);
            }

            function getVenueStreetName(venue) {
                const sid = venue.attributes.streetID;
                const fromModel = sid && W.model.streets.objects[sid]?.attributes?.name;
                if (fromModel) return fromModel;
                try {
                    const addr = wmeSDK.DataModel.Venues.getAddress({ venueId: venue.getID() });
                    return addr?.street?.name || '';
                } catch (e) {
                    return '';
                }
            }

            function venueMatchesQuery(venue, query) {
                const street = getVenueStreetName(venue);
                return !!street && normalizeStreetName(street) === normalizeStreetName(query);
            }

            function getVenuePointGlowFeatures(query) {
                const result = [];
                if (!query || !W.model.venues) return result;

                const resolution = W.map.getResolution();

                Object.values(W.model.venues.objects).forEach(venue => {
                    if (!venueMatchesQuery(venue, query)) return;

                    const geom = venue.getOLGeometry?.();
                    if (!geom || geom.CLASS_NAME !== 'OpenLayers.Geometry.Point') return;

                    [
                        { px: 26, fill: 0.2 },
                        { px: 17, fill: 0.4 }
                    ].forEach(ring => {
                        const circle = OpenLayers.Geometry.Polygon.createRegularPolygon(
                            geom.clone(),
                            ring.px * resolution,
                            40,
                            0
                        );
                        result.push(new OpenLayers.Feature.Vector(circle, null, {
                            fillColor: "#ffe600",
                            fillOpacity: ring.fill,
                            strokeColor: "#ffe600",
                            strokeOpacity: 0.8,
                            strokeWidth: 2,
                            graphicZIndex: 3002,
                            pointerEvents: "none"
                        }));
                    });
                });

                return result;
            }


            const VENUE_HL_ATTR = 'data-wme-addons-hl';
            const VENUE_HL_KEYS = ['fill', 'stroke', 'stroke-width', 'fill-opacity', 'stroke-opacity'];

            function clearVenueAreaDomHighlight() {
                document.querySelectorAll(`[${VENUE_HL_ATTR}]`).forEach(el => {
                    try {
                        const orig = JSON.parse(el.getAttribute(VENUE_HL_ATTR));
                        Object.entries(orig).forEach(([k, v]) => {
                            if (v === null) el.removeAttribute(k);
                            else el.setAttribute(k, v);
                        });
                    } catch (e) {}
                    el.removeAttribute(VENUE_HL_ATTR);
                });
            }

            function applyVenueAreaDomHighlight(query) {
                clearVenueAreaDomHighlight();
                if (!query || !W.model.venues) return;

                Object.values(W.model.venues.objects).forEach(venue => {
                    if (!venueMatchesQuery(venue, query)) return;

                    const geom = venue.getOLGeometry?.();
                    if (!geom || geom.CLASS_NAME === 'OpenLayers.Geometry.Point') return;

                    const el = wmeSDK.Map.getFeatureDomElement({ featureId: venue.getID(), layerName: 'venues' });
                    if (!el) return;

                    const orig = {};
                    VENUE_HL_KEYS.forEach(k => { orig[k] = el.getAttribute(k); });
                    el.setAttribute(VENUE_HL_ATTR, JSON.stringify(orig));

                    el.setAttribute('fill', '#ffe600');
                    el.setAttribute('fill-opacity', '0.6');
                    el.setAttribute('stroke', '#ffcc00');
                    el.setAttribute('stroke-width', '4');
                    el.setAttribute('stroke-opacity', '1');
                });
            }


            function registerVenueDomHighlightEvents() {
                if (window.VENUE_DOM_HL_REGISTERED) return;
                window.VENUE_DOM_HL_REGISTERED = true;

                let timer = null;
                const reapply = () => {
                    if (!masterEnabled || !STREET_SEARCH_ENABLED || !streetSearchQuery) return;
                    clearTimeout(timer);
                    timer = setTimeout(() => applyVenueAreaDomHighlight(streetSearchQuery), 250);
                };

                wmeSDK.Events.on({ eventName: 'wme-map-data-loaded', eventHandler: reapply });
                wmeSDK.Events.on({ eventName: 'wme-map-mouse-move', eventHandler: reapply });
            }

            // ---------- FLOAT ISLAND ----------
            const FLOAT_POSITION_STORAGE_KEY = 'wme-addons-float-position';
            const FLOAT_WIDTH = 240;
            const FLOAT_MARGIN = 12;
            const FLOAT_BOTTOM_MARGIN = 24;
            const FLOAT_DEFAULT_TOP = 80;
            const FLOAT_DRAG_THRESHOLD = 5;
            let floatOpen = masterEnabled;
            let powerBusy = false;
            const FLOAT_ANIM_MS = 380;
            let floatPosition = null;
            try {
                const saved = JSON.parse(localStorage.getItem(FLOAT_POSITION_STORAGE_KEY));
                if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) floatPosition = saved;
            } catch (e) {}

            function getFloatState() {
                const streetSearch = !!STREET_SEARCH_ENABLED;
                const lockFix = !!LOCK_ENABLED && isPoland();
                return { streetSearch, lockFix };
            }

            function applyMasterFeatures() {
                applyMasterAppearance();

                if (masterEnabled) {
                    initOPPOverlay();
                    initSpeedOverlay();
                    initShieldOverlay();
                    initLockOverlay();
                    initStreetSearch();
                    initPlaceColors();
                    checkCountryChange();
                    forceEnableFeedSync();
                    if (!availableUpdate) checkForNewVersion();
                    return;
                }

                ['OPP', 'SPEED', 'SHIELD', 'LOCK', 'STREET_SEARCH'].forEach(name => {
                    window[`${name}_LAYER_INSTANCE`]?.removeAllFeatures();
                });
                if (window.LOCK_BLINK_ANIMATION) {
                    clearTimeout(window.LOCK_BLINK_ANIMATION);
                    window.LOCK_BLINK_ANIMATION = null;
                }
                clearTimeout(streetSearchDebounce);
                clearVenueAreaDomHighlight();
                applyVenueAreaStyles();
                clearVenueLabelRects();
            }

            function syncPowerButton(btn, on) {
                btn.classList.toggle('wme-addons-feature-enabled', on);
                btn.setAttribute('aria-checked', on ? 'true' : 'false');
                btn.title = on ? 'Turn WME Addons off' : 'Turn WME Addons on';
            }

            function toggleMaster() {
                if (powerBusy) return;
                powerBusy = true;

                const turnOn = !masterEnabled;
                const box = document.getElementById('wme-addons-float');
                localStorage.setItem(MASTER_STORAGE_KEY, turnOn ? 'true' : 'false');
                syncPowerButton(box.querySelector('#wme-addons-float-toggle'), turnOn);
                box.wmeAddonsHoldTop?.();

                const finish = () => {
                    powerBusy = false;
                    box.wmeAddonsReleaseTop?.();
                };

                if (turnOn) {
                    masterEnabled = true;
                    applyMasterFeatures();
                    requestAnimationFrame(() => requestAnimationFrame(() => {
                        floatOpen = true;
                        updateAddonsFloat();
                        setTimeout(finish, FLOAT_ANIM_MS);
                    }));
                } else {
                    floatOpen = false;
                    updateAddonsFloat();
                    setTimeout(() => {
                        masterEnabled = false;
                        applyMasterFeatures();
                        finish();
                    }, FLOAT_ANIM_MS);
                }
            }

            // ---------- ADDRESS FROM WME GEOPORTAL ----------
            const ADDRESS_EVENT = 'wme-addons:address';
            const ADDRESS_COPY_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
            const ADDRESS_DONE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l5 5L20 6"/></svg>';

            function copyAddressText(text) {
                const fallback = () => {
                    const area = document.createElement('textarea');
                    area.value = text;
                    area.style.cssText = 'position:fixed;opacity:0;';
                    document.body.appendChild(area);
                    area.select();
                    const ok = document.execCommand('copy');
                    area.remove();
                    if (!ok) throw new Error('copy failed');
                };
                if (!navigator.clipboard?.writeText) return Promise.resolve().then(fallback);
                return navigator.clipboard.writeText(text).catch(fallback);
            }

            function buildAddressRows(items, prefix, copyTitle) {
                return items.map(item => {
                    const main = item.street || item.city || '';
                    const sub = [item.street ? item.city : '', Number.isFinite(item.distance) ? `${item.distance} m` : '']
                        .filter(Boolean).join(' · ');

                    const row = document.createElement('div');
                    row.className = `${prefix}-row`;

                    const number = document.createElement('span');
                    number.className = `${prefix}-number`;
                    number.textContent = item.number;

                    const text = document.createElement('div');
                    text.className = `${prefix}-text`;
                    const mainEl = document.createElement('div');
                    mainEl.className = `${prefix}-main`;
                    mainEl.textContent = main;
                    const subEl = document.createElement('div');
                    subEl.className = `${prefix}-sub`;
                    subEl.textContent = sub;
                    text.append(mainEl, subEl);
                    row.append(number, text);

                    if (main) {
                        const copyBtn = document.createElement('button');
                        copyBtn.type = 'button';
                        copyBtn.className = `${prefix}-btn`;
                        copyBtn.title = `${copyTitle}: ${main}`;
                        copyBtn.innerHTML = ADDRESS_COPY_ICON;
                        copyBtn.addEventListener('click', e => {
                            e.stopPropagation();
                            copyAddressText(main).then(() => {
                                copyBtn.innerHTML = ADDRESS_DONE_ICON;
                                setTimeout(() => { copyBtn.innerHTML = ADDRESS_COPY_ICON; }, 1200);
                            }).catch(err => console.warn('copy failed', err));
                        });
                        row.appendChild(copyBtn);
                    }
                    return row;
                });
            }

            document.addEventListener(ADDRESS_EVENT, e => {
                if (!masterEnabled || !floatOpen) return;
                const box = document.getElementById('wme-addons-float');
                if (!box?.wmeAddonsShowAddress || !box.getClientRects().length) return;
                try {
                    box.wmeAddonsShowAddress(JSON.parse(e.detail));
                    e.preventDefault();
                } catch (err) {
                    console.error('[WME Addons]', err);
                }
            });

            function buildAddonsFloat() {
                const host = document.querySelector('wz-page-content');
                if (!host) return null;
                if (getComputedStyle(host).position === 'static') host.style.position = 'relative';

                const box = document.createElement('div');
                box.id = 'wme-addons-float';
                box.className = 'wme-addons-float wme-addons-float--collapsed';
                box.style.setProperty('--wme-addons-float-width', `${FLOAT_WIDTH}px`);
                box.innerHTML = `
                    <div class="wme-addons-float-header">
                        <div class="wme-addons-float-title-wrap">
                            <i class="fa fa-arrows wme-addons-float-drag" title="Drag to move" aria-hidden="true"></i>
                            <span class="wme-addons-float-title">WME Addons</span>
                        </div>
                        <div class="wme-addons-float-actions">
                            <button type="button" id="wme-addons-float-settings" title="WME Addons Settings" aria-label="WME Addons Settings"><i class="fa fa-sliders"></i></button>
                            <button type="button" id="wme-addons-float-toggle" class="wme-addons-float-power" role="switch" aria-label="WME Addons ON/OFF"><i class="fa fa-power-off"></i></button>
                        </div>
                    </div>
                    <div class="wme-addons-float-collapse"><div class="wme-addons-float-collapse-inner"><div class="wme-addons-float-body">
                        <div class="wme-addons-float-search">
                            <i class="fa fa-search"></i>
                            <input type="text" id="wme-addons-float-search-input" placeholder="Street name..." autocomplete="off" spellcheck="false">
                            <button type="button" id="wme-addons-float-search-clear" class="wme-addons-float-clear" title="Clear" aria-label="Clear"><i class="fa fa-times"></i></button>
                        </div>
                        <button type="button" id="wme-addons-float-fix" class="wme-addons-float-fix" title="Raise low lock segments" aria-label="Raise low lock segments">
                            <span class="wme-addons-float-fix-icon"></span>
                        </button>
                    </div></div></div>
                    <div class="wme-addons-float-message" role="status" aria-live="polite"></div>
                    <div class="wme-addons-float-address" role="status"><div class="wme-addons-float-address-inner">
                        <div class="wme-addons-float-address-body">
                            <div class="wme-addons-float-address-header">
                                <span>Adres</span>
                                <button type="button" class="wme-addons-float-address-btn" title="Zamknij" aria-label="Zamknij">×</button>
                            </div>
                            <div class="wme-addons-float-address-list"></div>
                        </div>
                        <div class="wme-addons-float-address-timer"><span></span></div>
                    </div></div>
                    <div class="wme-addons-float-update" role="status"><div class="wme-addons-float-update-inner"><div class="wme-addons-float-update-body">
                        <div class="wme-addons-float-update-title"></div>
                        <div class="wme-addons-float-update-version"></div>
                        <div class="wme-addons-float-update-actions">
                            <button type="button" class="wme-addons-btn wme-addons-update-later">Later</button>
                            <button type="button" class="wme-addons-btn wme-addons-btn--primary wme-addons-update-now">Update</button>
                        </div>
                    </div></div></div>
                `;
                host.appendChild(box);

                const header = box.querySelector('.wme-addons-float-header');
                const settingsBtn = box.querySelector('#wme-addons-float-settings');
                const toggleBtn = box.querySelector('#wme-addons-float-toggle');
                const fixBtn = box.querySelector('#wme-addons-float-fix');
                const input = box.querySelector('#wme-addons-float-search-input');
                const clearBtn = box.querySelector('#wme-addons-float-search-clear');
                const searchBox = box.querySelector('.wme-addons-float-search');
                const messageEl = box.querySelector('.wme-addons-float-message');

                const clamp = (v, min, max) => Math.min(Math.max(v, min), Math.max(min, max));

                function getBounds() {
                    const r = host.getBoundingClientRect();
                    return {
                        rect: r,
                        left: Math.max(0, -r.left) + FLOAT_MARGIN,
                        right: Math.min(r.width, window.innerWidth - r.left) - FLOAT_MARGIN,
                        top: Math.max(0, -r.top) + FLOAT_MARGIN,
                        bottom: Math.min(r.height, window.innerHeight - r.top) - FLOAT_BOTTOM_MARGIN
                    };
                }

                let heldTop = null;

                function layout() {
                    const b = getBounds();
                    if (b.rect.width === 0 || b.rect.height === 0) return;
                    const w = box.offsetWidth;
                    const h = box.offsetHeight;
                    const freeX = Math.max(0, b.right - b.left - w);
                    const freeY = Math.max(0, b.bottom - b.top - h);
                    const x = floatPosition ? clamp(floatPosition.x, 0, 1) : 0.5;
                    const y = floatPosition
                        ? b.top + clamp(floatPosition.y, 0, 1) * freeY
                        : clamp(FLOAT_DEFAULT_TOP - b.rect.top, b.top, b.bottom - h);
                    box.style.left = `${b.left + x * freeX}px`;
                    box.style.top = `${heldTop === null ? y : clamp(heldTop, b.top, b.bottom - h)}px`;
                }

                let drag = null;
                let suppressClick = false;

                function onPointerMove(e) {
                    if (!drag || e.pointerId !== drag.id) return;
                    if (!drag.moved) {
                        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < FLOAT_DRAG_THRESHOLD) return;
                        drag.moved = true;
                        box.classList.add('wme-addons-float--dragging');
                    }
                    const b = getBounds();
                    const w = box.offsetWidth;
                    const h = box.offsetHeight;
                    const left = clamp(drag.left + (e.clientX - drag.startX), b.left, b.right - w);
                    const top = clamp(drag.top + (e.clientY - drag.startY), b.top, b.bottom - h);
                    const freeX = Math.max(0, b.right - b.left - w);
                    const freeY = Math.max(0, b.bottom - b.top - h);
                    floatPosition = {
                        x: freeX > 0 ? clamp((left - b.left) / freeX, 0, 1) : 0.5,
                        y: freeY > 0 ? clamp((top - b.top) / freeY, 0, 1) : 0
                    };
                    box.style.left = `${left}px`;
                    box.style.top = `${top}px`;
                }

                function stopDragListeners() {
                    window.removeEventListener('pointermove', onPointerMove);
                    window.removeEventListener('pointerup', onPointerUp);
                    window.removeEventListener('pointercancel', onPointerUp);
                }

                function onPointerUp(e) {
                    if (!drag || e.pointerId !== drag.id) return;
                    const moved = drag.moved;
                    drag = null;
                    stopDragListeners();
                    box.classList.remove('wme-addons-float--dragging');
                    if (!moved) return;
                    localStorage.setItem(FLOAT_POSITION_STORAGE_KEY, JSON.stringify(floatPosition));
                    void box.offsetWidth;
                    layout();
                    suppressClick = true;
                    setTimeout(() => { suppressClick = false; }, 0);
                }

                header.addEventListener('pointerdown', e => {
                    if (e.button !== 0 || e.target.closest('button') || drag) return;
                    e.preventDefault();
                    drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, left: box.offsetLeft, top: box.offsetTop, moved: false };
                    window.addEventListener('pointermove', onPointerMove);
                    window.addEventListener('pointerup', onPointerUp);
                    window.addEventListener('pointercancel', onPointerUp);
                });

                box.addEventListener('click', e => {
                    if (!suppressClick) return;
                    e.stopPropagation();
                    e.preventDefault();
                }, true);

                settingsBtn.addEventListener('click', e => {
                    e.stopPropagation();
                    openAddonsSettingsTab();
                });

                const addressBox = box.querySelector('.wme-addons-float-address');
                const addressList = box.querySelector('.wme-addons-float-address-list');
                const addressTimer = box.querySelector('.wme-addons-float-address-timer');

                box.wmeAddonsHideAddress = () => addressBox.classList.remove('wme-addons-float-address--visible');

                box.wmeAddonsShowAddress = data => {
                    if (data.status === 'ok') {
                        addressList.replaceChildren(...buildAddressRows(data.items, 'wme-addons-float-address', 'Kopiuj'));
                    } else {
                        const empty = document.createElement('div');
                        empty.className = 'wme-addons-float-address-empty';
                        empty.textContent = data.status === 'error' ? 'Usługa adresowa GUGiK nie odpowiada.' : 'Brak adresu w tym miejscu.';
                        addressList.replaceChildren(empty);
                    }
                    addressList.scrollTop = 0;
                    addressTimer.classList.remove('wme-addons-float-address-timer--run');
                    void addressTimer.offsetWidth;
                    addressTimer.classList.add('wme-addons-float-address-timer--run');
                    addressBox.classList.add('wme-addons-float-address--visible');
                };

                addressTimer.querySelector('span').addEventListener('animationend', box.wmeAddonsHideAddress);
                box.querySelector('.wme-addons-float-address-header button').addEventListener('click', e => {
                    e.stopPropagation();
                    box.wmeAddonsHideAddress();
                });

                let updateStarted = false;
                const updateTitle = box.querySelector('.wme-addons-float-update-title');
                const updateVersion = box.querySelector('.wme-addons-float-update-version');
                const laterBtn = box.querySelector('.wme-addons-update-later');
                const updateBtn = box.querySelector('.wme-addons-update-now');

                box.wmeAddonsRenderUpdate = () => {
                    const visible = floatOpen && !!availableUpdate && availableUpdate !== dismissedUpdate;
                    if (availableUpdate) {
                        updateTitle.innerHTML = `<i class="fa fa-arrow-circle-up"></i>${updateStarted ? 'Almost done' : 'Newer version available'}`;
                        updateVersion.textContent = updateStarted
                            ? 'Install it, then refresh the page'
                            : `${INSTALLED_VERSION} → ${availableUpdate}`;
                        updateBtn.textContent = updateStarted ? 'Refresh' : 'Update';
                    }
                    box.querySelector('.wme-addons-float-update').classList.toggle('wme-addons-float-update--visible', visible);
                };

                laterBtn.addEventListener('click', e => {
                    e.stopPropagation();
                    dismissedUpdate = availableUpdate;
                    updateStarted = false;
                    box.wmeAddonsRenderUpdate();
                });

                updateBtn.addEventListener('click', e => {
                    e.stopPropagation();
                    if (updateStarted) {
                        window.location.reload();
                        return;
                    }
                    window.open(UPDATE_URL, '_blank', 'noopener');
                    updateStarted = true;
                    box.wmeAddonsRenderUpdate();
                });

                syncPowerButton(toggleBtn, masterEnabled);
                toggleBtn.addEventListener('click', e => {
                    e.stopPropagation();
                    toggleMaster();
                });

                fixBtn.addEventListener('click', e => {
                    e.stopPropagation();
                    runLockFix();
                });

                Object.entries({
                    'border': '0',
                    'border-radius': '0',
                    'outline': 'none',
                    'box-shadow': 'none',
                    'background': 'transparent',
                    'margin': '0',
                    'padding': '0',
                    'height': '100%',
                    'min-height': '0',
                    'transition': 'none'
                }).forEach(([prop, value]) => input.style.setProperty(prop, value, 'important'));

                ['keydown', 'keypress', 'keyup'].forEach(evt => {
                    input.addEventListener(evt, e => e.stopPropagation());
                });

                function syncClearBtn() {
                    searchBox.classList.toggle('wme-addons-float-search--has-text', !!input.value);
                }

                input.addEventListener('input', () => {
                    syncClearBtn();
                    clearTimeout(streetSearchDebounce);
                    streetSearchDebounce = setTimeout(() => {
                        streetSearchQuery = input.value;
                        window.STREET_SEARCH_SCAN?.();
                    }, 120);
                });

                clearBtn.addEventListener('click', e => {
                    e.stopPropagation();
                    input.value = '';
                    syncClearBtn();
                    clearTimeout(streetSearchDebounce);
                    streetSearchQuery = '';
                    window.STREET_SEARCH_SCAN?.();
                    input.focus();
                });

                let messageTimer = null;
                const showFloatMessage = text => {
                    clearTimeout(messageTimer);
                    messageEl.innerHTML = '<i class="fa fa-info-circle"></i><span></span>';
                    messageEl.querySelector('span').textContent = text;
                    messageEl.classList.add('wme-addons-float-message--visible');
                    layout();
                    messageTimer = setTimeout(() => {
                        messageEl.classList.remove('wme-addons-float-message--visible');
                        layout();
                    }, 3000);
                };
                box.wmeAddonsShowMessage = showFloatMessage;
                window.WME_ADDONS_FLOAT_MESSAGE = showFloatMessage;

                const resizeObserver = new ResizeObserver(layout);
                resizeObserver.observe(host);
                resizeObserver.observe(box);
                window.addEventListener('resize', layout);

                box.wmeAddonsLayout = layout;
                box.wmeAddonsHoldTop = () => { heldTop = box.offsetTop; };
                box.wmeAddonsReleaseTop = () => {
                    if (heldTop === null) return;
                    heldTop = null;
                    if (floatPosition) {
                        const b = getBounds();
                        const freeY = Math.max(0, b.bottom - b.top - box.offsetHeight);
                        floatPosition.y = freeY > 0 ? clamp((box.offsetTop - b.top) / freeY, 0, 1) : 0;
                        localStorage.setItem(FLOAT_POSITION_STORAGE_KEY, JSON.stringify(floatPosition));
                    }
                    layout();
                };
                box.wmeAddonsReset = () => {
                    floatPosition = null;
                    localStorage.removeItem(FLOAT_POSITION_STORAGE_KEY);
                    localStorage.removeItem(SEARCH_POSITION_STORAGE_KEY);
                    void box.offsetWidth;
                    layout();
                };
                box.wmeAddonsCleanup = () => {
                    resizeObserver.disconnect();
                    window.removeEventListener('resize', layout);
                    stopDragListeners();
                    clearTimeout(messageTimer);
                    if (window.WME_ADDONS_FLOAT_MESSAGE === showFloatMessage) {
                        delete window.WME_ADDONS_FLOAT_MESSAGE;
                    }
                };

                layout();
                return box;
            }

            function updateAddonsFloat() {
                const state = getFloatState();

                let box = document.getElementById('wme-addons-float');
                if (!box) {
                    box = buildAddonsFloat();
                    if (!box) {
                        setTimeout(updateAddonsFloat, 500);
                        return;
                    }
                }

                box.classList.toggle('wme-addons-float--street', state.streetSearch);
                box.classList.toggle('wme-addons-float--lock', state.lockFix);

                const body = box.querySelector('.wme-addons-float-body');
                if (body) {
                    const items = Array.from(body.children).filter(el => getComputedStyle(el).display !== 'none');
                    const columns = items.map(el =>
                        items.length > 1 && el.classList.contains('wme-addons-float-fix')
                            ? '36px'
                            : 'minmax(0, 1fr)'
                    );
                    body.style.gridTemplateColumns = columns.length ? columns.join(' ') : 'minmax(0, 1fr)';
                }

                if (!state.streetSearch) {
                    const input = box.querySelector('#wme-addons-float-search-input');
                    if (input) input.value = '';
                    box.querySelector('.wme-addons-float-search')?.classList.remove('wme-addons-float-search--has-text');
                }

                if (window.W && W.map && W.map.events && !window.WME_ADDONS_FLOAT_EVENTS) {
                    window.WME_ADDONS_FLOAT_EVENTS = true;
                    W.map.events.register('moveend', null, updateAddonsFloat);
                }

                const collapsed = !floatOpen || !(state.streetSearch || state.lockFix);
                if (collapsed) {
                    box.querySelector('.wme-addons-float-message')?.classList.remove('wme-addons-float-message--visible');
                }
                box.classList.toggle('wme-addons-float--collapsed', collapsed);
                if (!floatOpen) box.wmeAddonsHideAddress?.();
                box.wmeAddonsRenderUpdate?.();
                window.WME_ADDONS_SHOW_UPDATE = updateAddonsFloat;

                box.wmeAddonsLayout?.();
            }

            function initStreetSearch() {
                if (!window.W || !W.map || !W.model) {
                    setTimeout(initStreetSearch, 500);
                    return;
                }

                if (!STREET_SEARCH_ENABLED || !masterEnabled) {
                    updateAddonsFloat();
                    return;
                }

                if (!window.STREET_SEARCH_LAYER_INSTANCE) {
                    window.STREET_SEARCH_LAYER_INSTANCE = new OpenLayers.Layer.Vector("Street Search Layer");
                    W.map.addLayer(window.STREET_SEARCH_LAYER_INSTANCE);
                }

                const layer = window.STREET_SEARCH_LAYER_INSTANCE;

                function scan() {
                    layer.removeAllFeatures();
                    if (!masterEnabled || !STREET_SEARCH_ENABLED || !streetSearchQuery) {
                        clearVenueAreaDomHighlight();
                        return;
                    }

                    const features = [];
                    const area = getDrawArea();

                    Object.values(W.model.segments.objects).forEach(seg => {
                        if (!segmentMatchesQuery(seg.attributes, streetSearchQuery)) return;

                        const geom = seg.getOLGeometry();
                        if (!geom || !isInArea(geom, area)) return;
                        const points = geom.getVertices();
                        if (!points || points.length < 2) return;

                        features.push(new OpenLayers.Feature.Vector(
                            new OpenLayers.Geometry.LineString(points),
                            null,
                            {
                                strokeColor: "#ffe600",
                                strokeWidth: 15,
                                strokeOpacity: 0.7,
                                graphicZIndex: 3002
                            }
                        ));
                    });

                    getVenuePointGlowFeatures(streetSearchQuery).forEach(f => features.push(f));
                    layer.addFeatures(features);
                    applyVenueAreaDomHighlight(streetSearchQuery);
                }

                window.STREET_SEARCH_SCAN = scan;

                registerScanEvents();

                registerVenueDomHighlightEvents();
                updateAddonsFloat();
                scan();

                registerLabelRectEvents();
                scheduleLabelRects();
            }

            // ---------- Checkbox Event ----------
            oppOverlayCheckbox.on('change', () => {
                OPP_ENABLED = oppOverlayCheckbox.prop('checked');
                localStorage.setItem(OPP_STORAGE_KEY, OPP_ENABLED ? 'true' : 'false');

                if (OPP_ENABLED) {
                    PAGE.SDK_INITIALIZED.then(() => {
                        initOPPOverlay();
                    });
                } else {
                    window.OPP_LAYER_INSTANCE?.removeAllFeatures();
                }
            });



            lockOverlayCheckbox.on('change', () => {
                LOCK_ENABLED = lockOverlayCheckbox.prop('checked');
                localStorage.setItem(LOCK_STORAGE_KEY, LOCK_ENABLED ? 'true' : 'false');

                if (LOCK_ENABLED) {
                    PAGE.SDK_INITIALIZED.then(() => {
                        initLockOverlay();
                    });
                } else {
                    window.LOCK_LAYER_INSTANCE?.removeAllFeatures();
                }

                updateAddonsFloat();
            });

            shieldOverlayCheckbox.on('change', () => {
                SHIELD_ENABLED = shieldOverlayCheckbox.prop('checked');
                localStorage.setItem(SHIELD_STORAGE_KEY, SHIELD_ENABLED ? 'true' : 'false');

                if (SHIELD_ENABLED) {
                    PAGE.SDK_INITIALIZED.then(() => {
                        initShieldOverlay();
                    });
                } else {
                    window.SHIELD_LAYER_INSTANCE?.removeAllFeatures();
                }
            });

            streetSearchCheckbox.on('change', () => {
                STREET_SEARCH_ENABLED = streetSearchCheckbox.prop('checked');
                localStorage.setItem(STREET_SEARCH_STORAGE_KEY, STREET_SEARCH_ENABLED ? 'true' : 'false');

                if (STREET_SEARCH_ENABLED) {
                    PAGE.SDK_INITIALIZED.then(() => {
                        initStreetSearch();
                    });
                } else {
                    streetSearchQuery = '';
                    clearTimeout(streetSearchDebounce);
                    window.STREET_SEARCH_LAYER_INSTANCE?.removeAllFeatures();
                    clearVenueAreaDomHighlight();
                    updateAddonsFloat();
                }
            });

            if (OPP_ENABLED) {
                PAGE.SDK_INITIALIZED.then(() => {
                    initOPPOverlay();
                });
            }
            if (SHIELD_ENABLED) {
                PAGE.SDK_INITIALIZED.then(() => {
                    initShieldOverlay();
                });
            }
            if (STREET_SEARCH_ENABLED) {
                PAGE.SDK_INITIALIZED.then(() => {
                    initStreetSearch();
                });
            }
            if (PLACE_COLORS_ENABLED) {
                PAGE.SDK_INITIALIZED.then(() => {
                    initPlaceColors();
                });
            }
            if (LOCK_ENABLED) {
                PAGE.SDK_INITIALIZED.then(() => {
                    initLockOverlay();
                });
            }

            updateAddonsFloat();
            setTimeout(updateAddonsFloat, 300);
            setTimeout(updateAddonsFloat, 1500);

            // --- Features ---
            const featuresDiv = $('<div style="margin-top:15px;"></div>');
            featuresDiv.append('<h4>Features</h4>');
            featuresDiv.append(`
               <ul style="padding-left:20px;">
               <li>Dark / Light mode</li>
               <li>Custom theme color</li>
               <li>Recolor places (water, forest, swam, school, parking, gas station, etc.)</li>
               <li>Speed Limits Highlighter</li>
               <li>Highlight elements by street name</li>
               <li>Lower Lock Segments Highlighter – fix them in one click (only 🇵🇱)</li>
               <li>Show segments with Speed Camera</li>
               <li>Address in the Script Menu after Alt + click (requires WME Geoportal by Miodeq)</li>
               </ul>
            `);

            scriptContentPane.append(settingsDiv);
            scriptContentPane.append(featuresDiv);


        });
    }

    function updateChipColor(hexColor) {
        const rgb = hexToRgb(hexColor);
        if (rgb) {
            const darkerRgb = rgb.map(c => Math.floor(c * 0.7));
            const darkerColorValue = `rgb(${darkerRgb.join(',')})`;

            document.documentElement.style.setProperty(
                '--wz-chip-checked-background-color',
                darkerColorValue
            );

            document.documentElement.style.setProperty(
                '--primary-darker',
                darkerColorValue
            );
        }
    }

    function hexToRgb(hex) {
        hex = hex.replace(/^#/, '');
        if (hex.length === 3) hex = hex.split('').map(h => h + h).join('');
        if (hex.length !== 6) return null;
        const bigint = parseInt(hex, 16);
        return [(bigint >> 16) & 255, (bigint >> 8) & 255, bigint & 255];
    }

    function addProfileToggle() {
        let userBox = document.querySelector('wz-user-box');
        if (!userBox) {
            setTimeout(addProfileToggle, 1000);
            return;
        }

        let wzMenuItem = userBox.querySelector('wz-menu-item');
        if (!wzMenuItem) {
            setTimeout(addProfileToggle, 1000);
            return;
        }

        if (document.getElementById('wme-addons-profile-container')) return;

        let profileContainer = document.createElement('wz-menu-item');
        profileContainer.id = 'wme-addons-profile-container';
        profileContainer.style = 'pointer-events: none; border-bottom: 1px solid var(--separator_default, #e8eaed);';

        const innerLayout = document.createElement('div');
        innerLayout.style = 'display: flex; align-items: center; justify-content: space-between; width: 100%; pointer-events: all; padding: 4px 0; gap: 5px;';


        const colorWrapper = document.createElement('div');
        colorWrapper.style = 'display: flex; align-items: center; gap: 4px;';

        const savedColor = localStorage.getItem(COLOR_STORAGE_KEY) || DEFAULT_COLOR;

        const profilePicker = document.createElement('input');
        profilePicker.type = 'color';
        profilePicker.id = 'wme-addons-profile-color';
        profilePicker.value = savedColor;
        profilePicker.style = 'width: 30px; height: 30px; border: none; background: none; cursor: pointer; padding: 0; margin: 0;';

        const profileDefaultBtn = document.createElement('p');
        profileDefaultBtn.innerText = 'Change in script ⚙️';


        profileDefaultBtn.style = `
    font-size: 12px;
    line-height: 1.2;
    display: inline-block;
    margin: 0;
    color: var(--content_p1);
    max-width: 120px;
    text-align: center;
    white-space: normal;
    word-wrap: break-word;
    vertical-align: middle;
`;

        colorWrapper.append(profilePicker, profileDefaultBtn);

        const darkModeSwitch = document.createElement('wz-toggle-switch');
        darkModeSwitch.id = 'wme-addons-profile-dark-mode';
        darkModeSwitch.innerText = 'Dark Mode';
        darkModeSwitch.checked = localStorage.getItem(DARK_MODE_STORAGE_KEY) === 'true';

        profilePicker.oninput = () => {
            alert("Please change the theme color in the script settings tab!");
        };

        darkModeSwitch.onchange = () => {
            applyDarkMode(darkModeSwitch.checked, 'profile');
        };
        innerLayout.append(colorWrapper, darkModeSwitch);
        profileContainer.appendChild(innerLayout);
        if (!masterEnabled) profileContainer.style.display = 'none';
        userBox.insertBefore(profileContainer, wzMenuItem);

        replaceWazeLogo();
    }
    // ---------- BOOTSTRAP ----------
    function WMEAddons_bootstrap() {
        if (!document.getElementById('edit-panel') || !wmeSDK.State.isReady) {
            setTimeout(WMEAddons_bootstrap, 250);
            return;
        }
        constructSettings();
    }

    PAGE.SDK_INITIALIZED.then(() => {
        wmeSDK = getWmeSdk({ scriptId: "wme-addons", scriptName: "WME Addons" });
        WMEAddons_bootstrap();
    });

    // ---------- START ----------
restoreColorFromStorage();
initCssVariables();
addStyles();
addProfileToggle();

    // ---------- LOCAL VERSION ----------
    const VERSION_STORAGE_KEY = "wme-addons-installed-version";
    // ----


    function checkLocalVersion() {
        const storedVersion = localStorage.getItem(VERSION_STORAGE_KEY);

        if (masterEnabled && storedVersion !== SCRIPT_VERSION) {
            showUpdatePopup();
            localStorage.setItem(VERSION_STORAGE_KEY, SCRIPT_VERSION);
        }
    }


    function showUpdatePopup() {
        const popup = document.createElement("div");
        popup.id = 'wme-addons-changelog';

        const [headline, ...others] = CHANGELOG;
        const items = others.map(item => `<li><i class="fa fa-check"></i><span>${item}</span></li>`).join("");

        popup.innerHTML = `
<div class="wme-addons-changelog-card" role="dialog" aria-label="WME Addons updated">
    <div class="wme-addons-changelog-header">
        <div class="wme-addons-changelog-badge"><i class="fa fa-gift"></i></div>
        <div class="wme-addons-changelog-heading">
            <div class="wme-addons-changelog-title">WME Addons Updated!</div>
            <div class="wme-addons-changelog-version">Version ${SCRIPT_VERSION} · by Miodeq</div>
        </div>
        <button type="button" class="wme-addons-changelog-close" aria-label="Close"><i class="fa fa-times"></i></button>
    </div>
    <div class="wme-addons-changelog-headline">
        <div class="wme-addons-changelog-headline-label"><i class="fa fa-star"></i><span>Main update</span></div>
        <div class="wme-addons-changelog-headline-text">${headline || ''}</div>
    </div>
    ${items ? `<div class="wme-addons-changelog-subtitle">Also in this update</div><ul class="wme-addons-changelog-list">${items}</ul>` : ''}
    <div class="wme-addons-changelog-footer">
        <button type="button" class="wme-addons-btn wme-addons-btn--primary">Got it</button>
    </div>
</div>`;

        document.body.appendChild(popup);

        popup.querySelectorAll('button').forEach(button => {
            button.onclick = () => popup.remove();
        });
    }

    setTimeout(checkLocalVersion, 1500);

    // ---------- AUTO ENABLE FEED SYNC ----------
    function forceEnableFeedSync() {
        if (!masterEnabled) return;

        const checkbox = document.querySelector('#feed-sync-with-map');

        if (!checkbox) return;

        const isChecked =
            checkbox.checked !== undefined
                ? checkbox.checked
                : checkbox.hasAttribute('checked');

        if (!isChecked) {

            console.log("WME Addons: Auto-enabling feed-sync-with-map");

            checkbox.checked = true;
            checkbox.setAttribute('checked', '');

            checkbox.dispatchEvent(new Event('input', { bubbles: true }));
            checkbox.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }

    function observeFeedSync() {

        const observer = new MutationObserver(() => {
            scheduleJob(forceEnableFeedSync);
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        setTimeout(forceEnableFeedSync, 1500);
    }

    PAGE.SDK_INITIALIZED.then(() => {
        setTimeout(observeFeedSync, 1000);
    });


    // ---------- LOCK FIX TOOL (Toolbox style) ----------

    function getRequiredLock(attr) {
        const roadType = attr.roadType;

        if (roadType === 2) return 1; // główna
        if (roadType === 7) return 3; // wojewódzka
        if (roadType === 6) return 4; // krajowa
        if (roadType === 4) return 2; // zjazd

        if (roadType === 3) {
            const isToll = attr.fwdToll || attr.revToll;
            return isToll ? 5 : 4;
        }

        if (roadType === 18) return 2;

        return null;
    }

    let lockFixRunning = false;

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    async function waitFor(check, timeout) {
        const end = Date.now() + timeout;
        let result = check();
        while (!result && Date.now() < end) {
            await sleep(50);
            result = check();
        }
        return result;
    }

    async function runLockFix() {

        if (!window.W || !W.model) {
            alert("WME not ready");
            return;
        }
        if (lockFixRunning) return;
        lockFixRunning = true;

        const currentRank = seg => seg.attributes.lockRank ?? 0;
        const blocked = new Set();

        const findSegmentsToFix = () => Object.values(W.model.segments.objects).filter(seg => {
            if (blocked.has(seg.attributes.id)) return false;
            const required = getRequiredLock(seg.attributes);
            return required !== null && currentRank(seg) < required && isSegmentInPoland(seg);
        });

        try {
            let segmentsToFix = findSegmentsToFix();

            if (segmentsToFix.length === 0) {
                if (typeof window.WME_ADDONS_FLOAT_MESSAGE === 'function') {
                    window.WME_ADDONS_FLOAT_MESSAGE('Nothing to fix');
                } else {
                    alert("Nothing to fix");
                }
                return;
            }

            while (masterEnabled && segmentsToFix.length > 0) {
                const minCurrent = Math.min(...segmentsToFix.map(currentRank));
                const nextLvl = minCurrent + 1;
                const targets = segmentsToFix.filter(seg => currentRank(seg) === minCurrent);
                const targetIds = targets.map(seg => seg.attributes.id);

                W.selectionManager.clearSelectedModels?.();
                W.selectionManager.setSelectedModels(targets);

                await sleep(150);

                const chip = await waitFor(() => document.querySelector(`wz-checkable-chip#lockRank-${nextLvl}`), 1000);
                const usable = chip && !(chip.hasAttribute('disabled') && chip.getAttribute('disabled') !== 'false');
                let raised = false;

                if (usable) {
                    chip.dispatchEvent(new MouseEvent('click', {
                        bubbles: true,
                        cancelable: true
                    }));

                    raised = await waitFor(() => targetIds.some(id => {
                        const seg = W.model.segments.objects[id];
                        return seg && currentRank(seg) > minCurrent;
                    }), 1000);

                    await sleep(70);
                }

                targetIds.forEach(id => {
                    const seg = W.model.segments.objects[id];
                    if (!seg || currentRank(seg) <= minCurrent) blocked.add(id);
                });
                if (!raised) console.log(`WME Addons: cannot raise to L${nextLvl + 1} (no permission?)`);

                segmentsToFix = findSegmentsToFix();
            }
        } finally {
            lockFixRunning = false;
            window.LOCK_SCAN?.();
        }
    }

    // ---------- CHAT IFRAME THEME ----------

    let darkThemeCssCache = '';

    function getDarkThemeCss() {
        if (darkThemeCssCache) return darkThemeCssCache;
        const sheet = document.getElementById('wme-addons-styles')?.sheet;
        if (!sheet) return '';

        for (const rule of sheet.cssRules) {
            if (rule.selectorText === '[wz-theme="dark"]') {
                darkThemeCssCache = rule.cssText.replace('[wz-theme="dark"]', 'html[wz-theme="dark"]');
                return darkThemeCssCache;
            }
        }
        return '';
    }

    function applyChatIframeTheme(iframe) {
        try {
            const doc = iframe.contentDocument;
            if (!doc || !doc.documentElement || !doc.head) return;

            const isDark = masterEnabled && localStorage.getItem(DARK_MODE_STORAGE_KEY) === 'true';
            const html = doc.documentElement;

            if (isDark) html.setAttribute('wz-theme', 'dark');
            else html.removeAttribute('wz-theme');

            let st = doc.getElementById('wme-addons-chat-style');
            if (!st) {
                st = doc.createElement('style');
                st.id = 'wme-addons-chat-style';
                doc.head.appendChild(st);
            }
            const css = getDarkThemeCss();
            if (st.textContent !== css) st.textContent = css;

        } catch (e) {

        }
    }

    function syncChatIframes() {
        document.querySelectorAll('iframe[src*="chat/embed"]').forEach(frame => {
            applyChatIframeTheme(frame);

            if (!frame.dataset.wmeAddonsHooked) {
                frame.dataset.wmeAddonsHooked = '1';
                frame.addEventListener('load', () => {
                    applyChatIframeTheme(frame);
                    setTimeout(() => applyChatIframeTheme(frame), 500);
                });
            }
        });
    }

    new MutationObserver(() => scheduleJob(syncChatIframes)).observe(document.body, {
        childList: true,
        subtree: true
    });

    syncChatIframes();
        const themeGuard = new MutationObserver(() => {
        if (!masterEnabled) return;
        const savedColor = localStorage.getItem(COLOR_STORAGE_KEY) || DEFAULT_COLOR;
        const isDark = localStorage.getItem(DARK_MODE_STORAGE_KEY) === 'true';

        if (document.documentElement.style.getPropertyValue('--primary') !== savedColor) {
            document.documentElement.style.setProperty('--primary', savedColor);
            document.documentElement.style.setProperty('--primary_variant', savedColor);
        }

        if (isDark && document.documentElement.getAttribute('wz-theme') !== 'dark') {
            document.documentElement.setAttribute('wz-theme', 'dark');
        } else if (!isDark && document.documentElement.hasAttribute('wz-theme')) {
            document.documentElement.removeAttribute('wz-theme');
        }
    });

    themeGuard.observe(document.documentElement, { attributes: true });
})();
