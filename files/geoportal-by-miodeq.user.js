// ==UserScript==
// @name            WME Geoportal by Miodeq
// @version         1.2.1
// @description     Geoportal layers to WME
// @include         https://www.waze.com/editor*
// @include         https://www.waze.com/*/editor*
// @include         https://beta.waze.com/editor*
// @include         https://beta.waze.com/*/editor*
// @exclude         https://www.waze.com/user*
// @exclude         https://www.waze.com/*/user*
// @run-at          document-end
// @grant           GM_xmlhttpRequest
// @grant           unsafeWindow
// @connect         services.gugik.gov.pl
// @connect         mapy.geoportal.gov.pl
// @sandbox         raw
// @copyright       2025-2027, Miodeq
// @downloadURL     https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/files/geoportal-by-miodeq.user.js
// @updateURL       https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/files/geoportal-by-miodeq.user.js
// @icon            https://raw.githubusercontent.com/miodeq-ofc/waze-addons/main/logo.png
// ==/UserScript==
const PAGE = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

const SETTINGS_STORAGE_KEY = 'wme-geoportal-settings';

// window = prawdziwe okno strony WME, a nie piaskownica Tampermonkey
(function (window) {
    'use strict';

    let wmeSDK;
    let geoportalGroupOpen = true;
    let geoCategoryOpen = {};
    let saveTimer = null;

    const GEOPORTAL_SERVICES = {
        orto: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution",
        orto_high: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolution",
        orto_std_time: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime",
        orto_high_time: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolutionTime",
        osm: "https://mapy.geoportal.gov.pl/wss/ext/OSM/BaseMap/service",
        adresy: "https://mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaNumeracjiAdresowej",
        mileage: "https://mapy.geoportal.gov.pl/wss/ext/OSM/SiecDrogowaOSM",
        topo: "https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaBazDanychObiektowTopograficznych",
        parcels: "https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaEwidencjiGruntow",
        border_city: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/PRG/WMS/AdministrativeBoundaries",
        kompozycja: "https://mapy.geoportal.gov.pl/wss/service/pub/guest/kompozycja_BDOT10k_WMS/MapServer/WMSServer",
        nmt: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/NMT/GRID1/WMS/ShadedRelief",
        bdoo: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/BDOO/WMS/aktualne",
        kimp: "https://mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaMiejscowychPlanowZagospodarowaniaPrzestrzennego",
        kiskzp: "https://mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaStudiumKierunkowZagospodarowaniaPrzestrzennego",
        kiut: "https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaUzbrojeniaTerenu",
        kgesut: "https://mapy.geoportal.gov.pl/wss/geosrv/MapServer_KGESUT_WMS/wms"
    };

    const CATEGORY_ORDER = [
        "Ortofoto / OSM",
        "Adresy i Ulice",
        "Działki i budynki",
        "Podział Administracyjny",
        "Topografia",
        "BDOT",
        "Planowanie przestrzenne",
        "Uzbrojenie terenu"
    ];

    const OPACITY_SLIDER_LAYERS = new Set([
        "Ortofoto",
        "Ortofoto szczegółowa",
        "Ortofoto archiwalna",
        "Ortofoto archiwalna szczegółowa",
        "OSM",
        "Cieniowanie NMT",
        "Ulice",
        "Place / Parki",
        "Drogi",
        "Budynki"
    ]);

    const LAYER_DEFS = [

        { name: "Ortofoto", category: "Ortofoto / OSM", url: GEOPORTAL_SERVICES.orto, layers: "Raster", format: "image/jpeg", transparent: false, tiled: true, base: true, minZoom: 0 },
        { name: "Ortofoto szczegółowa", category: "Ortofoto / OSM", url: GEOPORTAL_SERVICES.orto_high, layers: "Raster", format: "image/png", transparent: true, tiled: true, base: true, minZoom: 14 },
        { name: "Ortofoto archiwalna", category: "Ortofoto / OSM", url: GEOPORTAL_SERVICES.orto_std_time, layers: "Raster", format: "image/jpeg", transparent: false, tiled: true, base: true, minZoom: 0, timeRange: [1995, 2026], defaultTime: 2015 },
        { name: "Ortofoto archiwalna szczegółowa", category: "Ortofoto / OSM", url: GEOPORTAL_SERVICES.orto_high_time, layers: "Image", format: "image/jpeg", transparent: false, tiled: true, base: true, minZoom: 14, timeRange: [2012, 2026], defaultTime: 2018 },
        { name: "OSM", category: "Ortofoto / OSM", url: GEOPORTAL_SERVICES.osm, layers: "osm_3857", format: "image/png", transparent: false, tiled: false, base: true, minZoom: 0 },

        { name: "Adresy", category: "Adresy i Ulice", url: GEOPORTAL_SERVICES.adresy, layers: "A07_Punkty_adresowe", format: "image/png", transparent: true, tiled: false, minZoom: 18, note: "Alt + klik na mapie pokazuje adres" },
        { name: "Ulice", category: "Adresy i Ulice", url: GEOPORTAL_SERVICES.adresy, layers: "A08_Ulice_Linie", format: "image/png", transparent: true, tiled: false, minZoom: 12 },
        { name: "Place / Parki", category: "Adresy i Ulice", url: GEOPORTAL_SERVICES.adresy, layers: "A08_Ulice_Powierzchnie", format: "image/png", transparent: true, tiled: false, minZoom: 12 },

        { name: "Działki i numery działek", category: "Działki i budynki", url: GEOPORTAL_SERVICES.parcels, layers: "dzialki,numery_dzialek", format: "image/png", transparent: true, tiled: false, minZoom: 17 },
        { name: "Budynki", category: "Działki i budynki", url: GEOPORTAL_SERVICES.parcels, layers: "budynki", format: "image/png", transparent: true, tiled: false, minZoom: 17 },
        { name: "Kontury klasyfikacyjne", category: "Działki i budynki", url: GEOPORTAL_SERVICES.parcels, layers: "kontury", format: "image/png", transparent: true, tiled: false, minZoom: 17 },
        { name: "Użytki gruntowe", category: "Działki i budynki", url: GEOPORTAL_SERVICES.parcels, layers: "uzytki", format: "image/png", transparent: true, tiled: false, minZoom: 17 },

        { name: "Miasta", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A04_Granice_miast", format: "image/png", transparent: true, tiled: false, minZoom: 0 },
        { name: "Granice obrębów", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A06_Granice_obrebow_ewidencyjnych", format: "image/png", transparent: true, tiled: false, minZoom: 0 },
        { name: "Jednostki ewidencyjne", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A05_Granice_jednostek_ewidencyjnych", format: "image/png", transparent: true, tiled: false, minZoom: 0 },
        { name: "Gminy", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A03_Granice_gmin", format: "image/png", transparent: true, tiled: false, minZoom: 0 },
        { name: "Powiaty", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A02_Granice_powiatow", format: "image/png", transparent: true, tiled: false, minZoom: 0 },
        { name: "Województwa", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A01_Granice_wojewodztw", format: "image/png", transparent: true, tiled: false, minZoom: 0 },
        { name: "Granica PL", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A00_Granice_panstwa", format: "image/png", transparent: true, tiled: false, minZoom: 0 },

        { name: "Drogi", category: "Topografia", url: GEOPORTAL_SERVICES.mileage, layers: "planowane,wbudowie,pikietaz,drugorzedne,glowne,ekspresowe,autostrady", format: "image/png", transparent: true, tiled: false, minZoom: 0 },
        { name: "Obiekty topograficzne", category: "Topografia", url: GEOPORTAL_SERVICES.topo, layers: "bdot", format: "image/png", transparent: true, tiled: false, minZoom: 14 },
        { name: "Cieniowanie NMT", category: "Topografia", url: GEOPORTAL_SERVICES.nmt, layers: "Raster", format: "image/jpeg", transparent: false, tiled: true, base: true, minZoom: 0 },

        { name: "BDOT - Gruntowa", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "DrDGr,DrLGr", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Utwardzona", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "JDrLNUt", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Twarda", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "JDLNTw,JDrZTw", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Główna", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "JDrG", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - W budowie", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "DrEk", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Jezdnia", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "JDrEk", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Autostrada", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "JAu", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Autostrada w budowie", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "AuBud", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Numer drogi", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "NrDr", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Nazwa drogi", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "NazDr", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Nazwa ulicy", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "NazUl", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Mosty i tunele", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "MosD,TunD", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Obiekty komunikacyjne", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "ObKom", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Tramwaj", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "LTra", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Koleje", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "LKNc,LKBu,LKNelJ,LKNelD,LKNelW,LKZelJ,LKZelD,LKZelW,TSt", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOT - Budynki", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "BudMJ,BudMW,BudMWy,BudU,BudUWy,BudP1,BudP2,BudPWy,BudGo,BudZr", format: "image/png", transparent: true, tiled: true, minZoom: 14 },
        { name: "BDOO - Drogi", category: "BDOT", url: GEOPORTAL_SERVICES.bdoo, layers: "25,26,27,28,29,30,31,32,33,34,36,44", format: "image/png", transparent: true, tiled: true, minZoom: 6, maxZoom: 13 },
        { name: "BDOO - Miejscowości", category: "BDOT", url: GEOPORTAL_SERVICES.bdoo, layers: "42,43,45", format: "image/png", transparent: true, tiled: true, minZoom: 6, maxZoom: 13 },

        { name: "MPZP - granice planów", category: "Planowanie przestrzenne", url: GEOPORTAL_SERVICES.kimp, layers: "granice", format: "image/png", transparent: true, tiled: false, minZoom: 10 },
        { name: "MPZP - plany rastrowe", category: "Planowanie przestrzenne", url: GEOPORTAL_SERVICES.kimp, layers: "raster", format: "image/png", transparent: true, tiled: false, minZoom: 10 },
        { name: "MPZP - plan wektorowy", category: "Planowanie przestrzenne", url: GEOPORTAL_SERVICES.kimp, layers: "wektor-str,wektor-lzb,wektor-pow,wektor-lin,wektor-pkt", format: "image/png", transparent: true, tiled: false, minZoom: 10 },
        { name: "Studium - kierunki zagospodarowania", category: "Planowanie przestrzenne", url: GEOPORTAL_SERVICES.kiskzp, layers: "studium", format: "image/png", transparent: true, tiled: false, minZoom: 10 },
        { name: "Studium - gminy", category: "Planowanie przestrzenne", url: GEOPORTAL_SERVICES.kiskzp, layers: "gminy", format: "image/png", transparent: true, tiled: false, minZoom: 6 },

        { name: "KIUT - Sieć gazowa", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_gazowy", format: "image/png", transparent: true, tiled: false, minZoom: 16 },
        { name: "KIUT - Sieć wodociągowa", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_wodociagowy", format: "image/png", transparent: true, tiled: false, minZoom: 16 },
        { name: "KIUT - Sieć kanalizacyjna", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_kanalizacyjny", format: "image/png", transparent: true, tiled: false, minZoom: 16 },
        { name: "KIUT - Sieć elektroenergetyczna", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_elektroenergetyczny", format: "image/png", transparent: true, tiled: false, minZoom: 16 },
        { name: "KIUT - Sieć telekomunikacyjna", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_telekomunikacyjny", format: "image/png", transparent: true, tiled: false, minZoom: 16 },
        { name: "KIUT - Sieć ciepłownicza", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_cieplowniczy", format: "image/png", transparent: true, tiled: false, minZoom: 16 },
        { name: "KIUT - Inne sieci", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_niezidentyfikowany,przewod_specjalny,przewod_urzadzenia", format: "image/png", transparent: true, tiled: false, minZoom: 16 },
        { name: "KGESUT - Hydranty", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kgesut, layers: "hydranty", format: "image/png", transparent: true, tiled: false, minZoom: 16 },
        { name: "KGESUT - Stacje ładowania", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kgesut, layers: "stacje_ladowania", format: "image/png", transparent: true, tiled: false, minZoom: 14 },
        { name: "KGESUT - Turbiny wiatrowe", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kgesut, layers: "turbiny_wiatrowe", format: "image/png", transparent: true, tiled: false, minZoom: 12 },
        { name: "KGESUT - Wieże telekomunikacyjne", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kgesut, layers: "wieze_telekomunikacyjne", format: "image/png", transparent: true, tiled: false, minZoom: 14 }
    ];

    // ---------- OCHRONA PRZED ZAWIESZONYM SERWEREM ----------
    const BLANK_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const TILE_SIZE = 512;
    const STALL_MS = 20000;
    const MAX_FAILS = 4;
    const RETRY_STEPS_MS = [30000, 60000, 120000, 300000];
    const SERVICE_HEALTH = {};
    let blankSeq = 0;

    // OpenLayers trzyma obrazki w pamięci według adresu, więc każdy pusty kafelek musi mieć własny
    function getBlankUrl() {
        return BLANK_IMAGE + '#' + (++blankSeq);
    }

    function getHealth(def) {
        if (!SERVICE_HEALTH[def.url]) {
            SERVICE_HEALTH[def.url] = { waitingSince: 0, fails: 0, step: 0, blockedUntil: 0, hadError: false, stamp: 0 };
        }
        return SERVICE_HEALTH[def.url];
    }

    // tylko po błędzie: nowy adres wymusza ponowne pobranie nieudanych kafelków
    function refreshStamp(health) {
        health.stamp = Date.now();
        health.hadError = false;
    }

    function getServiceLayers(url) {
        return Object.values(GEOPORTAL_LAYERS).filter(layer => layer.def.url === url && layer.isEnabled);
    }

    function getPendingImages(inst) {
        const div = getLayerDiv(inst);
        if (!div) return [];
        return Array.from(div.querySelectorAll('img')).filter(img => !img.complete && /^http/.test(img.src));
    }

    function abortPendingImages(inst) {
        getPendingImages(inst).forEach(img => { img.src = getBlankUrl(); });
    }

    function blockService(url) {
        const health = SERVICE_HEALTH[url];
        if (health.blockedUntil) return;
        health.blockedUntil = Date.now() + RETRY_STEPS_MS[Math.min(health.step, RETRY_STEPS_MS.length - 1)];
        health.step++;
        health.waitingSince = 0;
        getServiceLayers(url).forEach(layer => {
            abortPendingImages(layer.instance);
            refreshLayerUi(layer);
        });
    }

    function retryService(url) {
        const health = SERVICE_HEALTH[url];
        health.blockedUntil = 0;
        health.waitingSince = 0;
        health.fails = MAX_FAILS - 1;
        refreshStamp(health);
        getServiceLayers(url).forEach(layer => {
            layer.lastError = false;
            layer.destroyInstance();
            layer.updateVisibility();
            refreshLayerUi(layer);
        });
    }

    function checkServices() {
        const now = Date.now();
        Object.keys(SERVICE_HEALTH).forEach(url => {
            const health = SERVICE_HEALTH[url];
            if (health.blockedUntil) {
                if (now >= health.blockedUntil) retryService(url);
                return;
            }
            const waiting = getServiceLayers(url).some(layer => getPendingImages(layer.instance).length);
            if (!waiting) health.waitingSince = 0;
            else if (!health.waitingSince) health.waitingSince = now;
            else if (now - health.waitingSince > STALL_MS) blockService(url);
        });
    }

    const GEOPORTAL_LAYERS = {};
    const GEO_UI = {};
    let baseZIndex = 1;
    let nextOverlayZ = 3000;
    let overlayOrder = 0;
    let geoZStyleEl = null;

    function defaultGeoSettings() {
        return { enabledLayers: {}, layerOpacity: {}, timeValues: {}, groupOpen: true, categoryOpen: {} };
    }

    function getGeoSettings() {
        let parsed = null;
        try {
            parsed = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || 'null');
        } catch (e) {
            parsed = null;
        }
        if (!parsed || typeof parsed !== 'object') parsed = {};

        const settings = defaultGeoSettings();
        settings.enabledLayers = (parsed.enabledLayers && typeof parsed.enabledLayers === 'object') ? parsed.enabledLayers : {};
        settings.layerOpacity = (parsed.layerOpacity && typeof parsed.layerOpacity === 'object') ? parsed.layerOpacity : {};
        settings.timeValues = (parsed.timeValues && typeof parsed.timeValues === 'object') ? parsed.timeValues : {};
        settings.groupOpen = parsed.groupOpen !== false;
        settings.categoryOpen = (parsed.categoryOpen && typeof parsed.categoryOpen === 'object') ? parsed.categoryOpen : {};

        if (settings.enabledLayers['Podział administracyjny'] !== undefined && settings.enabledLayers['Działki i numery działek'] === undefined) {
            settings.enabledLayers['Działki i numery działek'] = settings.enabledLayers['Podział administracyjny'];
        }
        if (settings.enabledLayers['Place'] !== undefined && settings.enabledLayers['Place / Parki'] === undefined) {
            settings.enabledLayers['Place / Parki'] = settings.enabledLayers['Place'];
        }
        if (settings.enabledLayers['Ulice (powierzchnie)'] !== undefined && settings.enabledLayers['Place / Parki'] === undefined) {
            settings.enabledLayers['Place / Parki'] = settings.enabledLayers['Ulice (powierzchnie)'];
        }
        if (settings.layerOpacity['Ulice (powierzchnie)'] !== undefined && settings.layerOpacity['Place / Parki'] === undefined) {
            settings.layerOpacity['Place / Parki'] = settings.layerOpacity['Ulice (powierzchnie)'];
        }

        return settings;
    }

    function saveGeoSettings() {
        const settings = defaultGeoSettings();
        settings.groupOpen = geoportalGroupOpen;
        settings.categoryOpen = geoCategoryOpen;
        Object.keys(GEOPORTAL_LAYERS).forEach(name => {
            const layer = GEOPORTAL_LAYERS[name];
            settings.enabledLayers[name] = layer.isEnabled;
            settings.layerOpacity[name] = layer.opacity;
            if (layer.def.timeRange) settings.timeValues[name] = layer.timeValue;
        });
        try {
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
        } catch (e) { /* skip */ }
    }

    function saveGeoSettingsDebounced() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(saveGeoSettings, 250);
    }

    function refreshLayerUi(layer) {
        const ui = GEO_UI[layer.name];
        if (!ui) return;

        if (ui.checkbox) ui.checkbox.checked = layer.isEnabled;
        if (ui.slider && document.activeElement !== ui.slider) ui.slider.value = Math.round(layer.opacity * 100).toString();
        if (ui.sliderContainer) ui.sliderContainer.classList.toggle('visible', layer.isEnabled);
        if (ui.yearRow) {
            ui.yearRow.classList.toggle('visible', layer.isEnabled);
            if (ui.yearInput && document.activeElement !== ui.yearInput && layer.timeValue != null) {
                ui.yearInput.value = String(layer.timeValue);
            }
        }
        if (ui.hintEl) {
            let hint = '';
            if (layer.isEnabled && getHealth(layer.def).blockedUntil) {
                hint = 'Serwer Geoportalu nie odpowiada. Spróbuję ponownie automatycznie.';
            } else if (layer.lastError) {
                hint = 'Błąd serwera WMS. Spróbuj ponownie za chwilę.';
            } else if (layer.isEnabled && window.W && window.W.map && window.W.map.getZoom) {
                const z = window.W.map.getZoom();
                if (layer.def.minZoom !== undefined && z < layer.def.minZoom) {
                    hint = 'Przybliż mapę (min. zoom ' + layer.def.minZoom + ').';
                } else if (layer.def.maxZoom !== undefined && z > layer.def.maxZoom) {
                    hint = 'Oddal mapę (maks. zoom ' + layer.def.maxZoom + ').';
                }
            }
            ui.hintEl.textContent = hint;
            ui.hintEl.style.display = hint ? 'block' : 'none';
        }
    }

    function refreshAllLayerUi() {
        Object.keys(GEOPORTAL_LAYERS).forEach(name => refreshLayerUi(GEOPORTAL_LAYERS[name]));
    }

    function createGeoLayer(def) {
        const settings = getGeoSettings();
        const order = def.base ? null : overlayOrder++;
        const layerObj = {
            def: def,
            name: def.name,
            overlayOrder: order,
            isEnabled: !!settings.enabledLayers[def.name],
            opacity: (typeof settings.layerOpacity[def.name] === 'number') ? Math.max(0, Math.min(1, settings.layerOpacity[def.name])) : 1.0,
            timeValue: def.timeRange
                ? (parseInt(settings.timeValues[def.name], 10) || def.defaultTime)
                : null,
            zIndex: def.base ? baseZIndex : nextOverlayZ + order,
            instance: null,
            lastError: false,

            getTimeParam: function () {
                if (!this.def.timeRange || this.timeValue == null) return null;

                return this.timeValue + '-07-01';
            },

            effectiveVisible: function () {
                if (!this.isEnabled) return false;
                const map = window.W && window.W.map;
                if (!map || typeof map.getZoom !== 'function') return true;
                const z = map.getZoom();
                if (this.def.minZoom !== undefined && z < this.def.minZoom) return false;
                if (this.def.maxZoom !== undefined && z > this.def.maxZoom) return false;
                return true;
            },

            applyStyle: function () {
                if (!this.instance) return;
                const el = getLayerDiv(this.instance);
                if (!el) return;
                el.classList.add('geo-portal-layer');
                el.dataset.geoLayer = this.name;
                pinZ(this.instance, this.zIndex);
            },

            updateVisibility: function () {
                if (this.effectiveVisible()) {
                    const inst = this.getInstance();
                    inst.setVisibility(true);
                    inst.setOpacity(this.opacity);
                    this.applyStyle();
                } else if (this.instance) {
                    this.instance.setVisibility(false);
                }
            },

            getInstance: function () {
                if (this.instance) return this.instance;
                const self = this;
                const def = this.def;

                const wms = new window.OpenLayers.Layer.WMS(def.name, def.url, {
                    layers: def.layers,
                    transparent: def.transparent ? "true" : "false",
                    format: def.format,
                    version: "1.3.0"
                }, {
                    isBaseLayer: false,
                    visibility: false,
                    singleTile: !def.tiled,
                    transitionEffect: "resize",
                    buffer: 0,
                    tileSize: new window.OpenLayers.Size(TILE_SIZE, TILE_SIZE),
                    getURL: function (bounds) {
                        // OpenLayers pyta o kafelki, zanim warstwa zostanie ukryta po zmianie zoomu
                        if (!self.effectiveVisible() || getHealth(def).blockedUntil) return getBlankUrl();

                        let b = bounds.clone();
                        if (this.adjustBounds) b = this.adjustBounds(b);
                        const imageSize = this.getImageSize(b);
                        let bbox;
                        if (def.crs === "EPSG:4326") {

                            const ol = window.OpenLayers;
                            b.transform(new ol.Projection("EPSG:900913"), new ol.Projection("EPSG:4326"));

                            bbox = b.toArray(true).join(',');
                        } else {
                            bbox = b.toArray().join(',');
                        }
                        const params = {
                            BBOX: bbox,
                            WIDTH: imageSize.w,
                            HEIGHT: imageSize.h
                        };
                        const timeParam = self.getTimeParam();
                        if (timeParam) params.TIME = timeParam;
                        if (getHealth(def).stamp) params._ = getHealth(def).stamp;
                        return this.getFullRequestString(params);
                    },
                    getFullRequestString: function () {

                        try {
                            delete this.params.SRS;
                            delete this.params.srs;
                        } catch (e) { /* skip */ }
                        this.params.CRS = def.crs || "EPSG:3857";
                        const url = window.OpenLayers.Layer.Grid.prototype.getFullRequestString.apply(this, arguments);
                        return url
                            .replace(/([?&])SRS=[^&]*&/gi, '$1')
                            .replace(/([?&])SRS=[^&]*/gi, '');
                    }
                });

                this.instance = wms;
                wms.setOpacity(this.opacity);
                window.W.map.addLayer(wms);
                pinZ(wms, this.zIndex);
                refreshZStyles();
                if (wms.setVisibility) wms.setVisibility(false);
                return wms;
            },

            destroyInstance: function () {
                if (!this.instance) return;
                const inst = this.instance;
                this.instance = null;
                Z_PIN.delete(inst);
                abortPendingImages(inst);
                try { window.W.map.removeLayer(inst); } catch (e) { /* skip */ }
                try {
                    const layers = window.W && window.W.map && window.W.map.layers;
                    const idx = layers ? layers.indexOf(inst) : -1;
                    if (idx !== -1) layers.splice(idx, 1);
                } catch (e) { /* skip */ }
                try {
                    if (inst.div && inst.div.parentNode) inst.div.parentNode.removeChild(inst.div);
                } catch (e) { /* skip */ }
                try { inst.destroy(); } catch (e) { /* skip */ }
                refreshZStyles();
            },

            setVisibility: function (v) {
                this.isEnabled = !!v;
                if (this.isEnabled) this.lastError = false;

                if (!this.isEnabled) this.destroyInstance();
                else if (getHealth(this.def).blockedUntil) retryService(this.def.url);
                else if (getHealth(this.def).hadError) refreshStamp(getHealth(this.def));
                this.updateVisibility();
                refreshLayerUi(this);
            },

            setOpacity: function (o) {
                this.opacity = Math.max(0, Math.min(1, o));
                if (this.instance) this.instance.setOpacity(this.opacity);
            },

            setTime: function (year) {
                if (!this.def.timeRange) return;
                const min = this.def.timeRange[0];
                const max = this.def.timeRange[1];
                let y = parseInt(year, 10);
                if (isNaN(y)) y = this.def.defaultTime;
                y = Math.max(min, Math.min(max, y));
                if (y === this.timeValue) return;
                this.timeValue = y;

                this.destroyInstance();
                if (this.isEnabled) this.updateVisibility();
                refreshLayerUi(this);
            }
        };

        GEOPORTAL_LAYERS[def.name] = layerObj;
    }

    const Z_PIN = new Map();

    function armZPin() {
        const map = window.W && window.W.map;
        if (!map || map._geoZPinArmed) return;
        map._geoZPinArmed = true;
        const original = map.setLayerZIndex;
        map.setLayerZIndex = function (layer, idx) {
            const z = Z_PIN.get(layer);
            if (z != null) {
                try {
                    layer.zIndex = z;
                    if (layer.div) layer.div.style.setProperty('z-index', String(z), 'important');
                } catch (e) { /* skip */ }
                return;
            }
            return original.call(this, layer, idx);
        };
    }

    function cssEscapeId(id) {
        try {
            if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(id);
        } catch (e) { /* skip */ }
        return String(id).replace(/([^a-zA-Z0-9_-])/g, '\\$1');
    }

    function getLayerDiv(inst) {
        if (!inst) return null;
        try {
            if (inst.div) return inst.div;
            if (typeof inst.getElement === 'function') return inst.getElement();
        } catch (e) { /* skip */ }
        return null;
    }

    function disableLayerPointerEvents(inst) {
        const div = getLayerDiv(inst);
        if (!div) return;
        try {
            div.style.setProperty('pointer-events', 'none', 'important');
        } catch (e) { /* skip */ }
    }

    function pinZ(layer, z) {
        if (!layer) return;
        Z_PIN.set(layer, z);
        armZPin();
        try { layer.zIndex = z; } catch (e) { /* skip */ }
        const div = getLayerDiv(layer);
        try { if (div) div.style.setProperty('z-index', String(z), 'important'); } catch (e) { /* skip */ }

        disableLayerPointerEvents(layer);
    }

    function refreshZStyles() {
        if (!document.head) return;
        if (!geoZStyleEl) {
            geoZStyleEl = document.createElement('style');
            geoZStyleEl.id = 'geo-portal-zstyle';
            document.head.appendChild(geoZStyleEl);
        }
        const rules = [];
        Object.keys(GEOPORTAL_LAYERS).forEach(name => {
            const layer = GEOPORTAL_LAYERS[name];
            const inst = layer.instance;
            if (!inst) return;
            const div = getLayerDiv(inst);
            const id = (div && div.id) || inst.id;
            if (id) {
                const esc = cssEscapeId(id);
                rules.push('#' + esc + '{z-index:' + layer.zIndex + ' !important;pointer-events:none !important;}');
                rules.push('#' + esc + ' *{pointer-events:none !important;}');
            }
            try {
                if (div) div.style.setProperty('z-index', String(layer.zIndex), 'important');
            } catch (e) { /* skip */ }
            disableLayerPointerEvents(inst);
        });
        const css = rules.join('\n');
        if (geoZStyleEl.textContent !== css) geoZStyleEl.textContent = css;
    }

    function getRoadsZIndex() {

        try {
            const map = window.W && window.W.map;
            if (map && typeof map.getLayerByUniqueName === 'function') {
                const roads = map.getLayerByUniqueName('roads');
                if (roads) {
                    if (typeof roads.getZIndex === 'function') {
                        const z = roads.getZIndex();
                        if (typeof z === 'number' && isFinite(z)) return z;
                    }
                    if (roads.div && roads.div.style && roads.div.style.zIndex) {
                        const z = parseInt(roads.div.style.zIndex, 10);
                        if (isFinite(z)) return z;
                    }
                }
            }
        } catch (e) { /* skip */ }

        try {
            const map = window.W && window.W.map;
            const roads = map && map.getLayersByName ? map.getLayersByName('roads')[0] : null;
            if (roads) {
                if (typeof roads.getZIndex === 'function') {
                    const z = roads.getZIndex();
                    if (typeof z === 'number' && isFinite(z)) return z;
                }
                if (roads.div && roads.div.style && roads.div.style.zIndex) {
                    const z = parseInt(roads.div.style.zIndex, 10);
                    if (isFinite(z)) return z;
                }
            }
        } catch (e) { /* skip */ }

        try {
            const z = wmeSDK.Map.getLayerZIndex({ layerName: 'roads' });
            if (typeof z === 'number' && isFinite(z)) return z;
        } catch (e) { /* skip */ }

        return null;
    }

    function updateBaseZIndex(force) {

        const roadsZ = getRoadsZIndex();
        if (roadsZ == null) return;

        const newBaseZ = Math.max(1, roadsZ - 3);
        const newOverlayZ = Math.max(3000, roadsZ + 1000);

        const baseChanged = newBaseZ !== baseZIndex;
        const overlayChanged = newOverlayZ !== nextOverlayZ;
        baseZIndex = newBaseZ;
        nextOverlayZ = newOverlayZ;

        Object.keys(GEOPORTAL_LAYERS).forEach(name => {
            const layer = GEOPORTAL_LAYERS[name];
            const z = layer.def.base ? baseZIndex : nextOverlayZ + layer.overlayOrder;
            if (z !== layer.zIndex) {
                layer.zIndex = z;
                pinZ(layer.instance, z);
            } else if (force && layer.instance) {
                pinZ(layer.instance, z);
            }
        });

        if (baseChanged || overlayChanged || force) refreshZStyles();
    }

    function resetGeoportalSettings() {
        Object.keys(GEOPORTAL_LAYERS).forEach(name => {
            const layer = GEOPORTAL_LAYERS[name];
            layer.isEnabled = false;
            layer.lastError = false;
            layer.opacity = 1.0;
            if (layer.def.timeRange) layer.timeValue = layer.def.defaultTime;
            layer.destroyInstance();
            refreshLayerUi(layer);
        });
        saveGeoSettings();
    }

    function addStyles() {
        const style = document.createElement("style");
        style.textContent = `
            .geo-portal-layer,
            .geo-portal-layer *,
            .geo-portal-layer img,
            .geo-portal-layer div {
                pointer-events: none !important;
                cursor: default !important;
            }
            .geo-layer-slider-container {
                padding-left: 30px;
                padding-right: 10px;
                padding-bottom: 8px;
                display: none;
                align-items: center;
                width: 100%;
                box-sizing: border-box;
            }
            .geo-layer-slider-container.visible {
                display: flex;
            }
            .geo-opacity-slider {
                flex: 1;
                height: 6px;
                cursor: pointer;
                accent-color: var(--primary, #0099ff);
                background: var(--content_p1, #ccc);
                margin-top: 4px;
            }
            .geo-cat-title {
                font-size: 10px;
                color: var(--primary, #0099ff);
                padding: 5px 10px;
                font-weight: bold;
                opacity: 0.7;
                text-transform: uppercase;
            }
            .geo-cat-toggle {
                display: flex;
                align-items: center;
                gap: 4px;
                cursor: pointer;
                user-select: none;
            }
            .geo-cat-caret {
                display: inline-block;
                font-style: normal;
                transition: transform 0.15s;
            }
            .geo-cat-caret.open {
                transform: rotate(90deg);
            }
            .geo-cat-list {
                list-style: none;
                margin: 0;
                padding: 0;
            }
            .geo-year-container {
                display: none;
                align-items: center;
                padding-left: 30px;
                padding-right: 10px;
                padding-bottom: 8px;
                font-size: 11px;
                color: var(--content_t1, #ccc);
                gap: 6px;
                box-sizing: border-box;
            }
            .geo-year-container.visible {
                display: flex;
            }
            .geo-year-input {
                width: 70px;
                background: var(--content_bg2, #222);
                color: var(--content_t1, #eee);
                border: 1px solid var(--content_p1, #555);
                border-radius: 3px;
                padding: 2px 4px;
                font-size: 11px;
            }
            .geo-layer-hint {
                display: none;
                font-size: 10px;
                line-height: 1.3;
                padding: 0 10px 8px 30px;
                color: #e6a23c;
            }
            .geo-layer-note {
                font-size: 10px;
                line-height: 1.3;
                padding: 0 10px 8px 30px;
                color: var(--content_t2, #999);
                opacity: 0.85;
            }
            .geo-reset-btn {
                margin-left: auto;
                margin-right: 8px;
                font-size: 10px;
                color: var(--primary, #0099ff);
                cursor: pointer;
                text-decoration: underline;
                white-space: nowrap;
            }

            #geo-address-popup {
                position: fixed;
                z-index: 100000;
                width: 250px;
                box-sizing: border-box;
                overflow: hidden;
                background: var(--background_default, #fff);
                color: var(--content_p1, #3c4043);
                border: 1px solid var(--primary, #0099ff);
                border-radius: 12px;
                box-shadow: 0 6px 24px rgba(0,0,0,0.35);
                animation: geo-address-in 0.3s cubic-bezier(0.16, 1, 0.3, 1);
                transition: opacity 0.25s ease, transform 0.25s ease;
            }
            #geo-address-popup.geo-address--closing { opacity: 0; transform: translateY(8px) scale(0.97); pointer-events: none; }
            #geo-address-popup .geo-address-body { padding: 8px 10px 10px; }
            @keyframes geo-address-in { from { opacity: 0; transform: translateY(10px) scale(0.96); } }
            
            #geo-address-popup .geo-address-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                margin-bottom: 6px;
                font-weight: 700;
                font-size: 12px;
                color: var(--primary, #0099ff);
            }
            #geo-address-popup .geo-address-list {
                display: flex;
                flex-direction: column;
                gap: 6px;
                max-height: 190px;
                overflow-y: auto;
                scrollbar-width: thin;
            }
            #geo-address-popup .geo-address-row {
                display: flex;
                align-items: center;
                gap: 8px;
                flex-shrink: 0;
                padding: 6px 6px 6px 8px;
                border-radius: 9px;
                background: rgba(128,128,128,0.12);
            }
            #geo-address-popup .geo-address-number {
                flex-shrink: 0;
                max-width: 80px;
                overflow-wrap: anywhere;
                font-size: 18px;
                font-weight: 700;
                line-height: 1.1;
                color: var(--primary, #0099ff);
            }
            #geo-address-popup .geo-address-text { flex: 1; min-width: 0; }
            #geo-address-popup .geo-address-main {
                font-size: 13px;
                font-weight: 600;
                line-height: 1.25;
                overflow-wrap: anywhere;
                user-select: text;
            }
            #geo-address-popup .geo-address-sub { font-size: 11px; line-height: 1.3; opacity: 0.7; }
            #geo-address-popup .geo-address-empty { padding: 2px 0 4px; font-size: 12px; }
            #geo-address-popup button.geo-address-btn {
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
            #geo-address-popup button.geo-address-btn:hover {
                background: color-mix(in srgb, var(--primary, #0099ff) 16%, transparent);
                color: var(--primary, #0099ff) !important;
            }
            #geo-address-popup .geo-address-timer { height: 3px; background: rgba(128,128,128,0.25); }
            #geo-address-popup .geo-address-timer span {
                display: block;
                height: 100%;
                background: var(--primary, #0099ff);
                transform-origin: left;
            }
            #geo-address-popup .geo-address-timer--run span { animation: geo-address-timer 20s linear forwards; }
            #geo-address-popup:hover .geo-address-timer span { animation-play-state: paused; }
            @keyframes geo-address-timer { from { transform: scaleX(1); } to { transform: scaleX(0); } }
        `;
        document.head.appendChild(style);
    }

    function injectIntoWmeLayerSwitcher(retries = 0) {
        if (retries > 100) return;
        const mainList =
              document.querySelector('#layer-switcher-region [class*="scrollable"] > ul') ||
              document.querySelector('#layer-switcher-region ul.togglers--RNmLJ') ||
              document.querySelector('#layer-switcher-region .scrollable ul') ||
              document.querySelector('.layer-switcher .menu .scrollable ul');
        if (!mainList) {
            setTimeout(() => injectIntoWmeLayerSwitcher(retries + 1), 1000);
            return;
        }
        if (document.getElementById('geoportal-layers-group')) return;

        const settings = getGeoSettings();
        geoportalGroupOpen = settings.groupOpen !== false;
        geoCategoryOpen = settings.categoryOpen || {};

        const groupLi = document.createElement('li');
        groupLi.id = 'geoportal-layers-group';
        groupLi.className = 'group--Ba0d7';
        mainList.appendChild(groupLi);

        const headerDiv = document.createElement('div');
        headerDiv.className = 'treeCategory--f0IJf';
        headerDiv.innerHTML = `
            <wz-button color="clear-icon" size="xs" type="button">
                <i class="toggleCategoryIcon--NttVA w-icon w-icon-caret-down upsideDown--OlXfE"></i>
            </wz-button>
            <label class="groupLabel--o5_5n">Geoportal by Miodeq</label>
        `;
        groupLi.appendChild(headerDiv);

        const resetBtn = document.createElement('span');
        resetBtn.className = 'geo-reset-btn';
        resetBtn.textContent = 'Reset';
        resetBtn.title = 'Wyłącz wszystkie warstwy i przywróć przezroczystość 100%';
        resetBtn.onclick = (e) => {
            e.stopPropagation();
            resetGeoportalSettings();
        };
        headerDiv.appendChild(resetBtn);

        const collapsibleArea = document.createElement('div');
        collapsibleArea.className = 'collapsibleArea--OCUtN';
        collapsibleArea.setAttribute('aria-expanded', String(geoportalGroupOpen));
        if (!geoportalGroupOpen) collapsibleArea.style.display = 'none';

        const groupList = document.createElement('ul');
        groupList.className = 'groupList--FtndS';

        const layersByCategory = {};
        LAYER_DEFS.forEach(def => {
            if (!layersByCategory[def.category]) layersByCategory[def.category] = [];
            layersByCategory[def.category].push(def.name);
        });

        CATEGORY_ORDER.forEach(catName => {
            const layerNames = layersByCategory[catName];
            if (!layerNames || !layerNames.length) return;

            const catLi = document.createElement('li');
            catLi.className = 'geo-cat';

            const catHeader = document.createElement('div');
            catHeader.className = 'geo-cat-title geo-cat-toggle';
            const isCatOpen = geoCategoryOpen[catName] === true;
            catHeader.innerHTML = `<i class="geo-cat-caret${isCatOpen ? ' open' : ''}">▸</i><span>${catName}</span>`;
            catLi.appendChild(catHeader);

            const catList = document.createElement('ul');
            catList.className = 'geo-cat-list';
            if (!isCatOpen) catList.style.display = 'none';
            catLi.appendChild(catList);

            catHeader.onclick = (e) => {
                e.stopPropagation();
                const open = catList.style.display === 'none';
                catList.style.display = open ? '' : 'none';
                geoCategoryOpen[catName] = open;
                catHeader.querySelector('.geo-cat-caret').classList.toggle('open', open);
                saveGeoSettings();
            };

            layerNames.forEach(lName => {
                const lData = GEOPORTAL_LAYERS[lName];
                if (!lData) return;
                const def = lData.def;

                const li = document.createElement('li');
                const selectorDiv = document.createElement('div');
                selectorDiv.className = 'layer-selector';

                const checkbox = document.createElement('wz-checkbox');
                checkbox.className = 'layer-selector-sdk-checkbox';
                checkbox.checked = lData.isEnabled;
                const labelDiv = document.createElement('div');
                labelDiv.className = 'layer-selector-container';
                labelDiv.innerText = lName;
                checkbox.appendChild(labelDiv);

                checkbox.onchange = (e) => {
                    lData.setVisibility(e.target.checked);
                    saveGeoSettings();
                };

                selectorDiv.appendChild(checkbox);
                li.appendChild(selectorDiv);

                let sliderDiv = null;
                let slider = null;
                if (OPACITY_SLIDER_LAYERS.has(lName)) {
                    sliderDiv = document.createElement('div');
                    sliderDiv.className = 'geo-layer-slider-container';
                    if (lData.isEnabled) sliderDiv.classList.add('visible');
                    slider = document.createElement('input');
                    slider.type = 'range';
                    slider.className = 'geo-opacity-slider';
                    slider.min = "0";
                    slider.max = "100";
                    slider.value = Math.round(lData.opacity * 100).toString();
                    slider.oninput = (e) => {
                        const val = parseInt(e.target.value, 10) / 100;
                        lData.setOpacity(val);
                        if (val > 0 && !lData.isEnabled) {
                            checkbox.checked = true;
                            lData.isEnabled = true;
                            sliderDiv.classList.add('visible');
                            lData.updateVisibility();
                        }
                        saveGeoSettingsDebounced();
                        refreshLayerUi(lData);
                    };
                    sliderDiv.appendChild(slider);
                    li.appendChild(sliderDiv);
                }

                let yearRow = null;
                let yearInput = null;
                if (def.timeRange) {
                    yearRow = document.createElement('div');
                    yearRow.className = 'geo-year-container';
                    if (lData.isEnabled) yearRow.classList.add('visible');
                    const yearLabel = document.createElement('span');
                    yearLabel.textContent = 'Rok (' + def.timeRange[0] + '–' + def.timeRange[1] + '):';
                    yearInput = document.createElement('input');
                    yearInput.type = 'number';
                    yearInput.className = 'geo-year-input';
                    yearInput.min = String(def.timeRange[0]);
                    yearInput.max = String(def.timeRange[1]);
                    yearInput.step = '1';
                    yearInput.value = String(lData.timeValue != null ? lData.timeValue : def.defaultTime);
                    yearInput.onchange = (e) => {
                        lData.setTime(e.target.value);
                        saveGeoSettings();
                    };
                    yearRow.appendChild(yearLabel);
                    yearRow.appendChild(yearInput);
                    li.appendChild(yearRow);
                }

                if (def.note) {
                    const noteEl = document.createElement('div');
                    noteEl.className = 'geo-layer-note';
                    noteEl.textContent = def.note;
                    li.appendChild(noteEl);
                }

                const hintEl = document.createElement('div');
                hintEl.className = 'geo-layer-hint';
                hintEl.style.display = 'none';
                li.appendChild(hintEl);

                GEO_UI[lName] = {
                    checkbox: checkbox,
                    slider: slider,
                    sliderContainer: sliderDiv,
                    yearRow: yearRow,
                    yearInput: yearInput,
                    hintEl: hintEl
                };

                catList.appendChild(li);
            });

            groupList.appendChild(catLi);
        });

        collapsibleArea.appendChild(groupList);
        groupLi.appendChild(collapsibleArea);

        const categoryButton = headerDiv.querySelector('wz-button');
        const categoryIcon = headerDiv.querySelector('i');
        if (!geoportalGroupOpen) categoryIcon?.classList.remove('upsideDown--OlXfE');

        const toggleCategory = (e) => {
            e?.stopPropagation();
            const isExpanded = collapsibleArea.getAttribute('aria-expanded') === 'true';
            geoportalGroupOpen = !isExpanded;

            collapsibleArea.setAttribute('aria-expanded', String(geoportalGroupOpen));
            collapsibleArea.style.display = geoportalGroupOpen ? '' : 'none';
            categoryIcon?.classList.toggle('upsideDown--OlXfE', geoportalGroupOpen);
            saveGeoSettings();
        };

        categoryButton.onclick = toggleCategory;
        headerDiv.querySelector('label').onclick = toggleCategory;

        refreshAllLayerUi();
    }

    function installLayerErrorHandlers() {
        const getLayer = e => {
            const t = e.target;
            if (!t || t.tagName !== 'IMG' || !/^http/.test(t.src)) return null;
            const container = t.closest('.geo-portal-layer');
            return (container && GEOPORTAL_LAYERS[container.dataset.geoLayer]) || null;
        };

        // zdarzenie "load" obrazka nie dociera do window, dlatego nasłuch jest na document
        document.addEventListener('error', e => {
            const layer = getLayer(e);
            if (!layer) return;
            const health = getHealth(layer.def);
            health.waitingSince = 0;
            health.hadError = true;
            if (++health.fails >= MAX_FAILS) blockService(layer.def.url);
            if (!layer.lastError) {
                layer.lastError = true;
                refreshLayerUi(layer);
            }
        }, true);

        document.addEventListener('load', e => {
            const layer = getLayer(e);
            if (!layer) return;
            const health = getHealth(layer.def);
            health.waitingSince = 0;
            health.fails = 0;
            health.step = 0;
            if (layer.lastError) {
                layer.lastError = false;
                refreshLayerUi(layer);
            }
        }, true);

        setInterval(checkServices, 2000);
    }

    let lastZoom = null;

    function onMapMove() {
        const zoom = window.W.map.getZoom();
        if (zoom === lastZoom) return;
        lastZoom = zoom;

        updateBaseZIndex();
        Object.values(GEOPORTAL_LAYERS).forEach(layer => {
            if (!layer.isEnabled) return;
            layer.updateVisibility();
            refreshLayerUi(layer);
        });
    }

    // ---------- ADDRESS (ALT + CLICK) ----------
    const ADDRESS_EVENT = 'wme-addons:address';
    const ADDRESS_MAX_ITEMS = 5;
    const ADDRESS_CACHE_MS = 5 * 60 * 1000;
    const ADDRESS_DRAG_PX = 5;
    const addressCache = new Map();
    let addressRequestId = 0;
    let addressAbort = null;
    let addressPointerDown = null;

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

    function httpGet(url, signal, timeout) {
        return new Promise((resolve, reject) => {
            if (signal.aborted) return reject(new Error('aborted'));
            let request = null;
            signal.addEventListener('abort', () => {
                request?.abort?.();
                reject(new Error('aborted'));
            }, { once: true });
            request = GM_xmlhttpRequest({
                method: 'GET',
                url: url,
                timeout: timeout,
                onload: r => (r.status >= 200 && r.status < 300)
                    ? resolve(r.responseText || '')
                    : reject(new Error('HTTP ' + r.status)),
                onerror: () => reject(new Error('network error')),
                ontimeout: () => reject(new Error('timeout'))
            });
        });
    }

    function getOLMap() {
        const map = window.W && window.W.map;
        return map?.getOLMap?.() || map?.olMap || map || null;
    }

    function isMapTarget(target) {
        if (!target?.closest) return false;
        if (target.closest('#geo-address-popup, #wme-addons-float, button, input, a, wz-button')) return false;
        if (target.closest('#WazeMap')) return true;
        const div = getOLMap()?.div;
        return !!(div?.contains && div.contains(target));
    }

    function getClickLonLat(e) {
        const olMap = getOLMap();
        const ol = window.OpenLayers;
        const el = olMap?.viewPortDiv || olMap?.div || document.getElementById('WazeMap');
        if (!el || !ol || !olMap?.getLonLatFromPixel) return null;

        const rect = el.getBoundingClientRect();
        const point = olMap.getLonLatFromPixel(new ol.Pixel(e.clientX - rect.left, e.clientY - rect.top));
        if (!point) return null;

        let { lon, lat } = point;
        if (Math.abs(lon) > 180 || Math.abs(lat) > 90) {
            ({ lon, lat } = new ol.LonLat(lon, lat)
                .transform(new ol.Projection('EPSG:900913'), new ol.Projection('EPSG:4326')));
        }
        return Number.isFinite(lon) && Number.isFinite(lat) ? { lon, lat } : null;
    }

    function distanceMeters(a, b) {
        const rad = Math.PI / 180;
        const dx = (b.lon - a.lon) * rad * Math.cos((a.lat + b.lat) / 2 * rad);
        const dy = (b.lat - a.lat) * rad;
        return Math.round(Math.hypot(dx, dy) * 6371009);
    }

    function cleanAddresses(items) {
        const seen = new Set();
        return items.filter(item => {
            if (!item.number) return false;
            const key = `${item.number}|${item.street}|${item.city}`.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        }).slice(0, ADDRESS_MAX_ITEMS);
    }

    async function fetchFromUug(pos, signal) {
        const url = 'https://services.gugik.gov.pl/uug/?request=GetAddressReverse' +
            `&location=POINT(${pos.lon.toFixed(6)}%20${pos.lat.toFixed(6)})&srid=4326&format=json`;
        const data = JSON.parse(await httpGet(url, signal, 5000));
        const text = v => String(v ?? '').trim();
        return cleanAddresses(Object.values(data?.results || {}).map(r => {
            const lon = parseFloat(r?.x);
            const lat = parseFloat(r?.y);
            const distance = Number.isFinite(lon) && Number.isFinite(lat) ? distanceMeters(pos, { lon, lat }) : null;
            return {
                number: text(r?.number || r?.numer_porzadkowy || r?.numer),
                street: text(r?.street),
                city: text(r?.city),
                distance: distance !== null && distance < 5000 ? distance : null
            };
        }));
    }

    async function fetchFromWms(pos, signal) {
        const d = 0.00025;
        const bbox = [pos.lat - d, pos.lon - d, pos.lat + d, pos.lon + d].map(v => v.toFixed(6)).join(',');
        const url = GEOPORTAL_SERVICES.adresy + '?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo' +
            '&LAYERS=A07_Punkty_adresowe&QUERY_LAYERS=A07_Punkty_adresowe&STYLES=&FORMAT=image/png&CRS=EPSG:4326' +
            `&BBOX=${bbox}&WIDTH=101&HEIGHT=101&I=50&J=50&FEATURE_COUNT=${ADDRESS_MAX_ITEMS}&INFO_FORMAT=text/xml`;
        const doc = new DOMParser().parseFromString((await httpGet(url, signal, 4000)).trim(), 'application/xml');
        if (doc.querySelector('parsererror')) return [];

        const all = Array.from(doc.getElementsByTagName('*'));
        const pick = (parent, names) => {
            const el = Array.from(parent.children).find(c => names.includes(c.localName.toLowerCase()) && c.textContent.trim());
            return el ? el.textContent.trim() : '';
        };
        return cleanAddresses(all.filter(el => el.children.length).map(el => ({
            number: pick(el, ['numer_porzadkowy', 'numerporzadkowy', 'numer', 'nr', 'pkt_numer']),
            street: pick(el, ['nazwa_ulicy', 'nazwaulicy', 'ulica', 'nazwa_1']),
            city: pick(el, ['nazwa_miejscowosci', 'nazwamiejscowosci', 'miejscowosc']),
            distance: null
        })));
    }

    async function fetchAddresses(pos, signal) {
        const key = pos.lon.toFixed(5) + '_' + pos.lat.toFixed(5);
        const cached = addressCache.get(key);
        if (cached && Date.now() - cached.time < ADDRESS_CACHE_MS) return cached.data;

        let failed = false;
        let items = [];
        try {
            items = await fetchFromUug(pos, signal);
        } catch (err) {
            if (signal.aborted) throw err;
            failed = true;
            console.warn('[WME Geoportal] UUG:', err);
        }
        if (!items.length) {
            try {
                items = await fetchFromWms(pos, signal);
            } catch (err) {
                if (signal.aborted) throw err;
                console.warn('[WME Geoportal] WMS:', err);
            }
        }

        const data = { status: items.length ? 'ok' : (failed ? 'error' : 'empty'), items: items };
        if (data.status === 'ok') {
            if (addressCache.size > 200) addressCache.clear();
            addressCache.set(key, { time: Date.now(), data: data });
        }
        return data;
    }

    // WME Addons potwierdza odbiór przez preventDefault(). Brak potwierdzenia = skryptu nie ma albo jest wyłączony.
    function sendToWmeAddons(data) {
        const event = new CustomEvent(ADDRESS_EVENT, { cancelable: true, detail: JSON.stringify(data) });
        return !document.dispatchEvent(event);
    }

    function closeAddressPopup(instant) {
        const popup = document.getElementById('geo-address-popup');
        if (!popup) return;
        if (instant) return popup.remove();
        popup.classList.add('geo-address--closing');
        setTimeout(() => popup.remove(), 260);
    }

    function showAddressPopup(x, y, data) {
        closeAddressPopup(true);

        const popup = document.createElement('div');
        popup.id = 'geo-address-popup';
        popup.innerHTML = `
            <div class="geo-address-body">
                <div class="geo-address-header">
                    <span>Adres</span>
                    <button type="button" class="geo-address-btn" title="Zamknij" aria-label="Zamknij">×</button>
                </div>
                <div class="geo-address-list"></div>
            </div>
            <div class="geo-address-timer geo-address-timer--run"><span></span></div>
        `;

        const list = popup.querySelector('.geo-address-list');
        if (data.status === 'ok') {
            list.append(...buildAddressRows(data.items, 'geo-address', 'Kopiuj'));
        } else {
            const empty = document.createElement('div');
            empty.className = 'geo-address-empty';
            empty.textContent = data.status === 'error'
                ? 'Usługa adresowa GUGiK nie odpowiada.'
                : 'Brak adresu w tym miejscu.';
            list.appendChild(empty);
        }

        popup.querySelector('.geo-address-header button').addEventListener('click', e => {
            e.stopPropagation();
            closeAddressPopup();
        });
        popup.querySelector('.geo-address-timer span').addEventListener('animationend', () => closeAddressPopup());

        document.body.appendChild(popup);
        const fit = (pos, size, max) => {
            const after = pos + 14;
            return Math.max(10, after + size + 10 <= max ? after : Math.min(pos - size - 14, max - size - 10));
        };
        popup.style.left = fit(x, popup.offsetWidth, window.innerWidth) + 'px';
        popup.style.top = fit(y, popup.offsetHeight, window.innerHeight) + 'px';
    }

    async function onAddressClick(e) {
        if (!e.altKey || e.ctrlKey || e.shiftKey || e.metaKey || e.button !== 0 || !isMapTarget(e.target)) return;

        const down = addressPointerDown;
        if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > ADDRESS_DRAG_PX) return;
        try {
            if (wmeSDK.Editing.isDrawingInProgress()) return;
        } catch (err) { /* skip */ }

        const pos = getClickLonLat(e);
        if (!pos) return;

        e.preventDefault();
        e.stopPropagation();

        const x = e.clientX;
        const y = e.clientY;
        const requestId = ++addressRequestId;
        addressAbort?.abort();
        addressAbort = new AbortController();

        try {
            const data = await fetchAddresses(pos, addressAbort.signal);
            if (requestId !== addressRequestId) return;
            if (sendToWmeAddons(data)) closeAddressPopup();
            else showAddressPopup(x, y, data);
        } catch (err) {
            if (requestId === addressRequestId) console.error('[WME Geoportal]', err);
        }
    }

    function initAddressClick() {
        window.addEventListener('pointerdown', e => { addressPointerDown = { x: e.clientX, y: e.clientY }; }, true);
        window.addEventListener('click', onAddressClick, true);
        window.addEventListener('keydown', e => { if (e.key === 'Escape') closeAddressPopup(); }, true);
    }

    function isWmeReady() {
        return !!document.getElementById('edit-panel') && wmeSDK.State.isReady() &&
            !!window.W?.map && !!window.OpenLayers;
    }

    function Geoportal_bootstrap() {
        if (!isWmeReady()) {
            setTimeout(Geoportal_bootstrap, 250);
            return;
        }

        updateBaseZIndex(true);
        LAYER_DEFS.forEach(def => createGeoLayer(def));

        installLayerErrorHandlers();
        window.W.map.events.register("moveend", window.W.map, onMapMove);
        onMapMove();
        injectIntoWmeLayerSwitcher();
        initAddressClick();

        setTimeout(updateBaseZIndex, 1000);
        setTimeout(updateBaseZIndex, 3000);
        setInterval(() => updateBaseZIndex(false), 1000);
        try {
            if (wmeSDK.Events && typeof wmeSDK.Events.on === 'function') {
                ['wme-map-layer-added', 'wme-map-layer-changed', 'wme-map-layer-removed'].forEach(ev => {
                    wmeSDK.Events.on({ eventName: ev, eventHandler: () => updateBaseZIndex(false) });
                });
            }
        } catch (e) { /* skip */ }
    }

    PAGE.SDK_INITIALIZED.then(() => {
        wmeSDK = window.getWmeSdk({ scriptId: "wme-geoportal", scriptName: "WME Geoportal" });
        Geoportal_bootstrap();
    });

    addStyles();
})(PAGE);
