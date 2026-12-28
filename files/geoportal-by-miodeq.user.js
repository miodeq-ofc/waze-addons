// ==UserScript==
// @name            WME Geoportal by Miodeq
// @version         1.2.2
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

(function (window) {
    'use strict';

    let wmeSDK;
    let geoportalGroupOpen = true;
    let geoCategoryOpen = {};
    let saveTimer = null;

    const GEOPORTAL_SERVICES = {
        orto_wmts: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution",
        orto: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution",
        orto_high_wmts: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/HighResolution",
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

        { name: "Ortofoto", category: "Ortofoto / OSM", url: GEOPORTAL_SERVICES.orto, layers: "Raster", format: "image/jpeg", transparent: false, base: true, minZoom: 0, sources: [{ type: "wmts3857", url: GEOPORTAL_SERVICES.orto_wmts }, { type: "wms", url: GEOPORTAL_SERVICES.orto, crs: "EPSG:3857" }] },
        { name: "Ortofoto szczegółowa", category: "Ortofoto / OSM", url: GEOPORTAL_SERVICES.orto_high, layers: "Raster", format: "image/png", transparent: true, base: true, minZoom: 14, sources: [{ type: "wmts4326", url: GEOPORTAL_SERVICES.orto_high_wmts }, { type: "wms", url: GEOPORTAL_SERVICES.orto_high, crs: "EPSG:4326" }] },
        { name: "Ortofoto archiwalna", category: "Ortofoto / OSM", url: GEOPORTAL_SERVICES.orto_std_time, layers: "Raster", format: "image/jpeg", transparent: false, base: true, minZoom: 0, timeRange: [1995, 2026], defaultTime: 2015, sources: [{ type: "wms", url: GEOPORTAL_SERVICES.orto_std_time, crs: "EPSG:3857" }] },
        { name: "Ortofoto archiwalna szczegółowa", category: "Ortofoto / OSM", url: GEOPORTAL_SERVICES.orto_high_time, layers: "Image", format: "image/jpeg", transparent: false, base: true, minZoom: 14, timeRange: [2012, 2026], defaultTime: 2018, sources: [{ type: "wms", url: GEOPORTAL_SERVICES.orto_high_time, crs: "EPSG:4326" }] },
        { name: "OSM", category: "Ortofoto / OSM", url: GEOPORTAL_SERVICES.osm, layers: "osm_3857", format: "image/png", transparent: false, base: true, minZoom: 0 },

        { name: "Adresy", category: "Adresy i Ulice", url: GEOPORTAL_SERVICES.adresy, layers: "A07_Punkty_adresowe", format: "image/png", transparent: true, minZoom: 18, note: "Alt + klik na mapie pokazuje adres" },
        { name: "Ulice", category: "Adresy i Ulice", url: GEOPORTAL_SERVICES.adresy, layers: "A08_Ulice_Linie", format: "image/png", transparent: true, minZoom: 12 },
        { name: "Place / Parki", category: "Adresy i Ulice", url: GEOPORTAL_SERVICES.adresy, layers: "A08_Ulice_Powierzchnie", format: "image/png", transparent: true, minZoom: 12 },

        { name: "Działki i numery działek", category: "Działki i budynki", url: GEOPORTAL_SERVICES.parcels, layers: "dzialki,numery_dzialek", format: "image/png", transparent: true, minZoom: 17 },
        { name: "Budynki", category: "Działki i budynki", url: GEOPORTAL_SERVICES.parcels, layers: "budynki", format: "image/png", transparent: true, minZoom: 17 },
        { name: "Kontury klasyfikacyjne", category: "Działki i budynki", url: GEOPORTAL_SERVICES.parcels, layers: "kontury", format: "image/png", transparent: true, minZoom: 17 },
        { name: "Użytki gruntowe", category: "Działki i budynki", url: GEOPORTAL_SERVICES.parcels, layers: "uzytki", format: "image/png", transparent: true, minZoom: 17 },

        { name: "Miasta", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A04_Granice_miast", format: "image/png", transparent: true, minZoom: 0 },
        { name: "Granice obrębów", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A06_Granice_obrebow_ewidencyjnych", format: "image/png", transparent: true, minZoom: 0 },
        { name: "Jednostki ewidencyjne", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A05_Granice_jednostek_ewidencyjnych", format: "image/png", transparent: true, minZoom: 0 },
        { name: "Gminy", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A03_Granice_gmin", format: "image/png", transparent: true, minZoom: 0 },
        { name: "Powiaty", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A02_Granice_powiatow", format: "image/png", transparent: true, minZoom: 0 },
        { name: "Województwa", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A01_Granice_wojewodztw", format: "image/png", transparent: true, minZoom: 0 },
        { name: "Granica PL", category: "Podział Administracyjny", url: GEOPORTAL_SERVICES.border_city, layers: "A00_Granice_panstwa", format: "image/png", transparent: true, minZoom: 0 },

        { name: "Drogi", category: "Topografia", url: GEOPORTAL_SERVICES.mileage, layers: "planowane,wbudowie,pikietaz,drugorzedne,glowne,ekspresowe,autostrady", format: "image/png", transparent: true, minZoom: 0 },
        { name: "Obiekty topograficzne", category: "Topografia", url: GEOPORTAL_SERVICES.topo, layers: "bdot", format: "image/png", transparent: true, minZoom: 14 },
        { name: "Cieniowanie NMT", category: "Topografia", url: GEOPORTAL_SERVICES.nmt, layers: "Raster", format: "image/jpeg", transparent: false, base: true, minZoom: 0, sources: [{ type: "wms", url: GEOPORTAL_SERVICES.nmt, crs: "EPSG:4326" }] },

        { name: "BDOT - Gruntowa", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "DrDGr,DrLGr", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Utwardzona", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "JDrLNUt", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Twarda", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "JDLNTw,JDrZTw", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Główna", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "JDrG", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - W budowie", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "DrEk", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Jezdnia", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "JDrEk", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Autostrada", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "JAu", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Autostrada w budowie", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "AuBud", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Numer drogi", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "NrDr", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Nazwa drogi", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "NazDr", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Nazwa ulicy", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "NazUl", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Mosty i tunele", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "MosD,TunD", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Obiekty komunikacyjne", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "ObKom", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Tramwaj", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "LTra", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Koleje", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "LKNc,LKBu,LKNelJ,LKNelD,LKNelW,LKZelJ,LKZelD,LKZelW,TSt", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOT - Budynki", category: "BDOT", url: GEOPORTAL_SERVICES.kompozycja, layers: "BudMJ,BudMW,BudMWy,BudU,BudUWy,BudP1,BudP2,BudPWy,BudGo,BudZr", format: "image/png", transparent: true, minZoom: 14 },
        { name: "BDOO - Drogi", category: "BDOT", url: GEOPORTAL_SERVICES.bdoo, layers: "25,26,27,28,29,30,31,32,33,34,36,44", format: "image/png", transparent: true, minZoom: 6, maxZoom: 13 },
        { name: "BDOO - Miejscowości", category: "BDOT", url: GEOPORTAL_SERVICES.bdoo, layers: "42,43,45", format: "image/png", transparent: true, minZoom: 6, maxZoom: 13 },

        { name: "MPZP - granice planów", category: "Planowanie przestrzenne", url: GEOPORTAL_SERVICES.kimp, layers: "granice", format: "image/png", transparent: true, minZoom: 10 },
        { name: "MPZP - plany rastrowe", category: "Planowanie przestrzenne", url: GEOPORTAL_SERVICES.kimp, layers: "raster", format: "image/png", transparent: true, minZoom: 10 },
        { name: "MPZP - plan wektorowy", category: "Planowanie przestrzenne", url: GEOPORTAL_SERVICES.kimp, layers: "wektor-str,wektor-lzb,wektor-pow,wektor-lin,wektor-pkt", format: "image/png", transparent: true, minZoom: 10 },
        { name: "Studium - kierunki zagospodarowania", category: "Planowanie przestrzenne", url: GEOPORTAL_SERVICES.kiskzp, layers: "studium", format: "image/png", transparent: true, minZoom: 10 },
        { name: "Studium - gminy", category: "Planowanie przestrzenne", url: GEOPORTAL_SERVICES.kiskzp, layers: "gminy", format: "image/png", transparent: true, minZoom: 6 },

        { name: "KIUT - Sieć gazowa", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_gazowy", format: "image/png", transparent: true, minZoom: 16 },
        { name: "KIUT - Sieć wodociągowa", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_wodociagowy", format: "image/png", transparent: true, minZoom: 16 },
        { name: "KIUT - Sieć kanalizacyjna", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_kanalizacyjny", format: "image/png", transparent: true, minZoom: 16 },
        { name: "KIUT - Sieć elektroenergetyczna", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_elektroenergetyczny", format: "image/png", transparent: true, minZoom: 16 },
        { name: "KIUT - Sieć telekomunikacyjna", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_telekomunikacyjny", format: "image/png", transparent: true, minZoom: 16 },
        { name: "KIUT - Sieć ciepłownicza", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_cieplowniczy", format: "image/png", transparent: true, minZoom: 16 },
        { name: "KIUT - Inne sieci", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kiut, layers: "przewod_niezidentyfikowany,przewod_specjalny,przewod_urzadzenia", format: "image/png", transparent: true, minZoom: 16 },
        { name: "KGESUT - Hydranty", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kgesut, layers: "hydranty", format: "image/png", transparent: true, minZoom: 16 },
        { name: "KGESUT - Stacje ładowania", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kgesut, layers: "stacje_ladowania", format: "image/png", transparent: true, minZoom: 14 },
        { name: "KGESUT - Turbiny wiatrowe", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kgesut, layers: "turbiny_wiatrowe", format: "image/png", transparent: true, minZoom: 12 },
        { name: "KGESUT - Wieże telekomunikacyjne", category: "Uzbrojenie terenu", url: GEOPORTAL_SERVICES.kgesut, layers: "wieze_telekomunikacyjne", format: "image/png", transparent: true, minZoom: 14 }
    ];

    const MAX_LOADS_PER_HOST = 3;
    const MAX_TILES_PER_SOURCE = 6;
    const LOAD_DELAY_MS = 200;
    const WMTS_TIMEOUT_MS = 8000;
    const WMS_TILE_TIMEOUT_MS = 20000;
    const TILE_FAILS = 4;
    const TILE_TRIES = 3;
    const TILE_RETRY_MS = 3000;
    const LOAD_TIMEOUT_MS = 20000;
    const ERROR_RETRY_MS = 5000;
    const MAX_FAILS = 3;
    const BLOCK_STEPS_MS = [30000, 60000, 120000, 300000];
    const MAX_IMAGE_SIDE = 4096;
    const COMFORT_IMAGE_SIDE = 2560;
    const IMAGE_MARGIN = 1.2;
    const EARTH_RADIUS = 6378137;
    const WORLD_HALF = Math.PI * EARTH_RADIUS;
    const ZOOM0_RES = 2 * WORLD_HALF / 256;
    const WMS_MIN_RES = ZOOM0_RES / Math.pow(2, 21);
    const WMTS_3857_MAX_LEVEL = 19;
    const WMTS_4326 = { lon: 12, lat: 56, size: 512, maxLevel: 16, res0: 30238155.714402866 * 0.00028 / (EARTH_RADIUS * Math.PI / 180) };
    const WMTS_LIMITS = { level: 19, minX: 282263, maxX: 298123, minY: 166126, maxY: 180245 };

    const GEOPORTAL_LAYERS = {};
    const GEO_UI = {};
    const SERVICE_HEALTH = {};
    const activeLoads = new Set();
    let loadQueue = [];
    let tileQueue = [];
    const activeTiles = {};
    let refreshTimer = null;
    let refreshAt = 0;
    let lastZoom = null;
    let baseZIndex = 1;
    let nextOverlayZ = 3000;
    let overlayOrder = 0;

    function getOLMap() {
        const map = window.W && window.W.map;
        return map?.getOLMap?.() || map?.olMap || map || null;
    }

    function getLayerContainer() {
        const olMap = getOLMap();
        return olMap?.layerContainerDiv || olMap?.getLayersByName?.('roads')?.[0]?.div?.parentNode || null;
    }

    function getView() {
        const olMap = getOLMap();
        const extent = olMap?.getExtent?.();
        const size = olMap?.getSize?.();
        if (!extent || !size || !(size.w > 0) || !(size.h > 0) || !Number.isFinite(extent.left)) return null;
        return {
            left: extent.left,
            right: extent.right,
            top: extent.top,
            bottom: extent.bottom,
            w: size.w,
            h: size.h,
            res: (extent.right - extent.left) / size.w
        };
    }

    function getHealth(service) {
        if (!SERVICE_HEALTH[service.url]) SERVICE_HEALTH[service.url] = { fails: 0, step: 0, blockedUntil: 0, retryAt: 0 };
        return SERVICE_HEALTH[service.url];
    }

    function resetHealth(service) {
        Object.assign(getHealth(service), { fails: 0, step: 0, blockedUntil: 0, retryAt: 0 });
    }

    function isBlocked(service) {
        return getHealth(service).blockedUntil > Date.now();
    }

    function blockService(service) {
        const health = getHealth(service);
        const delay = BLOCK_STEPS_MS[Math.min(health.step, BLOCK_STEPS_MS.length - 1)];
        health.step++;
        health.fails = 0;
        health.blockedUntil = Date.now() + delay;
        health.retryAt = health.blockedUntil;
        return delay;
    }

    function isLayerBlocked(layer) {
        return layer.def.sources ? layer.def.sources.every(isBlocked) : isBlocked(layer.def);
    }

    function lonToX(lon) {
        return lon * Math.PI / 180 * EARTH_RADIUS;
    }

    function latToY(lat) {
        return Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * EARTH_RADIUS;
    }

    function xToLon(x) {
        return x / EARTH_RADIUS * 180 / Math.PI;
    }

    function yToLat(y) {
        return Math.atan(Math.sinh(y / EARTH_RADIUS)) * 180 / Math.PI;
    }

    function covers(image, view) {
        if (!image || Math.abs(image.viewRes / view.res - 1) > 0.001) return false;
        const slack = view.res;
        return image.left <= view.left + slack && image.right >= view.right - slack &&
            image.bottom <= view.bottom + slack && image.top >= view.top - slack;
    }

    function getImageArea(view) {
        const side = Math.max(view.w, view.h);
        const ratio = side * IMAGE_MARGIN <= COMFORT_IMAGE_SIDE ? IMAGE_MARGIN : Math.max(1, COMFORT_IMAGE_SIDE / side);
        const dx = (view.right - view.left) * (ratio - 1) / 2;
        const dy = (view.top - view.bottom) * (ratio - 1) / 2;
        const area = {
            left: view.left - dx,
            right: view.right + dx,
            top: view.top + dy,
            bottom: view.bottom - dy,
            viewRes: view.res
        };
        const res = Math.max(view.res, WMS_MIN_RES);
        const width = (area.right - area.left) / res;
        const height = (area.top - area.bottom) / res;
        const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height));
        area.width = Math.max(1, Math.round(width * scale));
        area.height = Math.max(1, Math.round(height * scale));
        return area;
    }

    function getWmsUrl(layer, service, crs, area) {
        const def = layer.def;
        const bbox = crs === 'EPSG:4326'
            ? [yToLat(area.bottom), xToLon(area.left), yToLat(area.top), xToLon(area.right)]
            : [area.left, area.bottom, area.right, area.top];
        const params = new URLSearchParams({
            SERVICE: 'WMS',
            VERSION: '1.3.0',
            REQUEST: 'GetMap',
            LAYERS: def.layers,
            STYLES: '',
            FORMAT: def.format,
            TRANSPARENT: def.transparent ? 'TRUE' : 'FALSE',
            CRS: crs,
            BBOX: bbox.join(','),
            WIDTH: area.width,
            HEIGHT: area.height
        });
        const time = layer.getTimeParam();
        if (time) params.set('TIME', time);
        return service.url + '?' + params.toString();
    }

    function getWmtsUrl(source, set, tile) {
        return source.url + '?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTOFOTOMAPA&STYLE=default&FORMAT=image/jpeg' +
            `&TILEMATRIXSET=${set}&TILEMATRIX=${set}:${tile.z}&TILEROW=${tile.y}&TILECOL=${tile.x}`;
    }

    function createImageElement() {
        const el = document.createElement('img');
        el.alt = '';
        el.draggable = false;
        el.decoding = 'async';
        el.fetchPriority = 'low';
        el.style.setProperty('pointer-events', 'none', 'important');
        return el;
    }

    function getOrigin(view) {
        const px = getOLMap().getLayerPxFromLonLat(new window.OpenLayers.LonLat(view.left, view.top));
        return { x: Math.round(px.x), y: Math.round(px.y) };
    }

    function placeElement(el, area, view, origin) {
        const left = Math.round((area.left - view.left) / view.res);
        const right = Math.round((area.right - view.left) / view.res);
        const top = Math.round((view.top - area.top) / view.res);
        const bottom = Math.round((view.top - area.bottom) / view.res);
        el.style.left = origin.x + left + 'px';
        el.style.top = origin.y + top + 'px';
        el.style.width = right - left + 'px';
        el.style.height = bottom - top + 'px';
    }

    function getSource(layer) {
        const index = layer.def.sources.findIndex(source => !isBlocked(source));
        return index === -1 ? null : { index: index, source: layer.def.sources[index] };
    }

    function getGrid(source, view) {
        if (source.type === 'wmts4326') {
            const cos = Math.cos(yToLat((view.top + view.bottom) / 2) * Math.PI / 180);
            const wanted = xToLon(view.res) * Math.sqrt(cos);
            const z = Math.max(0, Math.min(WMTS_4326.maxLevel, Math.round(Math.log2(WMTS_4326.res0 / wanted))));
            const span = WMTS_4326.res0 / Math.pow(2, z) * WMTS_4326.size;
            return {
                z: z,
                minX: Math.floor((xToLon(view.left) - WMTS_4326.lon) / span),
                maxX: Math.floor((xToLon(view.right) - WMTS_4326.lon) / span),
                minY: Math.floor((WMTS_4326.lat - yToLat(view.top)) / span),
                maxY: Math.floor((WMTS_4326.lat - yToLat(view.bottom)) / span),
                area: (x, y) => ({
                    left: lonToX(WMTS_4326.lon + x * span),
                    right: lonToX(WMTS_4326.lon + (x + 1) * span),
                    top: latToY(WMTS_4326.lat - y * span),
                    bottom: latToY(WMTS_4326.lat - (y + 1) * span)
                })
            };
        }
        const zoom = Math.round(Math.log2(ZOOM0_RES / view.res));
        const z = source.type === 'wmts3857'
            ? Math.max(0, Math.min(WMTS_3857_MAX_LEVEL, zoom))
            : Math.max(0, Math.min(20, zoom - 1));
        const span = 2 * WORLD_HALF / Math.pow(2, z);
        return {
            z: z,
            minX: Math.floor((view.left + WORLD_HALF) / span),
            maxX: Math.floor((view.right + WORLD_HALF) / span),
            minY: Math.floor((WORLD_HALF - view.top) / span),
            maxY: Math.floor((WORLD_HALF - view.bottom) / span),
            area: (x, y) => ({
                left: x * span - WORLD_HALF,
                right: (x + 1) * span - WORLD_HALF,
                top: WORLD_HALF - y * span,
                bottom: WORLD_HALF - (y + 1) * span,
                width: 512,
                height: 512
            })
        };
    }

    function isInWmtsBounds(area) {
        const span = 2 * WORLD_HALF / Math.pow(2, WMTS_LIMITS.level);
        const slack = 0.01;
        return area.right > WMTS_LIMITS.minX * span - WORLD_HALF + slack &&
            area.left < (WMTS_LIMITS.maxX + 1) * span - WORLD_HALF - slack &&
            area.top > WORLD_HALF - (WMTS_LIMITS.maxY + 1) * span + slack &&
            area.bottom < WORLD_HALF - WMTS_LIMITS.minY * span - slack;
    }

    function getNeededTiles(layer, view) {
        const current = getSource(layer);
        if (!current) return null;
        const grid = getGrid(current.source, view);
        const midX = (view.left + view.right) / 2;
        const midY = (view.top + view.bottom) / 2;
        const tiles = [];
        for (let x = grid.minX; x <= grid.maxX; x++) {
            for (let y = grid.minY; y <= grid.maxY; y++) {
                const area = grid.area(x, y);
                if (current.source.type !== 'wms' && !isInWmtsBounds(area)) continue;
                tiles.push({
                    key: `${current.index}/${grid.z}/${x}/${y}`,
                    group: `${current.index}/${grid.z}`,
                    source: current.source,
                    x: x,
                    y: y,
                    z: grid.z,
                    area: area,
                    far: Math.hypot((area.left + area.right) / 2 - midX, (area.top + area.bottom) / 2 - midY)
                });
            }
        }
        return tiles.sort((a, b) => a.far - b.far);
    }

    function getTileUrl(layer, tile) {
        if (tile.source.type === 'wmts3857') return getWmtsUrl(tile.source, 'EPSG:3857', tile);
        if (tile.source.type === 'wmts4326') return getWmtsUrl(tile.source, 'EPSG:4326', tile);
        return getWmsUrl(layer, tile.source, tile.source.crs, tile.area);
    }

    function isBlankTile(el) {
        try {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 16;
            const context = canvas.getContext('2d', { willReadFrequently: true });
            context.drawImage(el, 0, 0, 16, 16);
            const data = context.getImageData(0, 0, 16, 16).data;
            let white = true;
            let black = true;
            for (let i = 0; i < data.length && (white || black); i += 4) {
                if (Math.min(data[i], data[i + 1], data[i + 2]) < 252) white = false;
                if (Math.max(data[i], data[i + 1], data[i + 2]) > 3) black = false;
            }
            return white || black;
        } catch (err) {
            return false;
        }
    }

    function stopTile(tile) {
        if (tile.state !== 'loading') return;
        activeTiles[tile.source.url]--;
        clearTimeout(tile.timer);
        tile.el.onload = null;
        tile.el.onerror = null;
    }

    function dropTile(layer, tile) {
        if (tile.state === 'loading') {
            stopTile(tile);
            tile.el.removeAttribute('src');
        }
        if (tile.el) tile.el.remove();
        tile.state = 'dropped';
        layer.tiles.delete(tile.key);
    }

    function dropTiles(layer) {
        Array.from(layer.tiles.values()).forEach(tile => dropTile(layer, tile));
        tileQueue = tileQueue.filter(item => item.layer !== layer);
    }

    function pruneTiles(layer, view, needed) {
        const neededKeys = new Set(needed.map(tile => tile.key));
        const group = needed.length ? needed[0].group : null;
        const ready = needed.every(tile => ['loaded', 'blank', 'failed'].includes(layer.tiles.get(tile.key)?.state));
        const marginX = view.right - view.left;
        const marginY = view.top - view.bottom;
        layer.tiles.forEach(tile => {
            if (neededKeys.has(tile.key)) return;
            const near = tile.area.right > view.left - marginX && tile.area.left < view.right + marginX &&
                tile.area.top > view.bottom - marginY && tile.area.bottom < view.top + marginY;
            const keep = tile.group === group ? near : near && !ready;
            if (tile.state !== 'loaded' || !keep) dropTile(layer, tile);
        });
    }

    function finishTile(layer, tile, state) {
        stopTile(tile);
        tile.state = state;
        const view = getView();
        const needed = view && getNeededTiles(layer, view);
        if (needed) pruneTiles(layer, view, needed);
        pumpTiles();
    }

    function onTileLoad(layer, tile) {
        resetHealth(tile.source);
        if (tile.source.type === 'wmts4326' && isBlankTile(tile.el)) {
            finishTile(layer, tile, 'blank');
            return;
        }
        const view = getView();
        const container = getLayerContainer();
        if (view && container) {
            placeElement(tile.el, tile.area, view, getOrigin(view));
            tile.el.style.zIndex = tile.z;
            layer.getDiv(container).appendChild(tile.el);
        }
        finishTile(layer, tile, 'loaded');
        if (layer.lastError) {
            layer.lastError = false;
            refreshLayerUi(layer);
        }
    }

    function onTileFail(layer, tile) {
        stopTile(tile);
        tile.el.removeAttribute('src');
        tile.tries++;
        tile.state = tile.tries < TILE_TRIES ? 'retry' : 'failed';
        tile.retryAt = Date.now() + TILE_RETRY_MS;

        const health = getHealth(tile.source);
        if (!isBlocked(tile.source) && ++health.fails >= TILE_FAILS) {
            const delay = blockService(tile.source);
            getLayersOfService(tile.source.url).forEach(other => {
                other.tiles.forEach(item => {
                    if (item.source === tile.source && item.state !== 'loaded') dropTile(other, item);
                });
                other.lastError = isLayerBlocked(other);
                refreshLayerUi(other);
            });
            scheduleRefresh(getSource(layer) ? 0 : delay + 50);
        } else {
            scheduleRefresh(TILE_RETRY_MS + 50);
        }
        pumpTiles();
    }

    function startTile(layer, tile) {
        const el = createImageElement();
        tile.el = el;
        tile.state = 'loading';
        activeTiles[tile.source.url] = (activeTiles[tile.source.url] || 0) + 1;
        if (tile.source.type === 'wmts4326') el.crossOrigin = 'anonymous';
        el.onload = () => onTileLoad(layer, tile);
        el.onerror = () => onTileFail(layer, tile);
        tile.timer = setTimeout(() => onTileFail(layer, tile),
            tile.source.type === 'wms' ? WMS_TILE_TIMEOUT_MS : WMTS_TIMEOUT_MS);
        el.src = getTileUrl(layer, tile);
    }

    function pumpTiles() {
        const waiting = [];
        tileQueue.forEach(item => {
            if (item.tile.state !== 'queued' || item.layer.tiles.get(item.tile.key) !== item.tile) return;
            if ((activeTiles[item.tile.source.url] || 0) >= MAX_TILES_PER_SOURCE) waiting.push(item);
            else startTile(item.layer, item.tile);
        });
        tileQueue = waiting;
    }

    function refreshTiles(layer, view) {
        tileQueue = tileQueue.filter(item => item.layer !== layer);
        const needed = getNeededTiles(layer, view);
        if (!needed) return;
        pruneTiles(layer, view, needed);
        const now = Date.now();
        needed.forEach(wanted => {
            let tile = layer.tiles.get(wanted.key);
            if (!tile) {
                tile = Object.assign(wanted, { state: 'queued', tries: 0, retryAt: 0, el: null, timer: null });
                layer.tiles.set(tile.key, tile);
            } else if (tile.state === 'retry' && tile.retryAt <= now) {
                tile.state = 'queued';
            }
            if (tile.state === 'queued') tileQueue.push({ layer: layer, tile: tile });
        });
    }

    function moveTiles(layer, view, origin) {
        const needed = layer.effectiveVisible() ? getNeededTiles(layer, view) : null;
        if (needed) pruneTiles(layer, view, needed);
        layer.tiles.forEach(tile => {
            if (tile.state === 'loaded') placeElement(tile.el, tile.area, view, origin);
        });
    }

    function placeImage(layer, view, origin) {
        const image = layer.image;
        if (!image) return;
        const scale = image.viewRes / view.res;
        const visible = scale <= 8 && scale >= 0.125;
        image.el.style.display = visible ? 'block' : 'none';
        if (visible) placeElement(image.el, image, view, origin || getOrigin(view));
    }

    function dropImage(layer) {
        if (!layer.image) return;
        layer.image.el.remove();
        layer.image = null;
    }

    function cancelLoad(layer) {
        loadQueue = loadQueue.filter(item => item !== layer);
        const job = layer.job;
        if (!job) return;
        layer.job = null;
        activeLoads.delete(job);
        clearTimeout(job.timer);
        job.el.onload = null;
        job.el.onerror = null;
        job.el.removeAttribute('src');
    }

    function finishLoad(layer, job) {
        layer.job = null;
        activeLoads.delete(job);
        clearTimeout(job.timer);
        job.el.onload = null;
        job.el.onerror = null;
    }

    function failLoad(layer, job, timedOut) {
        if (layer.job !== job) return;
        finishLoad(layer, job);
        job.el.removeAttribute('src');
        layer.lastError = true;

        const health = getHealth(layer.def);
        health.fails += timedOut ? MAX_FAILS : 1;
        let delay = ERROR_RETRY_MS;
        if (isBlocked(layer.def)) {
            delay = health.blockedUntil - Date.now();
        } else if (health.fails >= MAX_FAILS) {
            delay = blockService(layer.def);
            getLayersOfService(layer.def.url).forEach(other => {
                cancelLoad(other);
                refreshLayerUi(other);
            });
        } else {
            health.retryAt = Date.now() + delay;
        }
        refreshLayerUi(layer);
        scheduleRefresh(delay + 50);
        pumpQueue();
    }

    function showLoadedImage(layer, job) {
        if (layer.job !== job) return;
        finishLoad(layer, job);

        resetHealth(layer.def);
        layer.lastError = false;

        const view = getView();
        const container = getLayerContainer();
        if (view && container && layer.effectiveVisible()) {
            const div = layer.getDiv(container);
            const old = layer.image;
            layer.image = Object.assign({ el: job.el }, job.area);
            placeImage(layer, view);
            div.appendChild(job.el);
            if (old) old.el.remove();
        }
        refreshLayerUi(layer);
        pumpQueue();
    }

    function startLoad(layer, view) {
        const el = createImageElement();
        const area = getImageArea(view);
        const job = { el: el, area: area, timer: null, host: getHost(layer) };
        layer.job = job;
        activeLoads.add(job);

        el.onload = () => {
            const show = () => showLoadedImage(layer, job);
            if (el.decode) el.decode().then(show, show);
            else show();
        };
        el.onerror = () => failLoad(layer, job, false);
        job.timer = setTimeout(() => failLoad(layer, job, true), LOAD_TIMEOUT_MS);
        el.src = getWmsUrl(layer, layer.def, 'EPSG:3857', area);
    }

    function needsLoad(layer, view) {
        return layer.effectiveVisible() && !covers(layer.image, view) && !(layer.job && covers(layer.job.area, view));
    }

    function getHost(layer) {
        return new URL(layer.def.url).host;
    }

    function countActive(host) {
        return Array.from(activeLoads).filter(job => job.host === host).length;
    }

    function pumpQueue() {
        const view = getView();
        if (!view) return;
        const waiting = [];
        loadQueue.forEach(layer => {
            if (!needsLoad(layer, view) || getHealth(layer.def).retryAt > Date.now()) return;
            if (countActive(getHost(layer)) >= MAX_LOADS_PER_HOST) waiting.push(layer);
            else startLoad(layer, view);
        });
        loadQueue = waiting;
    }

    function scheduleRefresh(delay) {
        const at = Date.now() + delay;
        if (refreshTimer && refreshAt <= at) return;
        clearTimeout(refreshTimer);
        refreshAt = at;
        refreshTimer = setTimeout(refreshLayers, delay);
    }

    function refreshLayers() {
        clearTimeout(refreshTimer);
        refreshTimer = null;

        const enabled = Object.values(GEOPORTAL_LAYERS).filter(layer => layer.isEnabled);
        if (!enabled.length) return;

        const view = getView();
        if (!view || !getLayerContainer()) {
            scheduleRefresh(1000);
            return;
        }

        const now = Date.now();
        let nextRetry = Infinity;
        loadQueue = [];
        enabled.forEach(layer => {
            refreshLayerUi(layer);
            if (layer.def.sources) {
                if (!layer.effectiveVisible()) return;
                refreshTiles(layer, view);
                layer.tiles.forEach(tile => {
                    if (tile.state === 'retry') nextRetry = Math.min(nextRetry, tile.retryAt);
                });
                if (isLayerBlocked(layer)) {
                    nextRetry = Math.min(nextRetry, ...layer.def.sources.map(source => getHealth(source).blockedUntil));
                }
                return;
            }
            if (!needsLoad(layer, view)) return;
            cancelLoad(layer);
            const retryAt = getHealth(layer.def).retryAt;
            if (retryAt > now) nextRetry = Math.min(nextRetry, retryAt);
            else loadQueue.push(layer);
        });
        pumpQueue();
        pumpTiles();
        if (nextRetry !== Infinity) scheduleRefresh(Math.max(0, nextRetry - now) + 50);
    }

    function getLayersOfService(url) {
        return Object.values(GEOPORTAL_LAYERS).filter(layer => layer.isEnabled && (layer.def.sources || [layer.def]).some(service => service.url === url));
    }

    function onMapMove() {
        try {
            const enabled = Object.values(GEOPORTAL_LAYERS).filter(layer => layer.isEnabled);
            if (!enabled.length) return;
            const view = getView();
            if (!view) return;

            const zoom = window.W.map.getZoom();
            const zoomChanged = zoom !== lastZoom;
            lastZoom = zoom;

            const origin = getOrigin(view);
            enabled.forEach(layer => {
                if (layer.job && !covers(layer.job.area, view)) cancelLoad(layer);
                if (zoomChanged) layer.applyVisibility();
                if (layer.def.sources) moveTiles(layer, view, origin);
                else placeImage(layer, view, origin);
            });
            clearTimeout(refreshTimer);
            refreshTimer = null;
            scheduleRefresh(LOAD_DELAY_MS);
        } catch (err) {
            console.error('[WME Geoportal]', err);
        }
    }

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
        } catch (e) {}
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
            if (layer.isEnabled && isLayerBlocked(layer)) {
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
        GEOPORTAL_LAYERS[def.name] = {
            def: def,
            name: def.name,
            overlayOrder: order,
            isEnabled: !!settings.enabledLayers[def.name],
            opacity: (typeof settings.layerOpacity[def.name] === 'number') ? Math.max(0, Math.min(1, settings.layerOpacity[def.name])) : 1.0,
            timeValue: def.timeRange
                ? (parseInt(settings.timeValues[def.name], 10) || def.defaultTime)
                : null,
            zIndex: def.base ? baseZIndex : nextOverlayZ + order,
            div: null,
            image: null,
            job: null,
            tiles: new Map(),
            order: Object.keys(GEOPORTAL_LAYERS).length,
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

            getDiv: function (container) {
                if (!this.div) {
                    this.div = document.createElement('div');
                    this.div.className = 'geo-portal-layer';
                    this.div.dataset.geoLayer = this.name;
                    this.div.style.opacity = this.opacity;
                    this.div.style.zIndex = this.zIndex;
                    this.div.style.setProperty('pointer-events', 'none', 'important');
                }
                if (this.div.parentNode !== container) {
                    const next = Object.values(GEOPORTAL_LAYERS)
                        .filter(layer => layer.order > this.order && layer.div?.parentNode === container)
                        .sort((a, b) => a.order - b.order)[0];
                    container.insertBefore(this.div, next ? next.div : null);
                }
                return this.div;
            },

            applyVisibility: function () {
                const visible = this.effectiveVisible();
                if (!visible) {
                    cancelLoad(this);
                    dropImage(this);
                    dropTiles(this);
                }
                if (this.div) this.div.style.display = visible ? 'block' : 'none';
                refreshLayerUi(this);
            },

            remove: function () {
                cancelLoad(this);
                dropImage(this);
                dropTiles(this);
                if (this.div) this.div.remove();
                this.div = null;
            },

            setZIndex: function (z) {
                this.zIndex = z;
                if (this.div) this.div.style.zIndex = z;
            },

            setVisibility: function (v) {
                this.isEnabled = !!v;
                this.lastError = false;
                if (this.isEnabled) {
                    (this.def.sources || [this.def]).forEach(resetHealth);
                    this.applyVisibility();
                    scheduleRefresh(0);
                } else {
                    this.remove();
                    refreshLayerUi(this);
                    pumpQueue();
                    pumpTiles();
                }
            },

            setOpacity: function (o) {
                this.opacity = Math.max(0, Math.min(1, o));
                if (this.div) this.div.style.opacity = this.opacity;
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
                cancelLoad(this);
                dropImage(this);
                dropTiles(this);
                refreshLayerUi(this);
                if (this.isEnabled) scheduleRefresh(0);
            }
        };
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
        } catch (e) {}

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
        } catch (e) {}

        try {
            const z = wmeSDK.Map.getLayerZIndex({ layerName: 'roads' });
            if (typeof z === 'number' && isFinite(z)) return z;
        } catch (e) {}

        return null;
    }

    function updateBaseZIndex() {
        const roadsZ = getRoadsZIndex();
        if (roadsZ == null) return;

        baseZIndex = Math.max(1, roadsZ - 3);
        nextOverlayZ = Math.max(3000, roadsZ + 1000);

        Object.values(GEOPORTAL_LAYERS).forEach(layer => {
            const z = layer.def.base ? baseZIndex : nextOverlayZ + layer.overlayOrder;
            if (z !== layer.zIndex) layer.setZIndex(z);
        });
    }

    function resetGeoportalSettings() {
        Object.keys(GEOPORTAL_LAYERS).forEach(name => {
            const layer = GEOPORTAL_LAYERS[name];
            layer.isEnabled = false;
            layer.lastError = false;
            layer.opacity = 1.0;
            if (layer.def.timeRange) layer.timeValue = layer.def.defaultTime;
            layer.remove();
            refreshLayerUi(layer);
        });
        saveGeoSettings();
    }

    function addStyles() {
        const style = document.createElement("style");
        style.textContent = `
            .geo-portal-layer {
                position: absolute;
                left: 0;
                top: 0;
                width: 0;
                height: 0;
                pointer-events: none !important;
            }
            .geo-portal-layer img {
                position: absolute;
                max-width: none !important;
                max-height: none !important;
                margin: 0 !important;
                padding: 0 !important;
                border: 0 !important;
                pointer-events: none !important;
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
                            sliderDiv.classList.add('visible');
                            lData.setVisibility(true);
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
        } catch (err) {}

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

        updateBaseZIndex();
        LAYER_DEFS.forEach(def => createGeoLayer(def));
        updateBaseZIndex();

        window.W.map.events.register("moveend", window.W.map, onMapMove);
        lastZoom = window.W.map.getZoom();
        injectIntoWmeLayerSwitcher();
        initAddressClick();
        scheduleRefresh(1000);

        setInterval(updateBaseZIndex, 2000);
    }

    PAGE.SDK_INITIALIZED.then(() => {
        wmeSDK = window.getWmeSdk({ scriptId: "wme-geoportal", scriptName: "WME Geoportal" });
        Geoportal_bootstrap();
    });

    addStyles();
})(PAGE);
