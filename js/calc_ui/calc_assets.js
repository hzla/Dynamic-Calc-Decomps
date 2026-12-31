const backupFileCacheKeys = {
    emeraldblitz: "20261219",
    hardlove: "beta-2f51cc49",
    wishywashywhite2redux: "20261219",
    vw: "original-20261101",
    vwplus: "deoxys-defense",
    bw: "deoxys-defense",
    bw2: "deoxys-defense",
    pt: "trainer-forms",
    frd: "hard-1.2.2-r2",
    frdnormal: "20261028",
    null12: "forms-20261026",
    null125: "nulldex-20261201",
    badem: "1.0.9.1",
    pkv5h: "pk-post-ko",
    pknightmare: "pk-post-ko",
    ek: "cf296d42",
    ek2: "508955ac"
};

function getBackupScriptSrc(backupFileName) {
    const cacheKey = backupFileCacheKeys[backupFileName];
    return `./backups/${backupFileName}.js${cacheKey ? `?${cacheKey}` : ""}`;
}

// Fetch the selected local data alongside the rest of the page. Execution
// stays with the existing loader, after game configuration and dev overrides.
function preloadCalcData(params) {
    const source = params.get("data")
    if (!source || params.has("share") || params.get("dev") === "1") return
    if (!Object.hasOwn(SOURCES, source)) return
    const file = backupFiles[SOURCES[source]]
    if (!file) return
    const link = document.createElement("link")
    link.rel = "preload"
    link.as = "script"
    link.href = getBackupScriptSrc(file)
    document.head.appendChild(link)
}

function loadCalcAssets() {
    // External data and dev overrides may change the game after initial setup.
    const dynamic = settings.devMode || isSharedCalc || isNpointSource
    const base = window.baseGame
    const scripts = []
    const reader = (...names) => names.forEach(name => scripts.push("./js/savereaders/" + name))
    if (TITLE === GAIA_TITLE) reader("save_constants/gaia.js?v32")
    if (dynamic || base === "imp" || base === "inc_em") {
        reader("save_constants/em_imp_primary_mons.js?7804d395")
    }
    if (dynamic || base === "inc_em") reader("save_constants/scrambled.js?1007")
    if (dynamic || base === "rad_red") {
        reader("save_constants/radical_red_constants.js?97cd1957",
            "save_constants/radical_red_growth_constants.js",
            "save_constants/radical_red_dex_ability_constants.js?1eae6087",
            "save_constants/radical_red_item_constants.js?a17acd45",
            "save_constants/radical_red_randomizer_constants.js?0768dd70",
            "savereader_radicalred.js?saved-levels1")
    }
    if (dynamic || base === "null") {
        reader("save_constants/null_constants.js?null-za", "save_constants/null125_constants.js?125",
            "savereader_null.js?46e81a73")
    }
    if (dynamic || base === "unbound") {
        reader("save_constants/unbound_2_1_constants.js?20260501a", "savereader_unbound.js?20260501a")
    }
    if (dynamic || base === "heartandsoul") {
        reader("save_constants/heartandsoul_constants.js?20261002",
            "save_constants/heartandsoul_difficult_constants.js?20261002", "savereader_heartandsoul.js?20261002")
    }
    if (dynamic || base === "emerald_blitz") reader("savereader_emerald_blitz.js")
    if (dynamic || base === "g6" || base === "g7" || [6, 7].includes(settings.damageGen)) {
        reader("save_constants/g6_locations.js?25d473e7", "save_constants/g7_locations.js?4eaea746",
            "savereader_g6.js?living-boxes-6", "savereader_g7.js?8eaeb732")
    }
    if (dynamic || window.MoveAiPreviewSettings.canUse()) {
        scripts.push("./js/calc_ui/move_ai_preview/platinum_ai_script.js?3d81529f",
            "./js/calc_ui/move_ai_preview/platinum_ai_damage.js?ab04dc3a",
            "./js/calc_ui/move_ai_preview/platinum_ai_preview_core.js?4a44534c",
            "./js/calc_ui/move_ai_preview/platinum_ai_preview_state.js?b4285953")
    }
    // These classic scripts capture their tables at evaluation time.
    return Promise.all(scripts.map(src => loadCalcScript(src, true).catch(error => {
        console.error("Optional calculator asset unavailable:", error)
    })))
}
