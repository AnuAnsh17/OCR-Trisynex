(function (root, factory) {
    const languages = root.SmartUtilityLanguages || (typeof require === "function" ? require("./languages.js") : null);
    const catalogs = root.SmartUtilityCatalogs || (typeof require === "function" ? require("./catalogs.js") : {});
    const api = factory(languages, catalogs);
    if (typeof module === "object" && module.exports) module.exports = api;
    if (root) root.SmartUtilityI18n = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (languages, catalogs) {
    const STORAGE_KEY = "smart-utility.language";
    const translationCache = new Map();
    const providers = new Map();
    const english = catalogs.en || {};
    let locale = "en", activeCatalog = english, doc = null, storage = null, onChange = null;

    const languageFor = id => languages.byId[id] || languages.byId.en;
    const interpolate = (value, params) => String(value ?? "").replace(/\{([\w.]+)\}/g, (token, key) => {
        const resolved = key.split(".").reduce((item, part) => item?.[part], params);
        return resolved === undefined || resolved === null ? token : String(resolved);
    });
    function translate(key, params = {}) {
        return interpolate(activeCatalog[key] ?? english[key] ?? key, params);
    }
    function getLanguage() { return locale; }
    function getLocalizedFieldLabel(fieldPath, targetLocale = locale, originalLabel = "") {
        const canonicalPath = String(fieldPath || "").split(".").filter(part => !/^\d+$/.test(part)).join(".");
        const key = `field.${canonicalPath}`;
        const catalog = catalogs[languageFor(targetLocale).catalog] || {};
        if (catalog[key]) return catalog[key];
        if (english[key]) return english[key];
        return originalLabel || String(fieldPath || "").split(".").pop().replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, character => character.toUpperCase());
    }
    function safeFormat(formatter) { try { return formatter(); } catch { return null; } }
    function formatLocalizedNumber(value, targetLocale = locale, options = {}) {
        const number = typeof value === "number" ? value : Number(value);
        if (!Number.isFinite(number)) return value;
        return safeFormat(() => new Intl.NumberFormat(languageFor(targetLocale).locale, options).format(number)) ?? String(value);
    }
    function formatLocalizedCurrency(value, targetLocale = locale, currency = "INR") {
        const number = typeof value === "number" ? value : Number(value);
        if (!Number.isFinite(number)) return value;
        return safeFormat(() => new Intl.NumberFormat(languageFor(targetLocale).locale, { style:"currency", currency, minimumFractionDigits:2, maximumFractionDigits:2 }).format(number)) ?? String(value);
    }
    function formatLocalizedDate(value, targetLocale = locale, options = {}) {
        let date = value instanceof Date ? value : null;
        if (!date && typeof value === "string") {
            const match = value.trim().match(/^(\d{1,2})[-/ ]([A-Za-z]{3}|\d{1,2})[-/ ](\d{2,4})$/);
            if (match) {
                const months = {jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
                const month = /^\d+$/.test(match[2]) ? Number(match[2])-1 : months[match[2].toLowerCase()];
                const year = Number(match[3].length === 2 ? `20${match[3]}` : match[3]);
                if (month >= 0 && month <= 11) date = new Date(year, month, Number(match[1]));
            }
            if (!date && /^\d{4}-\d{2}-\d{2}$/.test(value)) date = new Date(`${value}T00:00:00`);
        }
        if (!date || Number.isNaN(date.getTime())) return value;
        return safeFormat(() => new Intl.DateTimeFormat(languageFor(targetLocale).locale, { day:"2-digit", month:"short", year:"numeric", ...options }).format(date)) ?? value;
    }
    function applyTranslations() {
        if (!doc) return;
        const language = languageFor(locale);
        doc.documentElement.lang = language.locale;
        doc.documentElement.dir = language.direction;
        doc.documentElement.dataset.script = language.script;
        doc.querySelectorAll("[data-i18n]").forEach(element => { element.textContent = translate(element.dataset.i18n); });
        doc.querySelectorAll("[data-i18n-attr]").forEach(element => {
            for (const pair of element.dataset.i18nAttr.split(";")) {
                const [attribute, key] = pair.split(":").map(value => value.trim());
                if (attribute && key) element.setAttribute(attribute, translate(key));
            }
        });
        if (onChange) onChange(locale);
        doc.defaultView?.dispatchEvent(new doc.defaultView.CustomEvent("smartutility:languagechange", { detail:{ locale, direction:language.direction } }));
    }
    function setLanguage(nextLocale) {
        if (!languages.byId[nextLocale]) nextLocale = "en";
        locale = nextLocale;
        activeCatalog = catalogs[languageFor(locale).catalog] || english;
        try { storage?.setItem(STORAGE_KEY, locale); } catch { /* storage may be disabled */ }
        applyTranslations();
        return locale;
    }
    function initI18n(document, options = {}) {
        doc = document || doc;
        storage = options.storage || null;
        if (!storage) { try { storage = doc?.defaultView?.localStorage || null; } catch { storage = null; } }
        onChange = options.onChange || null;
        const selector = options.selector || doc?.getElementById("language-selector");
        if (selector && !selector.dataset.i18nBound) {
            selector.dataset.i18nBound = "true";
            selector.addEventListener("change", () => setLanguage(selector.value));
        }
        let saved = "en";
        try { saved = storage?.getItem(STORAGE_KEY) || "en"; } catch { /* storage may be disabled */ }
        if (!languages.byId[saved]) saved = "en";
        locale = saved;
        activeCatalog = catalogs[languageFor(locale).catalog] || english;
        if (selector) selector.value = locale;
        applyTranslations();
        return api;
    }
    function registerTranslationProvider(name, provider) {
        if (!provider || provider.local !== true || typeof provider.translate !== "function") return false;
        providers.set(name, provider);
        return true;
    }
    function unregisterTranslationProvider(name) { return providers.delete(name); }
    async function translateBatch(texts, options = {}) {
        const source = options.source || "auto", target = options.target || locale;
        const provider = options.provider ? providers.get(options.provider) : [...providers.values()][0];
        const keyFor = text => `${options.modelVersion || provider?.modelVersion || "local"}\u0000${source}\u0000${target}\u0000${text}`;
        const output = new Array(texts.length), missing = [], positions = [];
        texts.forEach((text, index) => {
            const key = keyFor(String(text ?? ""));
            if (translationCache.has(key)) output[index] = translationCache.get(key);
            else { missing.push(String(text ?? "")); positions.push({ index, key }); }
        });
        if (!missing.length) return output;
        if (!provider) {
            for (const {index} of positions) output[index] = { text:texts[index], translated:false, reason:"unavailable" };
            return output;
        }
        try {
            const translated = typeof provider.translateBatch === "function"
                ? await provider.translateBatch(missing, {source, target, signal:options.signal})
                : await Promise.all(missing.map(text => provider.translate(text, {source, target, signal:options.signal})));
            positions.forEach(({index,key}, resultIndex) => {
                const value = translated[resultIndex];
                const result = typeof value === "string" ? {text:value,translated:true} : value && typeof value.text === "string" ? value : {text:texts[index],translated:false,reason:"invalid-response"};
                if (result.translated === true && result.text !== texts[index]) translationCache.set(key, result);
                output[index] = result;
            });
        } catch {
            for (const {index} of positions) output[index] = { text:texts[index], translated:false, reason:"provider-error" };
        }
        return output;
    }
    async function translateText(text, options = {}) { return (await translateBatch([text], options))[0]; }
    const api = {
        initI18n, setLanguage, getLanguage, translate, getLocalizedFieldLabel,
        formatLocalizedNumber, formatLocalizedCurrency, formatLocalizedDate,
        registerTranslationProvider, unregisterTranslationProvider, translateText, translateBatch,
        getTranslationLanguageCode:(id = locale) => languageFor(id).indicCode,
        getSupportedLanguages:() => languages.languages.map(language => ({...language,catalogComplete:language.id === "en" ? true : Object.keys(english).every(key => Boolean((catalogs[language.catalog] || {})[key]))})),
        getCatalog:(targetLocale = locale) => catalogs[languageFor(targetLocale).catalog] || {},
        getMissingCatalogKeys:(targetLocale = locale) => Object.keys(english).filter(key => !(catalogs[languageFor(targetLocale).catalog] || {})[key]),
        get cacheSize() { return translationCache.size; }, clearTranslationCache:() => translationCache.clear()
    };
    return api;
});
