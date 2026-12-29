// Functions managing UI for right side player box

var BOX_SORT_DEFAULT_KEY = "species_name"
var BOX_SORT_DEFAULT_DIRECTION = "asc"
var BOX_SORT_STORAGE_KEY = "boxSortKey"
var BOX_SORT_DIRECTION_STORAGE_KEY = "boxSortDirection"
var BOX_SORT_STAT_MODE_STORAGE_KEY = "boxSortStatMode"
var BOX_SORT_ALLOWED_KEYS = {
    species_name: true,
    species_id: true,
    bst: true,
    hp: true,
    atk: true,
    def: true,
    spa: true,
    spd: true,
    spe: true,
    damage_dealt: true,
    damage_taken: true
}
var BOX_SORT_STATE = {
    key: BOX_SORT_DEFAULT_KEY,
    direction: BOX_SORT_DEFAULT_DIRECTION,
    // Stat sorts compare the species' base stat or the box Pokemon's actual ("raw") stat.
    statMode: "base"
}
var BOX_SORT_LABELS = {
    bst: "BST",
    hp: "HP",
    atk: "Atk",
    def: "Def",
    spa: "SpA",
    spd: "SpD",
    spe: "Spe"
}
var BOX_RAW_STAT_CACHE = {}
var BOX_STAT_KEY_MAP = {
    hp: "hp",
    atk: "at",
    def: "df",
    spa: "sa",
    spd: "sd",
    spe: "sp"
}
var BOX_DAMAGE_SORT_KEYS = {
    damage_dealt: true,
    damage_taken: true
}
// Metrics per matchup fingerprint. The box and the enemy preview each have their own fingerprint, so a few are kept:
// with one slot, refreshing one threw away the other's results every time.
var BOX_MATCHUP_METRICS_CACHE = {
    order: [],
    byFingerprint: {}
}
var BOX_MATCHUP_CACHE_LIMIT = 6

function getBoxMatchupMetricsBucket(fingerprint) {
    var bucket = BOX_MATCHUP_METRICS_CACHE.byFingerprint[fingerprint]
    if (bucket) {
        return bucket
    }
    bucket = BOX_MATCHUP_METRICS_CACHE.byFingerprint[fingerprint] = {}
    BOX_MATCHUP_METRICS_CACHE.order.push(fingerprint)
    while (BOX_MATCHUP_METRICS_CACHE.order.length > BOX_MATCHUP_CACHE_LIMIT) {
        delete BOX_MATCHUP_METRICS_CACHE.byFingerprint[BOX_MATCHUP_METRICS_CACHE.order.shift()]
    }
    return bucket
}
var BOX_MATCHUP_HIGHLIGHT_CLASSES = 'faster killer defender ohko mb-ohko ohkod mb-ohkod'
var ENEMY_PREVIEW_BOX_FILTER_STORAGE_KEY = 'enemyPreviewBoxrolls'
var PARTY_PREVIEW_OVERRIDE_SLOTS = null
var IMPORT_PARTY_PREVIEW_PRESERVATION_DEPTH = 0
var IMPORT_PARTY_PREVIEW_SNAPSHOT = null
var BOX_FILTER_TOGGLE_ABILITY_ON_WHITELIST = [
    'Slow Start',
    'Bull Rush',
    'Quill Rush',
    'Dauntless Shield',
    'Intrepid Sword',
    'Download'
]
var BOX_FILTER_TOGGLE_ABILITIES = [
    'Electromorphosis',
    'Flash Fire',
    'Intimidate',
    'Minus',
    'Plus',
    'Slow Start',
    'Unburden',
    'Stakeout',
    'Teraform Zero',
    'Bull Rush',
    'Quill Rush',
    'Illusion',
    'Dauntless Shield',
    'Intrepid Sword',
    'Download',
    'Imposter'
]

function clonePartyPreviewSetData(setData) {
    if (!setData || typeof setData !== "object") {
        return null
    }
    if (typeof structuredClone === "function") {
        return structuredClone(setData)
    }
    return JSON.parse(JSON.stringify(setData))
}

function clearPartyPreviewSlotOverrides() {
    PARTY_PREVIEW_OVERRIDE_SLOTS = null
}

function getPartyPreviewSlotOverride(speciesName, slotIndex) {
    if (!Array.isArray(PARTY_PREVIEW_OVERRIDE_SLOTS)) {
        return null
    }
    var slotOverride = PARTY_PREVIEW_OVERRIDE_SLOTS[slotIndex]
    if (!slotOverride || slotOverride.speciesName !== speciesName) {
        return null
    }
    return slotOverride.setData || null
}

function capturePartyPreviewSnapshot() {
    var speciesList = Array.isArray(currentParty) ? currentParty.slice() : []
    var previewSlots = speciesList.map(function(speciesName, slotIndex) {
        var setData = getPartyPreviewSlotOverride(speciesName, slotIndex)
        if (!setData && setdex && setdex[speciesName] && setdex[speciesName]["My Box"]) {
            setData = setdex[speciesName]["My Box"]
        }
        return {
            speciesName: speciesName,
            setData: clonePartyPreviewSetData(setData)
        }
    })
    return {
        speciesList: speciesList,
        previewSlots: previewSlots
    }
}

if (typeof localStorage !== "undefined" && typeof localStorage[ENEMY_PREVIEW_BOX_FILTER_STORAGE_KEY] === "undefined") {
    localStorage[ENEMY_PREVIEW_BOX_FILTER_STORAGE_KEY] = '0'
}

function shouldHidePrevosDead() {
    return typeof localStorage !== "undefined" && localStorage.hidePrevos == '1'
}

function restorePartyPreviewSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.speciesList)) {
        return
    }
    currentParty = snapshot.speciesList.slice()
    localStorage.currentParty = currentParty.join(",")
    PARTY_PREVIEW_OVERRIDE_SLOTS = Array.isArray(snapshot.previewSlots)
        ? snapshot.previewSlots.map(function(slotOverride) {
            return {
                speciesName: slotOverride.speciesName,
                setData: clonePartyPreviewSetData(slotOverride.setData)
            }
        })
        : null
    if (typeof displayParty === "function") {
        displayParty()
    }
}

function runWithImportPartyPreviewPolicy(operation) {
    if (typeof operation !== "function") {
        return
    }
    var shouldPreservePreview = typeof shouldImportPartyPreview === "function"
        ? !shouldImportPartyPreview()
        : false
    if (!shouldPreservePreview) {
        clearPartyPreviewSlotOverrides()
        return operation()
    }

    var isOutermostImport = IMPORT_PARTY_PREVIEW_PRESERVATION_DEPTH === 0
    if (isOutermostImport) {
        IMPORT_PARTY_PREVIEW_SNAPSHOT = capturePartyPreviewSnapshot()
    }
    IMPORT_PARTY_PREVIEW_PRESERVATION_DEPTH += 1

    try {
        return operation()
    } finally {
        IMPORT_PARTY_PREVIEW_PRESERVATION_DEPTH -= 1
        if (isOutermostImport) {
            restorePartyPreviewSnapshot(IMPORT_PARTY_PREVIEW_SNAPSHOT)
            IMPORT_PARTY_PREVIEW_SNAPSHOT = null
        }
    }
}

function isDamageBoxSortKey(sortKey) {
    return Boolean(BOX_DAMAGE_SORT_KEYS[sortKey])
}

function getSavedBoxSortKey() {
    var savedKey = localStorage.getItem(BOX_SORT_STORAGE_KEY)
    if (savedKey && BOX_SORT_ALLOWED_KEYS[savedKey]) {
        return savedKey
    }
    return BOX_SORT_DEFAULT_KEY
}

function getSavedBoxSortDirection() {
    var savedDirection = localStorage.getItem(BOX_SORT_DIRECTION_STORAGE_KEY)
    return savedDirection == "desc" ? "desc" : BOX_SORT_DEFAULT_DIRECTION
}

function getSavedBoxSortStatMode() {
    return localStorage.getItem(BOX_SORT_STAT_MODE_STORAGE_KEY) == "raw" ? "raw" : "base"
}

function persistBoxSortState() {
    localStorage.setItem(BOX_SORT_STORAGE_KEY, BOX_SORT_STATE.key)
    localStorage.setItem(BOX_SORT_DIRECTION_STORAGE_KEY, BOX_SORT_STATE.direction)
    localStorage.setItem(BOX_SORT_STAT_MODE_STORAGE_KEY, BOX_SORT_STATE.statMode)
}

BOX_SORT_STATE.key = getSavedBoxSortKey()
BOX_SORT_STATE.direction = getSavedBoxSortDirection()
BOX_SORT_STATE.statMode = getSavedBoxSortStatMode()

function isBoxStatSortKey(sortKey) {
    return Boolean(BOX_STAT_KEY_MAP[sortKey])
}

// A search that is only a whole number highlights Pokemon whose sorted stat or BST is at least that number.
function getBoxStatSearchThreshold(searchString) {
    var trimmed = String(searchString || "").trim()
    if (!/^\d+$/.test(trimmed) || !(BOX_SORT_STATE.key == "bst" || isBoxStatSortKey(BOX_SORT_STATE.key))) {
        return null
    }
    return Number(trimmed)
}

function boxSetMeetsStatThreshold(setId, threshold) {
    var value = getBoxSortMetricValue(BOX_SORT_STATE.key, setId)
    return value != null && Number(value) >= threshold
}

function getBoxSearchPlaceholder() {
    var label = BOX_SORT_LABELS[BOX_SORT_STATE.key]
    if (!label) {
        return "Search name, learnset, ability, etc."
    }
    var statLabel = isBoxStatSortKey(BOX_SORT_STATE.key) && BOX_SORT_STATE.statMode == "raw" ? `raw ${label}` : label
    return `Search, or a minimum ${statLabel}`
}

// The box Pokemon's actual stats at its level, from the same Pokemon the damage calc builds.
function getBoxRawStats(setId) {
    var speciesName = getBoxSpeciesNameFromSetId(setId)
    var setName = String(setId || "").slice(String(setId || "").indexOf("(") + 1, String(setId || "").lastIndexOf(")"))
    var set = typeof setdex !== "undefined" && setdex[speciesName] ? setdex[speciesName][setName] : null
    var cacheKey = `${typeof gen !== "undefined" ? gen : ""}|${JSON.stringify(set || null)}`
    var cached = BOX_RAW_STAT_CACHE[setId]
    if (cached && cached.key === cacheKey) {
        return cached.stats
    }
    var stats = null
    try {
        var mon = set ? createPokemon(setId) : null
        stats = mon && mon.rawStats ? Object.assign({}, mon.rawStats) : null
    } catch (error) {
        console.warn("Could not work out raw stats for box Pokemon", { setId: setId, error: error })
    }
    BOX_RAW_STAT_CACHE[setId] = { key: cacheKey, stats: stats }
    return stats
}

function findBoxPokemonBySetId(root, setId) {
    return $(root).find('.trainer-pok').filter(function() {
        return $(this).attr('data-id') == setId
    })
}

function findBoxSortCardsBySetId(root, setId) {
    return $(root).find('.box-sort-card').filter(function() {
        return $(this).attr('data-set-id') == setId
    })
}

function getBoxFilterToggleAbilities() {
    var toggleAbilities = BOX_FILTER_TOGGLE_ABILITIES.slice()
    if (typeof TITLE === "string" && TITLE.includes(" Null")) {
        toggleAbilities.push("Illuminate")
        toggleAbilities.push("Protean")
    }
    return toggleAbilities
}

function shouldBoxFilterAbilityStartOn(ability) {
    if (!ability || getBoxFilterToggleAbilities().indexOf(ability) < 0) {
        return true
    }
    return BOX_FILTER_TOGGLE_ABILITY_ON_WHITELIST.indexOf(ability) >= 0
}

function normalizeBoxAbilityForCalc(pokemon) {
    if (pokemon && !shouldBoxFilterAbilityStartOn(pokemon.ability)) {
        pokemon.abilityOn = false
    }
    return pokemon
}

function getBoxSpeciesNameFromSetId(setId) {
    return String(setId || "").split(" (")[0]
}

function getBoxSpeciesBaseStats(speciesName) {
    var speciesData = (pokedex && pokedex[speciesName]) || {}
    var baseStats = speciesData.baseStats || speciesData.bs || {}
    return {
        hp: Number(baseStats.hp) || 0,
        at: Number(baseStats.atk != null ? baseStats.atk : baseStats.at) || 0,
        df: Number(baseStats.def != null ? baseStats.def : baseStats.df) || 0,
        sa: Number(baseStats.spa != null ? baseStats.spa : baseStats.sa) || 0,
        sd: Number(baseStats.spd != null ? baseStats.spd : baseStats.sd) || 0,
        sp: Number(baseStats.spe != null ? baseStats.spe : baseStats.sp) || 0
    }
}

function getBoxSpeciesId(speciesName) {
    if (Array.isArray(window.nullMons)) {
        var index = window.nullMons.indexOf(speciesName)
        if (index >= 0) {
            return index + 1
        }
    }
    return Number.MAX_SAFE_INTEGER
}

function getBoxSearchRowShouldDisplay() {
    return $('.player-poks .trainer-pok.left-side, .player-megas .trainer-pok.left-side').length > 0
}

function isFeaturedBoxSortKey(sortKey) {
    return !["species_name", "species_id"].includes(sortKey)
}

function syncBoxSortControls() {
    $('#search-row').css('display', getBoxSearchRowShouldDisplay() ? 'flex' : 'none')
    $('#box-sort-select').val(BOX_SORT_STATE.key)
    var showsStatMode = isBoxStatSortKey(BOX_SORT_STATE.key)
    $('#box-stat-mode').val(BOX_SORT_STATE.statMode).prop('hidden', !showsStatMode)
    $('#search-row').toggleClass('has-stat-mode', showsStatMode)
    $('#search-box').attr('placeholder', getBoxSearchPlaceholder())
    var isAscending = BOX_SORT_STATE.direction !== "desc"
    $('#box-sort-direction')
        .text(isAscending ? '↑' : '↓')
        .toggleClass('desc', !isAscending)
        .attr('title', isAscending ? 'Ascending' : 'Descending')
        .attr('aria-label', `Toggle ${isAscending ? 'descending' : 'ascending'} sort`)
    if (typeof syncMobileBoxShortcutLevelCap === "function") {
        syncMobileBoxShortcutLevelCap()
    }
}

function setBoxSortState(nextKey, nextDirection) {
    if (nextKey) {
        BOX_SORT_STATE.key = nextKey
    }
    if (nextDirection) {
        BOX_SORT_STATE.direction = nextDirection
    }
    persistBoxSortState()
    syncBoxSortControls()
}

function setBoxSortStatMode(nextMode) {
    BOX_SORT_STATE.statMode = nextMode == "raw" ? "raw" : "base"
    persistBoxSortState()
    syncBoxSortControls()
}

function toggleBoxSortDirection() {
    BOX_SORT_STATE.direction = BOX_SORT_STATE.direction === "desc" ? "asc" : "desc"
    persistBoxSortState()
    syncBoxSortControls()
}

function getBoxInputFingerprint(selector) {
    return $(selector).find('input, select').map(function() {
        var key = this.id || this.name || this.className || this.tagName
        var type = (this.type || "").toLowerCase()
        var value = (type == "checkbox" || type == "radio") ? String(this.checked) : String($(this).val())
        return `${key}:${value}`
    }).get().join("|")
}

// Everything on the page that changes a box matchup: both panels, the field, and the speed badge and opening
// conditions wherever they sit.
function getBoxMatchupInputsFingerprint() {
    return [
        localStorage.customsets || "",
        String(settings && settings.damageGen),
        String($('#filter-move').val() || ""),
        String($('#adv-boxrolls').prop('checked')),
        String($('#SpeL').prop('checked')),
        getBoxInputFingerprint('#p1'),
        getBoxInputFingerprint('#p2'),
        getBoxInputFingerprint('.field-info'),
        getBoxInputFingerprint('#pokeweb-opening-global, #pokeweb-opening-side-l, #pokeweb-opening-side-r')
    ].join("::")
}

function getBoxMatchupContextOptions() {
    var opponentInfo = $("#p2")
    if (!opponentInfo.length) {
        return null
    }

    var opponent = normalizeBoxAbilityForCalc(createPokemon(opponentInfo))
    if (!opponent || !Array.isArray(opponent.types) || !opponent.types[0]) {
        return null
    }

    var p1field = createField()
    var p2field = p1field.clone().swap()
    var opponentCurrentHp = Number($('#p2').find('#currentHpL1').val())
    if (!opponentCurrentHp) {
        opponentCurrentHp = Number(opponent.originalCurHP) || 0
    }

    var totalStats = $('.total.totalMod')
    var opponentSpeed = parseInt(totalStats[1] && totalStats[1].innerHTML, 10)
    if (!Number.isFinite(opponentSpeed)) {
        opponentSpeed = Number(opponent.rawStats && opponent.rawStats.spe) || 0
    }

    return {
        fingerprint: [
            "box",
            $('.opposing.set-selector').first().val() || "",
            getBoxMatchupInputsFingerprint()
        ].join("::"),
        opponent: opponent,
        opponentIsPlayer: false,
        p1field: p1field,
        p2field: p2field,
        opponentCurrentHp: opponentCurrentHp,
        opponentSpeed: opponentSpeed,
        selectedMoveIndex: $('#filter-move option:selected').index(),
        advBoxrollsEnabled: $('#adv-boxrolls').prop('checked'),
        dealtMinRoll: $("#min-dealt").val(),
        takenMaxRoll: $("#max-taken").val()
    }
}

function getSelectedFilterMoveIndexForPokemon(pokemon) {
    var selectedMove = $('#filter-move').val()
    if (!selectedMove || selectedMove == "All Moves" || !pokemon || !Array.isArray(pokemon.moves)) {
        return 0
    }

    for (var i = 0; i < pokemon.moves.length; i++) {
        var move = pokemon.moves[i]
        if (!move) {
            continue
        }
        if (move.name == selectedMove || move.originalName == selectedMove) {
            return i + 1
        }
    }

    return 0
}

function getEnemyPreviewBoxMatchupContextOptions() {
    var playerInfo = $("#p1")
    if (!playerInfo.length) {
        return null
    }

    var player = normalizeBoxAbilityForCalc(createPokemon(playerInfo))
    if (!player || !Array.isArray(player.types) || !player.types[0]) {
        return null
    }

    var playerField = createField()
    var enemyField = playerField.clone().swap()
    var playerCurrentHp = Number(playerInfo.find('#currentHpL1').val())
    if (!playerCurrentHp) {
        playerCurrentHp = Number(player.originalCurHP) || 0
    }

    var totalStats = $('.total.totalMod')
    var playerSpeed = parseInt(totalStats[0] && totalStats[0].innerHTML, 10)
    if (!Number.isFinite(playerSpeed)) {
        playerSpeed = Number(player.rawStats && player.rawStats.spe) || 0
    }

    return {
        fingerprint: [
            "enemy-preview",
            $('.player.set-selector').first().val() || "",
            getBoxMatchupInputsFingerprint()
        ].join("::"),
        opponent: player,
        opponentIsPlayer: true,
        p1field: enemyField,
        p2field: playerField,
        opponentCurrentHp: playerCurrentHp,
        opponentSpeed: playerSpeed,
        selectedMoveIndex: getSelectedFilterMoveIndexForPokemon(player),
        advBoxrollsEnabled: $('#adv-boxrolls').prop('checked'),
        dealtMinRoll: $("#min-dealt").val(),
        takenMaxRoll: $("#max-taken").val()
    }
}

function isBoxFilterVisible() {
    return $('#player-poks-filter:visible').length > 0
}

function isEnemyPreviewBoxFilterEnabled() {
    return isBoxFilterVisible() && localStorage[ENEMY_PREVIEW_BOX_FILTER_STORAGE_KEY] == '1'
}

function clearEnemyPreviewBoxHighlights() {
    $('.opposing.trainer-pok-list .trainer-pok.right-side').removeClass(BOX_MATCHUP_HIGHLIGHT_CLASSES)
}

function applyBoxMatchupHighlightClasses(target, metrics) {
    var element = $(target)
    if (!metrics) {
        return
    }

    if (metrics.faster) {
        element.addClass('faster')
    }
    if (metrics.killer) {
        element.addClass('killer')
    }
    if (metrics.ohko) {
        element.addClass('ohko')
    } else if (metrics.mbOhko) {
        element.addClass('mb-ohko')
    }
    if (metrics.defender) {
        element.addClass('defender')
    }
    if (metrics.ohkod) {
        element.addClass('ohkod')
    } else if (metrics.mbOhkod) {
        element.addClass('mb-ohkod')
    }
}

function syncEnemyPreviewBoxFilterToggle() {
    var showToggle = isBoxFilterVisible()
    var row = $('#enemy-preview-boxroll-row')
    var toggle = $('#enemy-preview-boxrolls')

    row.css('display', showToggle ? 'flex' : 'none')
    toggle.prop('checked', localStorage[ENEMY_PREVIEW_BOX_FILTER_STORAGE_KEY] == '1')

    if (!showToggle) {
        clearEnemyPreviewBoxHighlights()
    }
}

function refreshEnemyPreviewBoxFilters() {
    syncEnemyPreviewBoxFilterToggle()
    clearEnemyPreviewBoxHighlights()

    if (!isEnemyPreviewBoxFilterEnabled()) {
        return
    }

    var contextOptions = getEnemyPreviewBoxMatchupContextOptions()
    if (!contextOptions) {
        return
    }

    $('.opposing.trainer-pok-list .trainer-pok.right-side').each(function() {
        var setId = $(this).attr('data-id')
        if (!setId) {
            return
        }
        var metrics = getSafeBoxMatchupMetrics(setId, contextOptions)
        applyBoxMatchupHighlightClasses(this, metrics)
    })
}

function refreshEnemyPreviewBoxFiltersSafely() {
    try {
        refreshEnemyPreviewBoxFilters()
    } catch (error) {
        console.warn("Enemy preview matchup refresh failed", error)
        clearEnemyPreviewBoxHighlights()
    }
}

// The speed the calc's panel would show for this Pokémon in this matchup: the calc's final speed (stat stages, item,
// ability, status, Tailwind, weather), then the player's speed badge and Mistralton's airborne boost, which
// performCalculations adds on top. Both sides of a box matchup go through here, so a -1 Speed foe or a Scarf
// changes the borders the same way it changes the panel.
function getBoxMatchupSpeed(pokemon, resultPokemon, isPlayerSide) {
    var source = resultPokemon && resultPokemon.stats ? resultPokemon : pokemon
    var speed = Number(resultPokemon && resultPokemon.stats && resultPokemon.stats.spe)
    if (!Number.isFinite(speed)) {
        speed = Number(pokemon && pokemon.stats && pokemon.stats.spe)
    }
    if (!Number.isFinite(speed)) {
        speed = Number(pokemon && pokemon.rawStats && pokemon.rawStats.spe) || 0
    }

    if (isPlayerSide && $('#SpeL').prop('checked')) {
        speed = Math.floor(speed * 1.1)
    }
    if ($('#mistralton').prop('checked') && typeof isAirborne === "function" && source && typeof source.hasItem === "function" && isAirborne(source)) {
        speed = Math.floor(speed * 1.5)
    }

    return speed
}

function getMinimumBoxMoveHits(moveData, attacker) {
    if (!moveData || !moveData.multihit) {
        return 1
    }
    if (typeof moveData.multihit === "number") {
        return moveData.multihit
    }
    if (!Array.isArray(moveData.multihit)) {
        return 1
    }
    if (attacker && attacker.ability == "Skill Link") {
        return moveData.multihit[1]
    }
    if (attacker && attacker.item == "Loaded Dice") {
        return Math.min(moveData.multihit[1], 4)
    }
    return moveData.multihit[0]
}

function getMaximumBoxMoveHits(moveData) {
    if (!moveData || !moveData.multihit) {
        return 1
    }
    if (typeof moveData.multihit === "number") {
        return moveData.multihit
    }
    if (!Array.isArray(moveData.multihit)) {
        return 1
    }
    return moveData.multihit[moveData.multihit.length - 1]
}

function expandBoxDamageRolls(damage, moveName, attacker, requireSkillLink, useMinimumHits) {
    if (!Array.isArray(damage)) {
        return []
    }

    var expanded = Array.isArray(damage[0]) ? damage.map(function(row) {
        return Array.isArray(row) ? row.slice() : row
    }) : damage.slice()
    var moveData = moves && moves[moveName] ? moves[moveName] : null
    if (!moveData || !moveData.multihit) {
        return normalize_damage(expanded)
    }

    if (requireSkillLink && (!attacker || attacker.ability != "Skill Link")) {
        if (useMinimumHits) {
            expanded = expanded.slice(0, getMinimumBoxMoveHits(moveData, attacker))
        }
        return normalize_damage(expanded)
    }

    var targetHits = useMinimumHits ? getMinimumBoxMoveHits(moveData, attacker) : getMaximumBoxMoveHits(moveData)
    while (expanded.length < targetHits) {
        expanded.push(Array.isArray(expanded[0]) ? expanded[0].slice() : expanded[0])
    }
    if (useMinimumHits && expanded.length > targetHits) {
        expanded = expanded.slice(0, targetHits)
    }
    return normalize_damage(expanded)
}

function formatBoxDamagePercent(value) {
    if (!Number.isFinite(value)) {
        return "--"
    }
    return `${value.toFixed(1)}%`
}

function getBoxSortMetricValue(sortKey, setId) {
    var speciesName = getBoxSpeciesNameFromSetId(setId)
    var baseStats = getBoxSpeciesBaseStats(speciesName)

    if (sortKey == "species_name") {
        return speciesName
    }

    if (sortKey == "species_id") {
        return getBoxSpeciesId(speciesName)
    }

    if (sortKey == "bst") {
        return baseStats.hp + baseStats.at + baseStats.df + baseStats.sa + baseStats.sd + baseStats.sp
    }

    var statKey = BOX_STAT_KEY_MAP[sortKey]
    if (statKey) {
        if (BOX_SORT_STATE.statMode == "raw") {
            var rawStats = getBoxRawStats(setId)
            return rawStats && Number.isFinite(Number(rawStats[sortKey])) ? Number(rawStats[sortKey]) : null
        }
        return baseStats[statKey] || 0
    }

    if (isDamageBoxSortKey(sortKey)) {
        var metrics = getSafeBoxMatchupMetrics(setId)
        if (sortKey == "damage_dealt") {
            return Number.isFinite(metrics.bestMinDealtPercent) ? metrics.bestMinDealtPercent : null
        }
        return Number.isFinite(metrics.worstMaxTakenPercent) ? metrics.worstMaxTakenPercent : null
    }

    return speciesName
}

function buildBoxSortValueMap(setIds, sortKey, contextOptions) {
    var valueMap = {}
    var safeSetIds = Array.isArray(setIds) ? setIds : []

    if (!safeSetIds.length) {
        return valueMap
    }

    if (isDamageBoxSortKey(sortKey)) {
        for (var i = 0; i < safeSetIds.length; i++) {
            var damageSetId = safeSetIds[i]
            var metrics = getSafeBoxMatchupMetrics(damageSetId, contextOptions)
            valueMap[damageSetId] = sortKey == "damage_dealt"
                ? (Number.isFinite(metrics.bestMinDealtPercent) ? metrics.bestMinDealtPercent : null)
                : (Number.isFinite(metrics.worstMaxTakenPercent) ? metrics.worstMaxTakenPercent : null)
        }
        return valueMap
    }

    for (var j = 0; j < safeSetIds.length; j++) {
        var setId = safeSetIds[j]
        valueMap[setId] = getBoxSortMetricValue(sortKey, setId)
    }

    return valueMap
}

function compareBoxSortValues(leftValue, rightValue) {
    if (leftValue == null && rightValue == null) {
        return 0
    }
    if (leftValue == null) {
        return 1
    }
    if (rightValue == null) {
        return -1
    }

    if (typeof leftValue === "string" || typeof rightValue === "string") {
        var stringDiff = String(leftValue).localeCompare(String(rightValue))
        return BOX_SORT_STATE.direction === "desc" ? -stringDiff : stringDiff
    }

    var numericDiff = Number(leftValue) - Number(rightValue)
    return BOX_SORT_STATE.direction === "desc" ? -numericDiff : numericDiff
}

function applyCurrentBoxSort(selector, sortValueMap) {
    var container = $(selector)
    var mons = container.children('.box-sort-card').get()

    mons.sort(function(leftNode, rightNode) {
        var leftSetId = leftNode.getAttribute('data-set-id')
        var rightSetId = rightNode.getAttribute('data-set-id')
        var leftValue = sortValueMap && Object.prototype.hasOwnProperty.call(sortValueMap, leftSetId)
            ? sortValueMap[leftSetId]
            : getBoxSortMetricValue(BOX_SORT_STATE.key, leftSetId)
        var rightValue = sortValueMap && Object.prototype.hasOwnProperty.call(sortValueMap, rightSetId)
            ? sortValueMap[rightSetId]
            : getBoxSortMetricValue(BOX_SORT_STATE.key, rightSetId)
        var diff = compareBoxSortValues(
            leftValue,
            rightValue
        )

        if (diff !== 0) {
            return diff
        }

        return getBoxSpeciesNameFromSetId(leftSetId).localeCompare(getBoxSpeciesNameFromSetId(rightSetId))
    })

    $(mons).detach().appendTo(container)
}

function formatFeaturedSortValue(sortKey, value) {
    if (value == null || !Number.isFinite(Number(value))) {
        return "--"
    }

    if (sortKey == "damage_dealt") {
        return `${Number(value).toFixed(1)}%`
    }
    if (sortKey == "damage_taken") {
        return `${Number(value).toFixed(1)}%`
    }
    return `${Math.round(Number(value))}`
}

function createFallbackBoxMatchupMetrics(setId) {
    return {
        setId: setId,
        speciesName: getBoxSpeciesNameFromSetId(setId),
        speed: 0,
        bestMinDealtPercent: null,
        bestMinDealtMove: "",
        worstMaxTakenPercent: null,
        worstMaxTakenMove: "",
        faster: false,
        killer: false,
        defender: false,
        ohko: false,
        mbOhko: false,
        ohkod: false,
        mbOhkod: false
    }
}

// How many tiles the box's first row holds at its current width (6 while the box isn't laid out, as on another tab).
function getBoxFirstRowCount(container) {
    var element = container[0]
    if (!element || element.offsetParent === null) {
        return 6
    }
    var firstTop = null
    var count = 0
    container.children('.box-sort-card').each(function() {
        if (this.offsetParent === null) {
            return
        }
        if (firstTop === null) {
            firstTop = this.offsetTop
        }
        if (Math.abs(this.offsetTop - firstTop) > 2) {
            return false
        }
        count += 1
    })
    return count || 6
}

function updateFeaturedBoxResults(selector, sortValueMap) {
    var container = $(selector)
    var cards = container.children('.box-sort-card')
    cards.removeClass('featured')
    cards.find('.box-sort-metric').text('')

    if (!isFeaturedBoxSortKey(BOX_SORT_STATE.key)) {
        container.removeAttr('data-featured-count')
        return
    }

    // Every tile in the first row shows its value, however many tiles the row fits.
    var featuredCount = getBoxFirstRowCount(container)
    container.attr('data-featured-count', featuredCount)
    cards.filter(function() { return this.style.display !== 'none' }).slice(0, featuredCount).each(function() {
        var setId = $(this).attr('data-set-id')
        var sortValue = sortValueMap && Object.prototype.hasOwnProperty.call(sortValueMap, setId)
            ? sortValueMap[setId]
            : getBoxSortMetricValue(BOX_SORT_STATE.key, setId)
        $(this)
            .addClass('featured')
            .find('.box-sort-metric')
            .text(formatFeaturedSortValue(BOX_SORT_STATE.key, sortValue))
    })
}

function getBoxMatchupMetrics(setId, options) {
    options = options || getBoxMatchupContextOptions()
    var speciesName = getBoxSpeciesNameFromSetId(setId)
    var fallbackMetrics = createFallbackBoxMatchupMetrics(setId)

    if (!options) {
        return fallbackMetrics
    }

    var cachedMetrics = getBoxMatchupMetricsBucket(options.fingerprint)
    if (cachedMetrics[setId]) {
        return cachedMetrics[setId]
    }

    var mon = normalizeBoxAbilityForCalc(createPokemon(setId))
    if (!mon || !Array.isArray(mon.types) || !mon.types[0]) {
        cachedMetrics[setId] = fallbackMetrics
        return fallbackMetrics
    }

    var monHp = Number(mon.originalCurHP) || 0
    var dealtMinRoll = options.dealtMinRoll === "" ? 10000 : Number(options.dealtMinRoll)
    var takenMaxRoll = options.takenMaxRoll === "" ? -1 : Number(options.takenMaxRoll)
    var useDefaultColors = dealtMinRoll == 10000 && takenMaxRoll == -1 && options.advBoxrollsEnabled
    var results = calculateAllMoves(settings.damageGen, options.opponent, options.p2field, mon, options.p1field, false)
    var opposingResults = results[0] || []
    var playerResults = results[1] || []
    var monSpeed = getBoxMatchupSpeed(mon, playerResults[0] && playerResults[0].attacker, !options.opponentIsPlayer)
    var opponentSpeed = opposingResults[0] && opposingResults[0].attacker
        ? getBoxMatchupSpeed(options.opponent, opposingResults[0].attacker, !!options.opponentIsPlayer)
        : options.opponentSpeed
    var matchingMoveCount = 0
    var hasUnsafeTakenMove = false
    var metrics = {
        setId: setId,
        speciesName: speciesName,
        speed: monSpeed,
        bestMinDealtPercent: null,
        bestMinDealtMove: "",
        worstMaxTakenPercent: null,
        worstMaxTakenMove: "",
        opponentSpeed: opponentSpeed,
        faster: monSpeed > opponentSpeed,
        killer: false,
        defender: false,
        ohko: false,
        mbOhko: false,
        ohkod: false,
        mbOhkod: false
    }

    for (var j = 0; j < 4; j++) {
        if (playerResults[j]) {
            var playerMoveName = playerResults[j].move.originalName || playerResults[j].move.name
            var playerDamage = expandBoxDamageRolls(playerResults[j].damage, playerResults[j].move.name, playerResults[j].attacker, true, true)
            if (playerDamage.length) {
                var minDealtPercent = options.opponentCurrentHp > 0 ? (playerDamage[0] / options.opponentCurrentHp) * 100 : null
                if (!Number.isFinite(metrics.bestMinDealtPercent) || minDealtPercent > metrics.bestMinDealtPercent) {
                    metrics.bestMinDealtPercent = minDealtPercent
                    metrics.bestMinDealtMove = playerMoveName
                }
                if (can_kill(playerDamage, options.opponentCurrentHp * dealtMinRoll / 100)) {
                    metrics.killer = true
                }
                if (useDefaultColors) {
                    if (can_kill(playerDamage, options.opponentCurrentHp)) {
                        metrics.ohko = true
                    } else if (kill_count > 0) {
                        metrics.mbOhko = true
                    }
                }
            }
        }

        if (!opposingResults[j]) {
            continue
        }

        var matchesSelectedMove = options.selectedMoveIndex == 0 || j == options.selectedMoveIndex - 1
        if (!matchesSelectedMove) {
            continue
        }

        matchingMoveCount += 1
        var opposingMoveName = opposingResults[j].move.originalName || opposingResults[j].move.name
        var opposingDamage = expandBoxDamageRolls(opposingResults[j].damage, opposingResults[j].move.name, opposingResults[j].attacker, false)
        if (!opposingDamage.length) {
            continue
        }

        var maxTakenPercent = monHp > 0 ? (opposingDamage[opposingDamage.length - 1] / monHp) * 100 : null
        if (matchesSelectedMove && (!Number.isFinite(metrics.worstMaxTakenPercent) || maxTakenPercent > metrics.worstMaxTakenPercent)) {
            metrics.worstMaxTakenPercent = maxTakenPercent
            metrics.worstMaxTakenMove = opposingMoveName
        }

        if (can_topkill(opposingDamage, monHp * takenMaxRoll / 100)) {
            hasUnsafeTakenMove = true
        }
        if (useDefaultColors) {
            can_topkill(opposingDamage, monHp)
            if (kill_count >= 16) {
                metrics.ohkod = true
            } else if (kill_count > 0) {
                metrics.mbOhkod = true
            }
        }
    }

    if (matchingMoveCount > 0 && !hasUnsafeTakenMove) {
        metrics.defender = true
    }

    cachedMetrics[setId] = metrics
    return metrics
}

function getSafeBoxMatchupMetrics(setId, options) {
    try {
        return getBoxMatchupMetrics(setId, options)
    } catch (error) {
        console.warn("Skipping box matchup metrics after calculation error", {
            setId: setId,
            error: error
        })
        return createFallbackBoxMatchupMetrics(setId)
    }
}

function hideBoxDamageTooltip() {
    $('#box-damage-tooltip').hide().html("")
}

function getBoxDamageTooltipLines(setId) {
    var context = getBoxMatchupContextOptions()
    if (!context) {
        return []
    }

    var metrics = getSafeBoxMatchupMetrics(setId, context)
    var showThresholdTooltip = $('#player-poks-filter:visible').length > 0
    var hasMinDealt = showThresholdTooltip && $("#min-dealt").val() !== ""
    var hasMaxTaken = showThresholdTooltip && $("#max-taken").val() !== ""
    var lines = []

    if (hasMinDealt) {
        lines.push(`${formatBoxDamagePercent(metrics.bestMinDealtPercent)}${metrics.bestMinDealtMove ? ` w/ ${metrics.bestMinDealtMove}` : ""}`)
    }
    if (hasMaxTaken) {
        lines.push(`${formatBoxDamagePercent(metrics.worstMaxTakenPercent)}${metrics.worstMaxTakenMove ? ` from ${metrics.worstMaxTakenMove}` : ""}`)
    }

    if (!lines.length && BOX_SORT_STATE.key == "damage_dealt") {
        lines.push(`${formatBoxDamagePercent(metrics.bestMinDealtPercent)}${metrics.bestMinDealtMove ? ` w/ ${metrics.bestMinDealtMove}` : ""}`)
    }
    if (!lines.length && BOX_SORT_STATE.key == "damage_taken") {
        lines.push(`${formatBoxDamagePercent(metrics.worstMaxTakenPercent)}${metrics.worstMaxTakenMove ? ` from ${metrics.worstMaxTakenMove}` : ""}`)
    }

    return lines.filter(function(line) {
        return !line.includes("--")
    })
}

function updateBoxDamageTooltipPosition(event) {
    var tooltip = $('#box-damage-tooltip')
    if (!tooltip.is(':visible')) {
        return
    }
    var hoverTarget = event && event.currentTarget ? event.currentTarget : null
    var rect = hoverTarget && hoverTarget.getBoundingClientRect ? hoverTarget.getBoundingClientRect() : null
    var tooltipWidth = tooltip.outerWidth()
    var tooltipHeight = tooltip.outerHeight()
    var left
    var top

    if (rect) {
        left = rect.left + (rect.width / 2) - (tooltipWidth / 2)
        top = rect.top - tooltipHeight - 8

        var minLeft = 8
        var maxLeft = window.innerWidth - tooltipWidth - 8
        left = Math.max(minLeft, Math.min(maxLeft, left))

        if (top < 8) {
            top = rect.bottom + 8
        }
    } else {
        left = event.pageX - (tooltipWidth / 2)
        top = event.pageY - tooltipHeight - 10
    }

    tooltip.css({
        left: `${left}px`,
        top: `${top}px`
    })
}

function maybeShowBoxDamageTooltip(event) {
    var setId = $(event.currentTarget).attr('data-id')
    if (!setId) {
        hideBoxDamageTooltip()
        return
    }
    if ($(event.currentTarget).closest('.box-sort-card').hasClass('featured')) {
        hideBoxDamageTooltip()
        return
    }

    var showForSort = isDamageBoxSortKey(BOX_SORT_STATE.key)
    var showForFilters = $('#player-poks-filter:visible').length > 0 && ($("#min-dealt").val() !== "" || $("#max-taken").val() !== "")
    if (!showForSort && !showForFilters) {
        hideBoxDamageTooltip()
        return
    }

    var lines = getBoxDamageTooltipLines(setId)
    if (!lines.length) {
        hideBoxDamageTooltip()
        return
    }

    $('#box-damage-tooltip')
        .html(lines.map(function(line) {
            return `<div class="damage-line">${line}</div>`
        }).join(""))
        .show()

    updateBoxDamageTooltipPosition(event)
}

var BOX_MATCHUP_LAST_REFRESH = null

function getBoxMatchupRefreshKey() {
    return [isBoxFilterVisible(), BOX_SORT_STATE.key, $('#min-dealt').val(), $('#max-taken').val(),
        $('.opposing.set-selector').first().val() || "", $('.player.set-selector').first().val() || "",
        getBoxMatchupInputsFingerprint()].join("::")
}

function refreshBoxDisplay() {
    BOX_MATCHUP_LAST_REFRESH = getBoxMatchupRefreshKey()
    hideBoxDamageTooltip()
    if ($('#player-poks-filter:visible').length > 0) {
        box_rolls()
        refreshEnemyPreviewBoxFiltersSafely()
        return
    }
    refreshEnemyPreviewBoxFiltersSafely()
    get_box()
}

var BOX_MATCHUP_REFRESH_TIMEOUT = null

function refreshBoxDisplaySafely() {
    try {
        refreshBoxDisplay()
    } catch (error) {
        console.warn("Box matchup refresh failed", error)
        hideBoxDamageTooltip()
    }
}

function queueBoxMatchupRefresh() {
    if (BOX_MATCHUP_REFRESH_TIMEOUT !== null) {
        clearTimeout(BOX_MATCHUP_REFRESH_TIMEOUT)
    }

    BOX_MATCHUP_REFRESH_TIMEOUT = setTimeout(function() {
        BOX_MATCHUP_REFRESH_TIMEOUT = null
        refreshBoxDisplaySafely()
    }, 0)
}

// After every recalculation: when the box shows matchup borders or a damage sort and anything that feeds them has
// changed (the foe's stages, item, status or HP, the field, either set), redraw them. Debounced so typing in a field
// or a burst of changes redraws once.
var BOX_MATCHUP_AUTO_REFRESH_TIMEOUT = null
function queueBoxMatchupRefreshIfChanged() {
    if (BOX_MATCHUP_AUTO_REFRESH_TIMEOUT !== null) {
        clearTimeout(BOX_MATCHUP_AUTO_REFRESH_TIMEOUT)
    }
    BOX_MATCHUP_AUTO_REFRESH_TIMEOUT = setTimeout(function() {
        BOX_MATCHUP_AUTO_REFRESH_TIMEOUT = null
        if (!isBoxFilterVisible() && !isDamageBoxSortKey(BOX_SORT_STATE.key)) {
            return
        }
        if (getBoxMatchupRefreshKey() === BOX_MATCHUP_LAST_REFRESH) {
            return
        }
        refreshBoxDisplaySafely()
    }, 60)
}

// A wider or narrower box fits a different number of tiles in its first row: relabel them, without sorting again.
if (typeof ResizeObserver !== "undefined") {
    var BOX_FEATURED_RESIZE = new ResizeObserver(function(entries) {
        entries.forEach(function(entry) {
            var container = $(entry.target)
            if (!isFeaturedBoxSortKey(BOX_SORT_STATE.key)) {
                return
            }
            if (String(getBoxFirstRowCount(container)) !== container.attr('data-featured-count')) {
                updateFeaturedBoxResults(entry.target, null)
            }
        })
    })
    $(function() {
        $('.player-poks, .player-megas').each(function() {
            BOX_FEATURED_RESIZE.observe(this)
        })
    })
}

$(document).on('change', '#enemy-preview-boxrolls', function() {
    localStorage[ENEMY_PREVIEW_BOX_FILTER_STORAGE_KEY] = $(this).prop('checked') ? '1' : '0'
    refreshEnemyPreviewBoxFiltersSafely()
})

syncEnemyPreviewBoxFilterToggle()

function sort_box_by_set(attr) {
    var box = $('.player-poks'),
    mons = box.children('.trainer-pok');
 
    mons.sort(function(a,b){
        mon1_id = a.getAttribute('data-id')
        mon1_species = mon1_id.split(" (")[0]
        mon1_data = setdex[mon1_species]["My Box"]

        mon2_id = b.getAttribute('data-id')
        mon2_species = mon2_id.split(" (")[0]
        mon2_data = setdex[mon2_species]["My Box"]

        var an = mon1_data[attr],
            bn = mon2_data[attr];
     
        if(an > bn) {
            return 1;
        }
        if(an < bn) {
            return -1;
        }
        return 0;
    });   
    mons.detach().appendTo(box);
}

function setBoxToLevelCap() {
    const levelCap = parseInt($('#lvl-cap').val());
    if (confirm(`Set Box to level ${levelCap}?`)) {
        for (set in customSets) {
            if (customSets[set]["My Box"]){
                customSets[set]["My Box"].level = levelCap;
                setdex[set]['My Box'].level = levelCap;
            }
        }
        localStorage.customsets = JSON.stringify(customSets);
        updateBoxAnim();
    }
}

$('#lvl-cap').on('contextmenu', function(e) {
    e.preventDefault()
    setBoxToLevelCap()
})

function sort_box_by_dex(attr) {
    var box = $('.player-poks'),
    mons = box.children('.trainer-pok');
 
    mons.sort(function(a,b){
        mon1_id = a.getAttribute('data-id')
        mon1_species = mon1_id.split(" (")[0]
        mon1_data = pokedex[mon1_species]

        mon2_id = b.getAttribute('data-id')
        mon2_species = mon2_id.split(" (")[0]
        mon2_data = pokedex[mon2_species]

        var an = mon1_data[attr],
            bn = mon2_data[attr];
     
        

        if(an > bn) {
            return 1;
        }
        if(an < bn) {
            return -1;
        }
        return 0;
    });   
    mons.detach().appendTo(box);
}

function abv(s, containerSelector = '.player-party', maxLength = 13, force = false) {
    if (!s) {
        return ""
    }
    if (s === "(No Move)") {
        return s
    }

    // The Gen 5 UI shows the whole name and shortens it itself only when it overflows its card (gen5_ui.js), since its
    // cards are sized differently from the ones this rule was made for.
    if (!force && document.documentElement.classList.contains("gen5ui")) {
        return s
    }

    var container = $(containerSelector)
    var containerWidth = container.width() || container.parent().width() || $('.player-party').width() || $('.trainer-poks').first().width() || 0
    if (force || (containerWidth / s.length <= 50)) {
        if (s.split(" ")[1]) {
            return (s.split(" ")[0][0] + " " + s.split(" ").slice(1).join(" ")).slice(0,maxLength)
        } else {
            return s.slice(0,maxLength)
        }
        
    } else {
        return s
    }
}

function getPreviewSpriteName(species_name) {
    var spriteSpeciesName = typeof getSpriteSpeciesName === "function" ? getSpriteSpeciesName(species_name) : String(species_name || "").replace(/-Totem$/i, "")
    return spriteSpeciesName.toLowerCase().replace(" ","-").replace(".","").replace("’","").replace(":","-")
}

function isImportedEggSpecies(speciesName) {
    return Boolean(
        speciesName &&
        customSets &&
        customSets[speciesName] &&
        customSets[speciesName]["My Box"] &&
        customSets[speciesName]["My Box"].isEgg
    )
}

var manualTagPartnerSelectionPending = false
var manualTagPartnerTeamKey = false
var manualTagPartnerLockedTrainerIds = []
var clearedTagPartnerLockedTrainerIds = []

function normalizeTagPartnerSetId(setId) {
    if (typeof setId !== "string" || !setId) {
        return ""
    }

    return setId.split("[")[0]
}

function getSelectedTagPartnerSourceSetId() {
    return $('.opposing.set-selector').first().val() || $('.opposing .select2-chosen').first().text() || ""
}

function getSetDataBySetId(setId) {
    if (!setId || !setId.includes(" (")) {
        return null
    }

    var species_name = setId.substring(0, setId.indexOf(" ("))
    var set_name = setId.substring(setId.indexOf("(") + 1, setId.lastIndexOf(")"))
    set_name = set_name.replace(/\)\[\d+\]$/, "").replace(/\[\d+\]$/, "")

    if (!setdex[species_name] || !setdex[species_name][set_name]) {
        return null
    }

    return setdex[species_name][set_name]
}

function getTrainerIdFromSet(setId) {
    var setData = getSetDataBySetId(normalizeTagPartnerSetId(setId))
    if (!setData || !setData.tr_id) {
        return false
    }

    return Number(setData.tr_id)
}

function getTagPartnerIdFromSet(setId) {
    var set_data = getSetDataBySetId(setId)
    if (!set_data) {
        return false
    }
    if (set_data.tagPartnerByStarter) {
        return set_data.tagPartnerByStarter[getHardloveTagStarter(set_data.tagPartnerByStarter)]
    }
    return set_data.tagPartner || false
}

function getHardloveTagStarter(choices) {
    const saved = localStorage.getItem("hardlove:starter")
    return Object.hasOwn(choices, saved) ? saved : Object.keys(choices)[0]
}

$(document).on("change", "#tag-partner-starter", function () {
    const choices = getSetDataBySetId(getSelectedTagPartnerSourceSetId())?.tagPartnerByStarter
    if (!choices || !Object.hasOwn(choices, this.value)) return
    localStorage.setItem("hardlove:starter", this.value)
    clearManualTagPartnerOverride()
    clearedTagPartnerLockedTrainerIds = []
    refreshTagPartnerPreview()
})

function getTrainerSetsById(trainerId) {
    if (!trainerId) {
        return []
    }

    var normalizedTrainerId = Number(trainerId)
    return getMatchingTrainerSets(function(setData) {
        return Number(setData.tr_id) === normalizedTrainerId
    })
}

function getMatchingTrainerSets(matches) {
    if (!setdex) {
        return []
    }

    var trainerSets = []
    var orderIndex = 0

    for (const [speciesName, sets] of Object.entries(setdex)) {
        for (const [setName, setData] of Object.entries(sets)) {
            if (!setData || !matches(setData, setName)) {
                continue
            }

            trainerSets.push({
                setId: `${speciesName} (${setName})`,
                speciesName: speciesName,
                setData: setData,
                subIndex: Number.isFinite(Number(setData.sub_index)) ? Number(setData.sub_index) : Number.MAX_SAFE_INTEGER,
                orderIndex: orderIndex
            })
            orderIndex++
        }
    }

    trainerSets.sort(function(a, b) {
        if (a.subIndex !== b.subIndex) {
            return a.subIndex - b.subIndex
        }
        return a.orderIndex - b.orderIndex
    })

    return trainerSets
}

function getTagPartnerTrainerName(trainerId, trainerSets) {
    if (typeof customLeads !== "undefined" && customLeads && customLeads[trainerId]) {
        return get_trainer_name(customLeads[trainerId]) || "Tag Partner"
    }

    if (trainerSets.length) {
        return get_trainer_name(trainerSets[0].setId) || "Tag Partner"
    }

    return "Tag Partner"
}

function setTagPartnerLabel(labelText, titleText) {
    $('.tag-partner-label').text(labelText).attr('title', titleText || labelText)
    $('.tag-partner-header').attr('title', titleText || labelText)
}

function beginManualTagPartnerSelection() {
    manualTagPartnerSelectionPending = true
    $('.player.set-selector').first().select2('open')
}

function clearManualTagPartnerSelectionPending() {
    manualTagPartnerSelectionPending = false
}

function isManualTagPartnerSelectionPending() {
    return manualTagPartnerSelectionPending
}

function clearManualTagPartnerOverride() {
    manualTagPartnerTeamKey = false
    manualTagPartnerLockedTrainerIds = []
}

function clearDisplayedTagPartner() {
    clearManualTagPartnerSelectionPending()
    clearManualTagPartnerOverride()
    clearedTagPartnerLockedTrainerIds = getCurrentTrainerPreviewIds()
    refreshTagPartnerPreview()
}

function getCurrentTrainerPreviewIds() {
    var trainerIds = []

    function pushTrainerId(setId) {
        var trainerId = getTrainerIdFromSet((setId || "").split("[")[0])
        if (trainerId && !trainerIds.includes(trainerId)) {
            trainerIds.push(trainerId)
        }
    }

    if (typeof CURRENT_TRAINER_POKS !== "undefined" && CURRENT_TRAINER_POKS && CURRENT_TRAINER_POKS.length) {
        for (const trainerSet of CURRENT_TRAINER_POKS) {
            pushTrainerId(Array.isArray(trainerSet) ? trainerSet[0] : trainerSet)
        }
    }

    if (!trainerIds.length) {
        pushTrainerId(getSelectedTagPartnerSourceSetId())
    }

    return trainerIds
}

function setManualTagPartnerFromSet(setId) {
    var teamKey = getTrainerIdFromSet(setId)
    if (!teamKey) {
        // Some allied teams (e.g. Null's Space Center Steven) have no trainer ID.
        var setData = getSetDataBySetId(setId)
        var label = get_trainer_name(setId)
        if (!setData || setData.tr_id != null || !label || !label.startsWith("Partner ")) {
            return false
        }
        teamKey = label
    }

    manualTagPartnerTeamKey = teamKey
    manualTagPartnerLockedTrainerIds = getCurrentTrainerPreviewIds()
    clearedTagPartnerLockedTrainerIds = []
    refreshTagPartnerPreview()
    return true
}

function getNamedTagPartnerSets(label) {
    return getMatchingTrainerSets(function(setData, setName) {
        return setData.tr_id == null && stripTrainerLevelPrefix(setName).trimEnd() === label
    })
}

function maybeClearManualTagPartnerOverride(selectedSetId) {
    if (!manualTagPartnerTeamKey || !manualTagPartnerLockedTrainerIds.length) {
        return
    }

    var currentTrainerId = getTrainerIdFromSet(selectedSetId)
    if (!currentTrainerId) {
        clearManualTagPartnerOverride()
        return
    }
    if (manualTagPartnerLockedTrainerIds.includes(currentTrainerId)) {
        return
    }

    clearManualTagPartnerOverride()
}

function maybeClearTagPartnerClearedState(selectedSetId) {
    if (!clearedTagPartnerLockedTrainerIds.length) {
        return
    }

    var currentTrainerId = getTrainerIdFromSet(selectedSetId)
    if (!currentTrainerId) {
        clearedTagPartnerLockedTrainerIds = []
        return
    }
    if (clearedTagPartnerLockedTrainerIds.includes(currentTrainerId)) {
        return
    }

    clearedTagPartnerLockedTrainerIds = []
}

function isTagPartnerClearedForSelectedTrainer(selectedSetId) {
    if (!clearedTagPartnerLockedTrainerIds.length) {
        return false
    }

    var currentTrainerId = getTrainerIdFromSet(selectedSetId)
    return currentTrainerId && clearedTagPartnerLockedTrainerIds.includes(currentTrainerId)
}

function sort_box_by_name(aToZ = true, selector = '.player-poks') {
    var box = $(selector),
    mons = box.children('.trainer-pok');
 
    mons.sort(function(a,b){
        mon1_id = a.getAttribute('data-id');
        mon1_species = mon1_id.split(" (")[0];

        mon2_id = b.getAttribute('data-id');
        mon2_species = mon2_id.split(" (")[0];

        if(mon1_species > mon2_species) {
            return aToZ ? 1 : -1;
        }
        if(mon1_species < mon2_species) {
            return aToZ ? -1 : 1;
        }
        return 0;
    });   
    mons.detach().appendTo(box);
}

function isMegaBoxEntry(speciesName) {
    return typeof speciesName === "string" && speciesName.includes("-Mega")
}

function toggleMegaBoxVisibility(hasMegas) {
    $('.player-megas-wrapper').toggle(Boolean(settings && settings.damageGen >= 6 && hasMegas))
}

function buildBoxSpriteHTML(setId, highlights) {
    var speciesName = setId.split(" (")[0]
    var spriteSpeciesName = typeof getSpriteSpeciesName === "function" ? getSpriteSpeciesName(speciesName) : String(speciesName || "").replace(/-Totem$/i, "")
    var pok_name = spriteSpeciesName.toLowerCase().replace(" ","-").replace(".","").replace(".","").replace("’","").replace(":","-")
    var highlightClasses = highlights ? ` ${highlights.trim()}` : ""
    return `<div class="box-sort-card${highlightClasses}" data-set-id="${setId}">
        <div class="box-sort-metric"></div>
        <img class="trainer-pok left-side ${sprite_style} ${highlights}" src="${getPartySpritePath(speciesName, pok_name, sprite_style)}" data-id="${setId}">
    </div>`
}

function generateCompactPreviewHTML({ setData, speciesName, dataId, interactiveClass = "", containerSelector = ".player-party", showItem = true, showMoves = true, showNature = true, showAbility = true }) {
    var sprite_name = getPreviewSpriteName(speciesName)
    var imageClass = interactiveClass ? ` ${interactiveClass}` : ""
    var pok = `<div class="trainer-pok-container">
        <img class="trainer-pok${imageClass}" src="${getPartySpritePath(speciesName, sprite_name, sprite_style)}" data-id="${dataId}">`

    if (showItem && setData['item']) {
        var item_name = setData['item'].toLowerCase().replace(" ", "_").replace("'", "")
        pok += `<img class="trainer-pok-item" src="./img/items/${item_name}.png">`
    }

    if (showMoves) {
        var moves = setData['moves'] || []
        for (var i = 0; i < 4; i++) {
            if (moves[i]) {
                pok += `<div class="bp-info">${abv(moves[i].replace("Hidden Power", "HP"), containerSelector)}</div>`
            } else {
                pok += `<div class="bp-info"> - </div>`
            }
        }
    }

    if (showNature) {
        pok += `<div class="bp-info nature-info">${setData['nature'] || ""}</div>`
    }

    if (showAbility) {
        pok += `<div class="bp-info extra-info">${setData['ability'] || ""}</div>`
    }

    pok += `</div>`
    return pok
}

function generatePartyHTML(set_data, species_name) {
    return generateCompactPreviewHTML({
        setData: set_data,
        speciesName: species_name,
        dataId: species_name + " (My Box)",
        interactiveClass: "left-side",
        containerSelector: ".player-party",
        showItem: true,
        showNature: true,
        showAbility: true
    })
}

function refreshTagPartnerPreview() {
    var wrapper = $('.tag-partner-preview-wrapper')
    var destination = $('.tag-partner-preview')
    var selectedSetId = getSelectedTagPartnerSourceSetId()
    maybeClearManualTagPartnerOverride(selectedSetId)
    maybeClearTagPartnerClearedState(selectedSetId)
    var tagPartnerKey = manualTagPartnerTeamKey || (isTagPartnerClearedForSelectedTrainer(selectedSetId) ? false : getTagPartnerIdFromSet(selectedSetId))
    const starters = getSetDataBySetId(selectedSetId)?.tagPartnerByStarter
    const starterSelect = $('#tag-partner-starter').prop('hidden', !starters)
    if (starters) {
        starterSelect.empty().append(Object.keys(starters).map(name => new Option(name, name)))
        starterSelect.val(getHardloveTagStarter(starters))
    }

    destination.html("")

    if (!tagPartnerKey) {
        wrapper.hide()
        setTagPartnerLabel('Tag Partner', 'Tag Partner')
        return
    }

    var namedTeam = typeof manualTagPartnerTeamKey === "string"
    var trainerSets = namedTeam ? getNamedTagPartnerSets(tagPartnerKey) : getTrainerSetsById(tagPartnerKey)
    if (!trainerSets.length) {
        console.warn('[Tag Partner] no sets found for tag partner', {
            sourceSetId: selectedSetId,
            tagPartnerKey: tagPartnerKey
        })
        wrapper.hide()
        setTagPartnerLabel('Tag Partner', 'Tag Partner')
        return
    }

    var trainerName = namedTeam ? tagPartnerKey : getTagPartnerTrainerName(tagPartnerKey, trainerSets)
    console.log('[Tag Partner] rendering tag partner preview', {
        sourceSetId: selectedSetId,
        tagPartnerKey: tagPartnerKey,
        trainerName: trainerName,
        trainerSetIds: trainerSets.map(function(trainerSet) {
            return trainerSet.setId
        })
    })
    setTagPartnerLabel('Tag Partner', `Tag Partner: ${trainerName}`)

    for (const trainerSet of trainerSets) {
        destination.append(generateCompactPreviewHTML({
            setData: trainerSet.setData,
            speciesName: trainerSet.speciesName,
            dataId: trainerSet.setId,
            interactiveClass: "tag-partner-pok",
            containerSelector: ".tag-partner-preview",
            showItem: false,
            showNature: false,
            showAbility: false
        }))
    }

    wrapper.show()
}

function displayParty() {
    var destination = $('.player-party')
    $('.player-party').html("")

    if (Array.isArray(PARTY_PREVIEW_OVERRIDE_SLOTS) && PARTY_PREVIEW_OVERRIDE_SLOTS.length !== currentParty.length) {
        clearPartyPreviewSlotOverrides()
    }

    if (currentParty.length > 0) {
        $('.player-party').css('display', 'flex')
        $('#clear-party').css('display', 'inline-block')

        if (saveUploaded) {
            $('#edge').css('display', 'inline-block')
        }

        for (i in currentParty) {


            let pok = ""
            try {
                species_name = currentParty[i]
                var slotOverride = getPartyPreviewSlotOverride(species_name, Number(i))
                if (!slotOverride && !setdex[species_name]) {
                    continue;
                }
                if (isImportedEggSpecies(species_name)) {
                    continue;
                }
                var set_data = slotOverride || (setdex[species_name] && setdex[species_name]["My Box"])
                if (!set_data) {
                    continue;
                }
                pok = generatePartyHTML(set_data, species_name)
            } catch {
                $('.player-party').html("")
                $('.player-party').hide()
                $('#clear-party').hide()
                $('#edge').hide()
                break;
            }            
            destination.append(pok)
        }
    }

    refreshTagPartnerPreview()
    if (typeof queuePokemonNullWanderingSpiritRefresh === 'function') queuePokemonNullWanderingSpiritRefresh()
}


function get_box() {
    var names = get_trainer_names()
    encounters = getEncounters()
    hideBoxDamageTooltip()

    var box = []

    var box_html = ""
    var mega_box_html = ""
    var megaCount = 0

    for (i in names) {
        if (names[i].split(" (")[1].split(")")[0] === "My Box") {
            var setId = names[i].split("[")[0]
            var speciesName = setId.split(" (")[0]
            var hidePrevosDead = shouldHidePrevosDead()

            if (
                (hidePrevosDead && (
                    (typeof window.isSpeciesFamilyMarkedDead === "function" && window.isSpeciesFamilyMarkedDead(speciesName, encounters)) ||
                    (encounters && encounters[speciesName] && !encounters[speciesName].alive)
                )) ||
                isImportedEggSpecies(speciesName)
            ) {
                continue
            }

            box.push(setId)

            var set_name = setId.trim()
            var highlights = ""

            if (typeof monHighlights != "undefined") {
                if (set_name in monHighlights.defenders) {
                    highlights += ' defender'
                }
                if (set_name in monHighlights.killers) {
                    highlights += ' killer'
                }
                if (set_name in monHighlights.faster) {
                    highlights += ' faster'
                }
                if (set_name in monHighlights.baiters) {
                    highlights += ' baiter'
                }
            }
            var pok = buildBoxSpriteHTML(setId, highlights)

            if (isMegaBoxEntry(speciesName)) {
                mega_box_html += pok
                megaCount += 1
            } else {
                box_html += pok
            }
        }   
    }


    $('.player-poks').html(box_html)
    $('.player-megas').html(mega_box_html)
    var renderedSetIds = $('.player-poks .box-sort-card, .player-megas .box-sort-card').map(function() {
        return $(this).attr('data-set-id')
    }).get()
    var sortContextOptions = isDamageBoxSortKey(BOX_SORT_STATE.key) ? getBoxMatchupContextOptions() : null
    var sortValueMap = buildBoxSortValueMap(renderedSetIds, BOX_SORT_STATE.key, sortContextOptions)
    applyCurrentBoxSort('.player-poks', sortValueMap)
    applyCurrentBoxSort('.player-megas', sortValueMap)
    updateFeaturedBoxResults('.player-poks', sortValueMap)
    updateFeaturedBoxResults('.player-megas', sortValueMap)
    toggleMegaBoxVisibility(megaCount > 0)
    syncBoxSortControls()
    filter_box()



    return box
}

function applyHighlights() {

}

// Only index player-facing values, never other saved sets, field flags or KO history.
function buildBoxSearchText(speciesName, setData) {
    const set = setData || {}
    const dex = typeof pokedex !== 'undefined' && pokedex?.[speciesName]
    const data = typeof backup_data !== 'undefined' && backup_data
    const rom = data?.poks?.[speciesName]
    const fields = [speciesName, getBoxSetNickname(set), set.ability, set.item,
        set.nature, set.met, set.status, set.gender]

    function addMove(move) {
        const name = Array.isArray(move) ? move[1] : move
        if (typeof name !== 'string') return
        fields.push(name)
        if (name.includes(' ')) fields.push(name.replace(/ /g, ''))
    }

    function addLearnset(info) {
        if (!info) return
        if (Array.isArray(info)) return info.forEach(addMove)
        for (const key of ['learnset', 'ls', 'tms', 'hms', 'tutors', 'egg', 'eggMoves']) {
            if (Array.isArray(info[key])) info[key].forEach(addMove)
        }
    }

    if (Array.isArray(set.moves)) set.moves.forEach(addMove)
    for (const entry of new Set([dex, rom])) {
        if (!entry) continue
        if (Array.isArray(entry.types)) fields.push(...entry.types)
        for (const abilities of [entry.abilities, entry.abs, entry.ab]) {
            if (typeof abilities === 'string') fields.push(abilities)
            else if (abilities) fields.push(...Object.values(abilities))
        }
        addLearnset(entry.learnset_info)
    }

    const base = speciesName.replace(/-Mega(?:-[XYDO])?$/i, '')
    const key = base.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
    if (base !== speciesName && !dex?.learnset_info && !rom?.learnset_info) {
        addLearnset(data?.poks?.[base]?.learnset_info || (typeof pokedex !== 'undefined' && pokedex?.[base]?.learnset_info))
    }
    addLearnset(data?.learnsets?.[speciesName] || data?.learnsets?.[base] || data?.learnsets?.[key])
    // The global table is loaded on every page, but belongs to Imperium.
    if (typeof TITLE === 'string' && TITLE.includes('Imperium')) {
        if (typeof learnsets !== 'undefined') addLearnset(learnsets?.[key])
        if (typeof em_imp_primary_mons !== 'undefined') addLearnset(em_imp_primary_mons?.[base]?.learnset_info)
    }
    return fields.filter(value => typeof value === 'string').join('\n').toLowerCase()
}

function filter_box() {
    let search_string = $('#search-box').val().trim().toLowerCase()
    let containers = $('.trainer-pok-list.player-poks, .trainer-pok-list.player-megas')

    // Hide pre-evolutions when the preview suppression setting is enabled.
    if (shouldHidePrevosDead() && typeof customSets != 'undefined') {
        containers.find('.box-sort-card').show()
        for (const set in customSets) {
            let set_id = `${set} (My Box)`
            if (typeof window.shouldHideImportedPrevo === "function" && window.shouldHideImportedPrevo(set, customSets)) {
               findBoxSortCardsBySetId(containers, set_id).hide()
            }
        }
    }

    var statThreshold = getBoxStatSearchThreshold(search_string)
    if (statThreshold != null) {
        containers.find('.trainer-pok.left-side').removeClass('active')
        containers.find('.box-sort-card').each(function() {
            var setId = $(this).attr('data-set-id')
            if (setId && boxSetMeetsStatThreshold(setId, statThreshold)) {
                $(this).find('.trainer-pok.left-side').addClass('active')
            }
        })
        return
    }

    // Return if search string is too short
    if (search_string.length < 2) {
        containers.find('.trainer-pok.left-side').removeClass('active')
        return
    }

    containers.find('.trainer-pok.left-side').removeClass('active')
    for (const speciesName of Object.keys(customSets || {})) {
        const setData = customSets[speciesName]?.["My Box"]
        if (setData && buildBoxSearchText(speciesName, setData).includes(search_string)) {
            findBoxPokemonBySetId(containers, speciesName + " (My Box)").addClass('active')
        }
    }
}

function syncMobileBoxShortcutSortControls() {
    var sort = $('#mobile-box-shortcut-sort')
    if (!sort.length) {
        return
    }

    if (!sort.children().length) {
        sort.html($('#box-sort-select').html())
    }

    sort.val(BOX_SORT_STATE.key)
    var showsStatMode = isBoxStatSortKey(BOX_SORT_STATE.key)
    $('#mobile-box-shortcut-stat-mode').val(BOX_SORT_STATE.statMode).prop('hidden', !showsStatMode)
    $('.mobile-box-shortcut-controls').toggleClass('has-stat-mode', showsStatMode)
    $('#mobile-box-shortcut-search').attr('placeholder', getBoxSearchPlaceholder())

    var isAscending = BOX_SORT_STATE.direction !== "desc"
    $('#mobile-box-shortcut-sort-direction')
        .text(isAscending ? '↑' : '↓')
        .toggleClass('desc', !isAscending)
        .attr('title', isAscending ? 'Ascending' : 'Descending')
        .attr('aria-label', `Toggle ${isAscending ? 'descending' : 'ascending'} sort`)
}

function syncMobileBoxShortcutLevelCap() {
    var source = $('#lvl-cap')
    var wrapper = $('.mobile-box-shortcut-level-cap')
    var mobileInput = $('#mobile-box-shortcut-lvl-cap')
    var boxInput = $('#box-lvl-cap')
    var panelInput = $('#panel-lvl-cap')
    var levelLabel = $('#levelL1Label')
    if (!source.length) {
        return
    }

    var shouldShow = source.css('display') !== 'none'
    wrapper.prop('hidden', !shouldShow)
    boxInput.prop('hidden', !shouldShow)
    panelInput.prop('hidden', !shouldShow)
    levelLabel
        .text(shouldShow ? 'Level/Cap' : 'Level')
        .attr('data-mobile-label', shouldShow ? 'Lvl/Cp' : 'Level')
    if (shouldShow) {
        mobileInput.val(source.val())
        boxInput.val(source.val())
        panelInput.val(source.val())
    }
}

function renderMobileBoxShortcutParty() {
    var destination = $('.mobile-box-shortcut-party')
    if (!destination.length) {
        return
    }

    destination.html("")
    $('#mobile-box-shortcut-clear-party').prop('disabled', !Array.isArray(currentParty) || currentParty.length === 0)

    if (!Array.isArray(currentParty) || currentParty.length === 0) {
        destination.append('<div class="mobile-box-shortcut-empty">No party Pokemon yet. Drag a box Pokemon here to add one.</div>')
        return
    }

    for (var i = 0; i < currentParty.length; i++) {
        var speciesName = currentParty[i]
        var slotOverride = getPartyPreviewSlotOverride(speciesName, i)
        var setData = slotOverride || (setdex[speciesName] && setdex[speciesName]["My Box"])
        if (!setData || isImportedEggSpecies(speciesName)) {
            continue
        }

        destination.append(generateCompactPreviewHTML({
            setData: setData,
            speciesName: speciesName,
            dataId: speciesName + " (My Box)",
            interactiveClass: "left-side mobile-box-shortcut-party-pok",
            containerSelector: ".mobile-box-shortcut-party",
            showItem: true,
            showMoves: false,
            showNature: false,
            showAbility: false
        }))
    }

    if (!destination.children().length) {
        destination.append('<div class="mobile-box-shortcut-empty">No party Pokemon yet. Drag a box Pokemon here to add one.</div>')
    } else {
        destination.find('.trainer-pok.left-side')
            .attr('draggable', 'true')
            .attr('title', 'Drag to Box')
    }
}

function syncMobileBoxShortcutPartyState() {
    localStorage.currentParty = Array.isArray(currentParty) ? currentParty : []

    if (typeof clearPartyPreviewSlotOverrides === 'function') {
        clearPartyPreviewSlotOverrides()
    }
    if (!Array.isArray(currentParty) || currentParty.length === 0) {
        $('.player-party').html("").hide()
        $('#clear-party').hide()
        $('#edge').hide()
        if (typeof refreshTagPartnerPreview === "function") {
            refreshTagPartnerPreview()
        }
    } else if (typeof displayParty === "function") {
        displayParty()
    }
    if (typeof renderMobileBoxShortcutModal === "function") {
        renderMobileBoxShortcutModal()
    }
    if (typeof performCalculations === "function") {
        performCalculations()
    }
}

function addMobileBoxShortcutSetToParty(setId) {
    var speciesName = getBoxSpeciesNameFromSetId(setId)
    if (!speciesName) {
        return false
    }

    var setData = customSets && customSets[speciesName] && customSets[speciesName]["My Box"]
        ? customSets[speciesName]["My Box"]
        : setdex && setdex[speciesName] && setdex[speciesName]["My Box"]

    if (!setData || isImportedEggSpecies(speciesName)) {
        return false
    }

    if (!Array.isArray(currentParty)) {
        currentParty = []
    }

    currentParty.push(speciesName)
    currentParty = [...new Set(currentParty)]
    syncMobileBoxShortcutPartyState()

    return true
}

function removeMobileBoxShortcutSetFromParty(setId) {
    var speciesName = getBoxSpeciesNameFromSetId(setId)
    if (!speciesName || !Array.isArray(currentParty)) {
        return false
    }

    var originalLength = currentParty.length
    currentParty = currentParty.filter(function(entry) {
        return entry !== speciesName
    })
    if (currentParty.length === originalLength) {
        return false
    }

    syncMobileBoxShortcutPartyState()

    return true
}

function clearMobileBoxShortcutParty() {
    currentParty = []
    syncMobileBoxShortcutPartyState()
}

function mobileBoxShortcutCardMatchesSearch(card, searchString) {
    if (!searchString || searchString.length < 2) {
        return true
    }

    var setId = $(card).attr('data-set-id') || $(card).find('.trainer-pok').attr('data-id') || ""
    var speciesName = getBoxSpeciesNameFromSetId(setId)
    return buildBoxSearchText(speciesName, customSets?.[speciesName]?.["My Box"]).includes(searchString)
}

function filterMobileBoxShortcut() {
    var searchString = ($('#mobile-box-shortcut-search').val() || "").trim().toLowerCase()
    var statThreshold = getBoxStatSearchThreshold(searchString)

    $('.mobile-box-shortcut-poks .box-sort-card, .mobile-box-shortcut-megas .box-sort-card').each(function() {
        var setId = $(this).attr('data-set-id') || ""
        var speciesName = getBoxSpeciesNameFromSetId(setId)
        var shouldHidePrevo = shouldHidePrevosDead()
            && typeof window.shouldHideImportedPrevo === "function"
            && window.shouldHideImportedPrevo(speciesName, customSets)

        var matches = statThreshold != null
            ? boxSetMeetsStatThreshold(setId, statThreshold)
            : mobileBoxShortcutCardMatchesSearch(this, searchString)
        $(this).toggle(!shouldHidePrevo && matches)
    })
}

function renderMobileBoxShortcutModal() {
    var modal = $('#mobile-box-shortcut-modal')
    if (!modal.length) {
        return
    }

    syncMobileBoxShortcutSortControls()
    syncMobileBoxShortcutLevelCap()
    renderMobileBoxShortcutParty()
    get_box()

    $('.mobile-box-shortcut-poks').html($('.player-poks .box-sort-card').clone())
    $('.mobile-box-shortcut-megas').html($('.player-megas .box-sort-card').clone())
    $('.mobile-box-shortcut-poks .trainer-pok.left-side, .mobile-box-shortcut-megas .trainer-pok.left-side')
        .attr('draggable', 'true')
        .attr('title', 'Drag to Party')
    $('.mobile-box-shortcut-megas-wrapper').toggle($('.mobile-box-shortcut-megas .box-sort-card').length > 0)
    filterMobileBoxShortcut()
}

function openMobileBoxShortcutModal() {
    renderMobileBoxShortcutModal()
    $('#mobile-box-shortcut-modal').prop('hidden', false)
    $('body').addClass('romhack-browser-open')
}

function closeMobileBoxShortcutModal() {
    $('#mobile-box-shortcut-modal').prop('hidden', true)
    if ($('.romhack-browser-modal:not([hidden])').length === 0) {
        $('body').removeClass('romhack-browser-open')
    }
}

function box_rolls() {
    if (!parseInt(localStorage.boxrolls)) {
        return
    }
    var box = get_box()
    var killers = []
    var defenders = []
    var faster = []

    $('.player-poks .trainer-pok, .player-party .trainer-pok').removeClass('killer').removeClass('defender').removeClass('ohko').removeClass('mb-ohko').removeClass('ohkod').removeClass('mb-ohkod').removeClass('faster')

    var contextOptions = getBoxMatchupContextOptions()
    if (!contextOptions) {
        return {"killers": killers, "defenders": defenders, "faster": faster}
    }

    for (m = 0; m < box.length; m++) {
        if (contextOptions.opponent.level < 1) {
            break;
        }
        var metrics = getSafeBoxMatchupMetrics(box[m], contextOptions)
        if (metrics.faster) {
            faster.push({"set": box[m]})
            findBoxPokemonBySetId(document, box[m]).addClass('faster')
        }

        if (metrics.killer) {
            killers.push({"set": box[m], "move": metrics.bestMinDealtMove})
            findBoxPokemonBySetId(document, box[m]).addClass('killer')
        }

        if (metrics.ohko) {
            findBoxPokemonBySetId(document, box[m]).addClass('ohko')
        } else if (metrics.mbOhko) {
            findBoxPokemonBySetId(document, box[m]).addClass('mb-ohko')
        }

        if (metrics.defender) {
            defenders.push({"set": box[m], "move": metrics.worstMaxTakenMove})
            findBoxPokemonBySetId(document, box[m]).addClass('defender')
        }

        if (metrics.ohkod) {
            findBoxPokemonBySetId(document, box[m]).addClass('ohkod')
        } else if (metrics.mbOhkod) {
            findBoxPokemonBySetId(document, box[m]).addClass('mb-ohkod')
        }
    }
    return {"killers": killers, "defenders": defenders, "faster": faster}  
}



// check if ai mon has >= 50% chance kills player
function can_kill(damages, hp) {
    damages = normalize_damage(damages)
    kill_count = 0
    for (n in damages) {
        if (damages[n] >= hp) {
            kill_count += 1
        }
    }
    return (kill_count >= 16)
}

// check if ai mon highest roll kills player
function can_topkill(damages, hp) {
    if (hp < 0) return true;
    kill_count = 0
    damages = normalize_damage(damages)

    for (n in damages) {
        if (damages[n] > hp) {
            kill_count += 1
        }
    }
    return (kill_count > 0)
}

function getTurnsToKill(damages, hp) {
    if (hp < 0) return 1;

    damages = normalize_damage(damages)

    return Math.ceil(hp / damages[damages.length - 1])
}

function normalize_damage(damages) {
    if (!Array.isArray(damages)) {
        return []
    }
    if (!Array.isArray(damages[0])) {
        return damages
    }
    var summed = []
    for (var i = 0; i < damages[0].length; i++) {
        summed[i] = 0
        for (var hit = 0; hit < damages.length; hit++) {
            summed[i] += damages[hit][i] || 0
        }
    }
    return summed
}

function sortTms () {
      let rows = $(".tms .ls-row").get();

      rows.sort(function (a, b) {
        let aText = $(a).find(".ls-level").text();
        let bText = $(b).find(".ls-level").text();

        // Extract type (TM/HM) and number
        let aMatch = aText.match(/(TM|HM)(\d+)/);
        let bMatch = bText.match(/(TM|HM)(\d+)/);

        if (!aMatch || !bMatch) return 0;

        let aType = aMatch[1];
        let bType = bMatch[1];
        let aNum = parseInt(aMatch[2], 10);
        let bNum = parseInt(bMatch[2], 10);

        // Sort by type: TM first, then HM
        if (aType !== bType) {
          return aType === "TM" ? -1 : 1;
        }

        // Sort by number
        return aNum - bNum;
      });

      // Append in sorted order
      $(".tms").append(rows);
    }

function get_current_learnset() {
    var pok_name = createPokemon($("#p1")).name
    if (pok_name.includes("-Mega")) {
        pok_name = pok_name.split("-Mega")[0]
    } else if (pok_name.includes("-Primal")) {
         pok_name = pok_name.split("-Primal")[0]
    }
    if (pok_name.includes("Ogerpon")) {
        pok_name = "Ogerpon"
    }

    if (pok_name.includes("Maushold")) {
        pok_name = "Maushold"
    }

    console.log(pok_name)
    pok_name = pok_name.replaceAll("é", "é")
    current_learnset = em_imp_primary_mons[pok_name]
    
    if (!current_learnset || !TITLE.includes("1.3")) {
        // $("#learnset-show").hide()
        return
    } else {
        $("#learnset-show").show()
    }

    current_learnset = current_learnset["learnset_info"]

    var ls_html = ""

    for (let i = 0; i < current_learnset["learnset"].length; i++) {
        var lvl = current_learnset["learnset"][i][0]
        var mv_name = current_learnset["learnset"][i][1]
        ls_html += `<div class='ls-row'><div class='ls-level'>${lvl}</div><div class='ls-name'>${mv_name}</div></div>`
    }
    $(".lvl-up-moves").html(ls_html)

    var tm_html = ""

    if (current_learnset["tms"]) {
        for (let i = 0; i < current_learnset["tms"].length; i++) {
            var mv_name = current_learnset["tms"][i]

            let tm_index = ""
            if (tms["tms"][mv_name]) {
                tm_index = `TM${tms["tms"][mv_name]}`
            } else if (tms["hms"][mv_name]) {
                tm_index = `HM${tms["hms"][mv_name]}`
            }

            let isLegal = (localStorage.legalTms && localStorage.legalTms.includes(mv_name)) || typeof localStorage.legalTms == 'undefined'

            tm_html += `<div class='ls-row ${isLegal ? '' : 'illegal'}'><div class='ls-level'>${tm_index}</div><div class='ls-name'>${mv_name}</div></div>`
        }
    }    
    $(".tms").html(tm_html)
    sortTms()

    var egg_html = ""

    var eggData = []
    if (evoData[pok_name] && evoData[pok_name].anc && em_imp_primary_mons[evoData[pok_name].anc]["learnset_info"]["egg"]) {
        eggData = em_imp_primary_mons[evoData[pok_name].anc]["learnset_info"]["egg"]
    }
    
    for (let i = 0; i < eggData.length; i++) {
        var mv_name = eggData[i]
        egg_html += `<div class='ls-row'><div class='ls-name'>${mv_name}</div></div>`
    }

    $(".egg").html(egg_html)

    let evo_html = ""
    if (em_imp_primary_mons[pok_name] && em_imp_primary_mons[pok_name]["evos"]) {
        let evos = em_imp_primary_mons[pok_name]["evos"]

    
        for (evo of evos) {
            let method = formatString(evo.method)
            let parameter = formatString(evo.parameter)
            let target = formatString(evo.target)
            
            evo_html += `<div class='ls-row'><div class='ls-level'>${method}: ${parameter}</div><div class='ls-name'>${target}</div></div>`
        }
        $(".evos").html(evo_html)   
    }
    return current_learnset    
}
