// --- Initialization ----------------------------------------------------------

const params = new URLSearchParams(window.location.search);
const npoint = `https://api.npoint.io/${params.get('data')}`

// Helper for boolean flags
const getBool = (key, truthy = "1") => params.get(key) === truthy;

// Helper for persisted boolean settings with a fallback
const getStoredBool = (key, fallback) => {
    const storedValue = typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
    if (storedValue === "1") return true;
    if (storedValue === "0") return false;
    return fallback;
};

// Helper for numbers with fallback
const getNum = (key, fallback) => {
    const v = parseInt(params.get(key), 10);
    return Number.isFinite(v) ? v : fallback;
};
const requestedTypeChart = getNum('types', 6);

function getPhysSpecSplitUrlOverride() {
    var value = params.get("psSplit");
    return value === "1" ? true : value === "0" ? false : null;
}

// --- Settings ---------------------------------------------------------------

const settings = {
    devMode: getBool('dev'),
    gen: getNum('gen', 8),
    damageGen: getNum('dmgGen', 8),
    typeChart: requestedTypeChart,
    type_chart: requestedTypeChart,
    defaultTypeChart: requestedTypeChart,
    switchIn: getNum('switchIn', 9),
    noSwitch: getBool('noSwitch'),
    hasEvs: getStoredBool('calcHasEvs', !getBool('evs', '0')),
    customPoks: !getBool('customPoks', '0'),
    challengeMode: params.get('challengeMode') == 'true' || false,
    critGen: getNum('critGen', getNum('dmgGen', 8)),
    physSpecSplit: getPhysSpecSplitUrlOverride() ?? (getNum('dmgGen', 8) >= 4),
    invertTypes: false,
    customCascadeSwitchAI: getBool('cascAI'),
    // The current Cascade Dev game build enables DEFAULT_G4_AI.
    customCascadeSwitchAIG4: params.has('cascAIG4') ? getBool('cascAIG4') : params.get('data') === 'casc2',
    showDex: false
};

const BLANK_DEV_TITLE = "Blank Slate Dev Calc";
const isSharedCalc = params.has("share");
const requestedDataSourceId = params.get("data");
const isBlankDevMode = settings.devMode && !requestedDataSourceId && !isSharedCalc;
const isNpointSource = !!requestedDataSourceId && !Object.hasOwn(window.romhackSourceTitles || {}, requestedDataSourceId);
settings.blankDevMode = isBlankDevMode;
settings.useVanillaDataTables = isBlankDevMode || (settings.gen === 9 && (isSharedCalc || isNpointSource));
const forceBlankConfig = getBool('forceBlankConfig');
const DEFAULT_MASTERSHEET_SOURCE = "cascadewhite";
const SWITCH_PREVIEW_STORAGE_PREFIX = "calcSwitchPreview:";
const SWITCH_AI_INFO_STORAGE_PREFIX = "calcSwitchAiInfo:";
const PHYS_SPEC_SPLIT_STORAGE_PREFIX = "calcPhysSpecSplit:";
const INVERT_TYPES_STORAGE_PREFIX = "calcInvertTypes:";
const CHALLENGE_MODE_STORAGE_PREFIX = "calcChallengeMode:";
const mastersheetSourcesByTitle = {
  "Cascade White": "cascadewhite",
  "Cascade White Dev": "cascadewhite2",
  "Vintage White Plus": "vintagewhiteplus"
};
const PLATINUM_REDUX_TYPE_CHART = 9;
const BACKUP_DATA_TYPE_CHART = 13;
const PLATINUM_REDUX_TYPE_CHART_STORAGE_KEY = "platinumReduxTypeChart";
const AETHER_WHITE_2_TITLE = "Aether White 2";
const WISHY_WASHY_WHITE_2_TITLE = "Wishy Washy White 2";
const WISHY_WASHY_WHITE_2_REDUX_TITLE = "Wishy Washy White 2 Redux";
const MEISSA_MOON_TITLE = "Meissa Moon";
const FIRE_RED_OMEGA_SYMBOL_TITLE = "FireRed ω";
const EMERALD_BLITZ_TITLE = "Emerald Blitz";
const GAIA_TITLE = "Pokemon Gaia 3.2";
const POKEMON_COLORS_NORMAL_TITLE = "Pokemon Colors Normal";
const POKEMON_COLORS_CLASSIC_TITLE = "Pokemon Colors Classic";
const CHALLENGE_MODE_LEVEL_POPUP = "There is a bug in BW2 Challenge mode where the stats of a pokemon do not match it's displayed level. The calc will adjust the level to show it's true stats. However, the damage formula in this game uses Pokemon level as one of the inputs and this formula uses the incorrect displayed level. So the true power level of a pokemon is somewhere between the bugged displayed level, and the non challenge mode level. The challenge mode version of this calc takes into account this bug and adjusts the calculations accordingly.";
const CHALLENGE_MODE_LEVEL_DIFF_KEYS = [
    "challengeLevelAdjustment",
    "challengeLevelDelta",
    "challengeModeLevelAdjustment",
    "challengeModeLevelDelta",
    "levelAdjustment",
    "levelDelta",
    "diff"
];
const BACKUP_TYPE_CHART_FINAL_TYPES = [
    "Normal",
    "Fire",
    "Water",
    "Electric",
    "Grass",
    "Ice",
    "Fighting",
    "Poison",
    "Ground",
    "Flying",
    "Psychic",
    "Bug",
    "Rock",
    "Ghost",
    "Dragon",
    "Dark",
    "Steel",
    "Fairy",
    "None"
];

function getRuntimeTitle(fallback = BLANK_DEV_TITLE) {
    return typeof TITLE === "string" && TITLE ? TITLE : fallback;
}

function getChallengeModeLevelDiff(setData) {
    if (!setData || setData["noCh"] === true || setData["noCh"] === "true") {
        return 0;
    }

    for (var i = 0; i < CHALLENGE_MODE_LEVEL_DIFF_KEYS.length; i++) {
        var diff = Number(setData[CHALLENGE_MODE_LEVEL_DIFF_KEYS[i]]);
        if (Number.isFinite(diff)) {
            return diff;
        }
    }

    return 0;
}

function formatChallengeModeLevelDiff(diff) {
    var numericDiff = Number(diff);
    if (!Number.isFinite(numericDiff)) {
        numericDiff = 0;
    }

    var diffText = String(numericDiff);
    if (numericDiff >= 0) {
        diffText = "+" + diffText;
    }

    return "(" + diffText + ")";
}

function refreshChallengeModeLevelBadge(setData) {
    var badge = $('#redux-lvl');
    if (!badge.length) {
        return;
    }

    if (!(settings && settings.challengeMode)) {
        badge.hide();
        return;
    }

    badge.text(formatChallengeModeLevelDiff(getChallengeModeLevelDiff(setData)));
    badge.css('display', 'inline-block');
}

function setupChallengeModeLevelBadge() {
    $('#redux-lvl')
        .off('click.challengeModeLevel')
        .on('click.challengeModeLevel', function() {
            alert(CHALLENGE_MODE_LEVEL_POPUP);
        });

    refreshChallengeModeLevelBadge(typeof get_current_in === "function" ? get_current_in(false) : null);
}

function setCascadeFieldEffectsEnabled(enabled) {
    $('.cascade-effects')
        .toggleClass('cascade-effects-enabled', Boolean(enabled))
        .find('.btn-small')
        .css('display', '')
}

function isPlatinumReduxTitle(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle("");
    return resolvedTitle.includes("Platinum Redux");
}

function isPlatinumReduxTypeChartEnabled() {
    if (
        isBlankDevMode &&
        activeBlankDevConfig &&
        Object.prototype.hasOwnProperty.call(activeBlankDevConfig, "platinumReduxTypeChart")
    ) {
        return !!activeBlankDevConfig.platinumReduxTypeChart;
    }
    if (typeof localStorage === "undefined") {
        return true;
    }
    return localStorage.getItem(PLATINUM_REDUX_TYPE_CHART_STORAGE_KEY) !== "0";
}

function applyPlatinumReduxTypeChartSetting(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle("");
    if (!settings) {
        return;
    }

    if (isPlatinumReduxTitle(resolvedTitle) && isPlatinumReduxTypeChartEnabled()) {
        settings.typeChart = PLATINUM_REDUX_TYPE_CHART;
    } else if (settings.typeChart === PLATINUM_REDUX_TYPE_CHART) {
        settings.typeChart = settings.defaultTypeChart || requestedTypeChart;
    }

    settings.type_chart = settings.typeChart;
}

function getTitleScopedStorageKey(prefix, title) {
    var resolvedTitle = typeof title === "string" && title ? title : BLANK_DEV_TITLE;
    return `${prefix}${resolvedTitle}`;
}

function getTitleScopedStoredBool(prefix, title, fallback) {
    if (typeof localStorage === "undefined") {
        return fallback;
    }

    var storedValue = localStorage.getItem(getTitleScopedStorageKey(prefix, title));
    if (storedValue === "1") return true;
    if (storedValue === "0") return false;
    return fallback;
}

function setTitleScopedStoredBool(prefix, title, enabled) {
    if (typeof localStorage === "undefined") {
        return;
    }

    localStorage.setItem(getTitleScopedStorageKey(prefix, title), enabled ? "1" : "0");
}

function getDefaultSwitchPreviewEnabled(title) {
return !isPlatinumKaizoTitle(title);
}

function isWhite2BaseRomTitle(title) {
    return title === AETHER_WHITE_2_TITLE ||
        title === WISHY_WASHY_WHITE_2_TITLE ||
        title === WISHY_WASHY_WHITE_2_REDUX_TITLE;
}

function isBlazeBlack2ReduxTitle(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle("");
    return resolvedTitle === "Blaze Black 2/Volt White 2 Redux" || resolvedTitle === "Blaze Black 2 Redux";
}

function isPokemonColorsTitle(title) {
    return title === POKEMON_COLORS_NORMAL_TITLE || title === POKEMON_COLORS_CLASSIC_TITLE;
}

function requiresPhysSpecSplit(title) {
    return title === "Renegade Platinum" || title === GAIA_TITLE;
}

function getDefaultMoveCategoryForName(moveName) {
    if (typeof MOVES_BY_ID === "undefined" || !MOVES_BY_ID) {
        return null;
    }

    var moveId = cleanString(moveName);
    var defaultCategoryGenerations = [9, 8, 7, 6, 5, 4];
    for (var i = 0; i < defaultCategoryGenerations.length; i++) {
        var categoryGen = defaultCategoryGenerations[i];
        var defaultMoveData = MOVES_BY_ID[categoryGen] && MOVES_BY_ID[categoryGen][moveId];
        if (defaultMoveData && defaultMoveData.category) {
            return defaultMoveData.category;
        }
    }

    return null;
}

function applyPokemonColorsDefaultMoveCategories(data) {
    if (!isPokemonColorsTitle(getRuntimeTitle("")) || !data || !data.moves) {
        return;
    }

    for (var moveName in data.moves) {
        var importedMoveData = data.moves[moveName];
        if (!importedMoveData || importedMoveData.category) {
            continue;
        }

        var defaultCategory = getDefaultMoveCategoryForName(moveName);
        if (defaultCategory) {
            importedMoveData.category = defaultCategory;
        }
    }
}

function canUseSwitchAiInfoForTitle(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    return Boolean((settings && settings.damageGen === 4) || isWhite2BaseRomTitle(resolvedTitle));
}

function getDefaultSwitchAiInfoEnabled(title) {
return isPlatinumKaizoTitle(title) || isWhite2BaseRomTitle(title);
}

function getDefaultPhysSpecSplitEnabled(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle("");
    return Boolean(isPokemonColorsTitle(resolvedTitle) || (settings && settings.damageGen >= 4));
}

function canUseInvertTypesSetting() {
    return Boolean(settings && settings.damageGen >= 3 && settings.damageGen <= 8);
}

function canUseChallengeModeSetting(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    return Boolean(settings && settings.damageGen === 5 && !isBlazeBlack2ReduxTitle(resolvedTitle));
}

function getSwitchPreviewEnabled(title, options) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    var respectUrlNoSwitch = !options || options.respectUrlNoSwitch !== false;
    if (resolvedTitle === EMERALD_BLITZ_TITLE || resolvedTitle === GAIA_TITLE || (respectUrlNoSwitch && params.get("noSwitch") === "1")) {
        return false;
    }

    return getTitleScopedStoredBool(
        SWITCH_PREVIEW_STORAGE_PREFIX,
        resolvedTitle,
        getDefaultSwitchPreviewEnabled(resolvedTitle)
    );
}

function getSwitchAiInfoEnabled(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    return getTitleScopedStoredBool(
        SWITCH_AI_INFO_STORAGE_PREFIX,
        resolvedTitle,
        getDefaultSwitchAiInfoEnabled(resolvedTitle)
    );
}

function getPhysSpecSplitEnabled(title) {
    var urlOverride = getPhysSpecSplitUrlOverride();
    if (urlOverride !== null) {
        return urlOverride;
    }
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    if (requiresPhysSpecSplit(resolvedTitle)) {
        return true;
    }
    return getTitleScopedStoredBool(
        PHYS_SPEC_SPLIT_STORAGE_PREFIX,
        resolvedTitle,
        getDefaultPhysSpecSplitEnabled(resolvedTitle)
    );
}

function getInvertTypesEnabled(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    return getTitleScopedStoredBool(
        INVERT_TYPES_STORAGE_PREFIX,
        resolvedTitle,
        false
    );
}

function syncSwitchPreviewUrlParam(enabled) {
    var nextUrl = new URL(window.location.href);
    if (enabled) {
        nextUrl.searchParams.delete("noSwitch");
    } else {
        nextUrl.searchParams.set("noSwitch", "1");
    }
    window.history.replaceState({}, "", nextUrl.toString());
}

function syncGameScopedSwitchSettings(title, options) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    var switchPreviewEnabled = getSwitchPreviewEnabled(resolvedTitle, options);
    var switchAiInfoEnabled = getSwitchAiInfoEnabled(resolvedTitle);

    if (typeof localStorage !== "undefined") {
        localStorage.switchPreview = switchPreviewEnabled ? "1" : "0";
        localStorage.switchAiInfo = switchAiInfoEnabled ? "1" : "0";
    }

    settings.noSwitch = !switchPreviewEnabled;
    syncSwitchPreviewUrlParam(switchPreviewEnabled);
}

function syncGameScopedPhysSpecSplitSettings(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    var physSpecSplitEnabled = getPhysSpecSplitEnabled(resolvedTitle);

    if (typeof localStorage !== "undefined") {
        localStorage.physSpecSplit = physSpecSplitEnabled ? "1" : "0";
        if (requiresPhysSpecSplit(resolvedTitle) && getPhysSpecSplitUrlOverride() === null) {
            localStorage.setItem(getTitleScopedStorageKey(PHYS_SPEC_SPLIT_STORAGE_PREFIX, resolvedTitle), "1");
        }
    }

    settings.physSpecSplit = physSpecSplitEnabled;
}

function syncGameScopedInvertTypesSettings(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    var invertTypesEnabled = canUseInvertTypesSetting() && getInvertTypesEnabled(resolvedTitle);

    if (typeof localStorage !== "undefined") {
        localStorage.invertTypes = invertTypesEnabled ? "1" : "0";
    }

    settings.invertTypes = invertTypesEnabled;
}

function setSwitchPreviewEnabled(enabled, title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    setTitleScopedStoredBool(SWITCH_PREVIEW_STORAGE_PREFIX, resolvedTitle, enabled);
    syncGameScopedSwitchSettings(resolvedTitle, { respectUrlNoSwitch: false });
}

function setSwitchAiInfoEnabled(enabled, title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    setTitleScopedStoredBool(SWITCH_AI_INFO_STORAGE_PREFIX, resolvedTitle, enabled);
    if (typeof localStorage !== "undefined") {
        localStorage.switchAiInfo = enabled ? "1" : "0";
    }
}

function setPhysSpecSplitEnabled(enabled, title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    setTitleScopedStoredBool(PHYS_SPEC_SPLIT_STORAGE_PREFIX, resolvedTitle, enabled);
    params.set("psSplit", enabled ? "1" : "0");
    var nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("psSplit", enabled ? "1" : "0");
    window.history.replaceState({}, "", nextUrl.toString());
    syncGameScopedPhysSpecSplitSettings(resolvedTitle);
}

function applyPhysSpecSplitMoveCategories() {
    if (settings.physSpecSplit && getPhysSpecSplitUrlOverride() !== true) {
        return;
    }

    function syncMoveTable(table) {
        if (!table) return;
        for (var moveName in table) {
            var moveData = table[moveName];
            if (!moveData) continue;
            if (settings.physSpecSplit) {
                if (!moveData.category) {
                    var defaultCategory = getDefaultMoveCategoryForName(moveData.name || moveName);
                    if (defaultCategory) moveData.category = defaultCategory;
                }
            } else {
                var moveId = cleanString(moveData.name || moveName);
                var defaultMoveData = MOVES_BY_ID[settings.gen] && MOVES_BY_ID[settings.gen][moveId];
                var moveType = moveData.type || (defaultMoveData && defaultMoveData.type);
                if (moveType) {
                    var categoryData = moveData.category ? moveData : defaultMoveData || moveData;
                    moveData.category = getMoveCategory({ num: settings.gen }, categoryData, moveType);
                }
            }
        }
    }

    calc.MOVES.forEach(syncMoveTable);
    MOVES_BY_ID.forEach(syncMoveTable);
    syncMoveTable(moves);
    syncMoveTable(jsonMoves);
    syncMoveTable(customMoves);
}

function setInvertTypesEnabled(enabled, title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    setTitleScopedStoredBool(INVERT_TYPES_STORAGE_PREFIX, resolvedTitle, enabled);
    syncGameScopedInvertTypesSettings(resolvedTitle);
}

function getChallengeModeEnabled(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    if (typeof localStorage !== "undefined") {
        var storedValue = localStorage.getItem(getTitleScopedStorageKey(CHALLENGE_MODE_STORAGE_PREFIX, resolvedTitle));
        if (storedValue === "1") return true;
        if (storedValue === "0") return false;
    }

    if (params.get("challengeMode") === "true") {
        return true;
    }
    if (params.get("challengeMode") === "false") {
        return false;
    }

    return !!(settings && settings.challengeMode);
}

function syncGameScopedChallengeModeSettings(title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    settings.challengeMode = getChallengeModeEnabled(resolvedTitle);
}

function setChallengeModeEnabled(enabled, title) {
    var resolvedTitle = typeof title === "string" ? title : getRuntimeTitle();
    setTitleScopedStoredBool(CHALLENGE_MODE_STORAGE_PREFIX, resolvedTitle, enabled);
    syncGameScopedChallengeModeSettings(resolvedTitle);
}

function shouldShowSwitchAiInfo() {
    return Boolean(canUseSwitchAiInfoForTitle() && getSwitchAiInfoEnabled());
}

function normalizeBlankDevMechanics(value) {
    return value === "hge" || value === "tarnished-platinum" ? value : "vanilla";
}

function normalizeBlankDevColdWeather(value) {
    return ["hail", "snow", "both"].includes(value) ? value : "auto";
}

function getBlankDevConfigDefaults() {
    return {
        gen: settings.gen,
        damageGen: settings.damageGen,
        coldWeather: normalizeBlankDevColdWeather(params.get('coldWeather')),
        typeChart: settings.typeChart,
        switchIn: settings.switchIn,
        gameSwitchIn: settings.switchIn,
        critGen: settings.critGen,
        sourceType: "full",
        hasEvs: settings.hasEvs,
        customPoks: settings.customPoks,
        challengeMode: settings.challengeMode,
        noSwitch: settings.noSwitch,
        physSpecSplit: settings.physSpecSplit,
        invertTypes: settings.invertTypes,
        customCascadeSwitchAI: settings.customCascadeSwitchAI,
        customCascadeSwitchAIG4: settings.customCascadeSwitchAIG4,
        readIncludes: getBool('readIncludes'),
        hasMastersheet: false,
        showDex: false,
        showAI: false,
        saveExpansion: getBool('saveExpansion'),
        mechanics: normalizeBlankDevMechanics(params.get('mechanics')),
        baseGame: String(params.get('baseGame') || ""),
        titleOverride: "",
        platinumReduxTypeChart: isPlatinumReduxTypeChartEnabled()
    };
}

function getStoredBlankDevConfig() {
    if (!isBlankDevMode || forceBlankConfig || !window.devDataOverrides || typeof window.devDataOverrides.getStoredDevConfig !== "function") {
        return null;
    }

    return window.devDataOverrides.getStoredDevConfig();
}

// --- Global State -----------------------------------------------------------


let DEFAULTS_LOADED = false;
let analyze       = false;
let limitHits     = false;
let securityKey = 0;
gameGen = settings.damageGen

let FIELD_EFFECTS = {};
let learnsetClosable = false;

let movePPs = {};

let calcingForSwitchIns = false;
let p1Name              = "";
let changingSets        = false;
let restoringCalcSets  = false;
// Blank dev starts loading defaults and the stored dataset before initCalc runs.
var initializing        = isBlankDevMode;
let terminalStarted     = false;
let partnerName         = null;
let customLeads         = null;
let showDex = false;
let showAI = false;
let lastClickedWeather = null
let prevTrainerName = null
let currentTrainerName = null

let bestDmgAgainstCurrent        = 0;
let bestPrioDmgAgainstCurrent    = 0;
let mechanics = "vanilla"

let bestMoveAgainstCurrent       = "";
let bestPrioMoveAgainstCurrent   = "";
let bestMoveAgainstCurrentIndex  = 0;
let currentAiMoves               = [];

let bestAiDmgAgainstCurrent      = 0;
let bestAiMoveAgainstCurrent     = "";
let currentTypeMatchup           = 2;

let dynamicTypeBugActive = true;
let activeBlankDevConfig = null;

function getBlankDevTitleOverride() {
    if (!isBlankDevMode || !activeBlankDevConfig) {
        return "";
    }

    return String(activeBlankDevConfig.titleOverride || "").trim();
}

function getBlankDevResolvedTitle(fallback = BLANK_DEV_TITLE) {
    const profileTitle = activeBlankDevConfig?.mechanics === "tarnished-platinum" ? "Tarnished Platinum" : "";
    return getBlankDevTitleOverride() || profileTitle || fallback || BLANK_DEV_TITLE;
}

function getDynamicCalcTitle(data) {
    const sourceId = params.get("data");
    const fallbackTitle = data?.title || (sourceId && SOURCES[sourceId]) || "Untitled";
    return isBlankDevMode ? getBlankDevResolvedTitle(fallbackTitle) : fallbackTitle;
}

function getBackupDataTypeChart(data) {
    if (!data || typeof data !== "object") {
        return null;
    }

    const candidate =
        data.type_chart ||
        data.custom_type_chart ||
        data.typeChartData ||
        (data.typeChart && typeof data.typeChart === "object" ? data.typeChart : null);

    return normalizeBackupDataTypeChart(candidate);
}

function normalizeBackupDataTypeChart(candidate) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
        return null;
    }

    const chart = {};
    for (const attackType in candidate) {
        const sourceRow = candidate[attackType];
        if (!sourceRow || typeof sourceRow !== "object" || Array.isArray(sourceRow)) {
            continue;
        }

        const row = {};
        for (const defendType in sourceRow) {
            const value = normalizeBackupTypeChartValue(sourceRow[defendType]);
            if (value !== null) {
                row[defendType] = value;
            }
        }

        if (Object.keys(row).length) {
            chart[attackType] = row;
        }
    }

    return Object.keys(chart).length ? completeBackupDataTypeChart(chart) : null;
}

function normalizeBackupTypeChartValue(value) {
    const numberValue = Number(value);
    if (numberValue === 0 || numberValue === 0.5 || numberValue === 1 || numberValue === 1.3 || numberValue === 2) {
        return numberValue;
    }
    return null;
}

function completeBackupDataTypeChart(chart) {
    const typeNames = [];
    const addTypeName = function(typeName) {
        if (typeNames.indexOf(typeName) < 0) {
            typeNames.push(typeName);
        }
    };

    for (const attackType in chart) {
        addTypeName(attackType);
        for (const defendType in chart[attackType]) {
            addTypeName(defendType);
        }
    }

    const completeChart = {};
    for (let i = 0; i < typeNames.length; i++) {
        const attackType = typeNames[i];
        const sourceRow = chart[attackType] || {};
        const row = {};
        for (let j = 0; j < typeNames.length; j++) {
            const defendType = typeNames[j];
            row[defendType] = typeof sourceRow[defendType] === "number" ? sourceRow[defendType] : 1;
        }
        completeChart[attackType] = row;
    }

    return completeChart;
}

function clearBackupDataTypeChartOverride(restoreBase) {
    if (restoreBase && settings.backupDataTypeChartActive && typeof settings.backupDataTypeChartBase === "number") {
        settings.typeChart = settings.backupDataTypeChartBase;
        settings.type_chart = settings.typeChart;
    }

    settings.backupDataTypeChartActive = false;
    settings.backupDataTypeChartBase = null;

    if (typeof globalThis !== "undefined" && typeof globalThis.final_type_chart !== "undefined") {
        delete globalThis.final_type_chart;
    }
}

function buildBackupDataFinalTypeChart(chart) {
    const matrix = [];
    for (let i = 0; i < BACKUP_TYPE_CHART_FINAL_TYPES.length; i++) {
        const attackType = BACKUP_TYPE_CHART_FINAL_TYPES[i];
        const row = [];
        for (let j = 0; j < BACKUP_TYPE_CHART_FINAL_TYPES.length; j++) {
            const defendType = BACKUP_TYPE_CHART_FINAL_TYPES[j];
            const value = chart[attackType] && typeof chart[attackType][defendType] === "number"
                ? chart[attackType][defendType]
                : 1;
            row.push(value);
        }
        matrix.push(row);
    }
    return matrix;
}

function backupTypeChartId(typeName) {
    if (typeof cleanString === "function") {
        return cleanString(typeName);
    }
    return String(typeName || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function syncGlobalBackupTypesById(chartId, chart) {
    if (typeof TYPES_BY_ID === "undefined") {
        return;
    }

    const map = {};
    for (const typeName in chart) {
        map[backupTypeChartId(typeName)] = {
            kind: "Type",
            id: backupTypeChartId(typeName),
            name: typeName,
            effectiveness: { ...chart[typeName] }
        };
    }
    TYPES_BY_ID[chartId] = map;
}

function applyBackupDataTypeChart(data) {
    const customTypeChart = getBackupDataTypeChart(data);
    if (!customTypeChart) {
        clearBackupDataTypeChartOverride(true);
        return false;
    }

    if (!settings.backupDataTypeChartActive) {
        settings.backupDataTypeChartBase = settings.typeChart;
    }

    let chartId = BACKUP_DATA_TYPE_CHART;
    if (typeof calc !== "undefined" && calc && typeof calc.registerCustomTypeChart === "function") {
        chartId = calc.registerCustomTypeChart(customTypeChart, BACKUP_DATA_TYPE_CHART);
    } else if (typeof calc !== "undefined" && calc && calc.TYPE_CHART) {
        calc.TYPE_CHART[chartId] = customTypeChart;
    }
    syncGlobalBackupTypesById(chartId, customTypeChart);

    settings.typeChart = chartId;
    settings.type_chart = chartId;
    settings.backupDataTypeChartActive = true;

    if (typeof typeChart !== "undefined") {
        typeChart = customTypeChart;
    }
    if (typeof globalThis !== "undefined") {
        globalThis.typeChart = customTypeChart;
        globalThis.final_type_chart = buildBackupDataFinalTypeChart(customTypeChart);
    }
    if (typeof gen !== "undefined" && gen && gen.types) {
        gen.types.gen = chartId;
    }

    return true;
}

function isDsSaveReaderBaseGame(baseGameValue = window.baseGame) {
    const normalizedBaseGame = normalizeBaseGameValue(baseGameValue);
    return normalizedBaseGame == "Pt" || normalizedBaseGame == "HGSS" || normalizedBaseGame == "BW";
}

function syncSaveReaderControls() {
    const hasSaveReader = !!window.baseGame;
    const saveInputId = isDsSaveReaderBaseGame() ? "save-upload-g45" : "save-upload";
    $('#read-save')
        .toggle(hasSaveReader)
        .attr('for', saveInputId);
}

function normalizeBaseGameValue(baseGameValue) {
    const normalizedValue = String(baseGameValue || "").trim();
    const baseGameAliases = {
        pt: "Pt",
        platinum: "Pt",
        hgss: "HGSS",
        bw: "BW",
        bw2: "BW",
        black2white2: "BW",
        blackwhite: "BW",
        blackwhite2: "BW",
        null: "null",
        imp: "imp",
        incem: "inc_em",
        inc_em: "inc_em",
        g3: "g3",
        gen3: "g3",
        leafgreen: "g3",
        leaf_green: "g3",
        lg: "g3",
        g6: "g6",
        gen6: "g6",
        g7: "g7",
        gen7: "g7",
        radred: "rad_red",
        rad_red: "rad_red",
        unbound: "unbound",
        heartandsoul: "heartandsoul"
    };
    const aliasKey = normalizedValue.toLowerCase().replace(/[^a-z0-9_]/g, "");
    return baseGameAliases[aliasKey] || normalizedValue;
}

function getBaseVersionForBaseGameValue(baseGameValue) {
    const aliasKey = String(baseGameValue || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (aliasKey == "bw2" || aliasKey == "black2white2" || aliasKey == "blackwhite2") {
        return "BW2";
    }
    if (aliasKey == "bw" || aliasKey == "blackwhite") {
        return "BW";
    }
    return "";
}

function getConfigDisplayBaseGameValue(baseGameValue) {
    const normalizedBaseGame = normalizeBaseGameValue(baseGameValue);
    const normalizedBaseVersion = getBaseVersionForBaseGameValue(baseGameValue);
    if (normalizedBaseGame == "BW" && normalizedBaseVersion == "BW2") {
        return "BW2";
    }
    return normalizedBaseGame;
}

const MOVE_NAME_ALIASES = {
    "Solar-Beam": "Solar Beam"
};

function registerMoveAliasesForTable(table) {
    if (!table) {
        return;
    }

    for (var alias in MOVE_NAME_ALIASES) {
        var canonicalName = MOVE_NAME_ALIASES[alias];
        if (table[canonicalName] && typeof table[alias] === "undefined") {
            table[alias] = table[canonicalName];
        }
    }
}

function updateHeaderShellState() {
  if (typeof window.updateMainPageHeaderState !== "function") {
    updateMastersheetLink();
    return;
  }

  updateMastersheetLink();

const currentTitle = typeof TITLE === "string" ? TITLE : "";
  const battleLogEnabled = typeof window.isBattleLogEnabledForTitle !== "function" || window.isBattleLogEnabledForTitle();

  window.updateMainPageHeaderState({
    title: currentTitle,
    showDex,
    showFragsheet: typeof window.isFragsheetEnabledForTitle !== "function" || window.isFragsheetEnabledForTitle(currentTitle),
    showBattleLog: battleLogEnabled,
    showMainNav: true
  })
}

window.refreshMainPageHeaderState = updateHeaderShellState

function getMastersheetSourceForTitle(title) {
  if (typeof title !== "string" || !title) {
    return DEFAULT_MASTERSHEET_SOURCE;
  }

  const matchingTitle = Object.keys(mastersheetSourcesByTitle)
    .sort(function (left, right) {
      return right.length - left.length;
    })
    .find(function (knownTitle) {
      return title.includes(knownTitle);
    });

  return matchingTitle ? mastersheetSourcesByTitle[matchingTitle] : DEFAULT_MASTERSHEET_SOURCE;
}

function updateMastersheetLink() {
  const mastersheetLink = document.querySelector("#ms-link a");
  if (!mastersheetLink) {
    return;
  }

  const currentTitle = typeof TITLE === "string" ? TITLE : "";
  const targetUrl = new URL("./mastersheet", window.location.href);
  targetUrl.searchParams.set("data", getMastersheetSourceForTitle(currentTitle));
  mastersheetLink.href = targetUrl.toString();
}

function getBlankDevColdWeather() {
  if (settings.damageGen < 3) return "";
  if (settings.coldWeather === "hail") return "Hail";
  if (settings.coldWeather === "snow") return "Snow";
  return settings.damageGen >= 9 ? "Snow" : "Hail";
}

function applyBlankDevConfig(config) {
  const defaults = getBlankDevConfigDefaults();
  const mergedConfig = {
    ...defaults,
    ...(config || {})
  };

  if (mergedConfig.mechanics === "hge") {
    // HGE saves always use HGSS offsets, expanded boxes, and expanded ID tables.
    // Keep these coupled even when an older stored bridge config omitted a flag.
    mergedConfig.baseGame = "HGSS";
    mergedConfig.readIncludes = true;
    mergedConfig.saveExpansion = true;
  } else if (mergedConfig.mechanics === "tarnished-platinum") {
    mergedConfig.baseGame = "Pt";
    mergedConfig.gen = 9;
    mergedConfig.readIncludes = true;
    mergedConfig.saveExpansion = false;
  }

  activeBlankDevConfig = mergedConfig;

  settings.gen = Number(mergedConfig.gen) || defaults.gen;
  settings.damageGen = Number(mergedConfig.damageGen) || defaults.damageGen;
  mergedConfig.coldWeather = normalizeBlankDevColdWeather(mergedConfig.coldWeather);
  settings.coldWeather = mergedConfig.coldWeather;
  settings.typeChart = Number(mergedConfig.typeChart) || defaults.typeChart;
  settings.type_chart = settings.typeChart;
  settings.defaultTypeChart = settings.typeChart;
  settings.switchIn = Number(mergedConfig.switchIn) || defaults.switchIn;
  settings.gameSwitchIn = Number(mergedConfig.gameSwitchIn) || settings.switchIn;
  settings.critGen = Number(mergedConfig.critGen) || defaults.critGen;
  settings.sourceType = mergedConfig.sourceType === "onlyTrainers" ? "onlyTrainers" : "full";
  settings.hasEvs = !!mergedConfig.hasEvs;
  settings.customPoks = !!mergedConfig.customPoks;
  settings.challengeMode = !!mergedConfig.challengeMode;
  settings.noSwitch = !!mergedConfig.noSwitch;
  settings.physSpecSplit = getPhysSpecSplitUrlOverride() ?? (typeof mergedConfig.physSpecSplit === "undefined"
    ? getDefaultPhysSpecSplitEnabled()
    : !!mergedConfig.physSpecSplit);
  settings.invertTypes = canUseInvertTypesSetting() && !!mergedConfig.invertTypes;
  settings.customCascadeSwitchAI = !!mergedConfig.customCascadeSwitchAI;
  settings.customCascadeSwitchAIG4 = !!mergedConfig.customCascadeSwitchAIG4;
  settings.readIncludes = !!mergedConfig.readIncludes;
  settings.hasMastersheet = !!mergedConfig.hasMastersheet;

  gameGen = settings.damageGen;
  showDex = !!mergedConfig.showDex;
  showAI = !!mergedConfig.showAI;
  mechanics = normalizeBlankDevMechanics(mergedConfig.mechanics);
  save_expansion = !!mergedConfig.saveExpansion;
  window.baseGame = normalizeBaseGameValue(mergedConfig.baseGame);
  baseVersion = getBaseVersionForBaseGameValue(mergedConfig.baseGame);
  mergedConfig.baseGame = getConfigDisplayBaseGameValue(mergedConfig.baseGame);
  mergedConfig.titleOverride = String(mergedConfig.titleOverride || "").trim();
  mergedConfig.platinumReduxTypeChart = typeof mergedConfig.platinumReduxTypeChart === "undefined"
    ? true
    : !!mergedConfig.platinumReduxTypeChart;

  $('#ms-link').toggle(!!settings.hasMastersheet);
  if (settings.challengeMode) {
    setupChallengeModeLevelBadge();
  } else {
    $('#redux-lvl').hide();
  }
  $('#sync-lua, #desmume-icon').hide();
  $('label[for="fog"]').hide();
  const coldWeather = getBlankDevColdWeather();
  const showBoth = coldWeather !== "" && settings.coldWeather === "both";
  const showHail = showBoth || coldWeather === "Hail";
  const showSnow = showBoth || coldWeather === "Snow";
  $('#hail').prop('disabled', !showHail);
  $('#snow').prop('disabled', !showSnow);
  $('label[for="hail"]').toggle(showHail);
  $('label[for="snow"]').toggle(showSnow).toggleClass('btn-mid', showBoth).toggleClass('btn-right', !showBoth);
  $('#open-dex, #main-nav-dex').toggle(showDex);
  $('#dex-show').toggle(showDex);
  $('#show-ai').toggle(showAI).toggleClass('gen5-ai-button', gameGen == 5 && showAI);
  if (typeof applyHideCurrentAiMonVisibility === "function") {
    applyHideCurrentAiMonVisibility()
  }

  updateHeaderShellState();
  toggleGen3SwitchGuide();
  syncSaveReaderControls();
}

function buildBlankSlateData() {
  const data = {
    __blankSlate: true,
    title: getBlankDevResolvedTitle(),
    order: {},
    trainers: {}
  };

  if (settings.sourceType === "full") {
    data.formatted_sets = {};
    data.poks = {};
    data.moves = {};
    data.custom_moves = {};
  }

  if (settings.readIncludes) {
    data.includes = {
      poks: [],
      moves: [],
      items: [],
      growths: [],
      abilities: []
    };
  }

  return data;
}

window.getCurrentDevBlankConfig = function() {
  if (!isBlankDevMode) {
    return null;
  }

  return {
    ...(activeBlankDevConfig || getBlankDevConfigDefaults())
  };
};

// --- Defaults ---------------------------------------------------------------

setSettingsDefaults();

if (isBlankDevMode) {
  applyBlankDevConfig(getStoredBlankDevConfig());
}

// --- Gen Info ---------------------------------------------------------------

const genInfo = {
    num: 8,
    abilities: { gen: 8 },
    items:     { gen: 8 },
    moves:     { gen: 8 },
    species:   { gen: 8 },
    types:     { gen: 8 },
    natures:   {}
};

SOURCES = window.romhackSourceTitles || {}

function isFullCalcData(data) {
    return ["formatted_sets", "poks", "moves"].every(key =>
        data?.[key] && typeof data[key] === "object" && !Array.isArray(data[key])
    );
}

function prepareDynamicCalcData(data, options = {}) {
    const skipGameSettings = options.skipGameSettings === true
    npoint_data = data
    backup_data = data
    TITLE = getDynamicCalcTitle(data)
    syncGameScopedSwitchSettings(TITLE);

    if (!skipGameSettings) {
        gameGen = settings.damageGen
        settings.gameSwitchIn = gameGen
        toggleGen3SwitchGuide();
        setGameSettings(TITLE, options)
        if (typeof applyAutoImportMegasVisibility === "function") {
            applyAutoImportMegasVisibility()
        }
        if (typeof applyHideCurrentAiMonVisibility === "function") {
            applyHideCurrentAiMonVisibility()
        }
        if (typeof setSettingsTogglesFromLocalStorage === "function") {
            setSettingsTogglesFromLocalStorage()
        }
    } else {
        applyPlatinumReduxTypeChartSetting(TITLE)
    }
    applyBackupDataTypeChart(data)

    document.title = window.getCalcDisplayTitle(TITLE) + " Calculator"
    setBaseGame(TITLE)
    $('#rom-title').text(window.getCalcDisplayTitle(TITLE)).show()
    setCascadeFieldEffectsEnabled(TITLE.includes("Cascade"))
}

function getCurrentBackupFileName() {
    const sourceId = params.get("data");
    const mappedTitle = sourceId && SOURCES[sourceId] ? SOURCES[sourceId] : "";

    if (mappedTitle && backupFiles[mappedTitle]) {
        return backupFiles[mappedTitle];
    }

    if (backupFiles[TITLE]) {
        return backupFiles[TITLE];
    }

    return null;
}

const trainerOrderFileCacheKeys = {
    hardlove: "beta-2f51cc49",
    frd: "20261028",
    frdnormal: "20261028",
    pkv5h: "pk-pumpkin-clamberclaw",
    ek2: "ff68841b"
};

function getTrainerOrderScriptSrc(backupFileName) {
    const cacheKey = trainerOrderFileCacheKeys[backupFileName];
    return `./backups/trainer_orders/${backupFileName}.js${cacheKey ? `?${cacheKey}` : ""}`;
}

function applyUploadedDataTitle(data) {
    TITLE = getDynamicCalcTitle(data);
    document.title = window.getCalcDisplayTitle(TITLE) + " Calculator";
    $('#rom-title').text(window.getCalcDisplayTitle(TITLE)).show();

    if (typeof window.updateMainPageTitle === "function") {
        window.updateMainPageTitle(TITLE);
    } else {
        updateHeaderShellState();
    }
}

async function loadTrainerOrderFallbackForCurrentTitle() {
    const backupFileName = getCurrentBackupFileName();
    if (!backupFileName || typeof backup_data.order !== "undefined") {
        return;
    }

    await checkAndLoadScript(getTrainerOrderScriptSrc(backupFileName), {
        onLoad: () => {
            if (typeof backup_data.order === "undefined") {
                backup_data.order = trainerOrders
                npoint_data = backup_data
                console.log("loaded harcoded trainer orders")
                // A saved opponent can be restored before the order script arrives.
                const opponent = $('#p2 input.set-selector').val()
                if (opponent) {
                    const set = getSetDataFromSetId(opponent)
                    if (set) updateTrainerNavigation(set, trainerOrders)
                }
                // Cached logs may have rendered before this async fallback.
                // Rebuild their splits now that the authoritative order is ready.
                if (((typeof window.isSaveFileBattleLogActive === "function" && window.isSaveFileBattleLogActive())
                    || window.battleLogSplitRules?.getProgressionForTitle(TITLE)?.includeEmulatorLogs)
                    && typeof window.renderBattleLogView === "function") {
                    window.renderBattleLogView(true)
                }
            } else {
                console.log("using preexisting trainer orders in calc data")
            }
        },
        onNotFound: (src) => console.log(`Not found: ${src}`)
    });
}

function getSharedCalcMechanics() {
    return {
        gen: settings.gen, dmgGen: settings.damageGen, types: settings.typeChart,
        critGen: settings.critGen, switchIn: settings.gameSwitchIn,
        evs: settings.hasEvs ? 1 : 0, psSplit: settings.physSpecSplit ? 1 : 0,
        noSwitch: settings.noSwitch ? 1 : 0
    }
}

async function tryLoadStoredDevOverride() {
    if (!settings.devMode || !window.devDataOverrides || typeof window.devDataOverrides.getStoredOverrideRecord !== "function") {
        return false;
    }

    let overrideRecord = null;

    try {
        overrideRecord = await window.devDataOverrides.getStoredOverrideRecord();
    } catch (error) {
        console.error("[DevDataOverride] Failed to read stored override", error)
        return false;
    }

    if (!overrideRecord || !overrideRecord.text) {
        return false;
    }

    try {
        const overrideData = window.devDataOverrides.parseOverrideRecord(overrideRecord)
        const bridgeSnapshot = overrideRecord.bridged && isBlankDevMode ? structuredClone(overrideData) : null
        if (!backupFiles[TITLE]) {
            prepareDynamicCalcData(overrideData, { skipGameSettings: isBlankDevMode })
        } else {
            npoint_data = overrideData
            backup_data = overrideData
            applyUploadedDataTitle(overrideData)
        }
        loadDataSource(overrideData)
        await loadTrainerOrderFallbackForCurrentTitle()
        if (bridgeSnapshot) {
            window.devDataOverrides.setActiveBridgeData(bridgeSnapshot, getSharedCalcMechanics())
        }
        return true;
    } catch (error) {
        console.error("[DevDataOverride] Stored override was invalid, clearing it", error)
        try {
            await window.devDataOverrides.clearStoredOverrideRecord()
        } catch (clearError) {
            console.error("[DevDataOverride] Failed to clear invalid override", clearError)
        }
        if (typeof window.devDataOverrides.refreshControlState === "function") {
            window.devDataOverrides.refreshControlState()
        }
        return false;
    }
}

$(document).ready(async function() {
  $('.genSelection').hide()
  console.log(TITLE)
  try {
    if (settings.useVanillaDataTables) await window.blankDevDefaults.load()
    initializeGenerationTables(settings.gen)
    await calcAssetsReady
  } catch (error) {
    console.error("Could not initialize calculator:", error)
    $("#mainResult").text("Could not initialize calculator: " + error.message)
    return
  }
  if (isSharedCalc) {
    try {
      const { loadSharedCalc } = await import("./calc_ui/shared_calc.mjs");
      const data = await loadSharedCalc(params.get("share"));
      prepareDynamicCalcData(data);
      loadDataSource(data);
    } catch (error) {
      console.error("Could not load shared calc:", error);
      $("#mainResult").text("Could not load shared calc: " + error.message);
    }
    return;
  }
  if (await tryLoadStoredDevOverride()) {
    return
  }
  if (isBlankDevMode) {
    const blankSlateData = buildBlankSlateData()
    prepareDynamicCalcData(blankSlateData, { skipGameSettings: true })
    loadDataSource(blankSlateData)
    return
  }
  if (backupFiles[TITLE]) {
    // Load hardcoded calc data if present
    checkAndLoadScript(getBackupScriptSrc(backupFiles[TITLE]), {
            onLoad: (src) => {
                npoint_data = backup_data
                loadDataSource(npoint_data)

                // Load hardcoded trainer orders if present
                loadTrainerOrderFallbackForCurrentTitle();
            },
            onNotFound: (src) => console.log(`Not found: ${src}`)
    });    
  } else {
	    $.get(npoint, function(data){
		prepareDynamicCalcData(data, { fullNpoint: isFullCalcData(data) })
        loadDataSource(data)

        if (gameGen < 8) {
            $('label[for="snow"]').hide()
        }

        // setTimeout(function() {
        //     if (localStorage["left"]) {
        //         var set = localStorage["right"]
        //         $('.opposing').val(set)
        //         $('.opposing').change()
        //         $('.opposing .select2-chosen').text(set)
        //         if ($('.info-group.opp > * > .forme').is(':visible')) {
        //             $('.info-group.opp > * > .forme').change()
        //         }
        //     }

        //     if (localStorage["right"]) {
        //         $(`[data-id='${localStorage["left"]}']`).click()
        //     }             
        // }, 100)

    }).fail(function(jqXHR, textStatus, errorThrown) {
        console.error(`Failed to load calc data from ${npoint}: ${textStatus}`, errorThrown || jqXHR.status)
    })
  }
})


// Game specific configs and modifications
function setGameSettings(title, { fullNpoint = false } = {}) {
  clearBackupDataTypeChartOverride(true);
  $('label[for="fog"]').hide()
  settings.readIncludes = false
  settings.hasMastersheet = false
  mechanics = "vanilla"
  save_expansion = false
  showDex = false
  showAI = false
  $('#ms-link').hide()
  $('#redux-lvl').hide()
  $('#sync-lua, #desmume-icon').hide()
  $('.unbound-effects').hide()
  $('#terrain-bar').toggleClass('hide', title === EMERALD_BLITZ_TITLE)
  $('#maxL').next().remove()
  $('#maxR').next().remove() 
  if (isSharedCalc || fullNpoint) {
    gameGen = settings.damageGen;
    settings.gameSwitchIn = getNum("switchIn", gameGen);
    settings.sourceType = "full";
  } else if (title == "Renegade Platinum") {
    gameGen = 4
    settings.damageGen = 4
    if (!settings.noSwitch) {
      settings.gameSwitchIn = 4;
      settings.switchIn = 4;  
    }
    settings.sourceType = "full"
    settings.typeChart = 6;
    settings.critGen = 5;
    save_expansion = false
    showDex = true;
    showAI = true;
    $('label[for="snow"]').hide()
  } else if (title.includes("Platinum Redux")) {
    gameGen = 4
    settings.damageGen = 4
    if (!settings.noSwitch) {
      settings.gameSwitchIn = 4;
      settings.switchIn = 4;
    }
    settings.sourceType = "full"
    settings.typeChart = settings.defaultTypeChart || requestedTypeChart;
    settings.type_chart = settings.typeChart;
    settings.critGen = 5;
    save_expansion = false
    showDex = true;
    showAI = true;
    $('label[for="snow"]').hide()
    $('label[for="fog"]').show()
  } else if (isPlatinumKaizoTitle(title) || title == "Platinum") {
    gameGen = 4
    settings.damageGen = 4
    if (!settings.noSwitch) {
      settings.gameSwitchIn = 4;
      settings.switchIn = 4;  
    }
    settings.sourceType = "full"
    settings.typeChart = 5;
    settings.critGen = 5;
    save_expansion = false
    showDex = true;
    showAI = true;
    $('label[for="snow"]').hide()
    $('label[for="fog"]').show()
  } else if (title == "Blaze Black 2/Volt White 2 Redux") {
    gameGen = 5
    settings.damageGen = 5
    if (!settings.noSwitch) {
      settings.gameSwitchIn = 5;
      settings.switchIn = 5;
    }
    settings.sourceType = "full"
    settings.typeChart = 6;
    settings.critGen = 5;
    save_expansion = false
    showDex = true;
    showAI = true;
    if (settings.challengeMode) {
      setupChallengeModeLevelBadge();
    }
    $('label[for="snow"]').hide()
  } else if (isWhite2BaseRomTitle(title)) {
    gameGen = 5
    settings.damageGen = 5
    if (!settings.noSwitch) {
      settings.gameSwitchIn = 5;
      settings.switchIn = 5;
    }
    settings.sourceType = "full"
    settings.typeChart = 5;
    settings.critGen = 5;
    save_expansion = false
    showDex = title === WISHY_WASHY_WHITE_2_REDUX_TITLE;
    showAI = true;
    $('label[for="snow"]').hide()
  } else if (title == "Photonic Sun/Prismatic Moon" || title == "Photonic Sun Rebalanced" || title === MEISSA_MOON_TITLE) {
    gameGen = 7
    settings.gen = 7
    settings.damageGen = 7
    if (!settings.noSwitch) {
      settings.gameSwitchIn = 7;
    }
    settings.sourceType = "full"
    settings.typeChart = 6;
    settings.critGen = 7;
    save_expansion = false
    showDex = title !== MEISSA_MOON_TITLE;
    showAI = false;
    $('label[for="snow"]').hide()
  } else if (title == "Black/White" || title == "Black 2/White 2" || title == "Blaze Black/Volt White" || title == "Brutal Black") {
    gameGen = 5
    settings.damageGen = 5
    if (!settings.noSwitch) {
      settings.gameSwitchIn = 5;
      settings.switchIn = 5;  
    }
    settings.sourceType = "full"
    settings.typeChart = 5;
    settings.critGen = 5;
    save_expansion = false
    showDex = title == "Brutal Black";
    showAI = true;
    $('label[for="snow"]').hide()
  } else if (title === EMERALD_BLITZ_TITLE) {
    gameGen = settings.damageGen = 8
    settings.gameSwitchIn = 8
    settings.sourceType = "full"
    settings.typeChart = settings.critGen = 6
    settings.hasEvs = false
    $('input[name="terrain"], #snow').prop('checked', false)
    $('label[for="hail"]').show()
    $('label[for="snow"]').hide()
  } else if (TITLE.includes(" Null")) {
    gameGen = 8
    settings.damageGen = 8
    // settings.noSwitch = 1
    settings.sourceType = "full"
    settings.typeChart = 6;
    settings.critGen = 6;
    showDex = true;
    showAI = false;
    $('#sync-lua').show()
    $('label[for="snow"]').show().removeClass('btn-right').addClass('btn-mid')
    $('label[for="hail"]').show()
  } else if (title.includes("Inclement Emerald")) {
    gameGen = 8
    settings.damageGen = 8
    settings.gameSwitchIn = settings.switchIn
    settings.sourceType = "full"
    settings.typeChart = 6
    settings.critGen = 8
    showDex = false
    showAI = false
    $('label[for="snow"]').show().removeClass('btn-right').addClass('btn-mid')
    $('label[for="hail"]').show()
  } else if (title.includes("Heart & Soul")) {
    gameGen = 8
    settings.damageGen = 8
    settings.sourceType = "full"
    settings.readIncludes = true
    settings.customPoks = true
    settings.typeChart = 6
    settings.critGen = 5
    $('label[for="snow"]').show().removeClass('btn-right').addClass('btn-mid')
    $('label[for="hail"]').show()
  } else if (title.includes("Unbound")) {
    gameGen = 8
    settings.gameSwitchIn = 8
    settings.damageGen = 8
    settings.sourceType = "full"
    settings.typeChart = 6
    settings.critGen = 6
    showDex = true
    showAI = false
    $('.unbound-effects').show()
    $('label[for="snow"]').show().removeClass('btn-right').addClass('btn-mid')
    $('label[for="hail"]').show()
  } else if (title === "Absolute SoulSilver: The End") {
    gameGen = 4
    settings.damageGen = 4
    settings.gameSwitchIn = 4
    if (!settings.noSwitch) settings.switchIn = 4
    settings.sourceType = "full"
    settings.typeChart = 4
    settings.critGen = 4
    settings.readIncludes = true
    showDex = true
    $('label[for="snow"]').hide()
  } else if (title.includes("Sterling Silver") || title.includes("Sacred Gold")) {
    gameGen = 4
    settings.damageGen = 4
    if (!settings.noSwitch) {
      settings.gameSwitchIn = 4;
      settings.switchIn = 4;  
    }   
    settings.sourceType = "full"
    settings.typeChart = 4;
    settings.customPoks = 1;
    settings.critGen = 5;
    save_expansion = false
    showDex = true;
    showAI = true;
    $('label[for="snow"]').hide()
  } else if (TITLE.includes("Cascade")) {
    gameGen = 5
     if (!settings.noSwitch) {
      settings.gameSwitchIn = 5;
    }
    settings.damageGen = 5;
    settings.sourceType = "full"
    save_expansion = false
    settings.hasMastersheet = true;
    showDex = true
    showAI = true
    $('label[for="snow"]').hide()
    $('#ms-link').show()
  } else if (TITLE == "Ancestral X" || TITLE == "Navy Sapphire" || TITLE == "Reignited Ruby" || TITLE == "Rising Ruby") {
    gameGen = 6
     if (!settings.noSwitch) {
      settings.gameSwitchIn = 6;
      settings.switchIn = 6;
    }
    settings.damageGen = 6;
    settings.sourceType = "full"
    save_expansion = false
    settings.hasMastersheet = false;
    showDex = false
    showAI = false
    $('label[for="snow"]').hide()
  } else if (title === GAIA_TITLE) {
    gameGen = settings.damageGen = 3
    settings.gen = 8
    settings.typeChart = settings.type_chart = settings.critGen = 6
    settings.customPoks = true
    settings.sourceType = "full"
    settings.hasMastersheet = false
    save_expansion = false
    showDex = showAI = false
    $('label[for="snow"]').hide()
  } else if (title === "Fire Red Deluxe Hard Mode" || title === "Fire Red Deluxe Normal Mode") {
    gameGen = 3
    settings.gen = 8
    settings.damageGen = 3
    settings.gameSwitchIn = 3
    settings.switchIn = 3
    settings.typeChart = 3
    settings.critGen = 5
    settings.physSpecSplit = false
    settings.customPoks = true
    settings.sourceType = "full"
    settings.hasMastersheet = false
    save_expansion = false
    showDex = true
    showAI = false
    $('label[for="snow"]').hide()
  } else if (TITLE == "Fire Red Omega" || TITLE === FIRE_RED_OMEGA_SYMBOL_TITLE || TITLE == "Emerald Kaizo" || TITLE == "Emerald but Bad" || TITLE == "Royal Sapphire" || TITLE == "Rigorous Red" || TITLE == "Autumn Red" || isPokemonColorsTitle(TITLE)) {
    gameGen = 3
    if (TITLE == "Emerald but Bad" || TITLE === FIRE_RED_OMEGA_SYMBOL_TITLE) {
        settings.gen = 3;
        settings.physSpecSplit = false;
    }
    settings.gameSwitchIn = 3; 
    settings.switchIn = 3
    settings.damageGen = 3;
    settings.typeChart = 3;
    settings.sourceType = "full"
    settings.critGen = 5;
    save_expansion = false
    settings.hasMastersheet = false;
    if (TITLE == "Autumn Red" || TITLE == "Emerald but Bad") {
        showDex = true
    } else {
        showDex = false
    }
    showAI = false
    $('label[for="snow"]').hide()
  }else if (title == "Blinding White 2") {
    gameGen = 5
    settings.gameSwitchIn = 5; 
    settings.damageGen = 5;
    settings.sourceType = "full"
    settings.typeChart = 11
    settings.critGen = 5;
    showAI = true
    save_expansion = false,
    showDex = true
    if (settings.challengeMode) {
      setupChallengeModeLevelBadge();
    }
    $('label[for="snow"]').hide()
  } else if (title == "Vintage White" || title == "Vintage White Plus") {
    gameGen = 5
    settings.gameSwitchIn = 5;
    settings.switchIn = 5; 
    settings.damageGen = 5;
    settings.gen = 8;
    settings.critGen = 5;
    settings.typeChart = 5;
    settings.sourceType = "full"
    save_expansion = false,
    showDex = true
    showAI = true
    $('label[for="snow"]').hide()
  } else if (title == "Hardlove Gold" || title == "Heart Gold Engine Rom") {
    gameGen = 8
    settings.gameSwitchIn = 4; 
    settings.sourceType = "full"
    settings.readIncludes = true
    mechanics = "hge"
    save_expansion = true
    showDex = title === 'Hardlove Gold'

    $('label[for="hail"]').hide()
    $('label[for="snow"]').show()
    if (title === 'Hardlove Gold') $('label[for="fog"]').show()
 } else if (TITLE.includes("Little Emerald")) {
    gameGen = 8
    settings.gameSwitchIn = 8
    settings.damageGen = 8
    settings.sourceType = "full"
    settings.typeChart = 6;
    settings.critGen = 6;
    showDex = false;
    showAI = false;
    $('label[for="snow"]').show().removeClass('btn-right').addClass('btn-mid')
    $('label[for="hail"]').show()
 }
  else {
    gameGen = 8
    $('label[for="hail"]').hide()
    settings.sourceType = "onlyTrainers"
  }
  $('#open-dex, #main-nav-dex').toggle(showDex)
  $('#dex-show').toggle(showDex)
  $('#show-ai').toggle(showAI).toggleClass('gen5-ai-button', gameGen == 5 && showAI)

  updateHeaderShellState()

  toggleGen3SwitchGuide();
  applyPlatinumReduxTypeChartSetting(title);
  syncGameScopedChallengeModeSettings(title);
  syncGameScopedPhysSpecSplitSettings(title);
  syncGameScopedInvertTypesSettings(title);
}

function toggleGen3SwitchGuide() {
  if (typeof settings === "undefined") return;
  if (settings.gameSwitchIn == 3) {
    $("#gen3-switch-guide").removeClass("hide");
  } else {
    $("#gen3-switch-guide").addClass("hide");
  }
}

INC_EM = false
if (!isBlankDevMode && !isSharedCalc && requestedDataSourceId && SOURCES[requestedDataSourceId]) {
    TITLE = SOURCES[requestedDataSourceId] || "NONE"
    INC_EM = TITLE.includes("Inclement Emerald")
    syncGameScopedSwitchSettings(TITLE);

    setGameSettings(TITLE)
    if (typeof applyAutoImportMegasVisibility === "function") {
        applyAutoImportMegasVisibility()
    }
    if (typeof setSettingsTogglesFromLocalStorage === "function") {
        setSettingsTogglesFromLocalStorage()
    }
    window.baseGame ||= ""
    setBaseGame(TITLE)
    // if (TITLE.includes("Inclement") ) {
    //     baseGame = "inc_em"
    // } else if (TITLE.includes("Imperium")) {
    //     baseGame = "imp"

    //     if (localStorage.switchInfo == '1') {
    //       $('.trainer-pok-list.opposing').addClass('ai-show')
    //     }
    // } else if (TITLE.includes("Platinum")) {
    //   baseGame = "Pt"
    // } else if (TITLE.includes(" Black") || TITLE.includes(" White")) {
    //   baseGame = "BW"
    //   if (TITLE.includes("Black 2") || TITLE.includes("White 2")) {
    //     baseVersion = "BW2"
    //   } else {
    //     baseVersion = "BW"
    //   }
    // } else if (TITLE.includes("Gold") || TITLE.includes("Silver")) {
    //   baseGame = "HGSS"
    // }

    // if (!baseGame) {
    //     $('#read-save').hide()
    // } 

    // $('#rom-title').text(TITLE).show()
    // // if (TITLE.includes("Radical Red") || TITLE.includes("Emerald Imperium")) {
    // //     $("#lvl-cap").show()
    // // }

    // if ( TITLE.includes("Cascade")) {
    //     $('.cascade-effects .btn-small').show()
    //     baseVersion = "BW2"
    // }
} else {
    TITLE = isBlankDevMode ? getBlankDevResolvedTitle() : "NONE"
}

function setBaseGame(title) {
    window.baseGame ||= ""
    baseVersion = isBlankDevMode && activeBlankDevConfig
        ? getBaseVersionForBaseGameValue(activeBlankDevConfig.baseGame)
        : ""
    if (!isBlankDevMode) {
        if (title === FIRE_RED_OMEGA_SYMBOL_TITLE || title === "Fire Red Deluxe Hard Mode" || title === "Fire Red Deluxe Normal Mode") {
            window.baseGame = "g3"
            window.requestedBaseGame = "FRLG"
        } else if (title.includes("Radical Red")) {
            window.baseGame = "rad_red"
        } else if (title.includes("Inclement") ) {
            window.baseGame = "inc_em"
        } else if (title === EMERALD_BLITZ_TITLE) {
            window.baseGame = "emerald_blitz"
        } else if (title.includes("Imperium")) {
            window.baseGame = "imp"

            if (localStorage.switchInfo == '1') {
              $('.trainer-pok-list.opposing').addClass('ai-show')
            }
            $('#sync-lua').show()
        } else if (TITLE.includes("Platinum") ) {
          baseGame = "Pt"
          save_expansion = false
          $('#sync-lua, #desmume-icon').show()
        } else if (TITLE.includes("Black") || TITLE.includes("White")) {
          baseGame = "BW"
          if (TITLE.includes("Black 2") || TITLE.includes("White 2")) {
            baseVersion = "BW2"
          } else {
            baseVersion = "BW"
            $('#sync-lua, #desmume-icon').show()
          }
        } else if (title.includes("Gold") || title.includes("Silver")) {
          window.baseGame = "HGSS"
          $('#sync-lua, #desmume-icon').show()
        } else if (title.includes("Null")) {
            window.baseGame = "null"

            $('#p2').addClass('poke-null')

            if (localStorage.switchInfo == '1') {
              $('.trainer-pok-list.opposing').addClass('ai-show')
            }
        } else if (title.includes("Heart & Soul")) {
            window.baseGame = "heartandsoul"
        } else if (title.includes("Unbound")) {
            window.baseGame = "unbound"
        } else if (isPokemonColorsTitle(title)) {
            window.baseGame = "g3"
        }
    } else if (window.baseGame == "null") {
        $('#p2').addClass('poke-null')

        if (localStorage.switchInfo == '1') {
          $('.trainer-pok-list.opposing').addClass('ai-show')
        }
    } else if (window.baseGame == "BW" && !baseVersion) {
        baseVersion = "BW"
    }

    if (title.includes("Radical Red") || title.includes("Emerald Imperium") || title.includes("Inclement Emerald")) {
        $("#lvl-cap").show()
    }
    $('#rom-title').text(window.getCalcDisplayTitle(TITLE)).show()

    if ( title.includes("Cascade")) {
        setCascadeFieldEffectsEnabled(true)
        baseVersion = "BW2"
    } else {
        setCascadeFieldEffectsEnabled(false)
    }

    // Gaia's expanded species and move IDs don't match the vanilla GBA reader.
    if (!window.baseGame && settings.damageGen == 3 && title !== GAIA_TITLE) {
        window.baseGame = "g3"
    } else if (!window.baseGame && settings.damageGen == 6) {
        window.baseGame = "g6"
    } else if (!window.baseGame && settings.damageGen == 7) {
        window.baseGame = "g7"
    }

    if (mechanics === "tarnished-platinum") {
        $('#sync-lua, #desmume-icon').hide()
    } else if (window.baseGame == "Pt" || window.baseGame == "HGSS") {
        $('#sync-lua, #desmume-icon').show()
    } else if (window.baseGame == "BW") {
        $('#sync-lua').show()
        if (baseVersion != "BW2") {
            $('#desmume-icon').show()
        }
    } else if (window.baseGame == "null" || window.baseGame == "imp") {
        $('#sync-lua').show()
    }

    syncSaveReaderControls()

    if (typeof window.updateMainPageTitle === "function") {
      window.updateMainPageTitle(TITLE)
    }

    updateHeaderShellState()
}
function initCalc() {
  
  initializing = true
  setTimeout(function() {
    initializing = false
  }, 2000)

  memoizedCalc = deepMemoize(calculateAllMoves);
}


function adjustStat(speciesName, stat, value) {
    pokedex[speciesName].bs[stat] = value
    speciesId = speciesName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    SPECIES_BY_ID[gen][speciesId].baseStats[stat] = value
}

// In platinum, trainer mons with alternate forms all use the base stats of the original
function initPlatinum() {
  var rotom_info = [["Heat", "Fire"],["Wash", "Water"],["Mow", "Grass"],["Frost", "Ice"],["Fan", "Flying"]]
  var deoxys_info = ['Attack', 'Defense','Speed']
  var wormadam_info = ['Sandy', 'Trash']
    
    if (poksData['Rotom']) {
       for (let i = 0; i < rotom_info.length; i++) {
            pokedex[`Rotom-${rotom_info[i][0]}-Glitched`] = {
                "types": [
                    "Electric",
                    rotom_info[i][1]
                ],
                "bs": poksData['Rotom']['bs'],
                "weightkg": 0.3,
                "abilities": {
                    "0": "Levitate"
                },
                "gender": "N"
            }
        } 
    }



    if (poksData['Cherrim']) {
        pokedex[`Cherrim-Sunshine-Glitched`] = {
            "types": [
                "Grass"
            ],
            "bs": poksData['Cherrim']['bs'],
            "weightkg": 0.3,
            "abilities": {
                "0": "Flower Gift"
            },
            "otherFormes": [
                "Cherrim",
                "Cherrim-Sunshine"
            ]
        }
        pokedex[`Cherrim-Sunshine`] = {
            "types": [
                "Grass"
            ],
            "bs": poksData['Cherrim']['bs'],
            "weightkg": 0.3,
            "abilities": {
                "0": "Flower Gift"
            },
            "otherFormes": [
                "Cherrim",
                "Cherrim-Sunshine"
            ]
        }
}
    
    if (poksData['Deoxys']) {
        for (let i = 0; i < deoxys_info.length; i++) {
            pokedex[`Deoxys-${deoxys_info[i]}-Glitched`] = {
                "types": [
                    "Psychic"
                ],
                "bs": poksData['Deoxys']['bs'],
                "weightkg": 60.8,
                "abilities": {
                    "0": "Pressure"
                },
                "gender": "N",
            }
        }
    }

    if (poksData['Shaymin']) {
        pokedex['Shaymin-Sky-Glitched'] = {
            "types": [
                "Grass",
                "Flying"
            ],
            "bs": poksData['Shaymin']['bs'],
            "weightkg": 2.1,
            "abilities": {
                "0": "Natural Cure"
            },
            "gender": "N",
            "otherFormes": [
                "Shaymin-Sky"
            ]
        }
    }

    if (poksData['Wormadam']) {
        pokedex['Wormadam-Trash-Glitched'] = {
            "types": [
                "Bug",
                "Steel"
            ],
            "bs": poksData['Wormadam']['bs'],
            "weightkg": 6.5,
            "abilities": {
                "0": "Anticipation"
            },
            "otherFormes": [
                "Wormadam-Sandy",
                "Wormadam-Trash"
            ]
        }

        pokedex['Wormadam-Sandy-Glitched'] = {
            "types": [
                "Bug",
                "Ground"
            ],
            "bs": poksData['Wormadam']['bs'],
            "weightkg": 6.5,
            "abilities": {
                "0": "Anticipation"
            },
            "otherFormes": [
                "Wormadam-Sandy",
                "Wormadam-Trash"
            ]
        }
    }  
}

function toImportedBaseStats(bs) {
    if (!bs) {
        return {};
    }
    return {
        "atk": bs["at"],
        "def": bs["df"],
        "hp": bs["hp"],
        "spa": bs["sa"],
        "spd": bs["sd"],
        "spe": bs["sp"],
    };
}

function applyImportedSpeciesFormData(target, jsonPok) {
    if (!target || !jsonPok) {
        return;
    }
    if (jsonPok.hasOwnProperty("baseSpecies")) {
        target["baseSpecies"] = jsonPok["baseSpecies"];
    }
    if (Array.isArray(jsonPok["otherFormes"])) {
        target["otherFormes"] = jsonPok["otherFormes"].slice();
    }
    for (const field of ["weightkg", "heightm", "forme"]) {
        if (Object.prototype.hasOwnProperty.call(jsonPok, field)) {
            target[field] = jsonPok[field];
        }
    }
}

function registerImportedAbilityOptions(speciesData) {
    const romAbilities = new Set(Object.values(speciesData).flatMap(pok => Object.values(pok.abilities || {})));
    const extraAbilities = [...romAbilities].filter(name => !abilities.includes(name));
    if (!extraAbilities.length) return;
    abilities = [...abilities, ...extraAbilities];
    $("select.ability").each(function() {
        for (const name of extraAbilities) this.add(new Option(name, name));
    });
}

// These forms share one Platinum personal record. Preserve distinct records
// (Rotom appliances, Wormadam cloaks, etc.) and Forecast's weather typing.
function loadPlatinumKaizoSharedForms() {
    const species = SPECIES_BY_ID[gen]
    const forms = {
        Castform: ["Sunny", "Rainy", "Snowy"],
        Cherrim: ["Sunshine"],
        Gastrodon: ["East"],
        Shellos: ["East"],
        Unown: ["G", "Z"]
    }
    for (const [base, suffixes] of Object.entries(forms)) {
        const original = pokedex[base]
        const record = species[cleanString(base)]
        if (!original || !record || !poksData[base]) continue
        for (const suffix of suffixes) {
            const name = base + "-" + suffix
            const id = cleanString(name)
            if (poksData[name] || poksData[id]) continue
            const types = base === "Castform" ? pokedex[name].types : original.types
            const abilities = { 0: poksData[base].abs[0] }
            const shared = { baseSpecies: base, types, abilities, baseStats: { ...record.baseStats }, weightkg: original.weightkg }
            pokedex[name] = { ...original, ...shared, bs: { ...original.bs }, otherFormes: undefined }
            species[id] = { ...record, ...shared, id, name, otherFormes: undefined }
        }
    }
}

// Allows both explicit pokemon names "Rotom-Heat" or smogon ID style "rotomheat"
function loadPoksData() {
    console.log("patching changed mons...")
    if (TITLE.includes("Platinum")) {
        initPlatinum()  
    }



    for (pok in pokedex) {
        if (pok.includes("Glitched")) {
            continue
        }

        const pokId = cleanString(pok)
        const speciesEntry = SPECIES_BY_ID[gen] && SPECIES_BY_ID[gen][pokId]
        if (!speciesEntry) {
            continue
        }
        const pokName = speciesEntry.name

        // Allow import of Farfetch'd w/ unicode standard apostrophe
        if (pokName == "Farfetch’d" && !poksData["Farfetch’d"]) {
          jsonPok = poksData["Farfetch'd"] || poksData["farfetchd"] ;
        }
        else if (poksData[pokName] || poksData[pokId]) {
            jsonPok = poksData[pokId] || poksData[pokName] 
        } else {
           continue //skip weird smogon pokemon and arceus forms
        }
        

        if (!jsonPok) {
            console.log(`${pokName} not found in data source`)
            continue
        }

        pokedex[pokName]["bs"] = jsonPok["bs"]
        pokedex[pokName]["baseStats"] = toImportedBaseStats(jsonPok["bs"])

        if (jsonPok["types"]) {
            pokedex[pokName]["types"] = jsonPok["types"]
        }
        applyImportedSpeciesFormData(pokedex[pokName], jsonPok)
        
        if (jsonPok.hasOwnProperty("abilities")) {
            pokedex[pok]["abilities"] = jsonPok["abilities"]
            if (TITLE === "Hardlove Gold" || TITLE === EMERALD_BLITZ_TITLE || TITLE === GAIA_TITLE) speciesEntry.abilities = jsonPok.abilities
        }
        

        if (TITLE === GAIA_TITLE) speciesEntry.gaiaEvolution = jsonPok.gaiaEvolution
        speciesEntry.types = jsonPok["types"]
        speciesEntry.baseStats = toImportedBaseStats(jsonPok["bs"])
        applyImportedSpeciesFormData(speciesEntry, jsonPok)
    }

    if (settings.customPoks == 1) {
        for (pok in poksData) {
            var pok_id = cleanString(pok)
            if (!pok_id) continue;
            const nameOverride = poksData[pok]?.name
            const importedName = TITLE === "Hardlove Gold" && typeof nameOverride === "string" && nameOverride.trim() || pok

            if (typeof SPECIES_BY_ID[gen][pok_id] === "undefined" || SPECIES_BY_ID[gen][pok_id].name != importedName) {

                if (!poksData[pok]) {
                    console.log(pok)
                    continue
                } 

                console.log(`Creating custom pok: ${pok}`)

                poksData[pok]["baseStats"] = toImportedBaseStats(poksData[pok]["bs"])
                poksData[pok]["id"] = pok_id
                poksData[pok]["kind"] = "Species"
                poksData[pok]["name"] = importedName
                applyImportedSpeciesFormData(poksData[pok], poksData[pok])
                SPECIES_BY_ID[gen][pok_id] = poksData[pok]
                pokedex[importedName] = poksData[pok]
            }     
        }
    }

    if (isPlatinumKaizoTitle(TITLE)) loadPlatinumKaizoSharedForms()
}

var PLATINUM_KAIZO_RECOIL_BY_ID = {
  blastburn: [1, 3],
  bravebird: [1, 4],
  closecombat: [1, 4],
  doubleedge: [1, 3],
  dracometeor: [1, 2],
  eruption: [1, 3],
  flareblitz: [1, 3],
  frenzyplant: [1, 3],
  gigaimpact: [1, 2],
  headsmash: [1, 2],
  hydrocannon: [1, 2],
  hyperbeam: [1, 2],
  outrage: [1, 2],
  overheat: [1, 3],
  roaroftime: [1, 3],
  skyattack: [1, 3],
  struggle: [1, 4],
  superpower: [1, 2],
  takedown: [1, 4],
  thrash: [1, 3],
  volttackle: [1, 3],
  wildcharge: [1, 3],
  woodhammer: [1, 3]
}

function normalizePlatinumKaizoRecoilMoveId(moveName) {
  return String(moveName || "").toLowerCase().replace(/[^a-z0-9]+/g, "")
}

function syncPlatinumKaizoRecoilData(title, moveTable, moveTablesByGeneration) {
  if (!isPlatinumKaizoTitle(title)) return

  function syncMoveTable(table) {
    if (!table) return

    for (var moveKey in table) {
      var moveData = table[moveKey]
      if (!moveData || typeof moveData !== "object") continue

      var moveId = normalizePlatinumKaizoRecoilMoveId(moveData.name || moveKey)
      var recoil = PLATINUM_KAIZO_RECOIL_BY_ID[moveId]
      if (recoil) {
        moveData.recoil = recoil.slice()
      } else {
        delete moveData.recoil
      }
    }
  }

  syncMoveTable(moveTable)

  if (!Array.isArray(moveTablesByGeneration)) return
  for (var moveGen = 0; moveGen < moveTablesByGeneration.length; moveGen++) {
    syncMoveTable(moveTablesByGeneration[moveGen])
  }
}

function applyExportedMoveData(target, source, moveName, moveId) {
  var targetMove = target || {}
  var existingFlags = targetMove.flags
  Object.assign(targetMove, source)

  // A ROM's effect code is authoritative for whether a move always crits.
  // This also clears stale vanilla metadata (for example, Gen 7 Zippy Zap)
  // when the ROM uses a newer non-critical effect for the same move.
  if (!Object.prototype.hasOwnProperty.call(source, "willCrit") &&
      Object.prototype.hasOwnProperty.call(source, "eff")) {
    targetMove.willCrit = source.eff === "ALWAYS"
  }

  var basePower = getLockedMoveBasePower(moveName)
  if (typeof basePower === "undefined") {
    basePower = typeof source.basePower === "undefined" ? source.bp : source.basePower
  }
  targetMove.name = moveName
  targetMove.id = moveId
  targetMove.bp = basePower
  targetMove.basePower = basePower
  targetMove.flags = Object.assign({}, existingFlags || {}, source.flags || {})
  return targetMove
}

function loadMovesData() {
  for (move in moves) {
    var moveId = cleanString(move)
    var moveName = moveId

    if (MOVES_BY_ID[gen][moveId]) {
        moveName = MOVES_BY_ID[gen][moveId].name

    } else {
        console.log(`${moveId} not found`)
        continue
    }

    if (jsonMoves[moveName]) {
        jsonMove = jsonMoves[moveName]
    } else if (jsonMoves[moveId]){
        jsonMove = jsonMoves[moveId]
    } else {
        continue //completely overite if custom move data found
    }


    if (moveName == '(No Move)') {
        continue
    }

    moves[moveName]["bp"] = jsonMove["basePower"] || jsonMove["bp"]


    MOVES_BY_ID[g][moveId].basePower = jsonMove["basePower"] || jsonMove["bp"]

    var special_case_power_overrides = {
      "Return": 102,
      "Magnitude": 70
    }



    if (isPlatinumKaizoTitle(TITLE)) {
        special_case_power_overrides["Return"] = 121
    }


    if (moveName in special_case_power_overrides) {
      moves[moveName]["bp"] = special_case_power_overrides[moveName]
      MOVES_BY_ID[g][moveId].basePower = special_case_power_overrides[moveName]
    }
        
    var optional_move_params = ["type", "category", "e_id", "multihit", "target", "critRatio", "recoil", "drain", "heal", "overrideBP", "secondaries", "priority", "willCrit", "sf"]
    for (n in optional_move_params) {
        var param = optional_move_params[n]
        if (Object.prototype.hasOwnProperty.call(jsonMove, param)) {
          moves[moveName][param] = jsonMove[param]
          MOVES_BY_ID[g][moveId][param] = jsonMove[param]  

          // if (jsonMove[param] && param == "sf") {
          //   moves[moveName]["secondaries"] = true
          //   MOVES_BY_ID[g][moveId]["secondaries"] = true
          // }
        }
    }

    var optional_flag_params = ["makesContact", "isPunch", "isBite", "isBullet", "isSound", "isPulse", "isKick", "isSword", "isBone", "isWind", "isTail", "isDrill"]  
    var move_flag_aliases = {
      makesContact: "contact",
      isPunch: "punch",
      isBite: "bite",
      isBullet: "bullet",
      isSound: "sound",
      isPulse: "pulse",
      isKick: "kick",
      isSword: "sword",
      isBone: "bone",
      isWind: "wind",
      isTail: "tail",
      isDrill: "drill"
    }
    for (n in optional_flag_params) {
        var param = optional_flag_params[n]
        if (jsonMove[param]) {
          moves[moveName][param] = jsonMove[param]
          MOVES_BY_ID[g][moveId]["flags"][param] = jsonMove[param]
          if (move_flag_aliases[param]) {
            MOVES_BY_ID[g][moveId]["flags"][move_flag_aliases[param]] = jsonMove[param]
          }
        }
    }

    if (jsonMove['flags']) {
      if (jsonMove['flags']['punch']) {
          moves[moveName]['isPunch'] = true
          MOVES_BY_ID[g][moveId]["flags"]["punch"] = 1
      }
      if (jsonMove['flags']['sound']) {
          moves[moveName]['isSound'] = true
          MOVES_BY_ID[g][moveId]["flags"]["sound"] = 1
      }
    }

    if (moves[moveName]["multihit"] && moves[moveName]["multihit"][0] && moves[moveName]["multihit"][0] == moves[moveName]["multihit"][1] ) {
        MOVES_BY_ID[g][moveId].multihit  = moves[moveName]["multihit"][0]
        moves[moveName]["multihit"] =  moves[moveName]["multihit"][0]

    }

    // gen 5 data sources from pokeweb will only include multihit if it's a multihit move
    if (!jsonMove['multihit'] && (settings.damageGen == 5)) {
         delete moves[moveName].multihit
         delete MOVES_BY_ID[g][moveId].multihit 
    }
  }

  for (move in jsonMoves) {
    var moveId = cleanString(move)
    var moveName = moveId

    if (MOVES_BY_ID[gen][moveId]) {
        var moveName = MOVES_BY_ID[gen][moveId].name
    } else {
        console.log(`${moveId} not found`)


        if (moveId == move) {
            continue //skip this move if importing using normalized move names    
        }
        moveName = move
        
    }

    var exportedMove = jsonMoves[moveName] || jsonMoves[moveId] || jsonMoves[move]

    // Later-generation names can already exist in the Gen 9 UI table even when
    // they do not exist in the selected generation. Apply the ROM data instead
    // of mistaking those vanilla entries for already-loaded custom moves.
    if (moves[moveName]) {
        moves[moveName] = applyExportedMoveData(moves[moveName], exportedMove, moveName, moveId)
        MOVES_BY_ID[g][moveId] = applyExportedMoveData(
          MOVES_BY_ID[g][moveId] || Object.assign({}, MOVES_BY_ID[8][moveId] || {}),
          exportedMove,
          moveName,
          moveId
        )
        MOVES_BY_ID[8][moveId] = applyExportedMoveData(MOVES_BY_ID[8][moveId], exportedMove, moveName, moveId)
    } else {
        // custom move
        console.log(`Creating custom move ${moveName}`)
        exportedMove["flags"] = exportedMove["flags"] || {}
        exportedMove["name"] = move

        if (settings.damageGen == 3 && TITLE !== GAIA_TITLE) {
            if (['Normal', 'Fighting', 'Flying', 'Ground', 'Rock', 'Bug', 'Ghost', 'Poison', 'Steel'].includes(exportedMove.type)) {
                exportedMove["category"] = "Physical"
            } else {
                exportedMove["category"] = "Special"
            }
        }


        moves[moveName] = applyExportedMoveData(null, exportedMove, moveName, moveId)
        MOVES_BY_ID[g][moveId] = applyExportedMoveData(
          Object.assign({}, MOVES_BY_ID[8][moveId] || {}),
          exportedMove,
          moveName,
          moveId
        )
        MOVES_BY_ID[8][moveId] = applyExportedMoveData(MOVES_BY_ID[8][moveId], exportedMove, moveName, moveId)
    }
  }

    registerMoveAliasesForTable(moves)
    registerMoveAliasesForTable(jsonMoves)
    registerMoveAliasesForTable(backup_moves)

    // Post move data loading, game specific adjustments
  
    if (TITLE.includes("Cascade")) {
        jsonMoves["Hidden Power"].basePower = 70
        jsonMoves["Hidden Force"].basePower = 70
        typeNames = []
        for (type in TYPES_BY_ID[gen]) {
            typeNames.push(TYPES_BY_ID[gen][type].name)
        }

        for (type of typeNames) {
            jsonMoves[`Hidden Power ${type}`] = {}
            jsonMoves[`Hidden Power ${type}`].basePower = 70 
            jsonMoves[`Hidden Power ${type}`].category = 'Special'
            jsonMoves[`Hidden Force ${type}`] = {}
            jsonMoves[`Hidden Force ${type}`].basePower = 70 
            jsonMoves[`Hidden Force ${type}`].category = 'Physical'
            jsonMoves[`Hidden Force ${type}`].type = type  
        }

        // Need to be manually added in because these flags are hardcoded into the rom
        // so they can't be exported by pokeweb
        moves["Leech Life"].isBite = true
        MOVES_BY_ID[gen].leechlife.flags.bite = true

        moves["Devour"].isBite = true
        MOVES_BY_ID[gen].devour.flags.bite = true

        for (let moveID of ["shadowclaw","sacredsword","razorshell","dualchop","drillrun","solarblade","crosspoison","psychocut","xscissor","nightslash","airslash","psyblade","leafblade","dragonclaw","aerialace","aircutter","crushclaw","metalclaw","slash","furyswipes","drillpeck","razorwinds","scratch","furycutter","cut","razorleaf","secretsword"]) {
            let moveName = MOVES_BY_ID[gen][moveID].name
            moves[moveName].isSlicing = true;
            MOVES_BY_ID[gen][moveID].flags.slicing = 1;
        }
    }

    if (TITLE.includes("Sterling")) {
        delete moves.Barrage["multihit"]
        delete MOVES_BY_ID[g].barrage["multihit"]

        moves.Clamp["multihit"] = [2,5]
        MOVES_BY_ID[g].clamp["multihit"] = [2,5]

        MOVES_BY_ID[g].avalanche.target = 'allAdjacentFoes'
        moves.Avalanche.target = 'allAdjacentFoes'

    }

    syncPlatinumKaizoRecoilData(TITLE, moves, MOVES_BY_ID)
}

function addPokewebAbilityOptions(select, rows) {
    const totals = new Map();
    for (const [, name] of rows) totals.set(name, (totals.get(name) || 0) + 1);
    for (const [id, name] of rows) {
        if (!name) continue;
        const options = Array.from(select.options);
        if (options.some(option => Number(option.dataset.romAbilityId) === id)) continue;
        let option = options.find(option => option.value === name && !option.dataset.romAbilityId);
        if (!option) {
            option = new Option(name, name);
            select.add(option);
        }
        option.dataset.romAbilityId = id;
        option.text = totals.get(name) > 1 ? name + " (#" + id + ")" : name;
    }
}

function addPokewebEffectOptions(data) {
    const rules = data?.pokewebBattleRules;
    if (rules?.version !== 1) return;
    const runtimeItems = new Set((rules.items || []).map(row => row[0]));
    $("select.ability").each(function () {
        addPokewebAbilityOptions(this, rules.names?.abilities || []);
    });
    $("select.item").each(function () {
        const available = new Set(Array.from(this.options, option => option.value));
        for (const [id, name] of rules.names?.items || []) {
            if (!runtimeItems.has(id) || !name || available.has(name)) continue;
            this.add(new Option(name, name));
            available.add(name);
        }
    });
}

function removeBlankSpeciesKeys(speciesMap) {
    for (const name of Object.keys(speciesMap || {})) {
        if (!name.trim()) delete speciesMap[name];
    }
}

function loadDataSource(data) {
    // Both selectors fire change events while restoring. refreshCalcControls
    // performs the single calculation after both sides and the field are set.
    restoringCalcSets = true
    try {
        applyCalcDataSource(data)
    } finally {
        restoringCalcSets = false
    }
}

function applyCalcDataSource(data) {
    const pokewebRules = data?.pokewebBattleRules;
    if (pokewebRules?.version === 1) {
        gameGen = settings.damageGen = settings.critGen = 5;
        settings.sourceType = "full";
        settings.readIncludes = false;
        settings.gameSwitchIn = 5;
        settings.type_chart = settings.typeChart = 5;
        mechanics = "vanilla";
        if (["BW", "BW2"].includes(pokewebRules.baseGame)) {
            window.baseGame = "BW";
            baseVersion = pokewebRules.baseGame;
        }
        $('label[for="hail"]').show();
        $('label[for="snow"]').hide();
        toggleGen3SwitchGuide();
    }
    applyBackupDataTypeChart(data)
    if (pokewebRules?.version === 1 && gen !== 5) {
        g = settings.gen = 5;
        $("#gen5").prop("checked", true).change();
    }
    const isBlankSlateData = !!(data && data.__blankSlate)
    const blankTrainerData = isBlankSlateData ? (data.trainers || {}) : null

    SETDEX_BW = blankTrainerData || data
    setdex = blankTrainerData || data


    if (settings.sourceType == "full") {
        SETDEX_BW = data["formatted_sets"]
        setdex = data["formatted_sets"]

        hasPokReplacements = false
        pok_subs = {}

        if (data.poks_replacements) {
            hasPokReplacements = true
            pok_subs = Object.fromEntries(Object.entries(data.poks_replacements)
                .filter(([name, replacement]) => name.trim() && typeof replacement === "string" && replacement.trim()))
        }


        for (let pok in pok_subs) {
            if (data["formatted_sets"][pok] && typeof data["formatted_sets"][pok_subs[pok]]  == "undefined" ) {
                data["formatted_sets"][pok_subs[pok]] = data["formatted_sets"][pok]
                delete data["formatted_sets"][pok]
            }

            if (data.poks[pok]) {
                data.poks[pok_subs[pok]] = data.poks[pok]
            }
        }
    }

    removeBlankSpeciesKeys(data.poks)
    removeBlankSpeciesKeys(setdex)
    TR_NAMES = get_trainer_names()
    if ('move_replacements' in data) {
        CHANGES = data['move_replacements']
        moveChanges[TITLE] = data['move_replacements']
    } else {
        CHANGES = {}
    }
    if ('ability_replacements' in data) {
        abilityChanges[TITLE] = data['ability_replacements']
    } 
    if ('item_replacements' in data) {
        itemChanges[TITLE] = data['item_replacements']
    } 


    
    applyPokemonColorsDefaultMoveCategories(data)
    jsonMoves = data["moves"]
    customMoves = data["custom_moves"]
    var jsonMove

    if (settings.sourceType == "full") {
      poksData = data["poks"]
      if (!isBlankSlateData) loadPoksData()
      if (TITLE === EMERALD_BLITZ_TITLE || TITLE === GAIA_TITLE) registerImportedAbilityOptions(poksData)

      moveData = data["moves"]
      backup_moves = data["moves"]
      if (!isBlankSlateData) loadMovesData()
    }

    if (settings.readIncludes || mechanics == "hge") {
      const embeddedIncludes = data && data["includes"]
      const requiredIncludeKeys = ["poks", "moves", "items", "growths", "abilities"]
      const hasCompleteEmbeddedIncludes = embeddedIncludes && requiredIncludeKeys.every(function(key) {
        return Array.isArray(embeddedIncludes[key]) && embeddedIncludes[key].length > 0
      })
      const hgeDefaultIncludes = typeof window !== "undefined"
        ? window.HGE_DEFAULT_INCLUDES
        : typeof HGE_DEFAULT_INCLUDES !== "undefined"
          ? HGE_DEFAULT_INCLUDES
          : null
      const includeSource = hasCompleteEmbeddedIncludes
        ? embeddedIncludes
        : mechanics == "hge" && hgeDefaultIncludes
          ? hgeDefaultIncludes
          : mechanics === "tarnished-platinum"
            ? window.TARNISHED_PLATINUM_SAVE_INCLUDES
            : null

      if (TITLE === "Hardlove Gold" && hasCompleteEmbeddedIncludes) {
        registerImportedAbilityOptions(data.poks)
      }

      if (includeSource) {
        if (mechanics == "hge") {
          console.log(
            "[HGE Save] Using " + (hasCompleteEmbeddedIncludes ? "backup" : "shared fallback") + " include tables."
          )
        }
        // Save readers extend some tables in place, so never mutate shared defaults
        // or the backup payload supplied by Ddex.
        includes = {}
        requiredIncludeKeys.forEach(function(key) {
          includes[key] = includeSource[key].slice()
        })
        sav_pok_names = includes["poks"]
        sav_move_names = includes["moves"]
        sav_item_names = includes["items"]
        sav_pok_growths = includes["growths"]
        sav_abilities = includes["abilities"]
        window.HGE_SAVE_INCLUDES_READY = mechanics == "hge"
        window.HGE_SAVE_INCLUDE_SOURCE = hasCompleteEmbeddedIncludes ? "backup" : "shared-fallback"
        if (mechanics !== "hge" && mechanics !== "tarnished-platinum" && typeof window.extendSavArraysToGen67 === "function") {
          window.extendSavArraysToGen67()
        }
      } else {
        console.warn("Save include tables were requested but are unavailable.")
      }
    }
    $('#save-pok').show()

    // imperium changes
    if (!settings.blankDevMode && TITLE.includes("Emerald Imperium")) {

        delete moves['Chloroblast'].recoil 
        delete MOVES_BY_ID[g].chloroblast.recoil
        moves['Chloroblast'].mindBlownRecoil = true;
        MOVES_BY_ID[g].chloroblast.mindBlownRecoil = true;

        delete moves['Flash Cannon'].isPulse 
        delete MOVES_BY_ID[g].flashcannon.flags.pulse

        delete moves['Snipe Shot'].isPulse 
        delete MOVES_BY_ID[g].snipeshot.flags.pulse

        delete moves['Octazooka'].isPulse 
        delete MOVES_BY_ID[g].octazooka.flags.pulse

        moves["Fury Attack"].bp = 20
        MOVES_BY_ID[g].furyattack.basePower = 20

        if (TITLE.includes("1.3")) {
            $('#reasoning').show()
            $('.move-pp').show()
            adjustStat("Unfezant", "at", 115)
            adjustStat("Unfezant", "sp", 108)

            adjustStat("Empoleon-Mega-O", "hp", 84)
            adjustStat("Empoleon-Mega-O", "df", 83)
            adjustStat("Empoleon-Mega-O", "sd", 83)

            adjustStat("Empoleon-Mega-D", "hp", 118)
            adjustStat("Empoleon-Mega-D", "df", 88)
            adjustStat("Empoleon-Mega-D", "sd", 157)
            adjustStat("Empoleon-Mega-D", "sa", 131)

            adjustStat("Infernape-Mega", "df", 82)
            adjustStat("Infernape-Mega", "sd", 82)
            adjustStat("Infernape-Mega", "sp", 120)

            adjustStat("Slaking-Mega", "sa", 95)
            adjustStat("Slaking-Mega", "sd", 75)

            adjustStat("Roserade-Mega", "at", 80)
            adjustStat("Roserade-Mega", "df", 90)
            adjustStat("Roserade-Mega", "sa", 140)
            adjustStat("Roserade-Mega", "sd", 125)
            adjustStat("Roserade-Mega", "sp", 120)


            moves['Mighty Cleave'].bp = 90;
            MOVES_BY_ID[g].mightycleave.basePower = 90

            $('#learnset-show').show()
        }
    
        $('#maxL').next().remove()
        $('#maxR').next().remove()
        pokedex["Raichu"]["types"] = ["Electric", "Normal"]
    }
    if (window.customOpponentTeams) {
        window.customOpponentTeams.loadStoredTeams()
    }
    applyPhysSpecSplitMoveCategories()
    initCalc() 


    if (localStorage.customsets) {
        console.log("loading box")
        customSets = JSON.parse(localStorage.customsets);
        if (
            typeof pruneUnavailableHgeMegaCustomSets === "function" &&
            pruneUnavailableHgeMegaCustomSets(customSets)
        ) {
            localStorage.customsets = JSON.stringify(customSets)
            console.log("[HGE] Removed persisted Mega sets that are not present in the loaded ROM data.")
        }
        if (typeof repairImperiumAutoMegaAbilities === "function") {
            repairImperiumAutoMegaAbilities(customSets)
        }
        updateDex(customSets)
    }

    if (!rememberHpStatusEnabled()) {
        resetAllPlayerCustomSetStatusesToHealthy({ syncActiveUi: true });
    }

    if (localStorage.customsets) {
        get_box()
        displayParty()
    }
    
    customLeads = get_custom_trainer_names()
    localStorage.customLeads = JSON.stringify(customLeads)

    moves['(No Move)'] = moves['-'] = {
        "bp": 0,
        "category": "Status",
        "type": "Normal"
    }

    refreshCalcControls()
}





// Initializes set selection list UI

function formatSetSelectorResult(option, container, query, escapeMarkup) {
  if ($("#randoms").prop("checked")) {
    return escapeMarkup(option.pokemon);
  }
  var label = escapeMarkup(getSetSelectorLabel(option.id || option.text));
  return option.set ? "&nbsp;&nbsp;&nbsp;" + label : "<b>" + label + "</b>";
}

function formatSetSelectorSelection(option, container, escapeMarkup) {
  return option ? escapeMarkup(getSetSelectorLabel(option.id || option.text)) : "";
}

function matchesSetSelectorSearch(option, terms) {
  var searchable = (option.text + " " + (option.nickname || "")).toUpperCase();
  return terms.every(function (term) {
    return searchable.indexOf(term) === 0 || searchable.indexOf("-" + term) >= 0 ||
      searchable.indexOf(" " + term) >= 0 || searchable.indexOf("(" + term) >= 0;
  });
}

function loadDefaultLists() {
  syncTrainerAiTagAvailability()
  $(".player.set-selector").select2({
    formatResult: formatSetSelectorResult,
    formatSelection: formatSetSelectorSelection,
    query: function (query) {
      var pageSize = 30;
      var results = [];
      var options = getSetOptions();
      var terms = (query.term || "").toUpperCase().split(" ").filter(Boolean);
      for (var i = 0; i < options.length; i++) {
        var option = options[i];
        if (option.isCustomOpponentTeam) continue;
        if (matchesSetSelectorSearch(option, terms)) {
          if ($("#randoms").prop("checked")) {
            if (option.id) results.push(option);
          } else {
            results.push(option);
          }
        }
      }
      query.callback({
        results: results.slice((query.page - 1) * pageSize, query.page * pageSize),
        more: results.length >= query.page * pageSize
      });
    }
  });
  $(".opposing.set-selector").select2({
    formatResult: formatSetSelectorResult,
    formatSelection: formatSetSelectorSelection,
    query: function (query) {
      var pageSize = 30;
      var results = [];
      var options = getSetOptions();
      var terms = (query.term || "").toUpperCase().split(" ").filter(Boolean);
      var customTeamsOnly = window.customOpponentTeams && window.customOpponentTeams.showCustomTeamsOnly();
      for (var i = 0; i < options.length; i++) {
        var option = options[i];
        if (customTeamsOnly && !option.isCustomOpponentTeam) continue;
        if (matchesSetSelectorSearch(option, terms)) {
          if ($("#randoms").prop("checked")) {
            if (option.id) results.push(option);
          } else {
            results.push(option);
          }
        }
      }
      query.callback({
        results: results.slice((query.page - 1) * pageSize, query.page * pageSize),
        more: results.length >= query.page * pageSize
      });
    }
  });
}
