(function () {
    const BATTLE_LOG_STORAGE_KEY = "battleLogs";
    const BATTLE_LOG_SOURCE_META_KEY = "battleLogSourceMeta";
    const SAVE_FILE_BATTLE_LOG_STORAGE_KEY = "saveFileBattleLogs";
    const SAVE_FILE_BATTLE_LOG_SOURCE_META_KEY = "saveFileBattleLogSourceMeta";
    const BATTLE_LOG_ACTIVE_SOURCE_KEY = "battleLogActiveSource";
    const BATTLE_LOG_IMPORTANT_TRAINERS_ONLY_KEY = "battleLogImportantTrainersOnly";
    const BATTLE_LOG_SYNC_URL = "http://127.0.0.1:31124/battle_log";
    const BATTLE_LOG_SYNC_MAX_ATTEMPTS = 6;
    const BATTLE_LOG_SYNC_BASE_RETRY_MS = 400;
    const BATTLE_LOG_PACKED_MAGIC = "NBL1";
    const BATTLE_LOG_PACKED_MIN_VERSION = 1;
    const BATTLE_LOG_PACKED_MAX_VERSION = 3;
    const GEN5_SAVE_PARTNER_KO_CREDIT = 7;
    let lastRenderedBattleLogRaw = null;
    let lastRenderedCustomLeadsRaw = null;
    let lastRenderedImportantTrainerOnly = null;
    let syncBattleLogsInFlight = false;
    let activeBattleLogSplitFilter = "all";
    let battleLogUiInitialized = false;
    let editableAttemptFileState = null;
    let battleLogEditModeEnabled = true;
    let saveFileBattleCounterCacheKey = null;
    let saveFileBattlesBroughtBySpecies = {};
    let activeBattleLogSource = localStorage.getItem(BATTLE_LOG_ACTIVE_SOURCE_KEY) === "save-file"
        ? "save-file"
        : "emulator";
    let battleLogImportantTrainersOnly = readStoredBoolean(BATTLE_LOG_IMPORTANT_TRAINERS_ONLY_KEY, false);
    const BATTLE_LOG_ID_PLACEHOLDERS = {
        species: "Unknown",
        move: "Unknown",
        item: "None",
        ability: "Unknown"
    };
    const BATTLE_LOG_SPECIES_DATALIST_ID = "battle-log-species-options";

    function escHtml(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function safeCleanString(value) {
        if (typeof window.cleanString === "function") {
            return window.cleanString(String(value ?? ""));
        }
        return String(value ?? "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    }

    function toBattleSpriteSlug(value) {
        const raw = String(value ?? "").toLowerCase();
        return raw
            .replace(/♀/g, "-f")
            .replace(/♂/g, "-m")
            .replace(/[’']/g, "")
            .replace(/\./g, "")
            .replace(/:/g, "-")
            .replace(/[\s_.-]+/g, "-")
            .replace(/[^a-z0-9-]/g, "")
            .replace(/-+/g, "-")
            .replace(/-totem$/g, "")
            .replace(/^-|-$/g, "");
    }

    function spritePath(species) {
        const slug = toBattleSpriteSlug(species) || safeCleanString(species);
        if (/^tatsugiri-(droopy|stretchy)-mega$/.test(slug) && getActiveBattleLogRomAdapter()?.id === "null") {
            return "./img/pokesprite/tatsugiri-mega.png";
        }
        return `./img/pokesprite/${slug}.png`;
    }

    function animatedFrontSpritePath(species) {
        const slug = String(species ?? "")
            .toLowerCase()
            .replace(/♀/g, "-f")
            .replace(/♂/g, "-m")
            .replace(/[’'.:]/g, "")
            .replace(/[\s_]+/g, "")
            .replace(/[^a-z0-9-]/g, "")
            .replace(/-+/g, "-")
            .replace(/^-|-$/g, "");
        return `./img/front/${slug}.gif`;
    }

    function itemSpritePath(itemName) {
        const trimmed = String(itemName ?? "").trim();
        if (!trimmed || trimmed.toLowerCase() === "none" || trimmed === "-") {
            return "";
        }
        const slug = trimmed
            .toLowerCase()
            .replace(/\s+/g, "_")
            .replace(/[’']/g, "")
            .replace(/[.:]/g, "");
        return `./img/items/${slug}.png`;
    }

    function getBattleLogMoveType(moveName) {
        const rawName = String(moveName ?? "").trim();
        if (!rawName) {
            return "Normal";
        }

        const normalizedName = typeof window.cleanString === "function"
            ? window.cleanString(rawName)
            : toBattleSpriteSlug(rawName).replace(/-/g, "");
        const displayName = getBattleLogMoveDisplayName(rawName);
        const normalizedDisplayName = typeof window.cleanString === "function"
            ? window.cleanString(displayName)
            : toBattleSpriteSlug(displayName).replace(/-/g, "");
        const runtimeMoves = window.moves && typeof window.moves === "object" ? window.moves : null;
        const backupMoveTable = window.backup_moves && typeof window.backup_moves === "object" ? window.backup_moves : null;

        const directMove =
            (runtimeMoves && (runtimeMoves[rawName] || runtimeMoves[displayName])) ||
            (backupMoveTable && (
                backupMoveTable[rawName] ||
                backupMoveTable[normalizedName] ||
                backupMoveTable[displayName] ||
                backupMoveTable[normalizedDisplayName]
            ));
        if (directMove && directMove.type) {
            return directMove.type;
        }

        const activeGen = typeof window.gen === "number" ? window.gen : 8;
        const moveTable = window.MOVES_BY_ID && window.MOVES_BY_ID[activeGen] ? window.MOVES_BY_ID[activeGen] : null;
        const moveData = moveTable ? (moveTable[normalizedName] || moveTable[normalizedDisplayName]) : null;
        return moveData && moveData.type ? moveData.type : "Normal";
    }

    function renderBattleLogTypeIcon(typeName, extraClass) {
        if (!typeName) {
            return "";
        }
        const classSuffix = extraClass ? ` ${extraClass}` : "";
        return `<span class="box-type-icon type-icon-${escHtml(toBattleSpriteSlug(typeName))}${classSuffix}" aria-hidden="true" title="${escHtml(typeName)}"></span>`;
    }

    // The Gen 5 UI (css/gen5.css) draws battles as rows in a panel per split, the team with still sprites and the
    // battle screen's move buttons, and words a few labels differently. The classic markup is unchanged.
    // The Battle Log is always in the Gen 5 look (index.html sets html.g5-tabs), whichever look the calculator uses.
    function isGen5Ui() {
        return document.documentElement.classList.contains("g5-tabs");
    }

    function renderBattleLogMoveChip(moveName) {
        if (isGen5Ui()) {
            const typeSlug = moveName ? toBattleSpriteSlug(getBattleLogMoveType(moveName)) : "none";
            return `<span class="g5-log-move" data-g5-type="${escHtml(typeSlug)}"><span>${escHtml(moveName ? getBattleLogMoveDisplayName(moveName) : "-")}</span></span>`;
        }
        if (!moveName) {
            return '<div class="box-move box-move-empty">-</div>';
        }
        const displayName = getBattleLogMoveDisplayName(moveName);
        const moveType = getBattleLogMoveType(moveName);
        return `
            <div class="box-move ${escHtml(toBattleSpriteSlug(moveType))}-type">
                ${renderBattleLogTypeIcon(moveType, "box-move-type-icon")}
                <span>${escHtml(displayName)}</span>
            </div>
        `;
    }

    function getBattleLogMoveDisplayName(moveName) {
        const baseName = String(moveName ?? "");
        if (!baseName) return baseName;

        const title = typeof window.TITLE === "string" ? window.TITLE : "";
        const allMoveChanges = window.moveChanges;
        if (!title || !allMoveChanges || typeof allMoveChanges !== "object") {
            return baseName;
        }

        const titleMoveChanges = allMoveChanges[title];
        if (!titleMoveChanges || typeof titleMoveChanges !== "object") {
            return baseName;
        }

        const substituted = titleMoveChanges[baseName];
        return (typeof substituted === "string" && substituted) ? substituted : baseName;
    }

    function readLocalStorageJson(key) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return null;
            return JSON.parse(raw);
        } catch (e) {
            return null;
        }
    }

    function readStoredBoolean(key, fallbackValue) {
        try {
            const raw = localStorage.getItem(key);
            if (raw == null) return !!fallbackValue;
            return raw === "true";
        } catch (_err) {
            return !!fallbackValue;
        }
    }

    function persistImportantTrainerFilter(enabled) {
        battleLogImportantTrainersOnly = !!enabled;
        try {
            localStorage.setItem(BATTLE_LOG_IMPORTANT_TRAINERS_ONLY_KEY, battleLogImportantTrainersOnly ? "true" : "false");
        } catch (_err) {
        }
    }

    function getCurrentTitle() {
        return typeof window.TITLE === "string" ? window.TITLE : "";
    }

    function getBattleLogProgressionConfig() {
        const rules = window.battleLogSplitRules;
        return rules && typeof rules.getProgressionForTitle === "function"
            ? rules.getProgressionForTitle(getCurrentTitle())
            : null;
    }

    function getCurrentTrainerOrder() {
        const currentData = window.npoint_data && typeof window.npoint_data === "object"
            ? window.npoint_data
            : null;
        const backupData = window.backup_data && typeof window.backup_data === "object"
            ? window.backup_data
            : null;
        if (currentData && currentData.order && typeof currentData.order === "object") {
            return currentData.order;
        }
        if (backupData && backupData.order && typeof backupData.order === "object") {
            return backupData.order;
        }
        return null;
    }

    function assignTrainerOrderBattleLogSplitIndexes(sessions, isSaveFile) {
        const rules = window.battleLogSplitRules;
        const progression = getBattleLogProgressionConfig();
        if (!rules || typeof rules.assignSplitIndexes !== "function" || !progression ||
            (!isSaveFile && !progression.includeEmulatorLogs)) {
            return;
        }

        const normalizedSessions = Array.isArray(sessions) ? sessions : [];
        const splitIndexes = rules.assignSplitIndexes(
            normalizedSessions.map(getSessionTrainerId),
            getCurrentTrainerOrder(),
            progression
        );
        normalizedSessions.forEach((session, index) => {
            session.trainerOrderSplitIndex = splitIndexes[index];
        });
    }

    function getManualFragTrainerSplitIndex(trainerId) {
        const rules = window.battleLogSplitRules;
        const progression = getBattleLogProgressionConfig();
        if (!rules || !progression || !Number.isInteger(Number(trainerId)) || Number(trainerId) <= 0) return null;
        const order = getCurrentTrainerOrder();
        if (progression.includeEmulatorLogs && !order?.[trainerId]) return null;
        const payload = isSaveFileBattleLogActive() ? readLocalStorageJson(SAVE_FILE_BATTLE_LOG_STORAGE_KEY) : null;
        const ids = (getBattleLogRecordsArray(payload) || [])
            .filter((event) => event && event.type === "session_start")
            .map((start) => getSessionTrainerId({ start }));
        // Share the linked route with logged battles.
        ids.push(Number(trainerId));
        return rules.assignSplitIndexes(ids, order, progression).pop();
    }

    function cleanSpeciesKey(speciesName) {
        return String(speciesName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    }

    function formatImperiumItemName(rawName) {
        if (!rawName) return "";
        const raw = String(rawName || "");
        if (!raw || raw === "NONE") return "";

        if (typeof window.itemTitleize === "function") {
            try {
                const titleized = window.itemTitleize(raw);
                if (typeof titleized === "string" && titleized.trim()) {
                    return titleized.trim();
                }
            } catch (_err) {
            }
        }

        return raw
            .toLowerCase()
            .split(/[_\s-]+/)
            .map((part) => (part ? (part.charAt(0).toUpperCase() + part.slice(1)) : ""))
            .join(" ")
            .trim();
    }

    function applyBattleLogTabVisibility() {
        const $battleLogTab = $('.view-tab[data-view="battle-log"]');
        if (!$battleLogTab.length) return;

        if (isBattleLogEnabledForTitle()) {
            $battleLogTab.show();
            return;
        }

        $battleLogTab.hide();

        if (document.body.classList.contains("battle-log-mode")) {
            setViewMode("fragsheet");
        }
    }

    function getCustomLeadsMap() {
        if (getCurrentTitle() === "Hardlove Gold" && typeof customLeads !== "undefined" && customLeads) {
            return customLeads;
        }
        const customLeadsMap = readLocalStorageJson("customLeads");
        return (customLeadsMap && typeof customLeadsMap === "object") ? customLeadsMap : null;
    }

    function hasSaveFileBattleLogData() {
        const payload = readLocalStorageJson(SAVE_FILE_BATTLE_LOG_STORAGE_KEY);
        const records = getBattleLogRecordsArray(payload);
        return Array.isArray(records) && records.some((record) => record && record.type === "session_start");
    }

    function normalizeActiveBattleLogSource() {
        if (activeBattleLogSource === "save-file" && !hasSaveFileBattleLogData()) {
            activeBattleLogSource = "emulator";
        }
        return activeBattleLogSource;
    }

    function setActiveBattleLogSource(source, renderNow) {
        activeBattleLogSource = source === "save-file" && hasSaveFileBattleLogData()
            ? "save-file"
            : "emulator";
        try {
            localStorage.setItem(BATTLE_LOG_ACTIVE_SOURCE_KEY, activeBattleLogSource);
        } catch (_err) {
        }
        renderBattleLogSourceTabs();
        updateBattleLogToolbarState();
        if (renderNow !== false) {
            renderBattleLogView(true);
        }
    }

    function renderBattleLogSourceTabs() {
        const tabs = document.getElementById("battle-log-source-tabs");
        if (!tabs) return;

        const hasSaveLogs = hasSaveFileBattleLogData();
        const source = normalizeActiveBattleLogSource();
        tabs.style.display = hasSaveLogs ? "flex" : "none";
        tabs.querySelectorAll(".battle-log-source-tab").forEach((tab) => {
            const tabSource = tab.getAttribute("data-battle-log-source");
            if (tabSource === "save-file") {
                tab.style.display = hasSaveLogs ? "inline-flex" : "none";
            }
            tab.classList.toggle("active", tabSource === source);
            tab.setAttribute("aria-selected", tabSource === source ? "true" : "false");
        });
    }

    function resolveBattleLogSource() {
        const sourceType = normalizeActiveBattleLogSource();
        const storageKey = sourceType === "save-file" ? SAVE_FILE_BATTLE_LOG_STORAGE_KEY : BATTLE_LOG_STORAGE_KEY;
        const metaKey = sourceType === "save-file" ? SAVE_FILE_BATTLE_LOG_SOURCE_META_KEY : BATTLE_LOG_SOURCE_META_KEY;
        const data = readLocalStorageJson(storageKey);
        if (data == null) {
            return { source: null, data: null };
        }
        const meta = readLocalStorageJson(metaKey);
        const source = (meta && typeof meta === "object" && meta.label)
            ? String(meta.label)
            : `localStorage:${storageKey}`;
        return { source, sourceType, data };
    }

    function getBattleLogStorageFingerprint() {
        const sourceType = normalizeActiveBattleLogSource();
        const storageKey = sourceType === "save-file" ? SAVE_FILE_BATTLE_LOG_STORAGE_KEY : BATTLE_LOG_STORAGE_KEY;
        const raw = localStorage.getItem(storageKey);
        return `${sourceType}:${raw == null ? "" : raw}`;
    }

    function cloneBattleLogValue(value) {
        if (typeof structuredClone === "function") {
            try {
                return structuredClone(value);
            } catch (_err) {
            }
        }
        return JSON.parse(JSON.stringify(value));
    }

    function getBattleLogRecordsArray(payload) {
        if (Array.isArray(payload)) {
            return payload;
        }
        if (!payload || typeof payload !== "object") {
            return null;
        }
        if (Array.isArray(payload.events)) {
            return payload.events;
        }
        if (payload.battlelog && typeof payload.battlelog === "object" && Array.isArray(payload.battlelog.events)) {
            return payload.battlelog.events;
        }
        return null;
    }

    function getBattleLogPayloadVersion(payload) {
        if (!payload || typeof payload !== "object") {
            return "";
        }
        if (typeof payload.version === "string") {
            return payload.version;
        }
        if (payload.battlelog && typeof payload.battlelog === "object" && typeof payload.battlelog.version === "string") {
            return payload.battlelog.version;
        }
        return "";
    }

    function syncBattleLogPayloadEventCount(payload, records) {
        if (!Array.isArray(records)) return;
        const eventCount = records.length;
        if (payload && typeof payload === "object" && !Array.isArray(payload) && Object.prototype.hasOwnProperty.call(payload, "eventCount")) {
            payload.eventCount = eventCount;
        }
        if (payload && payload.battlelog && typeof payload.battlelog === "object") {
            payload.battlelog.eventCount = eventCount;
        }
    }

    function persistBattleLogPayload(payload) {
        const records = getBattleLogRecordsArray(payload);
        if (!Array.isArray(records)) {
            return false;
        }

        syncBattleLogPayloadEventCount(payload, records);
        const serialized = JSON.stringify(payload ?? null);
        localStorage.setItem(BATTLE_LOG_STORAGE_KEY, serialized);

        if (editableAttemptFileState) {
            editableAttemptFileState.battleLogFingerprint = serialized;
        }

        return true;
    }

    function setEditableAttemptFileState(fileName, parsedRoot, payload) {
        editableAttemptFileState = {
            fileName: String(fileName || "attempt.json"),
            parsedRoot: cloneBattleLogValue(parsedRoot),
            battleLogFingerprint: JSON.stringify(payload ?? null)
        };
        battleLogEditModeEnabled = true;
        updateBattleLogToolbarState();
    }

    function clearEditableAttemptFileState() {
        editableAttemptFileState = null;
        battleLogEditModeEnabled = true;
        updateBattleLogToolbarState();
    }

    function hasEditableAttemptFileState() {
        if (normalizeActiveBattleLogSource() !== "emulator") {
            return false;
        }
        if (!editableAttemptFileState) {
            return false;
        }

        const meta = readLocalStorageJson(BATTLE_LOG_SOURCE_META_KEY);
        if (!meta || meta.type !== "attempt_file") {
            return false;
        }

        const currentFingerprint = getBattleLogStorageFingerprint();
        if (editableAttemptFileState.battleLogFingerprint && currentFingerprint !== editableAttemptFileState.battleLogFingerprint) {
            editableAttemptFileState = null;
            return false;
        }

        return true;
    }

    function updateBattleLogToolbarState() {
        const usingSaveFile = normalizeActiveBattleLogSource() === "save-file";
        const syncBtn = document.getElementById("sync-battle-log");
        const loadBtn = document.getElementById("load-battle-log-file");
        const downloadBtn = document.getElementById("download-edited-battle-log-file");
        const clearSaveBtn = document.getElementById("clear-save-file-battle-log");
        const uploadStatus = document.getElementById("battle-log-upload-status");
        if (syncBtn) syncBtn.style.display = usingSaveFile ? "none" : "inline-flex";
        if (loadBtn) loadBtn.style.display = usingSaveFile ? "none" : "inline-flex";
        if (downloadBtn) downloadBtn.style.display = !usingSaveFile && hasEditableAttemptFileState() ? "inline-flex" : "none";
        if (clearSaveBtn) {
            const canClearLoadedSave = usingSaveFile
                && window.Gen5SaveBattleLog
                && typeof window.Gen5SaveBattleLog.clearSaveBattleLogData === "function"
                && window.view instanceof Uint8Array
                && window.view.length >= 0x80000;
            clearSaveBtn.style.display = canClearLoadedSave ? "inline-flex" : "none";
        }
        if (uploadStatus && usingSaveFile) uploadStatus.style.display = "none";
    }

    function clearedBattleLogSaveFileName() {
        const meta = readLocalStorageJson(SAVE_FILE_BATTLE_LOG_SOURCE_META_KEY);
        const sourceName = String(
            meta && meta.fileName
                ? meta.fileName
                : (window.saveFileName || "pokemon-save.sav")
        );
        const dotIndex = sourceName.lastIndexOf(".");
        return dotIndex > 0
            ? `${sourceName.slice(0, dotIndex)}-battle-log-cleared${sourceName.slice(dotIndex)}`
            : `${sourceName}-battle-log-cleared.sav`;
    }

    function downloadClearedSaveFileBattleLog() {
        if (normalizeActiveBattleLogSource() !== "save-file"
            || !window.Gen5SaveBattleLog
            || typeof window.Gen5SaveBattleLog.clearSaveBattleLogData !== "function"
            || !(window.view instanceof Uint8Array)) {
            window.alert("Load a Generation 5 save with battle logs before clearing it.");
            return;
        }

        const confirmed = window.confirm(
            "Download a copy with all battle history and every Pokémon's KO, battles brought, and battles used counters cleared? The currently loaded save will not be changed."
        );
        if (!confirmed) return;

        try {
            const result = window.Gen5SaveBattleLog.clearSaveBattleLogData(window.view, {
                baseVersion: String(window.baseVersion || "BW2"),
            });
            const blob = new Blob([result.bytes], { type: "application/octet-stream" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = clearedBattleLogSaveFileName();
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            if (result.skippedInvalidPokemon > 0) {
                window.alert(
                    `The battle history was cleared, but ${result.skippedInvalidPokemon} invalid Pokémon instance(s) had unreadable checksums and were left unchanged.`
                );
            }
        } catch (error) {
            console.error("Failed to clear save-file battle log", error);
            window.alert(`Could not clear this save: ${error && error.message ? error.message : error}`);
        }
    }

    function renderBattleLogEditModeToggle() {
        if (!hasEditableAttemptFileState()) {
            return "";
        }

        return `
            <div class="battle-log-edit-toggle-row">
                <label class="battle-log-edit-toggle">
                    <span>Edit Battle Log</span>
                    <input type="checkbox" id="battle-log-edit-mode-toggle"${battleLogEditModeEnabled ? " checked" : ""}>
                    <span class="battle-log-edit-toggle-slider" aria-hidden="true"></span>
                </label>
            </div>
        `;
    }

    function getAttemptUploadRoot(parsed) {
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.battlelog && Array.isArray(parsed.battlelog.events)) {
            return parsed;
        }
        return null;
    }

    function setBattleLogUploadStatus(message, isError) {
        const el = document.getElementById("battle-log-upload-status");
        if (!el) return;
        el.style.display = message ? "block" : "none";
        el.textContent = String(message || "");
        el.style.borderColor = isError ? "#b65b63" : "#68686e";
        el.style.color = isError ? "#ffb6bd" : "#bdbdbd";
    }

    function setBattleLogSourceMeta(meta) {
        try {
            if (!meta) {
                localStorage.removeItem(BATTLE_LOG_SOURCE_META_KEY);
                return;
            }
            localStorage.setItem(BATTLE_LOG_SOURCE_META_KEY, JSON.stringify(meta));
        } catch (_err) {
        }
    }

    function delayMs(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function computeBattleLogRetryDelayMs(attempt, baseDelayMs) {
        let base = Number(baseDelayMs) || 200;
        if (base < 50) base = 50;
        const step = Math.max(0, (Number(attempt) || 1) - 1);
        return Math.floor(Math.min(1800, base * Math.pow(2, step)));
    }

    function isRetryableBattleLogSyncError(err) {
        if (!err) return false;
        const msg = String(err.message || err || "").toLowerCase();
        return (
            msg.includes("err_empty_response") ||
            msg.includes("connection refused") ||
            msg.includes("empty /battle_log response") ||
            msg.includes("empty response") ||
            msg.includes("failed to fetch") ||
            msg.includes("networkerror") ||
            msg.includes("load failed")
        );
    }

    function resolveNullAbilityNameForBattleLog(speciesId, abilitySlot) {
        const speciesList = Array.isArray(window.nullMons) ? window.nullMons : [];
        const abilitiesBySpecies = (window.nullAbilities && typeof window.nullAbilities === "object") ? window.nullAbilities : null;
        const speciesName = (speciesId > 0 && speciesId <= speciesList.length) ? speciesList[speciesId - 1] : null;
        if (!speciesName || !abilitiesBySpecies) return "Unknown";

        const speciesKey = String(speciesName).toLowerCase().replace(/[^a-z0-9]/g, "");
        const abilities = abilitiesBySpecies[speciesKey];
        if (!abilities || typeof abilities !== "object") return "Unknown";

        const normalizedSlot = (Number.isInteger(abilitySlot) && abilitySlot >= 0 && abilitySlot <= 3) ? abilitySlot : 0;
        const preferredKeys = (normalizedSlot === 0)
            ? ["0", "1", "H"]
            : (normalizedSlot === 1)
                ? ["1", "0", "H"]
                : ["H", "0", "1"];

        for (let i = 0; i < preferredKeys.length; i += 1) {
            const ability = abilities[preferredKeys[i]];
            if (ability && ability !== "-" && ability !== "None") {
                return ability;
            }
        }
        return "Unknown";
    }

    function resolveImperiumAbilityNameForBattleLog(speciesId, abilitySlot) {
        const speciesList = Array.isArray(window.emImpMons) ? window.emImpMons : [];
        const primaryAbilitiesBySpecies = (window.abilsPrimary && typeof window.abilsPrimary === "object") ? window.abilsPrimary : null;
        const fallbackAbilitiesBySpecies = (window.abils && typeof window.abils === "object") ? window.abils : null;
        const speciesName = (speciesId >= 0 && speciesId < speciesList.length) ? speciesList[speciesId] : null;
        if (!speciesName || speciesName === "None") return "Unknown";

        function resolveAbilityListFromMap(abilityMap) {
            if (!abilityMap || typeof abilityMap !== "object") return null;
            let list = abilityMap[speciesName];
            if (Array.isArray(list)) return list;
            const speciesKey = cleanSpeciesKey(speciesName);
            for (const abilitySpecies in abilityMap) {
                if (!Object.prototype.hasOwnProperty.call(abilityMap, abilitySpecies)) continue;
                if (cleanSpeciesKey(abilitySpecies) === speciesKey) {
                    list = abilityMap[abilitySpecies];
                    break;
                }
            }
            return Array.isArray(list) ? list : null;
        }

        let abilities = resolveAbilityListFromMap(primaryAbilitiesBySpecies);
        if (!Array.isArray(abilities)) {
            abilities = resolveAbilityListFromMap(fallbackAbilitiesBySpecies);
        }
        if (!Array.isArray(abilities)) return "Unknown";

        const normalizedSlot = (Number.isInteger(abilitySlot) && abilitySlot >= 0 && abilitySlot <= 3) ? abilitySlot : 0;
        const preferredIndexes = (normalizedSlot === 0)
            ? [0, 1, 2]
            : (normalizedSlot === 1)
                ? [1, 0, 2]
                : [2, 0, 1];

        for (let i = 0; i < preferredIndexes.length; i += 1) {
            const ability = abilities[preferredIndexes[i]];
            if (ability && ability !== "-" && ability !== "None") {
                return ability;
            }
        }
        for (let i = 0; i < abilities.length; i += 1) {
            const fallback = abilities[i];
            if (fallback && fallback !== "-" && fallback !== "None") {
                return fallback;
            }
        }
        return "Unknown";
    }

    function resolvePokeemeraldExpansionAbilityNameForBattleLog(speciesId, abilitySlot, speciesNameHint) {
        const speciesName = String(speciesNameHint || decodeEnumId(Number(speciesId), "species") || "").trim();
        if (!speciesName || speciesName === "Unknown" || speciesName === "None") {
            return "Unknown";
        }

        const primaryMons = (window.em_imp_primary_mons && typeof window.em_imp_primary_mons === "object")
            ? window.em_imp_primary_mons
            : null;
        if (!primaryMons) {
            return resolveImperiumAbilityNameForBattleLog(speciesId, abilitySlot);
        }

        let speciesData = primaryMons[speciesName];
        if (!speciesData || typeof speciesData !== "object") {
            const speciesKey = cleanSpeciesKey(speciesName);
            for (const candidateName in primaryMons) {
                if (!Object.prototype.hasOwnProperty.call(primaryMons, candidateName)) continue;
                if (cleanSpeciesKey(candidateName) === speciesKey) {
                    speciesData = primaryMons[candidateName];
                    break;
                }
            }
        }

        const abilities = speciesData && Array.isArray(speciesData.abilities) ? speciesData.abilities : null;
        if (!abilities) {
            return resolveImperiumAbilityNameForBattleLog(speciesId, abilitySlot);
        }

        const normalizedSlot = (Number.isInteger(abilitySlot) && abilitySlot >= 0 && abilitySlot <= 3) ? abilitySlot : 0;
        const preferredIndexes = (normalizedSlot === 0)
            ? [0, 1, 2]
            : (normalizedSlot === 1)
                ? [1, 0, 2]
                : [2, 0, 1];

        for (let i = 0; i < preferredIndexes.length; i += 1) {
            const abilityName = abilities[preferredIndexes[i]];
            if (abilityName && abilityName !== "-" && abilityName !== "None") {
                return abilityName;
            }
        }

        for (let i = 0; i < abilities.length; i += 1) {
            const fallbackAbility = abilities[i];
            if (fallbackAbility && fallbackAbility !== "-" && fallbackAbility !== "None") {
                return fallbackAbility;
            }
        }

        return "Unknown";
    }

    function getPlatinumNatureList() {
        if (Array.isArray(window.natures) && window.natures.length) {
            return window.natures;
        }
        return [
            "Hardy", "Lonely", "Brave", "Adamant", "Naughty",
            "Bold", "Docile", "Relaxed", "Impish", "Lax",
            "Timid", "Hasty", "Serious", "Jolly", "Naive",
            "Modest", "Mild", "Quiet", "Bashful", "Rash",
            "Calm", "Gentle", "Sassy", "Careful", "Quirky"
        ];
    }

    function isPlatinumStyleBattleLogTitle(title) {
        if (typeof title === "string" && (title.includes("Black 2") || title.includes("White 2"))) {
            return false;
        }

        return typeof title === "string" && (
            title.includes("Platinum") ||
            title.includes("Black") ||
            title.includes("White") ||
            title.includes("Gold") ||
            title.includes("Silver")
        );
    }

    function resolvePlatinumAbilityNameForBattleLog(speciesId, abilityValue, abilitySlot) {
        const directAbilityId = Number(abilityValue);
        if (Number.isInteger(directAbilityId) && directAbilityId > 0) {
            return decodeEnumId(directAbilityId, "ability");
        }

        const speciesName = decodeEnumId(Number(speciesId), "species");
        const pokedexEntry = speciesName && window.pokedex ? window.pokedex[speciesName] : null;
        const abilities = pokedexEntry && pokedexEntry.abilities ? pokedexEntry.abilities : null;
        if (!abilities || typeof abilities !== "object") {
            return "Unknown";
        }

        const normalizedSlot = Number(abilitySlot);
        const preferredKeys = normalizedSlot === 2
            ? ["1", "0", "H"]
            : normalizedSlot === 3
                ? ["H", "0", "1"]
                : ["0", "1", "H"];

        for (let i = 0; i < preferredKeys.length; i += 1) {
            const abilityName = abilities[preferredKeys[i]];
            if (abilityName && abilityName !== "-" && abilityName !== "None") {
                return abilityName;
            }
        }

        return "Unknown";
    }

    function getNullEnumList(kind) {
        if (kind === "species" && Array.isArray(window.nullMons)) {
            return ["", ...window.nullMons];
        }
        if (kind === "move" && Array.isArray(window.nullMoves)) {
            return window.nullMoves;
        }
        if (kind === "item" && Array.isArray(window.nullItems)) {
            return ["None", ...window.nullItems];
        }
        return null;
    }

    function getImperiumEnumList(kind) {
        if (kind === "species" && Array.isArray(window.emImpMons)) {
            return window.emImpMons;
        }
        if (kind === "move" && Array.isArray(window.pokeemeraldMoves)) {
            return window.pokeemeraldMoves;
        }
        if (kind === "item" && Array.isArray(window.emImpItems)) {
            return window.emImpItems.map((raw, idx) => {
                if (idx === 0) return "None";
                const formatted = formatImperiumItemName(raw);
                return formatted || "None";
            });
        }
        return null;
    }

    const BATTLE_LOG_ROM_ADAPTERS = [
        {
            id: "null",
            matchesTitle: (title) => ["Pokemon Null 1.2", "Pokemon Null 1.2.5", "Pokemon Null 1.2.6"].includes(title),
            enabled: true,
            getEnumList: getNullEnumList,
            getNatureList: () => Array.isArray(window.nullNatures) ? window.nullNatures : [],
            resolveAbilityName: resolveNullAbilityNameForBattleLog,
        },
        {
            id: "emerald-imperium",
            matchesTitle: (title) => typeof title === "string" && title.includes("Emerald Imperium"),
            enabled: true,
            getEnumList: getImperiumEnumList,
            getNatureList: () => Array.isArray(window.natures) ? window.natures : [],
            resolveAbilityName: resolveImperiumAbilityNameForBattleLog,
        },
        {
            id: "platinum",
            matchesTitle: (title) => isPlatinumStyleBattleLogTitle(title),
            enabled: true,
            getNatureList: getPlatinumNatureList,
            resolveAbilityName: resolvePlatinumAbilityNameForBattleLog,
        },
    ];

    function getActiveBattleLogRomAdapter() {
        const title = getCurrentTitle();
        for (let i = 0; i < BATTLE_LOG_ROM_ADAPTERS.length; i += 1) {
            const adapter = BATTLE_LOG_ROM_ADAPTERS[i];
            if (adapter && typeof adapter.matchesTitle === "function" && adapter.matchesTitle(title)) {
                return adapter;
            }
        }
        return null;
    }

    function logActiveBattleLogRomAdapter(contextLabel) {
        const adapter = getActiveBattleLogRomAdapter();
        const adapterId = adapter && adapter.id ? adapter.id : "none";
        const title = getCurrentTitle() || "(empty)";
        const context = contextLabel ? String(contextLabel) : "runtime";
        console.log(`[battle_log] adapter=${adapterId} title="${title}" context=${context}`);
    }

    function isBattleLogEnabledForTitle() {
        const adapter = getActiveBattleLogRomAdapter();
        return !!(adapter && adapter.enabled) || hasSaveFileBattleLogData();
    }

    function resolveGen5SaveLogSpeciesName(speciesId) {
        const numericId = Number(speciesId);
        if (!Number.isInteger(numericId) || numericId <= 0) {
            return "Unknown";
        }

        const saveSpeciesNames = typeof sav_pok_names !== "undefined" && Array.isArray(sav_pok_names)
            ? sav_pok_names
            : (Array.isArray(window.sav_pok_names) ? window.sav_pok_names : []);
        let speciesName = saveSpeciesNames[numericId];
        if (typeof speciesName !== "string" || !speciesName.trim()) {
            return "Unknown";
        }

        try {
            const activeGen = typeof gen === "number" ? gen : window.gen;
            const speciesById = typeof SPECIES_BY_ID !== "undefined" ? SPECIES_BY_ID : window.SPECIES_BY_ID;
            const normalized = typeof cleanString === "function"
                ? cleanString(speciesName)
                : cleanSpeciesKey(speciesName);
            if (speciesById && speciesById[activeGen] && speciesById[activeGen][normalized]) {
                speciesName = speciesById[activeGen][normalized].name || speciesName;
            }
        } catch (_err) {
        }
        return String(speciesName).trim() || "Unknown";
    }

    function getSaveLogSpeciesFamilyKeys(speciesName) {
        let family = [];
        if (typeof window.getSpeciesFamilyMembers === "function") {
            try {
                family = window.getSpeciesFamilyMembers(speciesName);
            } catch (_err) {
            }
        }
        if (!Array.isArray(family) || !family.length) {
            family = [speciesName];
        }
        return family.map(cleanSpeciesKey).filter(Boolean);
    }

    function createCurrentSaveMonResolver(saveMons) {
        const candidates = (Array.isArray(saveMons) ? saveMons : [])
            .filter((mon) => mon && mon.species)
            .sort((left, right) => (left.storage === "party" ? -1 : 0) - (right.storage === "party" ? -1 : 0));
        const bySpeciesId = new Map();
        const bySpeciesName = new Map();
        const byFamilyKey = new Map();

        candidates.forEach((mon) => {
            const speciesId = Number(mon.rawSpeciesId);
            const speciesNameKey = cleanSpeciesKey(mon.species);
            if (Number.isInteger(speciesId) && !bySpeciesId.has(speciesId)) {
                bySpeciesId.set(speciesId, mon);
            }
            if (speciesNameKey && !bySpeciesName.has(speciesNameKey)) {
                bySpeciesName.set(speciesNameKey, mon);
            }
            getSaveLogSpeciesFamilyKeys(mon.species).forEach((familyKey) => {
                if (!byFamilyKey.has(familyKey)) {
                    byFamilyKey.set(familyKey, mon);
                }
            });
        });

        return function resolveCurrentSaveMon(speciesId, loggedSpecies) {
            const numericSpeciesId = Number(speciesId);
            const exactNameKey = cleanSpeciesKey(loggedSpecies);
            const exact = bySpeciesId.get(numericSpeciesId) || bySpeciesName.get(exactNameKey);
            if (exact) return exact;

            const familyKeys = getSaveLogSpeciesFamilyKeys(loggedSpecies);
            for (let index = 0; index < familyKeys.length; index += 1) {
                const familyMatch = byFamilyKey.get(familyKeys[index]);
                if (familyMatch) return familyMatch;
            }
            return null;
        };
    }

    function createImportedSaveSetAbilityResolver() {
        let importedSets = null;
        try {
            importedSets = JSON.parse(localStorage.getItem("customsets") || "{}");
        } catch (_err) {
            importedSets = null;
        }
        const abilityBySpeciesKey = new Map();
        const importedSpeciesKeys = new Set();
        if (importedSets && typeof importedSets === "object") {
            for (const importedSpecies in importedSets) {
                if (!Object.prototype.hasOwnProperty.call(importedSets, importedSpecies)) continue;
                const speciesKey = cleanSpeciesKey(importedSpecies);
                const importedSet = importedSets[importedSpecies] && importedSets[importedSpecies]["My Box"];
                if (!speciesKey || !importedSet) continue;
                importedSpeciesKeys.add(speciesKey);
                if (abilityBySpeciesKey.has(speciesKey)) continue;
                const ability = importedSet && typeof importedSet.ability === "string"
                    ? importedSet.ability.trim()
                    : "";
                if (ability && ability !== "Unknown") {
                    abilityBySpeciesKey.set(speciesKey, ability);
                }
            }
        }

        const resolveImportedSaveSetAbility = function (speciesName) {
            const speciesKey = cleanSpeciesKey(speciesName);
            if (!speciesKey) return "";
            return abilityBySpeciesKey.get(speciesKey) || "";
        };
        resolveImportedSaveSetAbility.hasSpecies = function (speciesName) {
            return importedSpeciesKeys.has(cleanSpeciesKey(speciesName));
        };
        return resolveImportedSaveSetAbility;
    }

    function resolveSaveLogDisplaySpecies(speciesId, loggedSpecies, savedMon, resolveImportedSaveSetAbility) {
        if (!savedMon || !savedMon.species) {
            return loggedSpecies;
        }

        const savedSpecies = String(savedMon.species).trim();
        const isExactSpeciesIdMatch = Number(savedMon.rawSpeciesId) === Number(speciesId);
        const isDifferentSpeciesName = cleanSpeciesKey(savedSpecies) !== cleanSpeciesKey(loggedSpecies);
        const hasImportedForm = resolveImportedSaveSetAbility
            && typeof resolveImportedSaveSetAbility.hasSpecies === "function"
            && resolveImportedSaveSetAbility.hasSpecies(savedSpecies);

        return isExactSpeciesIdMatch && isDifferentSpeciesName && hasImportedForm
            ? savedSpecies
            : loggedSpecies;
    }

    function resolveGen5SaveLogSpeciesId(speciesName) {
        const targetKey = cleanSpeciesKey(speciesName);
        if (!targetKey) return null;

        const saveSpeciesNames = typeof sav_pok_names !== "undefined" && Array.isArray(sav_pok_names)
            ? sav_pok_names
            : (Array.isArray(window.sav_pok_names) ? window.sav_pok_names : []);
        for (let speciesId = 1; speciesId < saveSpeciesNames.length; speciesId += 1) {
            if (cleanSpeciesKey(saveSpeciesNames[speciesId]) === targetKey) {
                return speciesId;
            }
        }
        return null;
    }

    function resolveStoredSaveLogDisplaySpecies(mon, resolveImportedSaveSetAbility) {
        const loggedSpecies = String(mon && mon.loggedSpecies || "").trim();
        if (!loggedSpecies) {
            return mon && mon.species;
        }

        const storedRecordedSpeciesId = Number(mon.recordedSpeciesId);
        const recordedSpeciesId = Number.isInteger(storedRecordedSpeciesId) && storedRecordedSpeciesId > 0
            ? storedRecordedSpeciesId
            : resolveGen5SaveLogSpeciesId(loggedSpecies);
        if (!Number.isInteger(recordedSpeciesId)) {
            return loggedSpecies;
        }

        const currentSpecies = String(mon.currentSpecies || mon.species || loggedSpecies).trim();
        const storedCurrentSpeciesId = Number(mon.currentSpeciesId);
        const currentSpeciesId = Number.isInteger(storedCurrentSpeciesId) && storedCurrentSpeciesId > 0
            ? storedCurrentSpeciesId
            : Number(mon.rawSpeciesId);
        return resolveSaveLogDisplaySpecies(
            recordedSpeciesId,
            loggedSpecies,
            { species: currentSpecies, rawSpeciesId: currentSpeciesId },
            resolveImportedSaveSetAbility
        );
    }

    function buildSaveLogPartyMon(speciesId, resolveCurrentSaveMon, resolveImportedSaveSetAbility) {
        const loggedSpecies = resolveGen5SaveLogSpeciesName(speciesId);
        const savedMon = resolveCurrentSaveMon(speciesId, loggedSpecies);
        if (!savedMon) {
            return {
                species: loggedSpecies,
                loggedSpecies,
                recordedSpeciesId: speciesId,
                rawSpeciesId: speciesId,
                heldItem: "None",
                ability: "Unknown",
                nature: "Unknown",
                battleCounters: { koCount: 0, battlesBrought: 0, battlesUsed: 0 },
                moves: [],
            };
        }

        const importedAbility = resolveImportedSaveSetAbility(savedMon.species);
        const displaySpecies = resolveSaveLogDisplaySpecies(
            speciesId,
            loggedSpecies,
            savedMon,
            resolveImportedSaveSetAbility
        );

        return {
            species: displaySpecies,
            loggedSpecies,
            currentSpecies: savedMon.species || loggedSpecies,
            currentSpeciesId: Number(savedMon.rawSpeciesId) || speciesId,
            recordedSpeciesId: speciesId,
            rawSpeciesId: speciesId,
            nickname: savedMon.nickname || "",
            gender: savedMon.gender || "",
            heldItem: "None",
            ability: importedAbility || savedMon.ability || "Unknown",
            nature: savedMon.nature || "Unknown",
            level: savedMon.level,
            evs: savedMon.evs || null,
            ivs: savedMon.ivs || null,
            met: savedMon.met || "",
            storage: savedMon.storage || "",
            partySlot: savedMon.partySlot,
            box: savedMon.box,
            boxSlot: savedMon.boxSlot,
            battleCounters: savedMon.battleCounters || {
                koCount: Number(savedMon.koCount) || 0,
                battlesBrought: Number(savedMon.battlesBrought) || 0,
                battlesUsed: Number(savedMon.battlesUsed) || 0,
            },
            moves: [],
        };
    }

    function createTrainerSpeciesResolver() {
        // Use the same loaded trainer sets as the calculator, including all six slots.
        const activeSetdex = typeof setdex !== "undefined" && setdex && typeof setdex === "object"
            ? setdex
            : window.setdex;
        const speciesByTrainerId = new Map();
        if (!activeSetdex || typeof activeSetdex !== "object") {
            return function () { return []; };
        }

        Object.keys(activeSetdex).forEach((speciesName) => {
            const speciesSets = activeSetdex[speciesName];
            if (!speciesSets || typeof speciesSets !== "object") return;
            Object.keys(speciesSets).forEach((setName) => {
                const setData = speciesSets[setName];
                if (!setData) return;
                const trainerId = Number(setData.tr_id);
                const subIndex = Number(setData.sub_index);
                if (!Number.isInteger(trainerId) || trainerId <= 0
                    || !Number.isInteger(subIndex) || subIndex < 0 || subIndex >= 6) return;
                if (!speciesByTrainerId.has(trainerId)) {
                    speciesByTrainerId.set(trainerId, []);
                }
                const speciesBySubIndex = speciesByTrainerId.get(trainerId);
                if (!speciesBySubIndex[subIndex]) {
                    speciesBySubIndex[subIndex] = speciesName;
                }
            });
        });
        return function resolveTrainerSpecies(trainerId) {
            return speciesByTrainerId.get(Number(trainerId)) || [];
        };
    }

    function buildSaveFileBattleLogPayload(parsedLog, saveMons) {
        const records = parsedLog && Array.isArray(parsedLog.records) ? parsedLog.records : [];
        const events = [];
        const resolveCurrentSaveMon = createCurrentSaveMonResolver(saveMons);
        const resolveImportedSaveSetAbility = createImportedSaveSetAbilityResolver();
        const resolveTrainerSpecies = createTrainerSpeciesResolver();

        records.forEach((record, recordIndex) => {
            const playerCount = Math.min(6, Math.max(0, Number(record.playerCount) || 0));
            if (!playerCount) return;
            const party = record.playerSpeciesIds.slice(0, playerCount)
                .map((speciesId) => buildSaveLogPartyMon(
                    speciesId,
                    resolveCurrentSaveMon,
                    resolveImportedSaveSetAbility
                ));
            const enemySpecies = resolveTrainerSpecies(record.trainerId);

            events.push({
                type: "session_start",
                enemyTrainerIdA: record.trainerId,
                pParty: party,
                hideMoves: true,
                hideHeldItems: true,
                saveFileRecordIndex: recordIndex,
            });

            record.playerKoCreditsByEnemy.forEach((playerCredit, enemyIndex) => {
                if (Number(playerCredit) === GEN5_SAVE_PARTNER_KO_CREDIT) {
                    events.push({
                        type: "partnerKo",
                        turn: enemyIndex,
                        aiSpecies: enemySpecies[enemyIndex] || "Unknown",
                        aiPartySlot: enemyIndex,
                    });
                    return;
                }
                const playerIndex = Number(playerCredit) - 1;
                if (playerIndex < 0 || playerIndex >= party.length) return;
                events.push({
                    type: "pKo",
                    turn: enemyIndex,
                    pSlot: playerIndex,
                    pSpecies: party[playerIndex].species,
                    aiSpecies: enemySpecies[enemyIndex] || "Unknown",
                    aiPartySlot: enemyIndex,
                });
            });

            record.aiKoCreditsByPlayer.slice(0, playerCount).forEach((enemyCredit, playerIndex) => {
                const enemyIndex = Number(enemyCredit) - 1;
                if (enemyIndex < 0 || enemyIndex >= 6) return;
                events.push({
                    type: "aiKo",
                    turn: playerIndex,
                    pSlot: playerIndex,
                    pSpecies: party[playerIndex].species,
                    aiSpecies: enemySpecies[enemyIndex] || "Unknown",
                    aiPartySlot: enemyIndex,
                });
            });

            events.push({ type: "session_end" });
        });

        return {
            version: "gen5-save-v2",
            sourceType: "save-file",
            preserveDuplicateTrainers: true,
            overflow: !!(parsedLog && parsedLog.overflow),
            omittedCorruptRecordCount: Math.max(
                0,
                Number(parsedLog && parsedLog.omittedCorruptRecordCount) || 0
            ),
            corruptRecordReason: String(parsedLog && parsedLog.corruptRecordReason || ""),
            recordCount: records.length,
            pokemonBattleCounters: (Array.isArray(saveMons) ? saveMons : [])
                .filter((mon) => mon && mon.species)
                .map((mon) => {
                    const counters = mon.battleCounters && typeof mon.battleCounters === "object"
                        ? mon.battleCounters
                        : mon;
                    return {
                        species: String(mon.species),
                        rawSpeciesId: Number(mon.rawSpeciesId) || 0,
                        koCount: Math.max(0, Number(counters.koCount) || 0),
                        battlesBrought: Math.max(0, Number(counters.battlesBrought) || 0),
                        battlesUsed: Math.max(0, Number(counters.battlesUsed) || 0),
                    };
                }),
            events,
        };
    }

    function isSaveFileBattleLogActive() {
        return normalizeActiveBattleLogSource() === "save-file" && hasSaveFileBattleLogData();
    }

    function getSaveFileBattleCounterEntries(payload) {
        if (payload && Array.isArray(payload.pokemonBattleCounters)) {
            return payload.pokemonBattleCounters;
        }

        const entries = [];
        const events = getBattleLogRecordsArray(payload) || [];
        events.forEach((event) => {
            if (!event || event.type !== "session_start" || !Array.isArray(event.pParty)) return;
            event.pParty.forEach((mon) => {
                if (mon && mon.species && mon.battleCounters) entries.push(mon);
            });
        });
        return entries;
    }

    function refreshSaveFileBattleCounterCache() {
        const active = isSaveFileBattleLogActive();
        const raw = active ? localStorage.getItem(SAVE_FILE_BATTLE_LOG_STORAGE_KEY) : null;
        const cacheKey = `${active ? "save-file" : "other"}:${raw || ""}`;
        if (cacheKey === saveFileBattleCounterCacheKey) return;

        saveFileBattleCounterCacheKey = cacheKey;
        saveFileBattlesBroughtBySpecies = {};
        if (!active || !raw) return;

        let payload;
        try {
            payload = JSON.parse(raw);
        } catch (_err) {
            return;
        }

        getSaveFileBattleCounterEntries(payload).forEach((entry) => {
            const species = String(entry && entry.species || "").trim();
            if (!species) return;
            const counters = entry.battleCounters && typeof entry.battleCounters === "object"
                ? entry.battleCounters
                : entry;
            const battlesBrought = Math.max(0, Number(counters.battlesBrought) || 0);
            getSaveLogSpeciesFamilyKeys(species).forEach((familyKey) => {
                saveFileBattlesBroughtBySpecies[familyKey] = Math.max(
                    saveFileBattlesBroughtBySpecies[familyKey] || 0,
                    battlesBrought
                );
            });
        });
    }

    function getSaveFileBattlesBroughtForSpecies(speciesName) {
        refreshSaveFileBattleCounterCache();
        if (!isSaveFileBattleLogActive()) return null;
        return saveFileBattlesBroughtBySpecies[cleanSpeciesKey(speciesName)] || 0;
    }

    function updateSaveFileBattleLog(parsedLog, saveMons, fileName, options) {
        const settings = options && typeof options === "object" ? options : {};
        const hasLogs = !!(parsedLog && parsedLog.valid && parsedLog.hasLogs && Array.isArray(parsedLog.records));
        try {
            if (!hasLogs) {
                localStorage.removeItem(SAVE_FILE_BATTLE_LOG_STORAGE_KEY);
                localStorage.removeItem(SAVE_FILE_BATTLE_LOG_SOURCE_META_KEY);
                if (activeBattleLogSource === "save-file") {
                    activeBattleLogSource = "emulator";
                    localStorage.setItem(BATTLE_LOG_ACTIVE_SOURCE_KEY, activeBattleLogSource);
                }
            } else {
                const payload = buildSaveFileBattleLogPayload(parsedLog, saveMons);
                localStorage.setItem(SAVE_FILE_BATTLE_LOG_STORAGE_KEY, JSON.stringify(payload));
                localStorage.setItem(SAVE_FILE_BATTLE_LOG_SOURCE_META_KEY, JSON.stringify({
                    type: "save_file",
                    fileName: String(fileName || "save file"),
                    label: `Source: ${String(fileName || "uploaded save")} (save file)`,
                    loadedAt: Date.now(),
                    recordCount: parsedLog.records.length,
                    overflow: !!parsedLog.overflow,
                }));
                if (settings.activate !== false) {
                    activeBattleLogSource = "save-file";
                    localStorage.setItem(BATTLE_LOG_ACTIVE_SOURCE_KEY, activeBattleLogSource);
                }
            }
        } catch (err) {
            console.error("Failed to store save-file battle logs", err);
        }

        renderBattleLogSourceTabs();
        applyBattleLogTabVisibility();
        updateBattleLogToolbarState();
        if (typeof window.refreshMainPageHeaderState === "function") {
            window.refreshMainPageHeaderState();
        }
        if (document.getElementById("battle-log-container")) {
            renderBattleLogView(true);
        }
    }

    function decodePackedBattleLogPayload(payloadBytes) {
        const bytes = payloadBytes instanceof Uint8Array
            ? payloadBytes
            : new Uint8Array(payloadBytes || new ArrayBuffer(0));
        const romAdapter = getActiveBattleLogRomAdapter();

        if (bytes.length < 5) {
            throw new Error("Packed /battle_log payload too short");
        }

        const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
        if (magic !== BATTLE_LOG_PACKED_MAGIC) {
            throw new Error(`Invalid /battle_log magic: ${magic}`);
        }
        const version = bytes[4];
        if (version < BATTLE_LOG_PACKED_MIN_VERSION || version > BATTLE_LOG_PACKED_MAX_VERSION) {
            throw new Error(`Unsupported /battle_log packed version: ${version}`);
        }

        const natureList = (romAdapter && typeof romAdapter.getNatureList === "function")
            ? (romAdapter.getNatureList() || [])
            : [];
        const resolveAbilityName = (romAdapter && typeof romAdapter.resolveAbilityName === "function")
            ? romAdapter.resolveAbilityName
            : (() => "Unknown");
        const totalBits = bytes.length * 8;
        let bitPos = 40;
        const events = [];
        let currentPartySpecies = [];

        function bitsRemaining() {
            return totalBits - bitPos;
        }

        function readBits(width) {
            if (bitPos + width > totalBits) {
                throw new Error(`Truncated packed /battle_log payload (need ${width} bits)`);
            }
            let value = 0;
            for (let i = 0; i < width; i += 1) {
                const absoluteBit = bitPos + i;
                const byteIndex = absoluteBit >> 3;
                const bitIndex = absoluteBit & 7;
                if (((bytes[byteIndex] >> bitIndex) & 1) !== 0) {
                    value |= (1 << i);
                }
            }
            bitPos += width;
            return value >>> 0;
        }

        while (bitsRemaining() >= 2) {
            const eventType = readBits(2);
            if (eventType === 0) {
                const hasPartyHighestLevel = version >= 2;
                const hasBadgeFields = version >= 3;
                const sessionStartExtraBits = (hasPartyHighestLevel ? 7 : 0) + (hasBadgeFields ? (5 + 16) : 0);
                if (bitsRemaining() < (16 + 16 + 3 + sessionStartExtraBits)) {
                    break;
                }
                const enemyTrainerIdA = readBits(16);
                const enemyTrainerIdB = readBits(16);
                let partyCount = readBits(3);
                const pPartyHighestLevel = hasPartyHighestLevel ? readBits(7) : null;
                const badgeCount = hasBadgeFields ? readBits(5) : null;
                const badgeFlags = hasBadgeFields ? readBits(16) : null;
                if (partyCount > 6) {
                    partyCount = 6;
                }
                if (bitsRemaining() < (partyCount * (11 + 10 + 5 + 2 + 10 + 10 + 10 + 10))) {
                    break;
                }

                const party = [];
                currentPartySpecies = [];
                for (let i = 0; i < partyCount; i += 1) {
                    const species = readBits(11);
                    const heldItem = readBits(10);
                    const natureId = readBits(5);
                    const abilitySlot = readBits(2);
                    const move1 = readBits(10);
                    const move2 = readBits(10);
                    const move3 = readBits(10);
                    const move4 = readBits(10);
                    const natureName = (natureId >= 0 && natureId < natureList.length && natureList[natureId])
                        ? natureList[natureId]
                        : "Hardy";
                    const abilityName = resolveAbilityName(species, abilitySlot);
                    party.push({
                        species,
                        ability: abilityName,
                        abilitySlot,
                        heldItem,
                        nature: natureName,
                        natureId,
                        slot: i,
                        moves: [move1, move2, move3, move4],
                    });
                    currentPartySpecies.push(species);
                }

                events.push({
                    type: "session_start",
                    enemyTrainerIdA: enemyTrainerIdA === 0xFFFF ? null : enemyTrainerIdA,
                    enemyTrainerIdB: enemyTrainerIdB === 0xFFFF ? null : enemyTrainerIdB,
                    badgeCount: Number.isFinite(badgeCount) ? badgeCount : null,
                    badgeFlags: Number.isFinite(badgeFlags) ? badgeFlags : null,
                    pPartyHighestLevel: Number.isFinite(pPartyHighestLevel) ? pPartyHighestLevel : null,
                    pParty: party,
                });
            } else if (eventType === 1) {
                events.push({ type: "session_end" });
            } else if (eventType === 2) {
                if (bitsRemaining() < (16 + 3 + 11)) {
                    break;
                }
                const turn = readBits(16);
                const pSlot = readBits(3);
                const aiSpecies = readBits(11);
                const pSpecies = (pSlot >= 0 && pSlot < currentPartySpecies.length) ? currentPartySpecies[pSlot] : null;
                const ev = { type: "pKo", turn, pSlot };
                if (pSpecies != null) ev.pSpecies = pSpecies;
                if (aiSpecies > 0) ev.aiSpecies = aiSpecies;
                events.push(ev);
            } else if (eventType === 3) {
                if (bitsRemaining() < (16 + 3)) {
                    break;
                }
                const turn = readBits(16);
                const pSlot = readBits(3);
                const pSpecies = (pSlot >= 0 && pSlot < currentPartySpecies.length) ? currentPartySpecies[pSlot] : null;
                const ev = { type: "aiKo", turn, pSlot };
                if (pSpecies != null) ev.pSpecies = pSpecies;
                events.push(ev);
            } else {
                throw new Error(`Unknown packed event type ${eventType}`);
            }
        }

        return { events };
    }

    function decodeBattleLogResponsePayload(payloadBytes) {
        const bytes = payloadBytes instanceof Uint8Array
            ? payloadBytes
            : new Uint8Array(payloadBytes || new ArrayBuffer(0));

        if (!bytes || bytes.length === 0) {
            throw new Error("Empty /battle_log response");
        }

        const hasPackedMagic = bytes.length >= 4 &&
            String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === BATTLE_LOG_PACKED_MAGIC;
        if (hasPackedMagic) {
            return decodePackedBattleLogPayload(bytes);
        }

        const text = new TextDecoder("utf-8").decode(bytes).trim();
        if (!text) {
            throw new Error("Empty /battle_log response");
        }

        try {
            return JSON.parse(text);
        } catch (err) {
            throw new Error(`Invalid JSON /battle_log payload: ${err && err.message ? err.message : String(err)}`);
        }
    }

    async function syncBattleLogsFromLuaUpdate() {
        if (syncBattleLogsInFlight) {
            return;
        }
        logActiveBattleLogRomAdapter("sync");
        syncBattleLogsInFlight = true;
        setBattleLogUploadStatus("Syncing...", false);
        try {
            let payload = null;
            let lastErr = null;

            for (let attempt = 1; attempt <= BATTLE_LOG_SYNC_MAX_ATTEMPTS; attempt += 1) {
                try {
                    const response = await fetch(BATTLE_LOG_SYNC_URL, { cache: "no-store" });
                    if (!response.ok) {
                        throw new Error(`HTTP ${response.status}`);
                    }
                    const bytes = new Uint8Array(await response.arrayBuffer());
                    payload = decodeBattleLogResponsePayload(bytes);
                    if (typeof payload === "undefined") {
                        throw new Error("Invalid /battle_log payload");
                    }
                    lastErr = null;
                    break;
                } catch (err) {
                    lastErr = err;
                    if (attempt >= BATTLE_LOG_SYNC_MAX_ATTEMPTS || !isRetryableBattleLogSyncError(err)) {
                        throw err;
                    }
                    await delayMs(computeBattleLogRetryDelayMs(attempt, BATTLE_LOG_SYNC_BASE_RETRY_MS));
                }
            }

            if (typeof payload === "undefined") {
                throw (lastErr || new Error("Failed to sync from /battle_log"));
            }

            clearEditableAttemptFileState();
            localStorage.setItem(BATTLE_LOG_STORAGE_KEY, JSON.stringify(payload ?? null));
            setBattleLogSourceMeta({
                type: "live_sync",
                label: "Source: Live Sync",
                loadedAt: Date.now()
            });
            if (Number(window.gameGen) === 5
                && typeof window.syncSaveFileBattleLogFromDsBridge === "function") {
                try {
                    await window.syncSaveFileBattleLogFromDsBridge();
                } catch (saveLogError) {
                    console.warn("Live battle log synced, but persistent Gen 5 save logs were unavailable", saveLogError);
                }
            }
            setBattleLogUploadStatus(`Synced @ ${new Date().toLocaleTimeString()}`, false);
            renderBattleLogView(true);
        } catch (err) {
            console.error("Failed to sync battle logs from /battle_log", err);
            setBattleLogUploadStatus(`Sync failed: ${err && err.message ? err.message : String(err)}`, true);
        } finally {
            syncBattleLogsInFlight = false;
        }
    }

    function getEnumList(kind) {
        const adapter = getActiveBattleLogRomAdapter();
        if (adapter && typeof adapter.getEnumList === "function") {
            const adapterEnumList = adapter.getEnumList(kind);
            if (adapterEnumList) return adapterEnumList;
        }

        if (kind === "species" && Array.isArray(window.sav_pok_names)) return window.sav_pok_names;
        if (kind === "move" && Array.isArray(window.sav_move_names)) return window.sav_move_names;
        if (kind === "item" && Array.isArray(window.sav_item_names)) return window.sav_item_names;
        if (kind === "ability" && Array.isArray(window.sav_abilities)) return window.sav_abilities;
        return null;
    }

    function decodeEnumId(value, kind) {
        if (!Number.isInteger(value)) return value;

        const list = getEnumList(kind);
        if (!list || value < 0 || value >= list.length) return value;

        const decoded = list[value];
        if (typeof decoded !== "string") return value;

        const trimmed = decoded.trim();
        if (!trimmed || trimmed === "???" || /^-+$/.test(trimmed)) {
            return BATTLE_LOG_ID_PLACEHOLDERS[kind] || value;
        }

        return decoded;
    }

    function encodeEnumValue(value, kind) {
        if (value == null) return null;
        if (Number.isInteger(value)) return value;

        const trimmed = String(value).trim();
        if (!trimmed) return null;

        const list = getEnumList(kind);
        if (!Array.isArray(list) || !list.length) {
            return trimmed;
        }

        const exactLower = trimmed.toLowerCase();
        const cleanedNeedle = cleanSpeciesKey(trimmed);
        let cleanedMatch = null;

        for (let i = 0; i < list.length; i += 1) {
            const candidate = list[i];
            if (typeof candidate !== "string") continue;

            const candidateTrimmed = candidate.trim();
            if (!candidateTrimmed || candidateTrimmed === "???" || /^-+$/.test(candidateTrimmed)) {
                continue;
            }

            if (candidateTrimmed.toLowerCase() === exactLower) {
                return i;
            }

            if (cleanedMatch == null && cleanSpeciesKey(candidateTrimmed) === cleanedNeedle) {
                cleanedMatch = i;
            }
        }

        return cleanedMatch != null ? cleanedMatch : trimmed;
    }

    function getBattleLogSpeciesOptions() {
        const list = getEnumList("species");
        if (!Array.isArray(list)) return [];

        return list.filter((value, index) => {
            if (typeof value !== "string") return false;
            const trimmed = value.trim();
            if (!trimmed || trimmed === "???" || /^-+$/.test(trimmed)) return false;
            if (index === 0 && trimmed.toLowerCase() === "unknown") return false;
            return true;
        });
    }

    function ensureBattleLogSpeciesDatalist() {
        let datalist = document.getElementById(BATTLE_LOG_SPECIES_DATALIST_ID);
        if (!datalist) {
            datalist = document.createElement("datalist");
            datalist.id = BATTLE_LOG_SPECIES_DATALIST_ID;
            document.body.appendChild(datalist);
        }

        const options = getBattleLogSpeciesOptions();
        datalist.innerHTML = options.map((speciesName) => `<option value="${escHtml(speciesName)}"></option>`).join("");
    }

    function decodeNatureId(natureId, adapter) {
        if (!Number.isInteger(natureId)) return natureId;
        const natureList = adapter && typeof adapter.getNatureList === "function"
            ? (adapter.getNatureList() || [])
            : [];
        if (natureId < 0 || natureId >= natureList.length) {
            return natureId;
        }
        return natureList[natureId] || natureId;
    }

    function decodeMoveId(moveId) {
        const decoded = decodeEnumId(moveId, "move");
        return typeof decoded === "string" ? getBattleLogMoveDisplayName(decoded) : decoded;
    }

    function decodeBattleLogRecordIds(record, context) {
        if (!record || typeof record !== "object") return record;

        const cloned = JSON.parse(JSON.stringify(record));
        const type = cloned.type;
        const adapter = getActiveBattleLogRomAdapter();
        const payloadVersion = context && typeof context.payloadVersion === "string" ? context.payloadVersion : "";

        if (type === "session_start" && Array.isArray(cloned.pParty)) {
            cloned.pParty = cloned.pParty.map((mon) => {
                if (!mon || typeof mon !== "object") return mon;

                const nextMon = { ...mon };
                const speciesId = Number(nextMon.species);
                nextMon.species = Number.isInteger(speciesId)
                    ? decodeEnumId(speciesId, "species")
                    : nextMon.species;
                if (payloadVersion === "gen5-save-v2") {
                    nextMon.species = resolveStoredSaveLogDisplaySpecies(
                        nextMon,
                        context && context.resolveImportedSaveSetAbility
                    );
                    if (Number.isInteger(Number(nextMon.recordedSpeciesId))) {
                        nextMon.rawSpeciesId = Number(nextMon.recordedSpeciesId);
                    }
                }
                nextMon.heldItem = decodeEnumId(nextMon.heldItem, "item");
                if (Number.isInteger(nextMon.natureId)) {
                    nextMon.nature = decodeNatureId(nextMon.natureId, adapter);
                } else if (Number.isInteger(nextMon.nature)) {
                    nextMon.natureId = nextMon.nature;
                    nextMon.nature = decodeNatureId(nextMon.nature, adapter);
                }

                if (payloadVersion === "gen5-save-v2") {
                    const storedAbility = decodeEnumId(nextMon.ability, "ability");
                    const hasStoredAbility = typeof storedAbility === "string"
                        && storedAbility.trim()
                        && storedAbility !== "Unknown";
                    nextMon.ability = hasStoredAbility
                        ? storedAbility
                        : context && typeof context.resolveImportedSaveSetAbility === "function"
                            ? context.resolveImportedSaveSetAbility(nextMon.species) || "Unknown"
                            : "Unknown";
                } else if (payloadVersion === "pokeemerald-expansion") {
                    nextMon.ability = resolvePokeemeraldExpansionAbilityNameForBattleLog(
                        speciesId,
                        Number(nextMon.abilitySlot),
                        nextMon.species
                    );
                } else if (adapter && adapter.id === "platinum") {
                    nextMon.ability = resolvePlatinumAbilityNameForBattleLog(
                        speciesId,
                        nextMon.ability,
                        nextMon.abilitySlot
                    );
                } else if (adapter && adapter.id === "emerald-imperium") {
                    nextMon.ability = resolveImperiumAbilityNameForBattleLog(
                        speciesId,
                        Number(nextMon.abilitySlot)
                    );
                } else {
                    nextMon.ability = decodeEnumId(nextMon.ability, "ability");
                }

                if (Array.isArray(nextMon.moves)) {
                    nextMon.moves = nextMon.moves.map((moveId) => decodeMoveId(moveId));
                }

                return nextMon;
            });
        } else if (type === "pKo" || type === "aiKo" || type === "partnerKo") {
            cloned.pSpecies = decodeEnumId(cloned.pSpecies, "species");
            cloned.aiSpecies = decodeEnumId(cloned.aiSpecies, "species");
            if ("move" in cloned) {
                cloned.move = decodeMoveId(cloned.move);
            }
        }

        return cloned;
    }

    function decodeBattleLogIds(records, context) {
        if (!Array.isArray(records)) return [];
        return records.map((record) => decodeBattleLogRecordIds(record, context));
    }

    function normalizeRecords(input) {
        const parseErrors = [];
        let records = [];

        if (!input) return { records, parseErrors };

        if (Array.isArray(input)) {
            records = decodeBattleLogIds(input.filter((r) => r && typeof r === "object"), {
                payloadVersion: getBattleLogPayloadVersion(input)
            });
            return { records, parseErrors };
        }

        if (typeof input === "object") {
            const payloadVersion = getBattleLogPayloadVersion(input);
            if (Array.isArray(input.events)) {
                records = decodeBattleLogIds(input.events.filter((r) => r && typeof r === "object"), { payloadVersion });
                return { records, parseErrors };
            }
            if (input.battlelog && Array.isArray(input.battlelog.events)) {
                records = decodeBattleLogIds(input.battlelog.events.filter((r) => r && typeof r === "object"), { payloadVersion });
                return { records, parseErrors };
            }
            records = decodeBattleLogIds([input], { payloadVersion });
            return { records, parseErrors };
        }

        if (typeof input !== "string") {
            return { records, parseErrors: ["Unsupported battle log data type"] };
        }

        const trimmed = input.trim();
        if (!trimmed) return { records, parseErrors };

        try {
            const parsed = JSON.parse(trimmed);
            return normalizeRecords(parsed);
        } catch (e) {
            return { records, parseErrors: [`Invalid JSON: ${e.message}`] };
        }
    }

    function extractBattleLogImportPayload(parsed) {
        if (parsed == null) {
            throw new Error("Battle log file is empty");
        }

        if (Array.isArray(parsed)) {
            return parsed;
        }

        if (typeof parsed !== "object") {
            throw new Error("Unsupported battle log file format");
        }

        if (Array.isArray(parsed.events)) {
            return { events: parsed.events };
        }

        if (parsed.battlelog && typeof parsed.battlelog === "object" && Array.isArray(parsed.battlelog.events)) {
            return { battlelog: parsed.battlelog };
        }

        throw new Error("JSON file does not contain battlelog.events");
    }

    async function importBattleLogFromAttemptFile(file) {
        if (!file) {
            return;
        }

        setBattleLogUploadStatus(`Loading ${file.name}...`, false);
        try {
            const text = await file.text();
            if (!text || !text.trim()) {
                throw new Error("Selected file is empty");
            }
            const parsed = JSON.parse(text);
            const payload = extractBattleLogImportPayload(parsed);
            localStorage.setItem(BATTLE_LOG_STORAGE_KEY, JSON.stringify(payload));
            const attemptUploadRoot = getAttemptUploadRoot(parsed);
            if (attemptUploadRoot) {
                setEditableAttemptFileState(file.name, attemptUploadRoot, payload);
            } else {
                clearEditableAttemptFileState();
            }
            setBattleLogSourceMeta({
                type: "attempt_file",
                fileName: file.name,
                label: `Source: ${file.name}`,
                loadedAt: Date.now()
            });
            setBattleLogUploadStatus(`Loaded ${file.name}`, false);
            renderBattleLogView(true);
        } catch (err) {
            console.error("Failed to import battle log attempt file", err);
            clearEditableAttemptFileState();
            setBattleLogUploadStatus(`Load failed: ${err && err.message ? err.message : String(err)}`, true);
        }
    }

    function groupSessions(records) {
        const sessions = [];
        let current = null;

        records.forEach((record) => {
            const type = record && record.type;

            if (type === "session_start") {
                if (current) {
                    current.incomplete = true;
                    sessions.push(current);
                }
                current = {
                    start: record,
                    events: [],
                    end: null,
                    incomplete: false
                };
                return;
            }

            if (!current) return;

            if (type === "session_end") {
                current.end = record;
                sessions.push(current);
                current = null;
                return;
            }

            current.events.push(record);
        });

        if (current) {
            current.incomplete = true;
            sessions.push(current);
        }

        return sessions;
    }

    function groupRawSessions(records) {
        const sessions = [];
        let current = null;

        (Array.isArray(records) ? records : []).forEach((record, index) => {
            if (!record || typeof record !== "object") {
                return;
            }

            const type = record.type;

            if (type === "session_start") {
                if (current) {
                    current.incomplete = true;
                    sessions.push(current);
                }
                current = {
                    startIndex: index,
                    endIndex: null,
                    eventIndexes: [],
                    rawStart: record,
                    rawEvents: [],
                    rawEnd: null,
                    incomplete: false
                };
                return;
            }

            if (!current) return;

            if (type === "session_end") {
                current.endIndex = index;
                current.rawEnd = record;
                sessions.push(current);
                current = null;
                return;
            }

            current.eventIndexes.push(index);
            current.rawEvents.push(record);
        });

        if (current) {
            current.incomplete = true;
            sessions.push(current);
        }

        return sessions;
    }

    function decodeRawSession(rawSession, context) {
        return {
            start: decodeBattleLogRecordIds(rawSession.rawStart, context),
            events: rawSession.rawEvents.map((event) => decodeBattleLogRecordIds(event, context)),
            end: rawSession.rawEnd ? decodeBattleLogRecordIds(rawSession.rawEnd, context) : null,
            incomplete: !!rawSession.incomplete,
            startIndex: rawSession.startIndex,
            endIndex: rawSession.endIndex,
            eventIndexes: rawSession.eventIndexes.slice(),
            rawStart: rawSession.rawStart,
            rawEvents: rawSession.rawEvents.slice(),
            rawEnd: rawSession.rawEnd
        };
    }

    function alignSaveFileEventSpecies(session, resolveTrainerSpecies) {
        const party = Array.isArray(session && session.start && session.start.pParty)
            ? session.start.pParty
            : [];
        const enemySpecies = resolveTrainerSpecies(getSessionTrainerId(session));
        const events = Array.isArray(session && session.events) ? session.events : [];
        events.forEach((event) => {
            if (!event || !["pKo", "aiKo", "partnerKo"].includes(event.type)) return;
            // Cached save imports may contain labels from an older trainer dataset.
            // The saved trainer ID and enemy party slot remain authoritative.
            if (enemySpecies.length && Number.isInteger(event.aiPartySlot)
                && event.aiPartySlot >= 0 && event.aiPartySlot < 6) {
                event.aiSpecies = enemySpecies[event.aiPartySlot] || "Unknown";
            }
            if (event.type === "partnerKo") return;
            const partySlot = Number(event.pSlot);
            const partyMon = Number.isInteger(partySlot) ? party[partySlot] : null;
            if (partyMon && partyMon.species) {
                event.pSpecies = partyMon.species;
            }
        });
    }

    function buildBattleLogSessionsFromPayload(payload) {
        const records = getBattleLogRecordsArray(payload);
        const rawSessions = groupRawSessions(records);
        const payloadVersion = getBattleLogPayloadVersion(payload);
        const context = {
            payloadVersion,
            resolveImportedSaveSetAbility: payloadVersion === "gen5-save-v2"
                ? createImportedSaveSetAbilityResolver()
                : null,
        };
        const sessions = rawSessions.map((rawSession) => decodeRawSession(rawSession, context));
        if (payloadVersion === "gen5-save-v2") {
            const resolveTrainerSpecies = createTrainerSpeciesResolver();
            sessions.forEach((session) => alignSaveFileEventSpecies(session, resolveTrainerSpecies));
        }
        const normalizedSessions = payload && payload.preserveDuplicateTrainers
            ? sessions
            : dedupeSessionsByTrainerId(sessions);
        assignTrainerOrderBattleLogSplitIndexes(normalizedSessions, payloadVersion === "gen5-save-v2");
        return normalizedSessions;
    }

    function getSessionTrainerId(session) {
        const start = session && session.start ? session.start : null;
        if (!start || typeof start !== "object") return undefined;

        const enemyTrainerIdA = Number(start.enemyTrainerIdA);
        if (Number.isFinite(enemyTrainerIdA) && enemyTrainerIdA > 0) {
            return enemyTrainerIdA;
        }

        const legacyTrainerId = Number(start.trainerId);
        if (Number.isFinite(legacyTrainerId) && legacyTrainerId > 0) {
            return legacyTrainerId;
        }

        return undefined;
    }

    function dedupeSessionsByTrainerId(sessions) {
        const lastSessionIndexByTrainerId = {};

        sessions.forEach((session, index) => {
            const trainerId = getSessionTrainerId(session);
            if (trainerId == null) {
                return;
            }

            lastSessionIndexByTrainerId[String(trainerId)] = index;
        });

        return sessions.filter((session, index) => {
            const trainerId = getSessionTrainerId(session);
            if (trainerId == null) {
                return true;
            }

            return lastSessionIndexByTrainerId[String(trainerId)] === index;
        });
    }

    function parseTrainerNamePreserveTrailingSpace(trainerId) {
        const trainerIdNum = Number(trainerId);
        const fallback = (Number.isFinite(trainerIdNum) && trainerIdNum >= 520 && trainerIdNum <= 537)
            ? "Rival"
            : `Trainer #${trainerId ?? "?"}`;
        const customLeadsMap = getCustomLeadsMap();

        if (!customLeadsMap || typeof customLeadsMap !== "object") {
            return fallback;
        }

        const raw = customLeadsMap[trainerId];
        if (!raw) return fallback;

        const lvlMatch = String(raw).match(/Lvl\s+-?\d+\s+(.+?)\)\[\d+\]\s*$/i);
        if (lvlMatch && lvlMatch[1]) {
            return lvlMatch[1];
        }

        const beforeBracket = String(raw).split("[")[0].trim();
        return beforeBracket || fallback;
    }

    function parseTrainerLeadLevel(trainerId) {
        const customLeadsMap = getCustomLeadsMap();
        if (!customLeadsMap || typeof customLeadsMap !== "object") {
            return 10;
        }

        const raw = customLeadsMap[trainerId];
        if (!raw) return 10;

        const lvlMatch = String(raw).match(/Lvl\s+(-?\d+)/i);
        if (!lvlMatch || typeof lvlMatch[1] === "undefined") {
            return 10;
        }

        const parsed = parseInt(lvlMatch[1], 10);
        return Number.isFinite(parsed) ? parsed : 10;
    }

    function tryParseTrainerLeadLevel(trainerId) {
        const customLeadsMap = getCustomLeadsMap();
        if (!customLeadsMap || typeof customLeadsMap !== "object") {
            return null;
        }

        const raw = customLeadsMap[trainerId];
        if (!raw) return null;

        const lvlMatch = String(raw).match(/Lvl\s+(-?\d+)/i);
        if (!lvlMatch || typeof lvlMatch[1] === "undefined") {
            return null;
        }

        const parsed = parseInt(lvlMatch[1], 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }

    function parseTrainerName(trainerId) {
        return String(parseTrainerNamePreserveTrailingSpace(trainerId)).trim();
    }

    function buildFragTrainerNamePreserveTrailingSpace(trainerId) {
        const parsed = parseTrainerNamePreserveTrailingSpace(trainerId);
        if (String(parsed).startsWith("Trainer #")) {
            return `${parsed} `;
        }
        return parsed;
    }

    function trainerLeadSetHasHeldItem(trainerId) {
        const customLeadsMap = getCustomLeadsMap();
        if (!customLeadsMap || typeof customLeadsMap !== "object") {
            return false;
        }

        const rawSetId = customLeadsMap[trainerId];
        if (!rawSetId) {
            return false;
        }

        const species = String(rawSetId).split(" (")[0];
        let setName = String(rawSetId).split(" (")[1];
        if (!species || !setName) {
            return false;
        }

        setName = setName.replace(/\)\[\d+\]$/, "").replace(/\)$/, "");
        const set = window.setdex && window.setdex[species] && window.setdex[species][setName]
            ? window.setdex[species][setName]
            : null;
        if (!set || typeof set !== "object") {
            return false;
        }

        const heldItem = set.item;
        const normalized = String(heldItem || "").trim().toLowerCase();
        return !!normalized && normalized !== "-" && normalized !== "none";
    }

    function isImportantBattleLogSession(session) {
        const trainerId = getSessionTrainerId(session);
        const trainerName = parseTrainerName(trainerId);
        if (trainerName.toLowerCase().includes("rival")) {
            return true;
        }

        const trainerLeadLevel = parseTrainerLeadLevel(trainerId);
        if (Number.isFinite(trainerLeadLevel) && trainerLeadLevel < 1) {
            return true;
        }

        return trainerLeadSetHasHeldItem(trainerId);
    }

    function getBattleLogSessionsForCounts(sessions) {
        const normalizedSessions = Array.isArray(sessions) ? sessions : [];
        if (!battleLogImportantTrainersOnly) {
            return normalizedSessions;
        }
        return normalizedSessions.filter(isImportantBattleLogSession);
    }

    function getBattleLogSplitIndexForLevel(level) {
        if (!Number.isFinite(level)) return null;
        if (typeof window.TITLE !== "string" || !window.TITLE) return null;
        if (!window.splitData || !window.splitData[window.TITLE]) return null;

        const splitCfg = window.splitData[window.TITLE];
        const lvlcaps = Array.isArray(splitCfg.lvls) ? splitCfg.lvls : null;
        const types = Array.isArray(splitCfg.types) ? splitCfg.types : null;
        if (!lvlcaps || !types || !lvlcaps.length) return null;

        let splitIndex = null;
        for (let i = 0; i < lvlcaps.length; i += 1) {
            const maxCap = Number(lvlcaps[i]);
            const minCap = i > 0 ? Number(lvlcaps[i - 1]) : 0;
            if (!Number.isFinite(maxCap)) continue;

            if (level <= maxCap && level > minCap) {
                splitIndex = i;
                break;
            }

            if (i === lvlcaps.length - 1 && level > minCap) {
                splitIndex = i;
            }
        }

        return splitIndex;
    }

    function popcount16(value) {
        let remaining = Number(value);
        if (!Number.isFinite(remaining) || remaining < 0) return null;
        remaining &= 0xFFFF;
        let count = 0;
        while (remaining !== 0) {
            count += (remaining & 1);
            remaining >>>= 1;
        }
        return count;
    }

    function getBattleLogSplitIndexForBadgeCount(badgeCount) {
        if (!Number.isFinite(badgeCount) || badgeCount < 0) return null;
        const splitTabs = getBattleLogSplitTabsConfig();
        if (!Array.isArray(splitTabs) || !splitTabs.length) return null;

        return Math.min(Math.max(Math.floor(badgeCount), 0), splitTabs.length - 1);
    }

    function getBattleLogSessionBadgeCount(session) {
        const start = session && session.start;
        if (!start || typeof start !== "object") {
            return null;
        }

        const direct = Number(start.badgeCount);
        if (Number.isFinite(direct) && direct >= 0) {
            return Math.floor(direct);
        }

        return popcount16(start.badgeFlags);
    }

    function getSessionPartyHighestLevel(session) {
        const start = session && session.start;
        if (!start || typeof start !== "object") {
            return null;
        }

        const direct = Number(start.pPartyHighestLevel);
        if (Number.isFinite(direct) && direct > 0) {
            return direct;
        }

        const party = Array.isArray(start.pParty) ? start.pParty : [];
        let highest = 0;
        party.forEach((mon) => {
            const level = Number(mon && mon.level);
            if (Number.isFinite(level) && level > highest) {
                highest = level;
            }
        });
        return highest > 0 ? highest : null;
    }

    function getBattleLogSessionLevel(session) {
        const trainerId = getSessionTrainerId(session);
        const trainerLeadLevel = tryParseTrainerLeadLevel(trainerId);
        if (Number.isFinite(trainerLeadLevel) && trainerLeadLevel > 0) {
            return trainerLeadLevel;
        }
        return getSessionPartyHighestLevel(session);
    }

    function getBattleLogSessionSplitIndex(session) {
        const trainerOrderSplitIndex = session && session.trainerOrderSplitIndex;
        if (Number.isInteger(trainerOrderSplitIndex) && trainerOrderSplitIndex >= 0) {
            return trainerOrderSplitIndex;
        }

        const badgeSplitIndex = getBattleLogSplitIndexForBadgeCount(getBattleLogSessionBadgeCount(session));
        if (badgeSplitIndex != null) {
            return badgeSplitIndex;
        }
        return getBattleLogSplitIndexForLevel(getBattleLogSessionLevel(session));
    }

    function getBattleLogSessionSplitLabel(session) {
        const splitIndex = getBattleLogSessionSplitIndex(session);
        const splitTabs = getBattleLogSplitTabsConfig();
        if (splitIndex == null || !Array.isArray(splitTabs)) {
            return "";
        }

        const matchedTab = splitTabs.find((tab) => Number(tab && tab.index) === Number(splitIndex));
        return matchedTab ? String(matchedTab.label || "").trim() : "";
    }

    function getBattleLogSplitTabsConfig() {
        if (typeof window.TITLE !== "string" || !window.TITLE) return null;

        const splitCfg = window.splitData && window.splitData[window.TITLE]
            ? window.splitData[window.TITLE]
            : null;
        const progression = normalizeActiveBattleLogSource() === "save-file"
            ? getBattleLogProgressionConfig()
            : null;
        const titlesRaw = splitCfg && splitCfg.titles
            ? splitCfg.titles
            : progression && progression.splitTitles;
        if (!titlesRaw) return null;

        const entries = [];
        if (Array.isArray(titlesRaw)) {
            titlesRaw.forEach((label, idx) => {
                if (typeof label !== "undefined" && label !== null && String(label).trim() !== "") {
                    entries.push({ index: idx, label: String(label) });
                }
            });
        } else if (typeof titlesRaw === "object") {
            Object.keys(titlesRaw)
                .sort((a, b) => Number(a) - Number(b))
                .forEach((key) => {
                    const idx = Number(key);
                    const label = titlesRaw[key];
                    if (Number.isFinite(idx) && typeof label !== "undefined" && label !== null && String(label).trim() !== "") {
                        entries.push({ index: idx, label: String(label) });
                    }
                });
        }

        return entries.length ? entries : null;
    }

    function renderBattleLogSplitTabs() {
        const container = document.getElementById("battle-log-split-tabs");
        if (!container) return;

        const splitTabs = getBattleLogSplitTabsConfig();
        if (!splitTabs) {
            container.innerHTML = "";
            return;
        }

        if (activeBattleLogSplitFilter !== "all") {
            const activeIndex = Number(activeBattleLogSplitFilter);
            const exists = splitTabs.some((tab) => tab.index === activeIndex);
            if (!exists) activeBattleLogSplitFilter = "all";
        }

        let html = `<div class="battle-log-split-tab${activeBattleLogSplitFilter === "all" ? " active" : ""}" data-battle-log-split="all">${isGen5Ui() ? "All splits" : "All Splits"}</div>`;
        html += splitTabs.map((tab) => {
            const isActive = Number(activeBattleLogSplitFilter) === Number(tab.index);
            return `<div class="battle-log-split-tab${isActive ? " active" : ""}" data-battle-log-split="${escHtml(tab.index)}">${escHtml(tab.label)}</div>`;
        }).join("");
        container.innerHTML = html;
    }

    function slugifyBattleLogSplitLabel(label) {
        return String(label || "")
            .toLowerCase()
            .replace(/&/g, "and")
            .replace(/[^a-z0-9]+/g, "")
            .trim();
    }

    function getBattleLogSplitHeaderSpriteCandidates(label) {
        const rawLabel = String(label || "").trim();
        if (!rawLabel) {
            return [];
        }

        const candidates = [];
        const seen = {};

        function pushCandidate(value) {
            const slug = slugifyBattleLogSplitLabel(value);
            if (!slug || seen[slug]) {
                return;
            }
            seen[slug] = true;
            candidates.push(`./img/trainer_sprites/${slug}.png`);
        }

        pushCandidate(rawLabel);

        if (rawLabel.includes("/")) {
            pushCandidate(rawLabel.split("/")[0]);
        }

        if (rawLabel.includes("&")) {
            pushCandidate(rawLabel.split("&")[0]);
        }

        return candidates;
    }

    function handleBattleLogSplitHeaderImageError(img) {
        if (!img) {
            return;
        }

        const remaining = String(img.getAttribute("data-fallback-sources") || "")
            .split("|")
            .map((value) => String(value || "").trim())
            .filter(Boolean);

        if (remaining.length) {
            const [nextSource, ...rest] = remaining;
            img.setAttribute("data-fallback-sources", rest.join("|"));
            img.src = nextSource;
            return;
        }

        if (img.parentNode) {
            img.parentNode.style.display = "none";
        } else {
            img.style.display = "none";
        }
    }

    function renderBattleLogSplitSectionHeader(label) {
        const splitLabel = String(label || "").trim();
        const title = splitLabel ? `${splitLabel} Split` : "Split";
        const lowerLabel = splitLabel.toLowerCase();
        let spriteHtml = "";

        if (lowerLabel.includes("tate") && lowerLabel.includes("liza")) {
            spriteHtml = `
                <div class="battle-log-split-section-img-pair">
                    <div class="battle-log-split-section-img-wrap">
                        <img
                            class="battle-log-split-section-img"
                            src="./img/trainer_sprites/tate.png"
                            alt=""
                            data-fallback-sources=""
                            onerror="window.handleBattleLogSplitHeaderImageError(this)"
                        >
                    </div>
                    <div class="battle-log-split-section-img-wrap">
                        <img
                            class="battle-log-split-section-img"
                            src="./img/trainer_sprites/liza.png"
                            alt=""
                            data-fallback-sources=""
                            onerror="window.handleBattleLogSplitHeaderImageError(this)"
                        >
                    </div>
                </div>
            `;
        } else {
            const spriteCandidates = getBattleLogSplitHeaderSpriteCandidates(splitLabel);
            const primarySprite = spriteCandidates[0] || "";
            const fallbackSprites = spriteCandidates.slice(1).join("|");
            spriteHtml = primarySprite
                ? `
                    <div class="battle-log-split-section-img-wrap">
                        <img
                            class="battle-log-split-section-img"
                            src="${escHtml(primarySprite)}"
                            alt=""
                            data-fallback-sources="${escHtml(fallbackSprites)}"
                            onerror="window.handleBattleLogSplitHeaderImageError(this)"
                        >
                    </div>
                `
                : "";
        }

        return `
            <div class="battle-log-split-section-header">
                ${spriteHtml}
                <div class="battle-log-split-section-title">${escHtml(title)}</div>
            </div>
        `;
    }

    function rebuildEncounterFragsFromBattleLog(allSessions, sessionsToApply) {
        if (!window.encounters || typeof window.encounters !== "object") {
            return;
        }

        function resolveEncounterSpeciesForBattleLogMon(species) {
            if (!species || !window.encounters || typeof window.encounters !== "object") {
                return null;
            }

            if (window.encounters[species]) {
                return species;
            }

            const evoMap = (window.evoData && typeof window.evoData === "object") ? window.evoData : null;
            if (!evoMap) {
                return null;
            }

            let speciesKey = species;
            let evoEntry = evoMap[speciesKey];

            if (!evoEntry && String(species).includes("-")) {
                speciesKey = String(species).split("-")[0];
                evoEntry = evoMap[speciesKey];
            }

            if (!evoEntry || !evoEntry.anc || !evoMap[evoEntry.anc]) {
                return null;
            }

            const evolutionChain = [evoEntry.anc].concat(evoMap[evoEntry.anc].evos || []);
            const sourceIndex = evolutionChain.indexOf(speciesKey);
            if (sourceIndex < 0) {
                return null;
            }

            for (let i = evolutionChain.length - 1; i > sourceIndex; i -= 1) {
                const evolvedSpecies = evolutionChain[i];
                if (window.encounters[evolvedSpecies]) {
                    return evolvedSpecies;
                }
            }

            return null;
        }

        const allSpeciesPresent = {};
        const filteredSpeciesPresent = {};
        const resetSessions = Array.isArray(allSessions) ? allSessions : [];
        const appliedSessions = Array.isArray(sessionsToApply) ? sessionsToApply : [];

        resetSessions.forEach((session) => {
            const party = Array.isArray(session && session.start && session.start.pParty) ? session.start.pParty : [];
            party.forEach((mon) => {
                const species = resolveEncounterSpeciesForBattleLogMon(mon && mon.species);
                if (species) {
                    allSpeciesPresent[species] = true;
                }
            });

            const events = Array.isArray(session && session.events) ? session.events : [];
            events.forEach((event) => {
                const species = resolveEncounterSpeciesForBattleLogMon(event && event.pSpecies);
                if (species) {
                    allSpeciesPresent[species] = true;
                }
            });
        });

        for (const species of Object.keys(allSpeciesPresent)) {
            const enc = window.encounters[species];
            if (!enc) continue;
            // A manual KO button/sprite credit is not owned by the imported log.
            // Retain it across rebuilds, deduplicating against matching log entries.
            enc.frags = Array.isArray(enc.manualFrags) ? [...new Set(enc.manualFrags)] : [];
            const oldSplits = enc.fragSplitIndexes || {};
            enc.fragSplitIndexes = {};
            enc.frags.forEach((frag) => {
                if (oldSplits[frag] != null) enc.fragSplitIndexes[frag] = oldSplits[frag];
            });
            enc.fragCount = enc.frags.length;
            enc.prevoFragCount = 0;
            enc.alive = true;
        }

        appliedSessions.forEach((session) => {
            const trainerId = getSessionTrainerId(session);
            const trainerNameWithSpace = buildFragTrainerNamePreserveTrailingSpace(trainerId);
            const sessionLevel = getBattleLogSessionLevel(session);
            const trainerLeadLevel = Number.isFinite(sessionLevel) ? sessionLevel : 10;
            const sessionSplitIndex = getBattleLogSessionSplitIndex(session);
            const party = Array.isArray(session && session.start && session.start.pParty) ? session.start.pParty : [];
            const events = Array.isArray(session && session.events) ? session.events : [];

            party.forEach((mon) => {
                const species = resolveEncounterSpeciesForBattleLogMon(mon && mon.species);
                if (species) {
                    filteredSpeciesPresent[species] = true;
                }
            });

            events.forEach((event) => {
                if (event && event.type === "aiKo") {
                    const aiKoSpecies = resolveEncounterSpeciesForBattleLogMon(event.pSpecies);
                    if (aiKoSpecies && window.encounters[aiKoSpecies]) {
                        filteredSpeciesPresent[aiKoSpecies] = true;
                        window.encounters[aiKoSpecies].alive = false;
                    }
                    return;
                }

                if (!event || event.type !== "pKo") return;
                const pSpecies = resolveEncounterSpeciesForBattleLogMon(event.pSpecies);
                const aiSpecies = event.aiSpecies || "Unknown";
                if (!pSpecies || !window.encounters[pSpecies]) return;
                filteredSpeciesPresent[pSpecies] = true;

                const fragEntry = `${aiSpecies} (Lvl ${trainerLeadLevel} ${trainerNameWithSpace})`;
                const fragList = Array.isArray(window.encounters[pSpecies].frags) ? window.encounters[pSpecies].frags : [];
                const fragSplitIndexes = (
                    window.encounters[pSpecies].fragSplitIndexes &&
                    typeof window.encounters[pSpecies].fragSplitIndexes === "object" &&
                    !Array.isArray(window.encounters[pSpecies].fragSplitIndexes)
                ) ? window.encounters[pSpecies].fragSplitIndexes : {};
                if (fragList.indexOf(fragEntry) === -1) {
                    fragList.push(fragEntry);
                    window.encounters[pSpecies].frags = fragList;
                    window.encounters[pSpecies].fragCount = fragList.length;
                }
                if (sessionSplitIndex != null) {
                    fragSplitIndexes[fragEntry] = sessionSplitIndex;
                    window.encounters[pSpecies].fragSplitIndexes = fragSplitIndexes;
                }
            });
        });

        for (const species of Object.keys(filteredSpeciesPresent)) {
            if (!window.encounters[species]) continue;
            try {
                if (typeof window.prevoData === "function") {
                    const prevo = window.prevoData(species, window.encounters);
                    window.encounters[species].prevoFragCount = Number(prevo && prevo[0]) || 0;
                } else {
                    window.encounters[species].prevoFragCount = 0;
                }
            } catch (e) {
                window.encounters[species].prevoFragCount = 0;
            }
        }

        try {
            localStorage.encounters = JSON.stringify(window.encounters);
        } catch (e) {
            console.error("Failed to persist rebuilt encounter frags from battle log", e);
        }

        if (typeof window.refreshTables === "function") {
            try {
                window.refreshTables();
            } catch (e) {
                console.error("Failed to refresh fragsheet after battle log rebuild", e);
            }
        }
    }

    function getKoLookup(session) {
        const team = Array.isArray(session.start && session.start.pParty) ? session.start.pParty : [];
        const firstSpeciesIndex = {};
        const koLookup = {};

        team.forEach((mon, idx) => {
            const key = String(mon && mon.species || "").toLowerCase();
            if (key && typeof firstSpeciesIndex[key] === "undefined") {
                firstSpeciesIndex[key] = idx;
            }
        });

        session.events.forEach((event) => {
            if (event.type !== "aiKo") return;
            const key = String(event.pSpecies || "").toLowerCase();
            const idx = firstSpeciesIndex[key];
            if (typeof idx !== "undefined") {
                koLookup[idx] = true;
            }
        });

        return koLookup;
    }

    function getSessionPlayerChoices(session) {
        const decodedTeam = Array.isArray(session.start && session.start.pParty) ? session.start.pParty : [];
        const rawTeam = Array.isArray(session.rawStart && session.rawStart.pParty) ? session.rawStart.pParty : [];

        return decodedTeam.map((mon, idx) => ({
            index: idx,
            label: String(mon && mon.species || `Slot ${idx + 1}`),
            rawSpecies: rawTeam[idx] ? rawTeam[idx].species : undefined
        }));
    }

    function getSessionEnemySpeciesSuggestions(session) {
        const seen = {};
        const suggestions = [];
        const events = Array.isArray(session && session.events) ? session.events : [];

        events.forEach((event) => {
            const species = String(event && event.aiSpecies || "").trim();
            const key = species.toLowerCase();
            if (!species || seen[key]) return;
            seen[key] = true;
            suggestions.push(species);
        });

        return suggestions;
    }

    function getSessionPlayerIndexForEvent(session, event) {
        const choices = getSessionPlayerChoices(session);
        const slot = Number(event && event.pSlot);
        if (Number.isInteger(slot) && slot >= 0 && slot < choices.length) {
            return slot;
        }

        const speciesKey = String(event && event.pSpecies || "").toLowerCase();
        const matchedIndex = choices.findIndex((choice) => choice.label.toLowerCase() === speciesKey);
        return matchedIndex >= 0 ? matchedIndex : 0;
    }

    function renderSessionPlayerOptions(session, selectedIndex) {
        return getSessionPlayerChoices(session).map((choice) => `
            <option value="${escHtml(choice.index)}"${Number(choice.index) === Number(selectedIndex) ? " selected" : ""}>${escHtml(choice.label)}</option>
        `).join("");
    }

    function getKoEventRows(session) {
        const rows = [];
        const events = Array.isArray(session && session.events) ? session.events : [];
        const eventIndexes = Array.isArray(session && session.eventIndexes) ? session.eventIndexes : [];

        events.forEach((event, index) => {
            if (!event || (event.type !== "pKo" && event.type !== "aiKo")) return;
            rows.push({
                event,
                rawEventIndex: eventIndexes[index]
            });
        });

        return rows;
    }

    function groupRawSessionByStartIndex(records, startIndex) {
        const rawSessions = groupRawSessions(records);
        return rawSessions.find((session) => Number(session.startIndex) === Number(startIndex)) || null;
    }

    function getRawSessionInsertIndex(rawSession) {
        if (!rawSession) return 0;
        if (Number.isInteger(rawSession.endIndex)) {
            return rawSession.endIndex;
        }
        if (Array.isArray(rawSession.eventIndexes) && rawSession.eventIndexes.length) {
            return rawSession.eventIndexes[rawSession.eventIndexes.length - 1] + 1;
        }
        return rawSession.startIndex + 1;
    }

    function getNextKoTurnForSession(rawSession) {
        let maxTurn = -1;
        const rawEvents = Array.isArray(rawSession && rawSession.rawEvents) ? rawSession.rawEvents : [];

        rawEvents.forEach((event) => {
            const turn = Number(event && event.turn);
            if (Number.isFinite(turn) && turn > maxTurn) {
                maxTurn = turn;
            }
        });

        return maxTurn >= 0 ? maxTurn + 1 : 0;
    }

    function buildKoRecordForSession(rawSession, role, playerIndex, enemySpeciesValue, existingRecord) {
        const rawTeam = Array.isArray(rawSession && rawSession.rawStart && rawSession.rawStart.pParty) ? rawSession.rawStart.pParty : [];
        const normalizedPlayerIndex = Number(playerIndex);
        if (!Number.isInteger(normalizedPlayerIndex) || normalizedPlayerIndex < 0 || normalizedPlayerIndex >= rawTeam.length) {
            return null;
        }

        const rawMon = rawTeam[normalizedPlayerIndex] || {};
        const nextRecord = existingRecord && typeof existingRecord === "object" ? { ...existingRecord } : {};
        nextRecord.type = role === "enemy" ? "aiKo" : "pKo";
        nextRecord.pSlot = normalizedPlayerIndex;
        if (typeof rawMon.species !== "undefined") {
            nextRecord.pSpecies = rawMon.species;
        }

        const encodedEnemySpecies = encodeEnumValue(enemySpeciesValue, "species");
        if (encodedEnemySpecies == null || encodedEnemySpecies === "") {
            delete nextRecord.aiSpecies;
        } else {
            nextRecord.aiSpecies = encodedEnemySpecies;
        }

        if (!Number.isFinite(Number(nextRecord.turn))) {
            nextRecord.turn = getNextKoTurnForSession(rawSession);
        }

        if (nextRecord.type === "aiKo") {
            delete nextRecord.aiPartySlot;
        }

        return nextRecord;
    }

    function mutateBattleLogPayload(mutator) {
        const resolved = resolveBattleLogSource();
        if (!resolved.data) return false;

        const payload = cloneBattleLogValue(resolved.data);
        const records = getBattleLogRecordsArray(payload);
        if (!Array.isArray(records)) return false;

        const changed = mutator(payload, records);
        if (!changed) return false;

        if (!persistBattleLogPayload(payload)) {
            return false;
        }

        renderBattleLogView(true);
        return true;
    }

    function toggleBattleLogPartyFaint(sessionStartIndex, partyIndex) {
        mutateBattleLogPayload((_payload, records) => {
            const rawSession = groupRawSessionByStartIndex(records, sessionStartIndex);
            if (!rawSession) return false;

            const rawTeam = Array.isArray(rawSession.rawStart && rawSession.rawStart.pParty) ? rawSession.rawStart.pParty : [];
            const rawSpecies = rawTeam[partyIndex] ? rawTeam[partyIndex].species : undefined;
            let removedAny = false;

            for (let i = getRawSessionInsertIndex(rawSession) - 1; i > rawSession.startIndex; i -= 1) {
                const record = records[i];
                if (!record || record.type !== "aiKo") continue;

                const sameSlot = Number(record.pSlot) === Number(partyIndex);
                const sameSpecies = typeof rawSpecies !== "undefined" && String(record.pSpecies) === String(rawSpecies);
                if (!sameSlot && !sameSpecies) continue;

                records.splice(i, 1);
                removedAny = true;
            }

            if (removedAny) {
                return true;
            }

            const nextRecord = buildKoRecordForSession(rawSession, "enemy", partyIndex, "", null);
            if (!nextRecord) {
                return false;
            }

            records.splice(getRawSessionInsertIndex(rawSession), 0, nextRecord);
            return true;
        });
    }

    function updateBattleLogKoEvent(sessionStartIndex, rawEventIndex, role, playerIndex, enemySpeciesValue) {
        mutateBattleLogPayload((_payload, records) => {
            const rawSession = groupRawSessionByStartIndex(records, sessionStartIndex);
            if (!rawSession) return false;

            const existingRecord = records[rawEventIndex];
            if (!existingRecord || (existingRecord.type !== "pKo" && existingRecord.type !== "aiKo")) {
                return false;
            }

            const nextRecord = buildKoRecordForSession(rawSession, role, playerIndex, enemySpeciesValue, existingRecord);
            if (!nextRecord) {
                return false;
            }

            records[rawEventIndex] = nextRecord;
            return true;
        });
    }

    function removeBattleLogKoEvent(rawEventIndex) {
        mutateBattleLogPayload((_payload, records) => {
            const record = records[rawEventIndex];
            if (!record || (record.type !== "pKo" && record.type !== "aiKo")) {
                return false;
            }

            records.splice(rawEventIndex, 1);
            return true;
        });
    }

    function addBattleLogKoEvent(sessionStartIndex, role, playerIndex, enemySpeciesValue) {
        mutateBattleLogPayload((_payload, records) => {
            const rawSession = groupRawSessionByStartIndex(records, sessionStartIndex);
            if (!rawSession) return false;

            const nextRecord = buildKoRecordForSession(rawSession, role, playerIndex, enemySpeciesValue, null);
            if (!nextRecord) {
                return false;
            }

            records.splice(getRawSessionInsertIndex(rawSession), 0, nextRecord);
            return true;
        });
    }

    function downloadEditedAttemptFile() {
        if (!hasEditableAttemptFileState()) {
            return;
        }

        const resolved = resolveBattleLogSource();
        if (!resolved.data) {
            return;
        }

        const editedRoot = cloneBattleLogValue(editableAttemptFileState.parsedRoot);
        const editedPayload = cloneBattleLogValue(resolved.data);
        const editedRecords = getBattleLogRecordsArray(editedPayload);
        syncBattleLogPayloadEventCount(editedPayload, editedRecords);

        if (editedRoot && typeof editedRoot === "object" && !Array.isArray(editedRoot)) {
            editedRoot.battlelog = editedPayload && editedPayload.battlelog
                ? cloneBattleLogValue(editedPayload.battlelog)
                : cloneBattleLogValue(editedPayload);
        }

        const serialized = JSON.stringify(editedRoot, null, 2);
        const blob = new Blob([serialized], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = editableAttemptFileState.fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    function renderTeam(session, editable) {
        const team = Array.isArray(session.start && session.start.pParty) ? session.start.pParty : [];
        const hideMoves = !!(session.start && session.start.hideMoves);
        const hideHeldItems = hideMoves || !!(session.start && session.start.hideHeldItems);
        if (!team.length) {
            return '<div class="battle-team-empty">No player party snapshot found for this battle.</div>';
        }

        const koLookup = getKoLookup(session);
        const cards = team.map((mon, idx) => {
            const moves = Array.isArray(mon.moves) ? mon.moves.slice(0, 4) : [];
            while (moves.length < 4) {
                moves.push("");
            }
            const speciesName = String(mon.species || "Unknown");
            const itemPath = hideHeldItems ? "" : itemSpritePath(mon.heldItem);
            const isFainted = !!koLookup[idx];
            const editButton = editable
                ? `
                    <button
                        type="button"
                        class="battle-team-edit-btn${isFainted ? " fainted" : ""}"
                        data-session-start-index="${escHtml(session.startIndex)}"
                        data-party-index="${escHtml(idx)}"
                        title="${isFainted ? "Unmark fainted" : "Mark fainted"}"
                    >${isFainted ? "Undo" : "KO"}</button>
                `
                : "";

            if (isGen5Ui()) {
                return `
                <div class="battle-team-card${koLookup[idx] ? " ko" : ""}${hideMoves ? " no-moves" : ""}">
                    ${editButton}
                    <div class="battle-team-sprite-wrap g5-anim-host">
                        <canvas class="g5-still" width="1" height="1" data-gif="${escHtml(animatedFrontSpritePath(mon.species))}" data-fallback="${escHtml(spritePath(mon.species))}" data-fallback-pixel data-max="190x100" role="img" aria-label="${escHtml(speciesName)}"></canvas>
                        <img class="g5-anim" alt="">
                        ${itemPath ? `<img class="battle-team-item" src="${itemPath}" alt="${escHtml(mon.heldItem || "")}" title="${escHtml(mon.heldItem || "")}" onerror="this.style.display='none'">` : ""}
                    </div>
                    <div class="g5-team-name">${escHtml(speciesName)}${isFainted ? ' <span class="g5-fainted">Fainted</span>' : ""}</div>
                    <div class="g5-team-fact">${escHtml(mon.ability || "Unknown")}</div>
                    <div class="g5-team-fact">${escHtml(mon.nature || "Unknown")}</div>
                    ${hideMoves ? "" : `<div class="g5-team-moves">${moves.map(renderBattleLogMoveChip).join("")}</div>`}
                </div>
            `;
            }

            return `
                <div class="battle-team-card${koLookup[idx] ? " ko" : ""}${hideMoves ? " no-moves" : ""}">
                    ${editButton}
                    <div class="battle-team-sprite-wrap">
                        <img
                            class="battle-team-sprite"
                            src="${animatedFrontSpritePath(mon.species)}"
                            alt="${escHtml(speciesName)}"
                            onerror="if(!this.dataset.staticFallback){this.dataset.staticFallback='1';this.src='${spritePath(mon.species)}'}else{this.style.visibility='hidden'}"
                        >
                        ${itemPath ? `
                            <img
                                class="battle-team-item"
                                src="${itemPath}"
                                alt="${escHtml(mon.heldItem || "")}"
                                title="${escHtml(mon.heldItem || "")}"
                                onerror="this.style.display='none'"
                            >
                        ` : ""}
                    </div>
                    <div class="battle-team-meta">
                        ${[mon.ability || "Unknown", mon.nature || "Unknown"].map((value) => escHtml(value)).join(' <span class="battle-team-info-sep">|</span> ')}
                    </div>
                    ${hideMoves ? "" : `
                        <div class="battle-team-moves">
                            ${moves.map(renderBattleLogMoveChip).join("")}
                        </div>
                    `}
                </div>
            `;
        }).join("");

        return `<div class="battle-team">${cards}</div>`;
    }

    function renderEditableEvents(session) {
        const koRows = getKoEventRows(session);
        const enemySuggestions = getSessionEnemySpeciesSuggestions(session);
        const enemyHint = enemySuggestions.length ? enemySuggestions[0] : "";
        const existingRows = koRows.length
            ? koRows.map(({ event, rawEventIndex }) => {
                const role = event.type === "aiKo" ? "enemy" : "player";
                const selectedPlayerIndex = getSessionPlayerIndexForEvent(session, event);
                return `
                    <div class="battle-event-row battle-event-edit-row">
                        <div class="battle-event-edit-cell">
                            <select
                                class="battle-log-edit-field battle-ko-role-select"
                                data-session-start-index="${escHtml(session.startIndex)}"
                                data-event-index="${escHtml(rawEventIndex)}"
                            >
                                <option value="player"${role === "player" ? " selected" : ""}>Your mon KO&#39;d enemy</option>
                                <option value="enemy"${role === "enemy" ? " selected" : ""}>Enemy KO&#39;d your mon</option>
                            </select>
                        </div>
                        <div class="battle-event-edit-cell">
                            <select
                                class="battle-log-edit-field battle-ko-player-select"
                                data-session-start-index="${escHtml(session.startIndex)}"
                                data-event-index="${escHtml(rawEventIndex)}"
                            >
                                ${renderSessionPlayerOptions(session, selectedPlayerIndex)}
                            </select>
                        </div>
                        <div class="battle-event-edit-cell">
                            <input
                                type="text"
                                class="battle-log-edit-field battle-ko-enemy-input"
                                list="${BATTLE_LOG_SPECIES_DATALIST_ID}"
                                value="${escHtml(event.aiSpecies || "")}"
                                placeholder="Enemy Pokemon"
                                data-session-start-index="${escHtml(session.startIndex)}"
                                data-event-index="${escHtml(rawEventIndex)}"
                            >
                        </div>
                        <div class="battle-event-edit-cell">
                            <button
                                type="button"
                                class="battle-log-danger-btn battle-ko-delete-btn"
                                data-event-index="${escHtml(rawEventIndex)}"
                            >Delete</button>
                        </div>
                    </div>
                `;
            }).join("")
            : '<div class="battle-events-empty">No KO events recorded in this session yet.</div>';

        return `
            <div class="battle-events battle-events-editable">
                <div class="battle-events-header battle-events-header-editable">
                    <div>KO Direction</div>
                    <div>Your Party</div>
                    <div>Enemy Pokemon</div>
                    <div>Actions</div>
                </div>
                ${existingRows}
                <div class="battle-event-add">
                    <div class="battle-event-add-title">Add KO Event</div>
                    <div class="battle-event-row battle-event-edit-row battle-event-add-row">
                        <div class="battle-event-edit-cell">
                            <select class="battle-log-edit-field battle-ko-add-role" data-session-start-index="${escHtml(session.startIndex)}">
                                <option value="player">Your mon KO&#39;d enemy</option>
                                <option value="enemy">Enemy KO&#39;d your mon</option>
                            </select>
                        </div>
                        <div class="battle-event-edit-cell">
                            <select class="battle-log-edit-field battle-ko-add-player" data-session-start-index="${escHtml(session.startIndex)}">
                                ${renderSessionPlayerOptions(session, 0)}
                            </select>
                        </div>
                        <div class="battle-event-edit-cell">
                            <input
                                type="text"
                                class="battle-log-edit-field battle-ko-add-enemy"
                                list="${BATTLE_LOG_SPECIES_DATALIST_ID}"
                                value="${escHtml(enemyHint)}"
                                placeholder="Enemy Pokemon"
                                data-session-start-index="${escHtml(session.startIndex)}"
                            >
                        </div>
                        <div class="battle-event-edit-cell">
                            <button
                                type="button"
                                class="battle-log-action-btn battle-ko-add-btn"
                                data-session-start-index="${escHtml(session.startIndex)}"
                            >Add KO</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    function renderEvents(session, editable) {
        if (editable) {
            return renderEditableEvents(session);
        }

        const pKos = getDisplayedPlayerKoEvents(session);
        const gen5 = isGen5Ui();
        const youLabel = gen5 ? "Your Pokémon" : "You";
        const foeLabel = gen5 ? "Knocked out" : "Enemy KO'd";

        if (!pKos.length) {
            return `
                <div class="battle-events">
                    <div class="battle-events-header">
                        <div>${youLabel}</div>
                        <div>${foeLabel}</div>
                    </div>
                    <div class="battle-events-empty">No player-side KO events recorded in this session.</div>
                </div>
            `;
        }

        const hasPartnerKo = pKos.some((event) => event.type === "partnerKo");
        const rows = pKos.map((event) => {
            const partnerKo = event.type === "partnerKo";
            return `
                <div class="battle-event-row">
                    <div>
                        <div class="battle-event-cell">
                            ${partnerKo ? "" : `<img src="${spritePath(event.pSpecies)}" alt="${escHtml(event.pSpecies)}" onerror="this.style.visibility='hidden'">`}
                            <div>
                                <div class="battle-event-main">${partnerKo ? "Partner KO" : escHtml(event.pSpecies || "Unknown")}</div>
                            </div>
                        </div>
                    </div>
                    <div>
                        <div class="battle-event-cell">
                            <img src="${spritePath(event.aiSpecies)}" alt="${escHtml(event.aiSpecies)}" onerror="this.style.visibility='hidden'">
                            <div>
                                <div class="battle-event-main">${escHtml(event.aiSpecies || "Unknown")}</div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }).join("");

        return `
            <div class="battle-events">
                <div class="battle-events-header">
                    <div>${hasPartnerKo ? (gen5 ? "Yours and your partner's" : "You / Partner") : youLabel}</div>
                    <div>${foeLabel}</div>
                </div>
                ${rows}
            </div>
        `;
    }

    function getPlayerDeathCount(session) {
        const uniqueDeaths = new Set();
        const events = Array.isArray(session && session.events) ? session.events : [];

        events.forEach((event) => {
            if (!event || event.type !== "aiKo") return;

            if (typeof event.pSlot === "number") {
                uniqueDeaths.add(`slot:${event.pSlot}`);
                return;
            }

            if (event.pSpecies) {
                uniqueDeaths.add(`species:${String(event.pSpecies).toLowerCase()}`);
            }
        });

        return uniqueDeaths.size;
    }

    function getPlayerPartySummarySprites(session) {
        const team = Array.isArray(session && session.start && session.start.pParty) ? session.start.pParty : [];
        return team
            .map((mon) => String(mon && mon.species || "").trim())
            .filter(Boolean);
    }

    function getDisplayedPlayerKoEvents(session) {
        const events = Array.isArray(session && session.events) ? session.events : [];
        const pKos = events.filter((event) => event
            && (event.type === "pKo" || event.type === "partnerKo"));
        if (pKos.length <= 6) {
            return pKos;
        }

        const seenEnemySpecies = {};
        return pKos.filter((event) => {
            const species = String(event && event.aiSpecies || "").trim();
            const key = species.toLowerCase();
            if (seenEnemySpecies[key]) {
                return false;
            }
            seenEnemySpecies[key] = true;
            return true;
        });
    }

    function getEnemyKoSummarySprites(session) {
        return getDisplayedPlayerKoEvents(session)
            .map((event) => String(event.aiSpecies || "").trim())
            .filter(Boolean);
    }

    function getBattleLogTrainerHighlightInfo(session, trainerName) {
        const normalizedTrainerName = String(trainerName || "").trim();
        const match = normalizedTrainerName.match(/\b(Leader|Rival|Elite Four)\s+([A-Za-z0-9'.-]+)/i);
        if (!match) {
            return {
                isHighlighted: false,
                spriteKey: "",
                spritePath: "",
                matchesSplitName: false,
                titleLead: normalizedTrainerName,
                titleSuffix: ""
            };
        }

        const spriteKey = String(match[2] || "").trim();
        const splitLabel = getBattleLogSessionSplitLabel(session);
        const normalizedSpriteKey = slugifyBattleLogSplitLabel(spriteKey);
        const normalizedSplitLabel = slugifyBattleLogSplitLabel(splitLabel);
        const titleLead = String(match[0] || "").trim();
        const titleSuffix = normalizedTrainerName.slice(match.index + match[0].length).trim();

        return {
            isHighlighted: true,
            spriteKey,
            spritePath: spriteKey ? `./img/trainer_sprites/${toBattleSpriteSlug(spriteKey)}.png` : "",
            matchesSplitName: Boolean(normalizedSpriteKey && normalizedSplitLabel && normalizedSplitLabel.includes(normalizedSpriteKey)),
            titleLead,
            titleSuffix
        };
    }

    function renderBattleLogTrainerTitle(session, trainerName) {
        const highlightInfo = getBattleLogTrainerHighlightInfo(session, trainerName);
        const titleClasses = ["battle-session-title"];
        if (highlightInfo.isHighlighted) {
            titleClasses.push("battle-session-title-highlighted");
        }
        if (highlightInfo.matchesSplitName) {
            titleClasses.push("battle-session-title-split-match");
        }

        const trainerSpriteHtml = highlightInfo.spritePath
            ? `
                <div class="battle-session-trainer-sprite-wrap">
                    <img
                        class="battle-session-trainer-sprite"
                        src="${escHtml(highlightInfo.spritePath)}"
                        alt="${escHtml(highlightInfo.spriteKey)}"
                        title="${escHtml(highlightInfo.spriteKey)}"
                        onerror="this.parentNode.style.display='none'"
                    >
                </div>
            `
            : "";
        const trainerTitleTextHtml = highlightInfo.isHighlighted
            ? `
                <span class="battle-session-title-text battle-session-title-text-primary">${escHtml(highlightInfo.titleLead || trainerName)}</span>
                ${highlightInfo.titleSuffix ? `<span class="battle-session-title-text battle-session-title-text-suffix">${escHtml(highlightInfo.titleSuffix)}</span>` : ""}
            `
            : `<span class="battle-session-title-text">${escHtml(trainerName)}</span>`;

        return {
            isHighlighted: highlightInfo.isHighlighted,
            matchesSplitName: highlightInfo.matchesSplitName,
            html: `
                <div class="${titleClasses.join(" ")}">
                    ${trainerSpriteHtml}
                    <span class="battle-session-title-text-wrap">
                        ${trainerTitleTextHtml}
                    </span>
                </div>
            `
        };
    }

    function renderBattleSessionSummarySprites(speciesList, groupClass) {
        const sprites = Array.isArray(speciesList) ? speciesList : [];
        if (!sprites.length) {
            return `<div class="${groupClass}"><span class="battle-session-summary-empty">None logged</span></div>`;
        }

        return `
            <div class="${groupClass}">
                ${sprites.map((species) => `
                    <img
                        class="battle-session-summary-sprite"
                        src="${spritePath(species)}"
                        alt="${escHtml(species)}"
                        title="${escHtml(species)}"
                        onerror="this.style.visibility='hidden'"
                    >
                `).join("")}
            </div>
        `;
    }

    function renderBattleSessionSummary(session) {
        return `
            <div class="battle-session-summary">
                ${renderBattleSessionSummarySprites(getPlayerPartySummarySprites(session), "battle-session-summary-group battle-session-summary-player")}
                <div class="battle-session-summary-vs">vs</div>
                ${renderBattleSessionSummarySprites(getEnemyKoSummarySprites(session), "battle-session-summary-group battle-session-summary-enemy")}
            </div>
        `;
    }

    function renderSession(session, index, editable) {
        const trainerId = getSessionTrainerId(session);
        const trainerName = parseTrainerName(trainerId);
        const deathCount = getPlayerDeathCount(session);
        const deathSummaryClass = deathCount > 0 ? "deaths" : "deathless";
        let deathSummaryText = deathCount > 0 ? `${deathCount} Deaths` : "Deathless";
        if (isGen5Ui()) {
            deathSummaryText = deathCount === 0 ? "No deaths" : `${deathCount} ${deathCount === 1 ? "death" : "deaths"}`;
        }
        const trainerTitle = renderBattleLogTrainerTitle(session, trainerName);
        const sessionClasses = ["battle-session"];

        if (trainerTitle.isHighlighted) {
            sessionClasses.push("battle-session-highlighted");
        }
        if (trainerTitle.matchesSplitName) {
            sessionClasses.push("battle-session-highlighted-split");
        }

        return `
            <div class="${sessionClasses.join(" ")}" data-battle-index="${index}" data-session-start-index="${escHtml(session.startIndex)}">
                <div class="battle-session-header" role="button" tabindex="0" aria-expanded="false">
                    <div class="battle-session-header-main">
                        ${trainerTitle.html}
                        ${renderBattleSessionSummary(session)}
                    </div>
                    <div class="battle-session-meta ${deathSummaryClass}">${escHtml(deathSummaryText)}</div>
                </div>
                <div class="battle-session-body">
                    ${renderTeam(session, editable)}
                    ${renderEvents(session, editable)}
                </div>
            </div>
        `;
    }

    // Gen 5: one panel per split, its title bar naming the split and counting its battles.
    function renderGen5BattleLogSplitPanel(label, sessionHtml, sessionCount) {
        const title = label == null
            ? "Battles"
            : (typeof window.g5SplitTitle === "function" ? window.g5SplitTitle(label) : String(label));
        return `
            <section class="g5-log-split" aria-label="${escHtml(title)}">
                <div class="g5-log-split-bar"><h3>${escHtml(title)}</h3><span>${escHtml(sessionCount)} ${sessionCount === 1 ? "battle" : "battles"}</span></div>
                ${sessionHtml}
            </section>
        `;
    }

    function renderGen5BattleLogSessions(sessions, editable, splitTabs) {
        const tabs = Array.isArray(splitTabs) ? splitTabs : [];
        if (activeBattleLogSplitFilter !== "all" || !tabs.length) {
            const activeTab = tabs.find((tab) => Number(tab.index) === Number(activeBattleLogSplitFilter));
            const html = sessions.map((session, index) => renderSession(session, index, editable)).join("");
            return renderGen5BattleLogSplitPanel(activeTab ? activeTab.label : null, html, sessions.length);
        }

        const bySplit = {};
        const withoutSplit = [];
        sessions.forEach((session) => {
            const splitIndex = getBattleLogSessionSplitIndex(session);
            if (splitIndex == null) {
                withoutSplit.push(session);
                return;
            }
            (bySplit[splitIndex] = bySplit[splitIndex] || []).push(session);
        });

        let html = "";
        let renderedIndex = 0;
        const renderGroup = (label, group) => {
            const groupHtml = group.map((session) => renderSession(session, renderedIndex++, editable)).join("");
            html += renderGen5BattleLogSplitPanel(label, groupHtml, group.length);
        };
        tabs.forEach((tab) => {
            if (Array.isArray(bySplit[tab.index]) && bySplit[tab.index].length) {
                renderGroup(tab.label, bySplit[tab.index]);
            }
        });
        if (withoutSplit.length) {
            renderGroup("", withoutSplit);
        }
        return html;
    }

    function renderBattleLogSessions(sessions, editable) {
        const normalizedSessions = Array.isArray(sessions) ? sessions : [];
        const splitTabs = getBattleLogSplitTabsConfig();

        if (isGen5Ui()) {
            return renderGen5BattleLogSessions(normalizedSessions, editable, splitTabs);
        }

        if (activeBattleLogSplitFilter !== "all" || !Array.isArray(splitTabs) || !splitTabs.length) {
            return normalizedSessions.map((session, index) => renderSession(session, index, editable)).join("");
        }

        const sessionsBySplitIndex = {};
        const sessionsWithoutSplit = [];
        normalizedSessions.forEach((session) => {
            const splitIndex = getBattleLogSessionSplitIndex(session);
            if (splitIndex == null) {
                sessionsWithoutSplit.push(session);
                return;
            }

            if (!Array.isArray(sessionsBySplitIndex[splitIndex])) {
                sessionsBySplitIndex[splitIndex] = [];
            }
            sessionsBySplitIndex[splitIndex].push(session);
        });

        let html = "";
        let renderedIndex = 0;

        splitTabs.forEach((tab) => {
            const sectionSessions = sessionsBySplitIndex[tab.index];
            if (!Array.isArray(sectionSessions) || !sectionSessions.length) {
                return;
            }

            html += renderBattleLogSplitSectionHeader(tab.label);
            html += sectionSessions.map((session) => {
                const sessionHtml = renderSession(session, renderedIndex, editable);
                renderedIndex += 1;
                return sessionHtml;
            }).join("");
        });

        if (sessionsWithoutSplit.length) {
            html += sessionsWithoutSplit.map((session) => {
                const sessionHtml = renderSession(session, renderedIndex, editable);
                renderedIndex += 1;
                return sessionHtml;
            }).join("");
        }

        return html;
    }

    function snapshotBattleLogUiState() {
        const battleLogView = document.getElementById("battle-log-view");
        const expandedSessionIds = [];

        document.querySelectorAll(".battle-session.expanded").forEach((node) => {
            const sessionId = node.getAttribute("data-session-start-index");
            if (sessionId != null && sessionId !== "") {
                expandedSessionIds.push(String(sessionId));
            }
        });

        return {
            expandedSessionIds,
            battleLogViewScrollTop: battleLogView ? battleLogView.scrollTop : 0
        };
    }

    function restoreBattleLogUiState(uiState) {
        if (!uiState) return;

        const expandedLookup = {};
        (Array.isArray(uiState.expandedSessionIds) ? uiState.expandedSessionIds : []).forEach((sessionId) => {
            expandedLookup[String(sessionId)] = true;
        });

        document.querySelectorAll(".battle-session").forEach((node) => {
            const sessionId = node.getAttribute("data-session-start-index");
            if (!sessionId || !expandedLookup[String(sessionId)]) {
                return;
            }

            node.classList.add("expanded");
            const header = node.querySelector(".battle-session-header");
            if (header) {
                header.setAttribute("aria-expanded", "true");
            }
        });

        const battleLogView = document.getElementById("battle-log-view");
        if (battleLogView && Number.isFinite(uiState.battleLogViewScrollTop)) {
            battleLogView.scrollTop = uiState.battleLogViewScrollTop;
        }
    }

    function getEncounterMiniRows() {
        if (!window.encounters || typeof window.encounters !== "object") {
            return [];
        }

        const rows = [];
        for (const species of Object.keys(window.encounters)) {
            const enc = window.encounters[species];
            if (!enc || typeof enc !== "object") continue;
            if (enc.hide === true) continue;

            const kos = Number(enc.fragCount) || 0;
            rows.push({
                species,
                kos
            });
        }

        rows.sort((a, b) => {
            if (b.kos !== a.kos) return b.kos - a.kos;
            return String(a.species).localeCompare(String(b.species));
        });

        rows.forEach((row, idx) => {
            row.rank = idx + 1;
        });

        return rows;
    }

    function renderBattleLogFragsheetPanel() {
        const panel = document.getElementById("battle-log-fragsheet-panel");
        if (!panel) return;

        const rows = getEncounterMiniRows();
        if (!rows.length) {
            panel.innerHTML = `
                <div class="battle-log-mini-title">Battle Log Fragsheet</div>
                <div class="battle-log-empty battle-log-mini-empty">No encounter data available.</div>
            `;
            return;
        }

        const bodyRows = rows.map((row) => {
            const rankClass = row.rank === 1 ? " rank-1" : row.rank === 2 ? " rank-2" : row.rank === 3 ? " rank-3" : "";
            return `
                <div class="battle-log-mini-row">
                    <div class="battle-log-mini-rank${rankClass}">${escHtml(row.rank)}</div>
                    <div class="battle-log-mini-species">${escHtml(row.species)}</div>
                    <div class="battle-log-mini-img-wrap">
                        <img src="${spritePath(row.species)}" alt="${escHtml(row.species)}" onerror="this.style.visibility='hidden'">
                    </div>
                    <div class="battle-log-mini-kos">${escHtml(row.kos)}</div>
                </div>
            `;
        }).join("");

        panel.innerHTML = `
            <div class="battle-log-mini-title">Battle Log Fragsheet</div>
            <div class="battle-log-mini-header">
                <div>#</div>
                <div>Species</div>
                <div>Img</div>
                <div style="text-align:right;">KOs</div>
            </div>
            ${bodyRows}
        `;
    }

    function renderBattleLogView(force) {
        const container = document.getElementById("battle-log-container");
        if (!container) return;
        // Imported logs also update encounters while the log tab is hidden.
        // The tab always requests a full render when it becomes visible.
        if (document.getElementById("main-view-tabs") && !document.body.classList.contains("battle-log-mode")) {
            const source = resolveBattleLogSource();
            if (source.data) {
                const sessions = buildBattleLogSessionsFromPayload(source.data);
                rebuildEncounterFragsFromBattleLog(sessions, getBattleLogSessionsForCounts(sessions));
            }
            return;
        }
        const uiState = snapshotBattleLogUiState();
        renderBattleLogSourceTabs();
        updateBattleLogToolbarState();
        ensureBattleLogSpeciesDatalist();

        const currentBattleLogRaw = getBattleLogStorageFingerprint();
        const currentCustomLeadsRaw = localStorage.getItem("customLeads");
        const currentImportantTrainerOnly = battleLogImportantTrainersOnly;
        const hasInputChanged =
            currentBattleLogRaw !== lastRenderedBattleLogRaw ||
            currentCustomLeadsRaw !== lastRenderedCustomLeadsRaw ||
            currentImportantTrainerOnly !== lastRenderedImportantTrainerOnly;

        if (!force && !hasInputChanged) {
            return;
        }

        const resolved = resolveBattleLogSource();
        if (!resolved.data) {
            lastRenderedBattleLogRaw = currentBattleLogRaw;
            lastRenderedCustomLeadsRaw = currentCustomLeadsRaw;
            lastRenderedImportantTrainerOnly = currentImportantTrainerOnly;
            container.innerHTML = '<div class="battle-log-empty">No battle log data found.</div>';
            restoreBattleLogUiState(uiState);
            renderBattleLogFragsheetPanel();
            return;
        }

        const { parseErrors } = normalizeRecords(resolved.data);
        const sessions = buildBattleLogSessionsFromPayload(resolved.data);
        const sessionsForCounts = getBattleLogSessionsForCounts(sessions);
        const hasEditableAttempt = hasEditableAttemptFileState();
        const editable = hasEditableAttempt && battleLogEditModeEnabled;
        rebuildEncounterFragsFromBattleLog(sessions, sessionsForCounts);
        renderBattleLogFragsheetPanel();
        renderBattleLogSplitTabs();

        const filteredSessions = sessionsForCounts.filter((session) => {
            if (activeBattleLogSplitFilter === "all") return true;
            const splitIndex = getBattleLogSessionSplitIndex(session);
            return splitIndex != null && Number(splitIndex) === Number(activeBattleLogSplitFilter);
        });

        if (!sessions.length) {
            lastRenderedBattleLogRaw = currentBattleLogRaw;
            lastRenderedCustomLeadsRaw = currentCustomLeadsRaw;
            lastRenderedImportantTrainerOnly = currentImportantTrainerOnly;
            container.innerHTML = `
                <div class="battle-log-empty">No battle sessions found in battle log data.</div>
                ${parseErrors.length ? `<div class="battle-log-note">${escHtml(parseErrors.length)} parse error(s) ignored.</div>` : ""}
            `;
            restoreBattleLogUiState(uiState);
            return;
        }

        let html = "";
        const gen5 = isGen5Ui();
        html += renderBattleLogEditModeToggle();
        if (gen5) {
            // One line: how many battles, and where they came from, in words rather than a storage key.
            const count = filteredSessions.length;
            const source = String(resolved.source || "");
            let from = "saved in this browser";
            if (source === "Source: Live Sync") {
                from = "from the last sync";
            } else if (source && !source.startsWith("localStorage:")) {
                from = `from ${source.replace(/^Source:\s*/, "").replace(/\s*\(save file\)$/, "")}`;
            }
            const scope = activeBattleLogSplitFilter === "all" ? "" : " in this split";
            html += `<div class="battle-log-note g5-log-status">${escHtml(count)} ${count === 1 ? "battle" : "battles"}${scope} ${escHtml(from)}</div>`;
        } else if (resolved.source) {
            html += `<div class="battle-log-note">${escHtml(resolved.source)}</div>`;
        }
        if (resolved.sourceType === "save-file" && resolved.data.overflow) {
            html += '<div class="battle-log-note">This save reached the 600-battle log limit; newer battles may not be present.</div>';
        }
        if (resolved.sourceType === "save-file" && Number(resolved.data.omittedCorruptRecordCount) > 0) {
            const omittedCount = Number(resolved.data.omittedCorruptRecordCount);
            html += `<div class="battle-log-note">${escHtml(omittedCount)} structurally corrupt trailing battle record${omittedCount === 1 ? " was" : "s were"} omitted.</div>`;
        }
        if (hasEditableAttempt && editable) {
            html += '<div class="battle-log-note">Editing enabled for this uploaded attempt. Use the party buttons and KO editor below, then download the updated attempt JSON.</div>';
        } else if (hasEditableAttempt) {
            html += '<div class="battle-log-note">Edit mode is off. Toggle it on to adjust faint markers and KO events for this uploaded attempt.</div>';
        }
        if (!gen5) {
            html += `<div class="battle-log-note">${escHtml(filteredSessions.length)} battle(s)${activeBattleLogSplitFilter === "all" ? "" : ` (filtered)`}</div>`;
        }
        if (parseErrors.length) {
            html += `<div class="battle-log-note">${escHtml(parseErrors.length)} parse error(s) encountered while parsing battle log JSON.</div>`;
        }
        if (!filteredSessions.length) {
            html += `<div class="battle-log-empty">No battles found for the selected split filter.</div>`;
        } else {
            html += renderBattleLogSessions(filteredSessions, editable);
        }
        container.innerHTML = html;
        restoreBattleLogUiState(uiState);
        if (gen5 && typeof window.g5HydrateStills === "function") {
            window.g5HydrateStills(container);
        }
        lastRenderedBattleLogRaw = currentBattleLogRaw;
        lastRenderedCustomLeadsRaw = currentCustomLeadsRaw;
        lastRenderedImportantTrainerOnly = currentImportantTrainerOnly;
    }

    function getBattleLogSpeciesBattleCounts() {
        const resolved = resolveBattleLogSource();
        if (!resolved.data) {
            return {};
        }

        const sessions = getBattleLogSessionsForCounts(buildBattleLogSessionsFromPayload(resolved.data));
        const speciesBattleCounts = {};

        sessions.forEach((session) => {
            const speciesSeenThisBattle = {};
            const party = Array.isArray(session && session.start && session.start.pParty) ? session.start.pParty : [];

            party.forEach((mon) => {
                const species = mon && mon.species ? String(mon.species) : "";
                if (species) {
                    speciesSeenThisBattle[species] = true;
                }
            });

            if (!Object.keys(speciesSeenThisBattle).length) {
                const events = Array.isArray(session && session.events) ? session.events : [];
                events.forEach((event) => {
                    const species = event && event.pSpecies ? String(event.pSpecies) : "";
                    if (species) {
                        speciesSeenThisBattle[species] = true;
                    }
                });
            }

            Object.keys(speciesSeenThisBattle).forEach((species) => {
                speciesBattleCounts[species] = (speciesBattleCounts[species] || 0) + 1;
            });
        });

        return speciesBattleCounts;
    }

    function buildBattleLogPartyMonReconstructionSet(mon) {
        if (!mon || typeof mon !== "object") {
            return null;
        }

        const speciesName = String(mon.species || "").trim();
        if (!speciesName || speciesName === "Unknown") {
            return null;
        }

        const setData = {
            "My Box": {
                ability: typeof mon.ability === "string" ? mon.ability : "",
                nature: typeof mon.nature === "string" ? mon.nature : "",
                item: typeof mon.heldItem === "string" ? mon.heldItem : "",
                moves: Array.isArray(mon.moves)
                    ? mon.moves.filter((moveName) => typeof moveName === "string" && moveName.trim())
                    : [],
                nn: "",
                met: "",
                status: typeof normalizeStoredStatus === "function"
                    ? normalizeStoredStatus("Healthy")
                    : "Healthy",
            }
        };

        if (Number.isInteger(mon.abilitySlot)) {
            setData["My Box"].abilitySlotId = mon.abilitySlot;
        }

        return {
            speciesName,
            setData,
        };
    }

    function getBattleLogPlayerPartyReconstructionSets() {
        const resolved = resolveBattleLogSource();
        if (!resolved.data) {
            return {};
        }

        const sessions = buildBattleLogSessionsFromPayload(resolved.data);
        const reconstructedSets = {};

        sessions.forEach((session) => {
            const party = Array.isArray(session && session.start && session.start.pParty)
                ? session.start.pParty
                : [];

            party.forEach((mon) => {
                const reconstructed = buildBattleLogPartyMonReconstructionSet(mon);
                if (!reconstructed) {
                    return;
                }
                reconstructedSets[reconstructed.speciesName] = reconstructed.setData;
            });
        });

        return reconstructedSets;
    }

    function setViewMode(mode) {
        if (mode === "battle-log" && !isBattleLogEnabledForTitle()) {
            mode = "fragsheet";
        }

        const isBattleLog = mode === "battle-log";
        document.body.classList.toggle("battle-log-mode", isBattleLog);

        $(".view-tab").removeClass("active");
        $(`.view-tab[data-view="${mode}"]`).addClass("active");

        if (isBattleLog) {
            renderBattleLogSplitTabs();
            renderBattleLogView(true);
            return;
        }

        if (window.gridApi && typeof window.gridApi.sizeColumnsToFit === "function") {
            try {
                window.gridApi.sizeColumnsToFit();
            } catch (e) {
                // Grid may not be ready yet.
            }
        }
    }

    function bindUi() {
        if (battleLogUiInitialized) {
            return;
        }
        battleLogUiInitialized = true;

        $(document).on("click", ".view-tab", function () {
            setViewMode($(this).attr("data-view"));
        });

        $(document).on("click", ".battle-log-source-tab", function () {
            setActiveBattleLogSource($(this).attr("data-battle-log-source"), true);
        });

        $(document).on("click", ".battle-session-header", function () {
            const $session = $(this).closest(".battle-session");
            const nextExpanded = !$session.hasClass("expanded");
            $session.toggleClass("expanded", nextExpanded);
            $(this).attr("aria-expanded", nextExpanded ? "true" : "false");
        });

        $(document).on("keydown", ".battle-session-header", function (event) {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                $(this).trigger("click");
            }
        });

        window.addEventListener("storage", function (event) {
            if (!event.key) return;
            if (event.key === BATTLE_LOG_IMPORTANT_TRAINERS_ONLY_KEY) {
                battleLogImportantTrainersOnly = readStoredBoolean(BATTLE_LOG_IMPORTANT_TRAINERS_ONLY_KEY, false);
                syncImportantTrainerToggleUi();
            } else if (
                event.key !== BATTLE_LOG_STORAGE_KEY
                && event.key !== SAVE_FILE_BATTLE_LOG_STORAGE_KEY
                && event.key !== BATTLE_LOG_ACTIVE_SOURCE_KEY
                && event.key !== "customLeads"
            ) {
                return;
            }
            if (event.key === BATTLE_LOG_ACTIVE_SOURCE_KEY) {
                activeBattleLogSource = event.newValue === "save-file" ? "save-file" : "emulator";
            }
            renderBattleLogSourceTabs();
            applyBattleLogTabVisibility();
            if (typeof window.refreshMainPageHeaderState === "function") {
                window.refreshMainPageHeaderState();
            }
            if (document.body.classList.contains("battle-log-mode")) {
                renderBattleLogView(false);
            }
        });

        let lastBattleLogRaw = getBattleLogStorageFingerprint();
        let lastSaveFileBattleLogRaw = localStorage.getItem(SAVE_FILE_BATTLE_LOG_STORAGE_KEY);
        let lastActiveBattleLogSourceRaw = localStorage.getItem(BATTLE_LOG_ACTIVE_SOURCE_KEY);
        let lastCustomLeadsRaw = localStorage.getItem("customLeads");
        let lastSyncLuaRaw = localStorage.getItem("syncLua");
        let lastImportantTrainerOnlyRaw = localStorage.getItem(BATTLE_LOG_IMPORTANT_TRAINERS_ONLY_KEY);
        setInterval(function () {
            const nextBattleLogRaw = getBattleLogStorageFingerprint();
            const nextSaveFileBattleLogRaw = localStorage.getItem(SAVE_FILE_BATTLE_LOG_STORAGE_KEY);
            const nextActiveBattleLogSourceRaw = localStorage.getItem(BATTLE_LOG_ACTIVE_SOURCE_KEY);
            const nextCustomLeadsRaw = localStorage.getItem("customLeads");
            const nextSyncLuaRaw = localStorage.getItem("syncLua");
            const nextImportantTrainerOnlyRaw = localStorage.getItem(BATTLE_LOG_IMPORTANT_TRAINERS_ONLY_KEY);
            const changed =
                nextBattleLogRaw !== lastBattleLogRaw ||
                nextSaveFileBattleLogRaw !== lastSaveFileBattleLogRaw ||
                nextActiveBattleLogSourceRaw !== lastActiveBattleLogSourceRaw ||
                nextCustomLeadsRaw !== lastCustomLeadsRaw ||
                nextSyncLuaRaw !== lastSyncLuaRaw ||
                nextImportantTrainerOnlyRaw !== lastImportantTrainerOnlyRaw;
            if (!changed) return;

            lastBattleLogRaw = nextBattleLogRaw;
            lastSaveFileBattleLogRaw = nextSaveFileBattleLogRaw;
            lastActiveBattleLogSourceRaw = nextActiveBattleLogSourceRaw;
            activeBattleLogSource = nextActiveBattleLogSourceRaw === "save-file" ? "save-file" : "emulator";
            lastCustomLeadsRaw = nextCustomLeadsRaw;
            lastSyncLuaRaw = nextSyncLuaRaw;
            lastImportantTrainerOnlyRaw = nextImportantTrainerOnlyRaw;
            battleLogImportantTrainersOnly = readStoredBoolean(BATTLE_LOG_IMPORTANT_TRAINERS_ONLY_KEY, false);
            syncImportantTrainerToggleUi();
            renderBattleLogSourceTabs();
            applyBattleLogTabVisibility();
            if (typeof window.refreshMainPageHeaderState === "function") {
                window.refreshMainPageHeaderState();
            }

            if (document.body.classList.contains("battle-log-mode")) {
                renderBattleLogView(false);
            }
        }, 2000);

        const syncBattleLogBtn = document.getElementById("sync-battle-log");
        if (syncBattleLogBtn) {
            syncBattleLogBtn.textContent = "Sync";
            syncBattleLogBtn.addEventListener("click", function () {
                syncBattleLogsFromLuaUpdate();
            });
        }

        const battleLogFileInput = document.getElementById("battle-log-file-input");
        const loadBattleLogFileBtn = document.getElementById("load-battle-log-file");
        const downloadEditedBattleLogBtn = document.getElementById("download-edited-battle-log-file");
        const clearSaveFileBattleLogBtn = document.getElementById("clear-save-file-battle-log");
        if (loadBattleLogFileBtn && battleLogFileInput) {
            loadBattleLogFileBtn.addEventListener("click", function () {
                battleLogFileInput.click();
            });
            battleLogFileInput.addEventListener("change", function (event) {
                const file = event && event.target && event.target.files && event.target.files[0]
                    ? event.target.files[0]
                    : null;
                importBattleLogFromAttemptFile(file);
                battleLogFileInput.value = "";
            });
        }
        if (downloadEditedBattleLogBtn) {
            downloadEditedBattleLogBtn.addEventListener("click", function () {
                downloadEditedAttemptFile();
            });
        }
        if (clearSaveFileBattleLogBtn) {
            clearSaveFileBattleLogBtn.addEventListener("click", function () {
                downloadClearedSaveFileBattleLog();
            });
        }

        syncImportantTrainerToggleUi();

        $(document).on("click", ".battle-log-split-tab", function () {
            const next = $(this).attr("data-battle-log-split");
            activeBattleLogSplitFilter = next === "all" ? "all" : parseInt(next, 10);
            renderBattleLogSplitTabs();
            if (document.body.classList.contains("battle-log-mode")) {
                renderBattleLogView(true);
            }
        });

        $(document).on("change", "#battle-log-important-trainers-toggle", function () {
            persistImportantTrainerFilter(!!this.checked);
            syncImportantTrainerToggleUi();
            renderBattleLogView(true);
        });

        $(document).on("change", "#battle-log-edit-mode-toggle", function () {
            battleLogEditModeEnabled = !!this.checked;
            if (document.body.classList.contains("battle-log-mode")) {
                renderBattleLogView(true);
            }
        });

        $(document).on("click", ".battle-team-edit-btn", function (event) {
            event.preventDefault();
            const sessionStartIndex = Number($(this).attr("data-session-start-index"));
            const partyIndex = Number($(this).attr("data-party-index"));
            toggleBattleLogPartyFaint(sessionStartIndex, partyIndex);
        });

        $(document).on("change", ".battle-ko-role-select, .battle-ko-player-select, .battle-ko-enemy-input", function () {
            const $row = $(this).closest(".battle-event-edit-row");
            const sessionStartIndex = Number($row.find(".battle-ko-role-select").attr("data-session-start-index"));
            const rawEventIndex = Number($row.find(".battle-ko-role-select").attr("data-event-index"));
            const role = $row.find(".battle-ko-role-select").val();
            const playerIndex = $row.find(".battle-ko-player-select").val();
            const enemySpecies = $row.find(".battle-ko-enemy-input").val();
            updateBattleLogKoEvent(sessionStartIndex, rawEventIndex, role, playerIndex, enemySpecies);
        });

        $(document).on("click", ".battle-ko-delete-btn", function (event) {
            event.preventDefault();
            const rawEventIndex = Number($(this).attr("data-event-index"));
            removeBattleLogKoEvent(rawEventIndex);
        });

        $(document).on("click", ".battle-ko-add-btn", function (event) {
            event.preventDefault();
            const sessionStartIndex = Number($(this).attr("data-session-start-index"));
            const $container = $(this).closest(".battle-event-add-row");
            const role = $container.find(".battle-ko-add-role").val();
            const playerIndex = $container.find(".battle-ko-add-player").val();
            const enemySpecies = $container.find(".battle-ko-add-enemy").val();
            addBattleLogKoEvent(sessionStartIndex, role, playerIndex, enemySpecies);
        });

        window.renderBattleLogView = renderBattleLogView;
        window.setFragsheetViewMode = setViewMode;
    }

    function initializeBattleLogUi() {
        bindUi();
        logActiveBattleLogRomAdapter("DOMContentLoaded");
        renderBattleLogSourceTabs();
        applyBattleLogTabVisibility();
        updateBattleLogToolbarState();
        syncImportantTrainerToggleUi();
        if (document.getElementById("main-view-tabs")) {
            return;
        }
        if (isBattleLogEnabledForTitle()) {
            setViewMode("battle-log");
        } else {
            setViewMode("fragsheet");
        }
    }

    window.ensureBattleLogUiInitialized = initializeBattleLogUi;
    window.setEmbeddedFragsheetMode = function (mode) {
        initializeBattleLogUi();
        setViewMode(mode);
    };
    window.handleBattleLogSplitHeaderImageError = handleBattleLogSplitHeaderImageError;
    window.isBattleLogEnabledForTitle = isBattleLogEnabledForTitle;
    window.hasSaveFileBattleLogData = hasSaveFileBattleLogData;
    window.isSaveFileBattleLogActive = isSaveFileBattleLogActive;
    window.getSaveFileBattlesBroughtForSpecies = getSaveFileBattlesBroughtForSpecies;
    window.updateSaveFileBattleLog = updateSaveFileBattleLog;
    window.getManualFragTrainerSplitIndex = getManualFragTrainerSplitIndex;
    window.getBattleLogSpeciesBattleCounts = getBattleLogSpeciesBattleCounts;
    window.getBattleLogPlayerPartyReconstructionSets = getBattleLogPlayerPartyReconstructionSets;

    function syncImportantTrainerToggleUi() {
        const toggle = document.getElementById("battle-log-important-trainers-toggle");
        if (!toggle) {
            return;
        }
        toggle.checked = !!battleLogImportantTrainersOnly;
    }

    document.addEventListener("DOMContentLoaded", function () {
        if (!document.getElementById("main-view-tabs")) return initializeBattleLogUi();
        bindUi();
        applyBattleLogTabVisibility();
    });
})();
