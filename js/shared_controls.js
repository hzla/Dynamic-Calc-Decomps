if (!Array.prototype.indexOf) {
	Array.prototype.indexOf = function (searchElement, fromIndex) { // eslint-disable-line no-extend-native
		var k;
		if (this == null) {
			throw new TypeError('"this" equals null or n is undefined');
		}
		var O = Object(this);
		var len = O.length >>> 0;
		if (len === 0) {
			return -1;
		}
		var n = +fromIndex || 0;
		if (Math.abs(n) === Infinity) {
			n = 0;
		}
		if (n >= len) {
			return -1;
		}
		k = Math.max(n >= 0 ? n : len - Math.abs(n), 0);
		while (k < len) {
			if (k in O && O[k] === searchElement) {
				return k;
			}
			k++;
		}
		return -1;
	};
}

boxSprites = ["pokesprite", "pokesprite"]
fainted = []
if (!localStorage.boxspriteindex) {
localStorage.boxspriteindex = 1
}
sprite_style = boxSprites[parseInt(localStorage.boxspriteindex)]

// Battle sprites are animated GIFs in img/front and img/back. With the "Animated Sprites" setting off
// (localStorage.stillSprites == "1") they come from img/front-still and img/back-still instead: each GIF's first
// frame as a PNG, made by scripts/make_still_sprites.py.
function areBattleSpritesStill() {
	return localStorage.stillSprites === "1";
}

function battleSpriteFolder(folder) {
	return areBattleSpritesStill() ? folder + "-still" : folder;
}

function battleSpriteSuffix() {
	return areBattleSpritesStill() ? "png" : "gif";
}

var BATTLE_SPRITE_PATH = /\/img\/(front|back)(?:-still)?\/([^\/?#]+)\.(?:gif|png)(?=$|[?#])/;

// Point the sprite globals and every battle sprite on the page at the current setting.
function applyBattleSpriteMotion() {
	var still = areBattleSpritesStill();
	document.documentElement.classList.toggle("still-sprites", still);
	trainerSprites = battleSpriteFolder("front");
	playerSprites = battleSpriteFolder("back");
	suffix = battleSpriteSuffix();
	$("img.poke-sprite").each(function () {
		var src = this.getAttribute("src") || "";
		var next = src.replace(BATTLE_SPRITE_PATH, function (match, folder, name) {
			return "/img/" + battleSpriteFolder(folder) + "/" + name + "." + battleSpriteSuffix();
		});
		if (next !== src) this.setAttribute("src", next);
	});
}

// A sprite added after the stills were made has no still yet: show its GIF rather than a broken image.
document.addEventListener("error", function (event) {
	var img = event.target;
	if (!img || img.tagName !== "IMG" || !img.classList.contains("poke-sprite")) return;
	var src = img.getAttribute("src") || "";
	var match = src.match(/\/img\/(front|back)-still\/([^\/?#]+)\.png/);
	if (match) img.setAttribute("src", src.replace(match[0], "/img/" + match[1] + "/" + match[2] + ".gif"));
}, true);

function startsWith(string, target) {
	return (string || '').slice(0, target.length) === target;
}

function titleIncludesEmeraldImperium() {
	return typeof TITLE === 'string' && TITLE.includes('Emerald Imperium');
}

function isLeftPlayerPoke(pokeObj) {
	return $(pokeObj).attr('id') === 'p1';
}

var MOVE_TYPE_CHANGE_ABILITIES = ['Protean', 'Libero'];
var FIXED_SEQUENCE_MULTI_HIT_MOVES = ['Triple Kick', 'Triple Axel'];

function isRangedMultiHitMove(move) {
	return !!(move && Array.isArray(move.multihit) &&
		FIXED_SEQUENCE_MULTI_HIT_MOVES.indexOf(move.name) === -1);
}

function ensureSingleHitOption(moveHitsSelect) {
	var select = $(moveHitsSelect);
	if (!select.children('option[value="1"]').length) {
		select.prepend('<option value="1">1 hit</option>');
	}
}

function setDefaultMoveHitsForMoveGroup(pokeObj, moveGroupObj, move) {
	var moveHits = $(moveGroupObj).children(".move-hits");
	if (isRangedMultiHitMove(move)) {
		ensureSingleHitOption(moveHits);
	}
	moveHits.val(getDefaultMoveHitsForPoke(pokeObj, move));
}

function getDefaultMoveHitsForPoke(pokeObj, move) {
	var pokemon = $(pokeObj);
	if (!isRangedMultiHitMove(move)) {
		return 3;
	}

	if (move.multihit[1] === 2) {
		return 2;
	}

	if (pokemon.find(".ability").val() === "Skill Link") {
		return 5;
	}

	if (pokemon.find(".item").val() === "Loaded Dice") {
		return 4;
	}

	if (!titleIncludesEmeraldImperium() && isLeftPlayerPoke(pokemon) && move.multihit[1] <= 5) {
		return move.multihit[0];
	}

	return 3;
}

function hasMoveTypeChangeAbility(ability) {
	return MOVE_TYPE_CHANGE_ABILITIES.indexOf(ability) !== -1;
}

function syncMoveTypeToggleState(pokeObj, resetChecked) {
	var $pokeObj = $(pokeObj);
	const selectedAbility = $pokeObj.find(".ability").val();
	var hasMoveTypeAbility = hasMoveTypeChangeAbility(selectedAbility) &&
		!globalThis.PokewebCalcRules?.abilityControls(currentPokewebAbilities(), selectedAbility,
			readPokewebAbilityState($pokeObj).pokewebAbilityId);
	var $toggles = $pokeObj.find(".move-type-toggle");
	var $labels = $pokeObj.find(".move-type-toggle-btn");

	if (!hasMoveTypeAbility) {
		resetChecked = true;
	}

	if (resetChecked) {
		$toggles.prop("checked", false);
	}

	$toggles.prop("disabled", !hasMoveTypeAbility);

	if (hasMoveTypeAbility) {
		$labels.show();
	} else {
		$labels.hide();
	}

	updateMoveTypeSelectStyles($pokeObj);
}

function updateMoveTypeSelectStyles(pokeObj) {
	var $pokeObj = $(pokeObj);
	var hasOverride = $pokeObj.find(".move-type-toggle:checked").length > 0;
	$pokeObj.find(".type1, .type2").toggleClass("move-type-toggle-active", hasOverride);
}

function getMoveTypeOverride(pokeInfo) {
	var $pokeInfo = $(pokeInfo);
	if (!hasMoveTypeChangeAbility($pokeInfo.find(".ability").val())) {
		return null;
	}

	var $selectedToggle = $pokeInfo.find(".move-type-toggle:checked").first();
	if (!$selectedToggle.length) {
		return null;
	}

	var moveType = $selectedToggle.closest(".move1, .move2, .move3, .move4").find(".move-type").val();
	if (!moveType) {
		return null;
	}

	return [moveType, ""];
}

function getDefensiveMoveTypeOverridePokemon(pokemon, pokeInfo) {
	var moveTypeOverride = getMoveTypeOverride(pokeInfo);
	if (!moveTypeOverride) {
		return pokemon;
	}

	var overrideTypes = moveTypeOverride.filter(Boolean);
	if (!overrideTypes.length) {
		return pokemon;
	}

	var overriddenPokemon = pokemon.clone();
	overriddenPokemon.types = overrideTypes;
	overriddenPokemon.species.types = overrideTypes;
	return overriddenPokemon;
}

function shouldHideAllEvColumns() {
	return typeof settings !== 'undefined' && settings && !settings.hasEvs;
}

function pokeHasAnyVisibleEvs(pokeObj) {
	var hasNonZeroEv = false;
	$(pokeObj).find('.evs').each(function () {
		if ((parseInt($(this).val(), 10) || 0) !== 0) {
			hasNonZeroEv = true;
			return false;
		}
	});
	return hasNonZeroEv;
}

function setEvColumnVisibility(tableSelector, shouldShow) {
	var table = $(tableSelector);
	if (!table.length) {
		return;
	}

	if (shouldShow) {
		table.find('.ev-col').show();
	} else {
		table.find('.ev-col').hide();
	}
}

function syncEvColumnVisibility() {
	if (shouldHideAllEvColumns()) {
		setEvColumnVisibility('.left-table table', false);
		setEvColumnVisibility('.right-table table', false);
		return;
	}

	setEvColumnVisibility('.left-table table', true);
	setEvColumnVisibility('.right-table table', pokeHasAnyVisibleEvs($('#p2')));
}

var LEGACY_STATS_RBY = ["hp", "at", "df", "sl", "sp"];
var LEGACY_STATS_GSC = ["hp", "at", "df", "sa", "sd", "sp"];
var LEGACY_STATS = [[], LEGACY_STATS_RBY, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC];
var HIDDEN_POWER_REGEX = /Hidden Power(\w*)/;
var TYPED_HIDDEN_POWER_REGEX = /^(?:Hidden Power|HP)\s+\w+$/;

var CALC_STATUS = {
	'Healthy': '',
	'Paralyzed': 'par',
	'Poisoned': 'psn',
	'Badly Poisoned': 'tox',
	'Burned': 'brn',
	'Asleep': 'slp',
	'Frozen': 'frz',
	'Confused': ''
};

var STATUS_COLOR_MAP = {
	'Burned': '#a34d14',
	'Paralyzed': '#f1fa8c',
	'Poisoned': '#ff79c6',
	'Badly Poisoned': '#ff79c6',
	'Frozen': '#8be9fd',
	'Confused': '#bd93f9'
};

var CHIP_DAMAGE_WEATHER_CLASS = {
	'Sand': 'sand',
	'Hail': 'hail'
};

var STATUS_ALIAS_MAP = {
	'': 'Healthy',
	'healthy': 'Healthy',
	'burn': 'Burned',
	'burned': 'Burned',
	'brn': 'Burned',
	'paralysis': 'Paralyzed',
	'paralyzed': 'Paralyzed',
	'paralysed': 'Paralyzed',
	'par': 'Paralyzed',
	'poison': 'Poisoned',
	'poisoned': 'Poisoned',
	'psn': 'Poisoned',
	'toxic': 'Badly Poisoned',
	'toxic poison': 'Badly Poisoned',
	'badly poisoned': 'Badly Poisoned',
	'tox': 'Badly Poisoned',
	'freeze': 'Frozen',
	'frozen': 'Frozen',
	'frz': 'Frozen',
	'sleep': 'Asleep',
	'asleep': 'Asleep',
	'slp': 'Asleep',
	'confuse': 'Confused',
	'confused': 'Confused',
	'confusion': 'Confused'
};

var lastOpposingTrainerIdentity = null;

var pokewebOpening = {
	global: {trickroom: "Trick Room", watersport: "Water Sport", mudsport: "Mud Sport"},
	side: {safeguard: "Safeguard", mist: "Mist", luckychant: "Lucky Chant", rainbow: "Rainbow",
		seaoffire: "Sea of Fire", swamp: "Swamp", toxicspikes: "Toxic Spikes"}
};
var pokewebOpeningSource;
var pokewebOpeningTrainer;
var pokewebOpeningHasWeather;

function pokewebOpeningInput(name, suffix) {
	return $("#pokeweb-" + name + suffix);
}

function buildPokewebOpeningInputs() {
	if ($("#pokeweb-opening-global").children().length) return;
	for (const [suffix, fields, container] of [
		["", pokewebOpening.global, "#pokeweb-opening-global"],
		["L", pokewebOpening.side, "#pokeweb-opening-side-l"],
		["R", pokewebOpening.side, "#pokeweb-opening-side-r"]
	]) {
		if (suffix) $(container).append($("<div>").text(suffix === "L" ? "Player's side" : "Opponent's side"));
		for (const [field, label] of Object.entries(fields)) {
			const controlId = "pokeweb-" + field + suffix;
			const control = field === "toxicspikes" ?
				$("<select>").append([0, 1, 2].map(n => $("<option>", {value: n, text: n}))) :
				$("<input>", {type: "checkbox"});
			control.attr("id", controlId).addClass("calc-trigger").on("change", function () {
				if (!restoringCalcSets) setTimeout(performCalculations, 0);
			});
			$(container).append($("<label>").attr("for", controlId).append(control, " " + label + " "));
		}
	}
}

function applyPokewebOpening(set) {
	const data = typeof backup_data === "undefined" ? undefined : backup_data;
	const enabled = data?.pokewebBattleRules?.version === 1;
	$("#pokeweb-opening-fields").prop("hidden", !enabled);
	if (!enabled) {
		pokewebOpeningSource = undefined;
		pokewebOpeningTrainer = undefined;
		pokewebOpeningHasWeather = false;
		return false;
	}
	buildPokewebOpeningInputs();
	const trainer = Number.isInteger(set?.tr_id) ? set.tr_id : null;
	if (pokewebOpeningSource === data && pokewebOpeningTrainer === trainer) return true;
	const values = PokewebCalcRules.openingValues(trainer === null ? undefined : set);
	pokewebOpeningSource = data;
	pokewebOpeningTrainer = trainer;
	for (const field of ["gravity", "magicroom", "wonderroom"]) {
		$("#" + field).prop("checked", Boolean(values.global[field]));
	}
	for (const [suffix, side] of [["L", values.left], ["R", values.right]]) {
		for (const [field, control] of Object.entries({reflect: "reflect", lightscreen: "lightScreen", tailwind: "tailwind", stealthrock: "sr"})) {
			$("#" + control + suffix).prop("checked", Boolean(side[field]));
		}
		$("#spikes" + suffix + (side.spikes || 0)).prop("checked", true);
		pokewebOpeningInput("toxicspikes", suffix).val(side.toxicspikes || 0);
		for (const field of Object.keys(pokewebOpening.side)) {
			pokewebOpeningInput(field, suffix).prop("checked", Boolean(side[field]));
		}
	}
	for (const field of Object.keys(pokewebOpening.global)) {
		pokewebOpeningInput(field, "").prop("checked", Boolean(values.global[field]));
	}
	pokewebOpeningHasWeather = trainer !== null && ["Clear", "Sun", "Rain", "Hail", "Sand", "Snow"].includes(set.weather);
	if (pokewebOpeningHasWeather) $("#" + set.weather.toLowerCase()).prop("checked", true);
	return pokewebOpeningHasWeather;
}

function readPokewebOpening(fields, suffix) {
	const values = {};
	if ($("#pokeweb-opening-fields").prop("hidden") !== false) return values;
	for (const field of Object.keys(fields)) {
		const control = pokewebOpeningInput(field, suffix);
		values[field] = field === "toxicspikes" ? Number(control.val()) || 0 : Number(control.prop("checked"));
	}
	return values;
}

var hardloveOpeningTrainer = null;
var hardloveOpening = {};

function applyHardloveOpening(set) {
	const openings = typeof backup_data === "undefined" ? null : backup_data?.hardloveOpenings;
	const trainer = openings ? set?.tr_id ?? null : null;
	if (trainer === hardloveOpeningTrainer) return Boolean(hardloveOpening.weather);
	const previous = hardloveOpening;
	hardloveOpening = openings?.[trainer] || {};
	hardloveOpeningTrainer = trainer;

	if (hardloveOpening.weather || previous.weather) {
		$("#" + (hardloveOpening.weather || "clear")).prop("checked", true);
		lastManualWeather = $("input[name='weather']:checked").val();
		lastAutoWeather = ["", ""];
	}
	if (hardloveOpening.electricTerrain || previous.electricTerrain) {
		$("input[name='terrain']").prop("checked", false);
		$("#electric").prop("checked", Boolean(hardloveOpening.electricTerrain));
		lastManualTerrain = "No terrain";
		lastAutoTerrain = ["", ""];
		getTerrainEffects.call($("#p2 .ability")[0]);
	}
	if (hardloveOpening.enemyTailwind || previous.enemyTailwind) {
		$("#tailwindR").prop("checked", Boolean(hardloveOpening.enemyTailwind));
	}
	if (hardloveOpening.playerSpikes || previous.playerSpikes) {
		$("#spikesL" + (hardloveOpening.playerSpikes || 0)).prop("checked", true);
	}
	$("#hardlove-opening-fields").prop("hidden", !hardloveOpening.trickRoom && !hardloveOpening.playerToxicSpikes);
	$("#hardlove-trick-room-field").prop("hidden", !hardloveOpening.trickRoom);
	$("#hardlove-trick-room").prop("checked", Boolean(hardloveOpening.trickRoom));
	$("#hardlove-toxic-spikes-field").prop("hidden", !hardloveOpening.playerToxicSpikes);
	$("#hardlove-toxic-spikes").val(hardloveOpening.playerToxicSpikes || 0);
	return Boolean(hardloveOpening.weather);
}

function normalizeStoredStatus(statusValue) {
	var normalizedKey = String(statusValue == null ? '' : statusValue).trim().toLowerCase();
	return STATUS_ALIAS_MAP[normalizedKey] || 'Healthy';
}

function rememberHpStatusEnabled() {
	return localStorage.rememberHpStatus == '1';
}

function getRememberedEnemyStateMap() {
	if (!localStorage.rememberedEnemyHpStatus || typeof isValidJSON !== 'function' || !isValidJSON(localStorage.rememberedEnemyHpStatus)) {
		return {};
	}

	return JSON.parse(localStorage.rememberedEnemyHpStatus);
}

function saveRememberedEnemyStateMap(stateMap) {
	localStorage.rememberedEnemyHpStatus = JSON.stringify(stateMap || {});
}

function getRememberedStateForSet(pokeObj, setId) {
	if (!rememberHpStatusEnabled() || !setId) {
		return null;
	}

	if (setId.includes('(My Box)')) {
		var speciesName = setId.substring(0, setId.indexOf(' ('));
		if (customSets && customSets[speciesName] && customSets[speciesName]['My Box']) {
			return customSets[speciesName]['My Box'];
		}
		return null;
	}

	if (pokeObj && pokeObj.prop('id') === 'p2') {
		return getRememberedEnemyStateMap()[setId] || null;
	}

	return null;
}

function getSetDataFromSetId(setId) {
	if (!setId || setId.indexOf(' (') === -1) {
		return null;
	}

	var speciesName = setId.substring(0, setId.indexOf(' ('));
	var setName = setId.substring(setId.indexOf('(') + 1, setId.lastIndexOf(')'));
	setName = setName.replace(/\)\[\d+\]$/, "").replace(/\[\d+\]$/, "");

	if (!setdex || !setdex[speciesName] || !setdex[speciesName][setName]) {
		return null;
	}

	return setdex[speciesName][setName];
}

function getBoxSetNickname(setData) {
	return String(setData?.nn || setData?.nickname || "").trim();
}

function getMyBoxNicknameFromSetId(setId) {
	return setId && setId.endsWith(" (My Box)") ? getBoxSetNickname(getSetDataFromSetId(setId)) : "";
}

// The display label can change without changing the ID used by the calculator.
function getSetSelectorLabel(setId) {
	var nickname = getMyBoxNicknameFromSetId(setId);
	return nickname ? setId.slice(0, setId.lastIndexOf(" (")) + " (" + nickname + ")" : setId;
}

function refreshMyBoxSelectorLabel(selector) {
	var setId = selector.value;
	if (setId && setId.endsWith(" (My Box)")) {
		$(selector).prev(".select2-container").find(".select2-chosen").text(getSetSelectorLabel(setId));
	}
}

function getImportedAbilitySlotDisplaySuffix(pokeObj) {
	if (!pokeObj || !pokeObj.length || pokeObj.attr('id') !== 'p1') {
		return '';
	}

	var setId = pokeObj.find('input.set-selector').val();
	if (!setId || setId.indexOf('(My Box)') === -1) {
		return '';
	}

	var speciesName = setId.substring(0, setId.indexOf(' ('));
	var setData = customSets &&
		customSets[speciesName] &&
		customSets[speciesName]['My Box'];

	return getAbilitySlotDisplaySuffix(setData && setData.abilitySlotId);
}

function shouldShowAbilitySlotDisplay() {
	return localStorage.showAbilitySlot == '1';
}

function getAbilitySlotDisplaySuffix(abilitySlotId) {
	var numericAbilitySlotId = Number(abilitySlotId);
	if (!shouldShowAbilitySlotDisplay() || !Number.isInteger(numericAbilitySlotId) || numericAbilitySlotId < 1) {
		return '';
	}

	return ` (${numericAbilitySlotId})`;
}

function updateImportedAbilitySlotDisplay(pokeObj) {
	if (!pokeObj || !pokeObj.length) {
		return;
	}

	var abilitySelect = pokeObj.find('.ability');
	var rawAbility = String(abilitySelect.val() || '').trim();
	var suffix = rawAbility ? getImportedAbilitySlotDisplaySuffix(pokeObj) : '';

	abilitySelect.find('option').each(function () {
		var option = $(this);
		var baseLabel = option.attr('data-base-label');
		if (typeof baseLabel === 'undefined') {
			baseLabel = option.text();
			option.attr('data-base-label', baseLabel);
		}
		option.text(baseLabel);
	});

	if (rawAbility) {
		var selectedOption = abilitySelect.find('option:selected');
		if (selectedOption.length) {
			var selectedBaseLabel = selectedOption.attr('data-base-label') || rawAbility;
			selectedOption.text(selectedBaseLabel + suffix);
		}
	}

	var chosen = abilitySelect.prev('.select2-container').find('.select2-chosen');
	if (chosen.length) {
		chosen.text(rawAbility ? (rawAbility + suffix) : rawAbility);
	}
}

function applyRememberedHpStatusToPokeInfo(pokeObj, setId) {
	var rememberedState = getRememberedStateForSet(pokeObj, setId);
	if (!rememberedState || typeof rememberedState !== 'object') {
		return;
	}

	var maxHp = parseInt(pokeObj.find('.max-hp').text(), 10) || 0;
	var rememberedCurrentHp = parseInt(rememberedState.currentHp, 10);

	if (typeof rememberedState.status !== 'undefined') {
		pokeObj.find('.status').val(normalizeStoredStatus(rememberedState.status));
		syncStatusSelectUi(pokeObj.find('.status'));
	}

	if (maxHp > 0 && Number.isFinite(rememberedCurrentHp)) {
		rememberedCurrentHp = Math.max(0, Math.min(maxHp, rememberedCurrentHp));
		pokeObj.find('.current-hp').val(rememberedCurrentHp);
		calcPercentHP(pokeObj, maxHp, rememberedCurrentHp);
	}
}

function persistRememberedHpStatusForPoke(pokeObj) {
	if (!rememberHpStatusEnabled() || !pokeObj || !pokeObj.length) {
		return;
	}

	var setId = pokeObj.find('input.set-selector').val();
	if (!setId) {
		return;
	}

	var maxHp = parseInt(pokeObj.find('.max-hp').text(), 10) || 0;
	var currentHp = parseInt(pokeObj.find('.current-hp').val(), 10);
	var normalizedStatus = normalizeStoredStatus(pokeObj.find('.status').val());

	if (!Number.isFinite(currentHp)) {
		currentHp = maxHp;
	}
	currentHp = Math.max(0, Math.min(maxHp, currentHp));

	if (setId.includes('(My Box)')) {
		var speciesName = setId.substring(0, setId.indexOf(' ('));
		if (!customSets || !customSets[speciesName] || !customSets[speciesName]['My Box']) {
			return;
		}

		customSets[speciesName]['My Box'].status = normalizedStatus;
		if (maxHp > 0 && currentHp < maxHp) {
			customSets[speciesName]['My Box'].currentHp = currentHp;
		} else {
			delete customSets[speciesName]['My Box'].currentHp;
		}
		updateDex(customSets);
		customSets = JSON.parse(localStorage.customsets || '{}');
		return;
	}

	if (pokeObj.prop('id') !== 'p2') {
		return;
	}

	var rememberedEnemyState = getRememberedEnemyStateMap();
	var baseEnemyStatus = getNormalizedSetStatus(getSetDataFromSetId(setId));
	var nextEnemyState = {};
	if (normalizedStatus !== baseEnemyStatus) {
		nextEnemyState.status = normalizedStatus;
	}
	if (maxHp > 0 && currentHp < maxHp) {
		nextEnemyState.currentHp = currentHp;
	}

	if (Object.keys(nextEnemyState).length > 0) {
		rememberedEnemyState[setId] = nextEnemyState;
	} else {
		delete rememberedEnemyState[setId];
	}

	saveRememberedEnemyStateMap(rememberedEnemyState);
}

function getStatusDropdownColor(statusValue) {
	return STATUS_COLOR_MAP[normalizeStoredStatus(statusValue)] || '';
}

function applyStatusSelectColor(statusSelect) {
	var select = $(statusSelect);
	if (!select.length) {
		return;
	}

	var color = getStatusDropdownColor(select.val());
	if (color) {
		select.css('color', color);
	} else {
		select.css('color', '');
	}
}

function syncStatusSelectUi(statusSelect) {
	var select = $(statusSelect);
	if (!select.length) {
		return;
	}

	if (normalizeStoredStatus(select.val()) === 'Badly Poisoned') {
		select.parent().children(".toxic-counter").show();
	} else {
		select.parent().children(".toxic-counter").hide();
	}

	applyStatusSelectColor(select);
	renderPokeChipDamage(select.closest(".poke-info"));
}

function trainerOpeningHp(set, maximum) {
	if (!set || !Number.isFinite(maximum) || maximum <= 0) return maximum;
	if (Number.isInteger(set.startingHp) && set.startingHp > 0) return Math.min(maximum, set.startingHp);
	if (Number.isInteger(set.startingHpPercent) && set.startingHpPercent > 0 && set.startingHpPercent <= 100) {
		return Math.max(1, Math.floor(maximum * set.startingHpPercent / 100));
	}
	return maximum;
}

function getNormalizedSetStatus(setData) {
	return normalizeStoredStatus(setData && setData.status);
}

function getChipDamageGenNum() {
	return Number((settings && settings.damageGen) || gen || 8);
}

function getChipDamageWeather() {
	if (getChipDamageGenNum() === 2) {
		return $("input:radio[name='gscWeather']:checked").val() || "";
	}

	return $("input:radio[name='weather']:checked").val() || "";
}

function getPokeInfoMaxHp(poke) {
	return parseInt($(poke).find(".max-hp").text(), 10) || 0;
}

function getPokeInfoAbility(poke) {
	return $(poke).find(".ability").val() || "";
}

function isPokeInfoItemActive(poke) {
	var itemToggle = $(poke).find(".itemToggle");
	// Checked first: it needs no layout, while ":visible" makes the browser lay out the page after every change.
	return itemToggle.is(":checked") || !itemToggle.is(":visible");
}

function getPokeInfoItem(poke) {
	return isPokeInfoItemActive(poke) ? ($(poke).find(".item").val() || "") : "";
}

function pokeInfoHasAbility(poke) {
	var ability = getPokeInfoAbility(poke);
	for (var i = 1; i < arguments.length; i++) {
		if (ability === arguments[i]) {
			return true;
		}
	}

	return false;
}

function pokeInfoHasItem(poke) {
	var item = getPokeInfoItem(poke);
	for (var i = 1; i < arguments.length; i++) {
		if (item === arguments[i]) {
			return true;
		}
	}

	return false;
}

function pokeInfoHasType(poke) {
	var types = [$(poke).find(".type1").val(), $(poke).find(".type2").val()];
	for (var i = 1; i < arguments.length; i++) {
		if (types.includes(arguments[i])) {
			return true;
		}
	}

	return false;
}

function isTeraformZeroActive() {
	return (getPokeInfoAbility($("#p1")) === "Teraform Zero" && $("#p1 .abilityToggle").is(":checked")) ||
		(getPokeInfoAbility($("#p2")) === "Teraform Zero" && $("#p2 .abilityToggle").is(":checked"));
}

function isWeatherSuppressedByActivePokemon() {
	return pokeInfoHasAbility($("#p1"), "Air Lock", "Cloud Nine") ||
		pokeInfoHasAbility($("#p2"), "Air Lock", "Cloud Nine") ||
		isTeraformZeroActive();
}
function createChipDamageEntry(kind, label, damage) {
	if (!Number.isFinite(damage) || damage < 1) {
		return null;
	}

	return {
		kind: kind,
		label: label,
		damage: damage
	};
}

function createChipHealingEntry(healing, sources) {
	if (!Number.isFinite(healing) || healing < 1) {
		return null;
	}

	return {
		kind: "healing",
		label: sources.length ? sources.join(", ") : "Recovery",
		damage: healing,
		sign: "+"
	};
}

function getPokeInfoModifiedStat(poke, statClass) {
	var pokeObj = $(poke);
	var rawStat = parseInt(pokeObj.find("." + statClass + " .total").text(), 10) || 0;
	var boost = ~~pokeObj.find("." + statClass + " .boost").val();

	if (!rawStat) {
		return 0;
	}

	if (getChipDamageGenNum() < 3) {
		var pastGenBoostTable = [1, 1.5, 2, 2.5, 3, 3.5, 4];
		var pastGenDropTable = [100, 66, 50, 40, 33, 28, 25];
		return boost >= 0
			? Math.floor(rawStat * pastGenBoostTable[boost])
			: Math.floor(rawStat * pastGenDropTable[-boost] / 100);
	}

	return boost >= 0
		? Math.floor(rawStat * (2 + boost) / 2)
		: Math.floor(rawStat * 2 / (2 - boost));
}

function getConfusionChipDamage(poke) {
	if (normalizeStoredStatus($(poke).find(".status").val()) !== "Confused") {
		return null;
	}

	var level = ~~$(poke).find(".level").val() || 1;
	var attack = getPokeInfoModifiedStat(poke, "at");
	var defense = getPokeInfoModifiedStat(poke, "df");

	if (!attack || !defense) {
		return null;
	}

	var levelFactor = Math.floor(2 * level / 5) + 2;
	var baseDamage = Math.floor(Math.floor(levelFactor * 40 * attack / defense) / 50) + 2;
	var minDamage = Math.max(1, Math.floor(baseDamage * 85 / 100));
	var maxDamage = Math.max(1, baseDamage);
	var damageText = minDamage === maxDamage ? String(maxDamage) : minDamage + "-" + maxDamage;

	return {
		kind: "confusion",
		label: "Confusion self damage",
		text: "-" + damageText
	};
}

function getStatusChipDamage(poke, maxHp) {
	var status = normalizeStoredStatus($(poke).find(".status").val());
	var genNum = getChipDamageGenNum();

	if (!maxHp || pokeInfoHasAbility(poke, "Magic Guard")) {
		return null;
	}

	if (status === "Poisoned") {
		if (pokeInfoHasAbility(poke, "Poison Heal")) {
			return null;
		}

		return createChipDamageEntry("poison", "Poison damage", Math.floor(maxHp / (genNum === 1 ? 16 : 8)));
	}

	if (status === "Badly Poisoned") {
		if (pokeInfoHasAbility(poke, "Poison Heal")) {
			return null;
		}

		var toxicCounter = Math.max(1, ~~$(poke).find(".toxic-counter").val() || 1);
		return createChipDamageEntry("toxic", "Toxic damage", Math.floor(toxicCounter * maxHp / 16));
	}

	if (status === "Burned") {
		var divisor = genNum < 7 ? 8 : 16;
		if (pokeInfoHasAbility(poke, "Heatproof")) {
			divisor *= 2;
		}

		return createChipDamageEntry("burn", "Burn damage", Math.floor(maxHp / divisor));
	}

	if (status === "Frozen" && titleIncludesEmeraldImperium()) {
		return createChipDamageEntry("frostbite", "Frostbite damage", Math.floor(maxHp / 16));
	}

	return null;
}

function getWeatherChipDamage(poke, maxHp) {
	var weather = getChipDamageWeather();
	var genNum = getChipDamageGenNum();

	if (!maxHp || !CHIP_DAMAGE_WEATHER_CLASS[weather] || isWeatherSuppressedByActivePokemon()) {
		return null;
	}

	if (weather === "Sand") {
		if (pokeInfoHasType(poke, "Rock", "Ground", "Steel") ||
			pokeInfoHasAbility(poke, "Magic Guard", "Overcoat", "Sand Force", "Sand Rush", "Sand Veil") ||
			pokeInfoHasItem(poke, "Safety Goggles")) {
			return null;
		}

		return createChipDamageEntry("sand", "Sand damage", Math.floor(maxHp / (genNum === 2 ? 8 : 16)));
	}

	if (weather === "Hail") {
		if (pokeInfoHasType(poke, "Ice") ||
			pokeInfoHasAbility(poke, "Magic Guard", "Overcoat", "Snow Cloak", "Ice Body") ||
			pokeInfoHasItem(poke, "Safety Goggles")) {
			return null;
		}

		return createChipDamageEntry("hail", "Hail damage", Math.floor(maxHp / 16));
	}

	return null;
}

function getHealingChipDamage(poke, maxHp) {
	var weather = isWeatherSuppressedByActivePokemon() ? "" : getChipDamageWeather();
	var status = normalizeStoredStatus($(poke).find(".status").val());
	var healing = 0;
	var sources = [];

	if (!maxHp) {
		return null;
	}

	if (weather === "Rain" || weather === "Heavy Rain") {
		if (pokeInfoHasAbility(poke, "Dry Skin")) {
			healing += Math.floor(maxHp / 8);
			sources.push("Dry Skin");
		} else if (pokeInfoHasAbility(poke, "Rain Dish")) {
			healing += Math.floor(maxHp / 16);
			sources.push("Rain Dish");
		}
	} else if ((weather === "Hail" || weather === "Snow") && pokeInfoHasAbility(poke, "Ice Body")) {
		healing += Math.floor(maxHp / 16);
		sources.push("Ice Body");
	}

	if (pokeInfoHasItem(poke, "Leftovers")) {
		healing += Math.floor(maxHp / 16);
		sources.push("Leftovers");
	} else if (pokeInfoHasItem(poke, "Black Sludge") && pokeInfoHasType(poke, "Poison")) {
		healing += Math.floor(maxHp / 16);
		sources.push("Black Sludge");
	}

	if ((status === "Poisoned" || status === "Badly Poisoned") && pokeInfoHasAbility(poke, "Poison Heal")) {
		healing += Math.floor(maxHp / 8);
		sources.push("Poison Heal");
	}

	var grassyHealing = Math.floor(maxHp / 16);
	if (grassyHealing && $("#grassy").prop("checked") && !isTeraformZeroActive() && isPokeInfoGrounded($(poke))) {
		healing += grassyHealing;
		sources.push("Grassy Terrain");
	}

	return createChipHealingEntry(healing, sources);
}

function getBerryHealingGenNum() {
	var genNum = getChipDamageGenNum();
	var mechanicsGen = typeof gameGen === "undefined" ? genNum : Number(gameGen);
	// gen789 profiles use modern berries unless the hack uses Gen 7 recovery.
	if (mechanicsGen >= 7) {
		return typeof TITLE === "string" && ["Photonic Sun/Prismatic Moon", "Photonic Sun Rebalanced", MEISSA_MOON_TITLE].includes(TITLE) ? 7 : 8;
	}
	return genNum;
}

function getBerryHealingEntry(poke, maxHp) {
	var genNum = getBerryHealingGenNum();
	var item = getPokeInfoItem(poke);
	var dislikedStats = {
		"Figy Berry": "atk", "Wiki Berry": "spa", "Mago Berry": "spe",
		"Aguav Berry": "spd", "Iapapa Berry": "def"
	};
	var divisor = item === "Sitrus Berry" && genNum >= 4 ? 4
		: dislikedStats[item] && genNum >= 3 ? (genNum >= 8 ? 3 : genNum === 7 ? 2 : 8) : 0;
	if (!maxHp || !divisor) {
		return null;
	}

	var ability = getPokeInfoAbility(poke);
	var opponent = $(poke).attr("id") === "p1" ? $("#p2") : $("#p1");
	if (pokeInfoHasAbility(opponent, "Neutralizing Gas")) {
		ability = "";
	}
	var healing = Math.max(1, Math.floor(maxHp / divisor));
	var details = [];
	if (ability === "Ripen") {
		healing *= 2;
		details.push("Ripen doubles recovery");
	}

	var nature = calc.NATURES[$(poke).find(".nature").val()];
	var dislikesFlavor = nature && nature[0] !== nature[1] && nature[1] === dislikedStats[item];
	var causesConfusion = dislikesFlavor && ability !== "Own Tempo";
	if (causesConfusion) {
		details.push("Disliked flavor: causes confusion when eaten");
	} else if (dislikesFlavor && ability === "Own Tempo") {
		details.push("Own Tempo prevents confusion");
	}
	return {
		kind: "berry-healing",
		label: item + ": restores " + healing + " HP when eaten" + (details.length ? "; " + details.join("; ") : ""),
		damage: healing,
		text: "+" + healing + (causesConfusion ? " + ??" : "")
	};
}

function getChipDamageEntries(poke) {
	var maxHp = getPokeInfoMaxHp(poke);
	return [
		getStatusChipDamage(poke, maxHp),
		getWeatherChipDamage(poke, maxHp),
		getHealingChipDamage(poke, maxHp),
		getBerryHealingEntry(poke, maxHp),
		getConfusionChipDamage(poke)
	].filter(Boolean);
}

function renderPokeChipDamage(poke) {
	var pokeObj = $(poke);
	var chipList = pokeObj.find(".chip-damage-list");
	if (!chipList.length) {
		return;
	}

	// The chips are worked out before the list is touched, and the list is rebuilt only when they change: a rebuild
	// between the layout checks above (the item's checkbox) made the browser lay out the page again for each one, and
	// the list is a live region, so screen readers announced every rebuild.
	var chips = getChipDamageEntries(pokeObj).map(function (chip) {
		return {
			kind: chip.kind,
			label: chip.label,
			text: chip.text || ((chip.sign || "-") + chip.damage + " per turn")
		};
	});
	var key = JSON.stringify(chips);
	if (chipList.attr("data-chips") === key) {
		return;
	}

	chipList.attr("data-chips", key);
	chipList.empty();
	chips.forEach(function (chip) {
		$("<span />", {
			"class": "chip-damage chip-damage--" + chip.kind,
			"title": chip.label
		}).text(chip.text).appendTo(chipList);
	});
}

function refreshChipDamageDisplays() {
	renderPokeChipDamage($("#p1"));
	renderPokeChipDamage($("#p2"));
}

function pushUniqueTrainerIdentityValue(values, nextValue) {
	if (!nextValue || values.includes(nextValue)) {
		return;
	}

	values.push(nextValue);
}

function getOpposingTrainerIdentity(setId, trainerSetIds) {
	if (opposingPreviewState.mode === 'b2b' && getOpposingPreviewTeamIndex(setId) >= 0) {
		trainerSetIds = opposingPreviewState.teams.flatMap(function(team) { return team.setIds });
	}
	var candidateSetIds = [];
	var addCandidateSetId = function(nextSetId) {
		if (typeof nextSetId !== 'string' || !nextSetId) {
			return;
		}

		var normalizedSetId = nextSetId.split('[')[0];
		if (!candidateSetIds.includes(normalizedSetId)) {
			candidateSetIds.push(normalizedSetId);
		}
	};

	if (Array.isArray(trainerSetIds)) {
		for (var i = 0; i < trainerSetIds.length; i++) {
			addCandidateSetId(trainerSetIds[i]);
		}
	}
	addCandidateSetId(setId);

	var trainerIds = [];
	var trainerNames = [];
	for (var candidateIndex = 0; candidateIndex < candidateSetIds.length; candidateIndex++) {
		var candidateSetId = candidateSetIds[candidateIndex];
		var trainerId = getTrainerPreviewTrainerIdFromSet(candidateSetId);
		if (trainerId) {
			pushUniqueTrainerIdentityValue(trainerIds, String(trainerId));
		}

		var trainerName = getTrainerPreviewName(candidateSetId);
		if (trainerName) {
			pushUniqueTrainerIdentityValue(trainerNames, trainerName.toLowerCase());
		}
	}

	trainerIds.sort();
	trainerNames.sort();

	if (trainerIds.length > 1) {
		return 'group:id:' + trainerIds.join('|');
	}
	if (trainerNames.length > 1) {
		return 'group:name:' + trainerNames.join('|');
	}
	if (trainerIds.length === 1) {
		return 'id:' + trainerIds[0];
	}
	if (trainerNames.length === 1) {
		return 'name:' + trainerNames[0];
	}

	return '';
}

function resetAllPlayerCustomSetStatusesToHealthy(options) {
	var config = options || {};
	if (typeof customSets !== 'object' || !customSets) {
		saveRememberedEnemyStateMap({});
		return false;
	}

	var didUpdate = false;
	for (var speciesName in customSets) {
		if (!customSets[speciesName] || !customSets[speciesName]['My Box']) {
			continue;
		}

		if (customSets[speciesName]['My Box'].status !== 'Healthy') {
			customSets[speciesName]['My Box'].status = 'Healthy';
			didUpdate = true;
		} else if (typeof customSets[speciesName]['My Box'].status === 'undefined') {
			customSets[speciesName]['My Box'].status = 'Healthy';
			didUpdate = true;
		}
		if (typeof customSets[speciesName]['My Box'].currentHp !== 'undefined') {
			delete customSets[speciesName]['My Box'].currentHp;
			didUpdate = true;
		}
	}

	saveRememberedEnemyStateMap({});

	if (!didUpdate) {
		if (config.syncActiveUi && $('#p1 .set-selector').val() && $('#p1 .set-selector').val().includes('(My Box)')) {
			var leftMaxHp = parseInt($('#p1 .max-hp').text(), 10) || 0;
			$('#p1 .status').val('Healthy');
			if (leftMaxHp > 0) {
				$('#p1 .current-hp').val(leftMaxHp);
				calcPercentHP($('#p1'), leftMaxHp, leftMaxHp);
			}
			syncStatusSelectUi($('#p1 .status'));
		}
		return false;
	}

	updateDex(customSets);
	customSets = JSON.parse(localStorage.customsets || '{}');

	if (config.syncActiveUi && $('#p1 .set-selector').val() && $('#p1 .set-selector').val().includes('(My Box)')) {
		var activeLeftMaxHp = parseInt($('#p1 .max-hp').text(), 10) || 0;
		$('#p1 .status').val('Healthy');
		if (activeLeftMaxHp > 0) {
			$('#p1 .current-hp').val(activeLeftMaxHp);
			calcPercentHP($('#p1'), activeLeftMaxHp, activeLeftMaxHp);
		}
		syncStatusSelectUi($('#p1 .status'));
	}

	return true;
}

function legacyStatToStat(st) {
	switch (st) {
	case 'hp':
		return "hp";
	case 'at':
		return "atk";
	case 'df':
		return "def";
	case 'sa':
		return "spa";
	case 'sd':
		return "spd";
	case 'sp':
		return "spe";
	case 'sl':
		return "spc";
	}
}

// input field validation
var bounds = {
	"level": [0, 100],
	"base": [1, 255],
	"evs": [0, 252],
	"ivs": [0, 31],
	"dvs": [0, 15],
	"move-bp": [0, 65535]
};
for (var bounded in bounds) {
	attachValidation(bounded, bounds[bounded][0], bounds[bounded][1]);
}
function attachValidation(clazz, min, max) {
	$("." + clazz).keyup(function () {
		validate($(this), min, max);
	});
}
function validate(obj, min, max) {
	obj.val(Math.max(min, Math.min(max, ~~obj.val())));
}

// auto-calc stats and current HP on change
$(".level").change(function () {
	var poke = $(this).closest(".poke-info");
	calcHP(poke);
	calcStats(poke);
});
$(".nature").bind("keyup recalc change", function () {
	calcStats($(this).closest(".poke-info"));
	renderPokeChipDamage($(this).closest(".poke-info"));
});
$(".hp .base, .hp .evs, .hp .ivs").bind("keyup recalc change", function () {
	calcHP($(this).closest(".poke-info"));
});
$(".at .base, .at .evs, .at .ivs").bind("keyup recalc change", function () {
	calcStat($(this).closest(".poke-info"), 'at');
});
$(".df .base, .df .evs, .df .ivs").bind("keyup recalc change", function () {
	calcStat($(this).closest(".poke-info"), 'df');
});
$(".sa .base, .sa .evs, .sa .ivs").bind("keyup recalc change", function () {
	calcStat($(this).closest(".poke-info"), 'sa');
});
$(".sd .base, .sd .evs, .sd .ivs").bind("keyup recalc change", function () {
	calcStat($(this).closest(".poke-info"), 'sd');
});
$(".sp .base, .sp .evs, .sp .ivs").bind("keyup recalc change", function () {
	calcStat($(this).closest(".poke-info"), 'sp');
});
$(".sl .base").keyup(function () {
	calcStat($(this).closest(".poke-info"), 'sl');
});
$(".at .dvs").keyup(function () {
	var poke = $(this).closest(".poke-info");
	calcStat(poke, 'at');
	poke.find(".hp .dvs").val(getHPDVs(poke));
	calcHP(poke);
});
$(".df .dvs").keyup(function () {
	var poke = $(this).closest(".poke-info");
	calcStat(poke, 'df');
	poke.find(".hp .dvs").val(getHPDVs(poke));
	calcHP(poke);
});
$(".sa .dvs").keyup(function () {
	var poke = $(this).closest(".poke-info");
	calcStat(poke, 'sa');
	poke.find(".sd .dvs").val($(this).val());
	calcStat(poke, 'sd');
	poke.find(".hp .dvs").val(getHPDVs(poke));
	calcHP(poke);
});
$(".sp .dvs").keyup(function () {
	var poke = $(this).closest(".poke-info");
	calcStat(poke, 'sp');
	poke.find(".hp .dvs").val(getHPDVs(poke));
	calcHP(poke);
});
$(".sl .dvs").keyup(function () {
	var poke = $(this).closest(".poke-info");
	calcStat(poke, 'sl');
	poke.find(".hp .dvs").val(getHPDVs(poke));
	calcHP(poke);
});

$(".ivs, .dvs").bind("keyup change", function () {
	refreshInferredHiddenPower($(this).closest(".poke-info"));
});

$(".ivs-header").on("mouseenter focusin", function () {
	var hiddenPower = calculateHiddenPowerFromIVs($(this).closest(".poke-info"));
	$(this).find(".hidden-power-tooltip").text(hiddenPower.type);
});

$(".evs").bind("keyup change", function () {
	syncEvColumnVisibility();
});

function getHPDVs(poke) {
	return (~~poke.find(".at .dvs").val() % 2) * 8 +
(~~poke.find(".df .dvs").val() % 2) * 4 +
(~~poke.find(".sp .dvs").val() % 2) * 2 +
(~~poke.find(gen === 1 ? ".sl .dvs" : ".sa .dvs").val() % 2);
}

function calcStats(poke) {
	for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
		calcStat(poke, LEGACY_STATS[gen][i]);
	}
}

function calcCurrentHP(poke, max, percent, skipDraw) {
	var current = Math.round(Number(percent) * Number(max) / 100);
	poke.find(".current-hp").val(current);
	updateHpInputBorderState(poke, max, current);
	if (!skipDraw) drawHealthBar(poke, max, current);
	return current;
}
function calcPercentHP(poke, max, current, skipDraw) {
	var percent = Math.round(100 * Number(current) / Number(max));
	if (percent === 0 && current > 0) {
		percent = 1;
	} else if (percent === 100 & current < max) {
		percent = 99;
	}

	poke.find(".percent-hp").val(percent);
	updateHpInputBorderState(poke, max, current);
	if (!skipDraw) drawHealthBar(poke, max, current);
	return percent;
}
function updateHpInputBorderState(poke, max, current) {
	var numericMax = Number(max);
	var numericCurrent = Number(current);
	var shouldHighlight = Number.isFinite(numericMax) && numericMax > 0 &&
		Number.isFinite(numericCurrent) && numericCurrent < numericMax;
	var borderColor = shouldHighlight ? '#ff5555' : '';

	poke.find('.current-hp, .percent-hp').css('border-color', borderColor);
}
function drawHealthBar(poke, max, current) {
	var fillPercent = 100 * current / max;
	var fillColor = fillPercent > 50 ? "green" : fillPercent > 20 ? "yellow" : "red";

	var healthbar = poke.find(".hpbar");
	healthbar.addClass("hp-" + fillColor);
	var unwantedColors = ["green", "yellow", "red"];
	unwantedColors.splice(unwantedColors.indexOf(fillColor), 1);
	for (var i = 0; i < unwantedColors.length; i++) {
		healthbar.removeClass("hp-" + unwantedColors[i]);
	}
	healthbar.css("background", "linear-gradient(to right, " + fillColor + " " + fillPercent + "%, white 0%");
}
function syncHpInputsAndPersist(hpInput) {
	var poke = $(this).closest(".poke-info");
	if (hpInput) {
		poke = $(hpInput).closest(".poke-info");
	}
	var max = poke.find(".max-hp").text();
	var input = hpInput ? $(hpInput) : $(this);
	if (input.hasClass("current-hp")) {
		validate(input, 0, max);
		calcPercentHP(poke, max, input.val());
	} else {
		validate(input, 0, 100);
		calcCurrentHP(poke, max, input.val());
	}
	persistRememberedHpStatusForPoke(poke);
}

// TODO: these HP inputs should really be input type=number with min=0, step=1, constrained by max=maxHP or 100
$(".current-hp, .percent-hp").on("input keyup change blur", function () {
	syncHpInputsAndPersist(this);
});


function currentPokewebAbilities() {
	const data = typeof backup_data === "undefined" ? undefined : backup_data;
	return globalThis.PokewebCalcRules?.active(data);
}

function readPokewebAbilityState(pokeObj) {
	const select = pokeObj.find(".ability")[0];
	const active = {};
	pokeObj.find(".ability-toggles [data-effect-index]:checked").each(function () {
		active[this.dataset.effectIndex] = true;
	});
	return {
		pokewebAbilityId: Number(select?.selectedOptions[0]?.dataset.romAbilityId) || undefined,
		pokewebAbilityActive: active
	};
}

function syncPokewebAbilityControls(pokeObj, data, recipe, abilityToggle) {
	const controls = abilityToggle.parent();
	const previous = controls.data("recipeContext");
	if (!previous && !recipe) return;
	const set = pokeObj.find("input.set-selector").val();
	if (recipe && previous?.data === data && previous.slot === recipe.slot && previous.set === set) return;

	controls.find(".ability-effect-toggle").remove();
	abilityToggle.removeAttr("data-effect-index data-ability").prop("checked", false);
	if (!recipe) {
		controls.removeData("recipeContext");
		return;
	}
	controls.data("recipeContext", {data, slot: recipe.slot, set});
	controls.prop("hidden", !recipe.toggles.length);
	pokeObj.find(".alliesFainted").val("0");

	recipe.toggles.forEach(({index, label, title}, position) => {
		const repeated = recipe.toggles.some(other => other.index !== index && other.label === label);
		const description = repeated ? label + " · " + title + " #" + (index + 1) : label;
		const input = position === 0 ? abilityToggle : $("<input>", {type: "checkbox", class: "ability-effect-toggle"})
			.on("change", function () {
				if (typeof queueRefreshNextIn === "function") queueRefreshNextIn();
				performCalculations();
			}).appendTo(controls);
		input.attr({"data-effect-index": index, "aria-label": description, title: description});
	});
}

function selectSetAbility(select, set, fallback, allowCustomValue) {
	setSelectValueIfValid(select, set?.ability, fallback, {allowCustomValue});
	const data = currentPokewebAbilities();
	if (!data || !set?.ability || !select[0]) return;
	const matches = Array.from(select[0].options).filter(option => option.value === set.ability);
	if (set.abilityId && data.abilityIds.get(set.abilityId) === set.ability) {
		addPokewebAbilityOptions(select[0], [[set.abilityId, set.ability]]);
		const option = Array.from(select[0].options).find(option => Number(option.dataset.romAbilityId) === set.abilityId);
		if (option) select[0].selectedIndex = option.index;
	} else if (matches.length > 1) {
		const placeholder = matches.find(option => !option.dataset.romAbilityId) ||
			new Option(set.ability + " (choose ROM slot)", set.ability);
		if (!placeholder.parentNode) select[0].add(placeholder);
		select[0].selectedIndex = placeholder.index;
	}
}

function showAbilityExtras(abilityObj, resetMoveTypeToggle) {
	var pokeObj = $(abilityObj).closest(".poke-info");
	updateImportedAbilitySlotDisplay(pokeObj);
	pokeObj.find(".move-group").each(function () {
		var moveName = $(this).find(".select2-chosen").text();
		var move = moves[moveName] || moves['(No Move)'];
		setDefaultMoveHitsForMoveGroup(pokeObj, this, move);
	});

	var ability = pokeObj.find(".ability").val();

	var TOGGLE_ABILITIES = ['Flash Fire', 'Intimidate', 'Minus', 'Plus', 'Slow Start', 'Unburden', 'Stakeout', 'Teraform Zero', 'Bull Rush', 'Quill Rush', 'Illusion', 'Dauntless Shield', 'Intrepid Sword', 'Download', 'Imposter', 'Electromorphosis'];

	if (TITLE.includes(" Null")) {
		TOGGLE_ABILITIES.push("Illuminate")
		TOGGLE_ABILITIES.push("Protean")
	}

	const abilityToggle = pokeObj.find(".abilityToggle");
	const data = currentPokewebAbilities();
	const slot = Number(pokeObj.find(".ability")[0]?.selectedOptions[0]?.dataset.romAbilityId);
	const recipe = globalThis.PokewebCalcRules?.abilityControls(data, ability, slot);
	syncPokewebAbilityControls(pokeObj, data, recipe, abilityToggle);
	if (!recipe) {
		const previousToggleAbility = abilityToggle.attr("data-ability");
		const blitzToggle = TITLE === EMERALD_BLITZ_TITLE && {Forecast: "Switch-in", Eelevate: "After KO"}[ability];
		const hardloveTypeToggle = TITLE === "Hardlove Gold" && hasMoveTypeChangeAbility(ability);
		const wasHardloveTypeToggle = TITLE === "Hardlove Gold" && hasMoveTypeChangeAbility(previousToggleAbility);
		const showToggle = !!blitzToggle || hardloveTypeToggle || TOGGLE_ABILITIES.includes(ability);
		if ((blitzToggle || hardloveTypeToggle || wasHardloveTypeToggle || ["Imposter", "Electromorphosis"].includes(ability)) &&
			(resetMoveTypeToggle || previousToggleAbility !== ability)) {
			abilityToggle.prop("checked", hardloveTypeToggle || ability === "Imposter");
		}
		const blitzLabel = blitzToggle ? ability + ": " + blitzToggle : "";
		abilityToggle.attr({
			"data-ability": ability,
			"title": blitzLabel || (ability === "Electromorphosis" ? "Charged: boost the next Electric move" : "Is this ability active?"),
			"aria-label": blitzLabel || (ability === "Electromorphosis" ? "Electromorphosis charged" : "Ability active")
		});
		abilityToggle.siblings(".blitz-ability-state").text(blitzToggle || "").prop("hidden", !blitzToggle);
		abilityToggle.parent().prop("hidden", !showToggle);
	}
	var boostedStat = $(abilityObj).closest(".poke-info").find(".boostedStat");

	if (ability === "Protosynthesis" || ability === "Quark Drive") {
		boostedStat.show();
		autosetQP($(abilityObj).closest(".poke-info"));
	} else {
		boostedStat.hide();
	}

	const fainted = pokeObj.find(".alliesFainted");
	const usesFaintedCount = recipe ? recipe.fainted : ability === "Supreme Overlord";
	fainted.toggle(usesFaintedCount);
	if (!usesFaintedCount) fainted.val("0");
	syncMoveTypeToggleState(pokeObj, !!resetMoveTypeToggle);
	refreshChipDamageDisplays();
	// detectAutoWeather(abilityObj)
}

$(".ability").bind("keyup change", function () {
	showAbilityExtras(this)
});

function detectAutoWeather(event) {
	if (event?.type === "recalc" && pokewebOpeningHasWeather) {
		autosetTerrain($(this).val(), 0);
		refreshChipDamageDisplays();
		return;
	}
	var is_p1 = $(this).parents("#p1").length > 0
	var ability = $(this).val()
	if (globalThis.PokewebCalcRules?.abilityControls(currentPokewebAbilities(), ability,
		Number(this.selectedOptions?.[0]?.dataset.romAbilityId))) return;
	var weather_abilities = ["Drought", "Drizzle", "Sand Stream", "Snow Warning", "Desolate Land", "Primordial Sea", "Delta Stream", "Orichalcum Pulse"]


	// dont change weather when filtering ability list
	if (is_p1 && !weather_abilities.includes(createPokemon($("#p1")).ability)) {
		return
	}

	// dont change weather if new mon has no weather ability but other mon does
	if (!weather_abilities.includes(ability) && is_p1) {
		if (weather_abilities.includes($("#p2 .ability").val())) {
			return
		}
	}

	if (!weather_abilities.includes(ability) && !is_p1) {
		if (weather_abilities.includes($("#p1 .ability").val())) {
			return
		}
	}

	// set weather according to new mons ability


	if (weather_abilities.includes(ability)) {
		autosetWeather($(this).val(), 0);
      	resultsCache = new Map();
	}
	autosetTerrain($(this).val(), 0);
	refreshChipDamageDisplays();
}

$("#p1 .ability, #p2 .ability").bind("keyup change recalc", detectAutoWeather);

var lastManualWeather = "";
var lastAutoWeather = ["", ""];
function autosetWeather(ability, i) {
	if (hardloveOpening.weather) return;
	var currentWeather = $("input:radio[name='weather']:checked").val();
	if (lastAutoWeather.indexOf(currentWeather) === -1) {
		lastManualWeather = currentWeather;
		lastAutoWeather[1 - i] = "";
	}

	if (INC_EM) {
		ability = ability.replace("Drought", "Desolate Land").replace("Drizzle", "Primordial Sea")
	}

	switch (ability) {
	case "Drought":
	case "Orichalcum Pulse":
		lastAutoWeather[i] = "Sun";
		$("#sun").prop("checked", true);
		break;
	case "Drizzle":
		lastAutoWeather[i] = "Rain";
		$("#rain").prop("checked", true);
		// var bg_width = $('.poke-sprite')[0].width + 40
		// $(".poke-sprite-weather").show().css("background",
		// 	"url(../img/rain.gif)"
		// ).css("width", `${bg_width}px`)
		break;
	case "Sand Stream":
		lastAutoWeather[i] = "Sand";
		$("#sand").prop("checked", true);
		break;
	case "Snow Warning":
		var coldWeather = settings.blankDevMode
			? getBlankDevColdWeather()
			: (settings.damageGen >= 8 && TITLE !== EMERALD_BLITZ_TITLE ? "Snow" : "Hail");
		if (coldWeather) {
			lastAutoWeather[i] = coldWeather;
			$("#" + coldWeather.toLowerCase()).prop("checked", true);
		}
		break;
	case "Desolate Land":
		lastAutoWeather[i] = "Harsh Sunshine";
		$("#harsh-sunshine").prop("checked", true);
		break;
	case "Primordial Sea":
		lastAutoWeather[i] = "Heavy Rain";
		$("#heavy-rain").prop("checked", true);
		break;
	case "Delta Stream":
		lastAutoWeather[i] = "Strong Winds";
		$("#strong-winds").prop("checked", true);
		break;
	default:
		lastAutoWeather[i] = "";
		var newWeather = lastAutoWeather[1 - i] !== "" ? lastAutoWeather[1 - i] : "";
		$("input:radio[name='weather'][value='" + newWeather + "']").prop("checked", true);
		break;
	}
}

var lastManualTerrain = "";
var lastAutoTerrain = ["", ""];
function autosetTerrain(ability, i) {
	if (hardloveOpening.electricTerrain || TITLE === EMERALD_BLITZ_TITLE) return;
	var currentTerrain = $("input:checkbox[name='terrain']:checked").val() || "No terrain";
	if (lastAutoTerrain.indexOf(currentTerrain) === -1) {
		lastManualTerrain = currentTerrain;
		lastAutoTerrain[1 - i] = "";
	}
	// terrain input uses checkbox instead of radio, need to uncheck all first
	$("input:checkbox[name='terrain']:checked").prop("checked", false);
	switch (ability) {
	case "Electric Surge":
	case "Hadron Engine":
		lastAutoTerrain[i] = "Electric";
		$("#electric").prop("checked", true);
		break;
	case "Grassy Surge":
		lastAutoTerrain[i] = "Grassy";
		$("#grassy").prop("checked", true);
		break;
	case "Misty Surge":
		lastAutoTerrain[i] = "Misty";
		$("#misty").prop("checked", true);
		break;
	case "Psychic Surge":
		lastAutoTerrain[i] = "Psychic";
		$("#psychic").prop("checked", true);
		break;
	default:
		lastAutoTerrain[i] = "";
		var newTerrain = lastAutoTerrain[1 - i] !== "" ? lastAutoTerrain[1 - i] : lastManualTerrain;
		if ("No terrain" !== newTerrain) {
			$("input:checkbox[name='terrain'][value='" + newTerrain + "']").prop("checked", true);
		}
		break;
	}
}

function shouldInferHiddenPowerFromIVs(moveName) {
	if (moveName !== "Hidden Power") {
		return false;
	}
	if (typeof settings !== "undefined" && settings && settings.damageGen === 3) {
		return true;
	}
	return typeof TITLE === "string" && TITLE.includes("Platinum");
}

function shouldUseTypedHiddenPowerMoveData(moveName) {
	return typeof TITLE === "string" &&
		(TITLE === "Emerald Kaizo" || TITLE === EMERALD_BLITZ_TITLE || isPlatinumKaizoTitle(TITLE)) &&
		TYPED_HIDDEN_POWER_REGEX.test(moveName || "");
}

function getHiddenPowerDetailsFromIVs(pokeObj, moveName) {
	if (!shouldInferHiddenPowerFromIVs(moveName)) {
		return null;
	}

	return calculateHiddenPowerFromIVs(pokeObj);
}

function calculateHiddenPowerFromIVs(pokeObj) {
	var ivs = {};
	for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
		var legacyStat = LEGACY_STATS[gen][i];
		var stat = legacyStatToStat(legacyStat);
		ivs[stat] = gen > 2 ?
			~~pokeObj.find("." + legacyStat + " .ivs").val() :
			~~pokeObj.find("." + legacyStat + " .dvs").val() * 2 + 1;
	}

	return calc.Stats.getHiddenPower(GENERATION, ivs, true);
}

function refreshInferredHiddenPower(pokeObj) {
	if (!shouldInferHiddenPowerFromIVs("Hidden Power")) {
		return;
	}

	pokeObj.find("select.move-selector").each(function () {
		if ($(this).val() === "Hidden Power") {
			showMoveExtras(this);
		}
	});
}

$(".status").bind("keyup change", function (e) {
	syncStatusSelectUi(this);
	if (e && e.type === 'change') {
		persistRememberedHpStatusForPoke($(this).closest(".poke-info"));
	}
});

$(".toxic-counter").bind("keyup change", function () {
	renderPokeChipDamage($(this).closest(".poke-info"));
});

$("input:radio[name='weather'], input:radio[name='gscWeather']").bind("change click", function () {
	refreshChipDamageDisplays();
});

$(".type1, .type2, .boost, .itemToggle").bind("change keyup", function () {
	renderPokeChipDamage($(this).closest(".poke-info"));
});

$(".abilityToggle").bind("change keyup", function () {
	refreshChipDamageDisplays();
});

var lockerMove = "";
function getDisplayedEnemyMovePP(pp) {
	if (TITLE !== "Pokemon Null 1.2" && TITLE !== "Pokemon Null 1.2.5") {
		return pp
	}

	var ppNum = Number(pp)
	if (Number.isNaN(ppNum)) {
		return pp
	}

	if (ppNum === 1) {
		return 8
	}

	return Math.floor(ppNum * 1.6)
}

// Each move's accuracy in Fog (3/5 of normal) shows beside its PP only while Fog is the weather. Called after every
// calculation as well as when a move changes, so it follows the weather however the weather was set.
function syncFogAccuracyCells() {
	var fogOn = $('#fog').prop('checked') === true
	$('.move-acc')
		.css('display', fogOn ? 'inline-block' : 'none')
		.attr('title', fogOn ? "Accuracy in Fog (3/5 of the move's usual accuracy). A dash means the move never misses." : null)
}

// Null counts consecutive turns, not multiple hits in one attack. Its counter runs from 0 to 5.
function syncNullFuryCutterPicker(row, moveName) {
	const uses = row.children(".stat-drops");
	const original = uses.data("furyCutterOriginalOptions");
	const enabled = moveName === "Fury Cutter" && TITLE.startsWith("Pokemon Null");
	if (enabled && !original) {
		uses.data("furyCutterOriginalOptions", uses.children().detach());
		for (let hit = 1; hit <= 6; hit++) {
			uses.append(new Option("Hit " + hit, hit));
		}
	} else if (!enabled && original) {
		uses.empty().append(original).removeData("furyCutterOriginalOptions");
	}
	if (enabled || original) uses.val(1);
	return enabled;
}

$(".stat-drops").on("change keyup", function () {
	if (!$(this).data("furyCutterOriginalOptions")) return;
	const power = Math.min(160, moves["Fury Cutter"].bp * 2 ** (Number(this.value) - 1));
	$(this).siblings(".move-bp").val(power);
});

function showMoveExtras(moveObj, ppObj=null, fullSetName="", index=null) {
	if ($(moveObj).hasClass('bait-trigger')) {
		return
	}
	var moveName = $(moveObj).val();
	var move = moves[moveName] || moves['(No Move)'];

	var moveGroupObj = $(moveObj).parent();
	var lockedBasePower = getLockedMoveBasePower(moveName);
	moveGroupObj.children(".move-bp")
		.val(lockedBasePower ?? (moveName === 'Present' ? 40 : move.bp))
		.prop("readOnly", lockedBasePower !== undefined);

	const isPlayer = $(moveObj).parents("#p1").length > 0
	const moveIndex = $(moveObj).parent().attr('class')[4]

	let resultText = $(`#resultDamage${isPlayer ? 'L' : 'R'}${moveIndex}`)

	backup_move = move
	var moveAcc = 0
	var fogAcc = 0
	if (typeof backup_moves != "undefined") {
		backup_move = backup_moves[moveName] || backup_moves[cleanString(moveName)]
		if (typeof backup_move != "undefined") {
			// Data files name the field acc or accuracy; anything that isn't a number (true, missing) never misses.
			moveAcc = Number(backup_move.acc ?? backup_move.accuracy)
			if (!Number.isFinite(moveAcc) || typeof (backup_move.acc ?? backup_move.accuracy) === "boolean") moveAcc = 0
			fogAcc = parseInt(moveAcc * 0.6) 
		}
		
	}

	
	
	if (fogAcc == 0) {
		fogAcc = "-"
	} else {
		fogAcc = `${fogAcc}%`
	}


	if (ppObj && moveName != "(No Move)" && typeof backup_move != "undefined") {
		if (isPlayer) {
			ppObj.val(backup_move.pp)
		} else {
			movePPs[fullSetName][moveIndex] ||= getDisplayedEnemyMovePP(backup_move.pp)
			let ppVal = movePPs[fullSetName][moveIndex] 
			ppObj.val(ppVal)
		}
		$(moveObj).parent().find('.move-acc').text(fogAcc)			
	} else {
		try {
			$(moveObj).parent().find('.move-pp').val(isPlayer ? backup_move.pp : getDisplayedEnemyMovePP(backup_move.pp))
			$(moveObj).parent().find('.move-acc').text(fogAcc)		
		} catch {
		}	
	}

	syncFogAccuracyCells()
				
	var m = moveName.match(HIDDEN_POWER_REGEX);
	var pokeObj = $(moveObj).closest(".poke-info");
	var useMoveTableHiddenPower = shouldUseTypedHiddenPowerMoveData(moveName);
	var inferredHiddenPower = useMoveTableHiddenPower ? null : getHiddenPowerDetailsFromIVs(pokeObj, moveName);
	// Building the Pokémon reads (and redraws) the whole panel, so it waits until something below needs it.
	var builtPokemon = null;
	function getPokemon() {
		return builtPokemon || (builtPokemon = createPokemon(pokeObj));
	}

	if (inferredHiddenPower) {
		moveGroupObj.children(".move-bp").val(inferredHiddenPower.power);
	}

	if (changingSets) {
		var previousMoveName = $(moveObj).attr('data-prev');
		var previousUseMoveTableHiddenPower = shouldUseTypedHiddenPowerMoveData(previousMoveName);
		if (m && !inferredHiddenPower && !useMoveTableHiddenPower) {
			


			trueHP = true


			var actual = calc.Stats.getHiddenPower(GENERATION, getPokemon().ivs, trueHP);
			if (actual.type !== m[1]) {
				
				$(moveObj).val(`Hidden Power ${actual.type}`)

				var hpIVs = calc.Stats.getHiddenPowerIVs(GENERATION, m[1]);
				if (hpIVs && gen < 7) {
					for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
						var legacyStat = LEGACY_STATS[gen][i];
						var stat = legacyStatToStat(legacyStat);
						pokeObj.find("." + legacyStat + " .ivs").val(hpIVs[stat] !== undefined ? hpIVs[stat] : 31);
						pokeObj.find("." + legacyStat + " .dvs").val(hpIVs[stat] !== undefined ? calc.Stats.IVToDV(hpIVs[stat]) : 15);
					}
					if (gen < 3) {
						var hpDV = calc.Stats.getHPDV({
							atk: pokeObj.find(".at .ivs").val(),
							def: pokeObj.find(".df .ivs").val(),
							spe: pokeObj.find(".sp .ivs").val(),
							spc: pokeObj.find(".sa .ivs").val()
						});
						pokeObj.find(".hp .ivs").val(calc.Stats.DVToIV(hpDV));
						pokeObj.find(".hp .dvs").val(hpDV);
					}
					// pokeObj.change();
					moveGroupObj.children(".move-bp").val(gen >= 6 ? 60 : 70);
				}
			} else {
				moveGroupObj.children(".move-bp").val(actual.power);
			}
		} else if (!useMoveTableHiddenPower && !previousUseMoveTableHiddenPower && gen >= 2 && gen <= 6 && HIDDEN_POWER_REGEX.test(previousMoveName)) {
			// If moveObj selector was previously Hidden Power but now isn't, reset all IVs/DVs to max.
			var pokeObj = $(moveObj).closest(".poke-info");
			for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
				var legacyStat = LEGACY_STATS[gen][i];
				pokeObj.find("." + legacyStat + " .ivs").val(31);
				pokeObj.find("." + legacyStat + " .dvs").val(15);
			}
		}
	}	
	$(moveObj).attr('data-prev', moveName);
	moveGroupObj.children(".move-type").val(inferredHiddenPower ? inferredHiddenPower.type : move.type);
	moveGroupObj.children(".move-cat").val(move.category);

	let isCrit = false
	if (typeof backup_moves != "undefined" && (typeof backup_moves[moveName] != 'undefined' || typeof backup_moves[cleanString(moveName)] != 'undefined')) {
		var backupCritMove = backup_moves[moveName] || backup_moves[cleanString(moveName)];
		isCrit = (backupCritMove.crit_stage >= 2 && getPokemon().item == "Scope Lens") || move.willCrit === true;
	} else {
		isCrit = move.willCrit === true;
	}

	moveGroupObj.children(".move-crit").prop("checked", isCrit);
	if (typeof syncResultCritState === "function") {
		syncResultCritState(isPlayer ? 'L' : 'R');
	}

	var stat = move.category === 'Special' ? 'spa' : 'atk';
	var dropsStats =
		move.self && move.self.boosts && move.self.boosts[stat] && move.self.boosts[stat] < 0;
	var furyCutter = syncNullFuryCutterPicker(moveGroupObj, moveName);
	if (isRangedMultiHitMove(move)) {
		moveGroupObj.children(".stat-drops").hide();
		moveGroupObj.children(".move-hits").show();
		var pokemon = $(moveObj).closest(".poke-info");
		setDefaultMoveHitsForMoveGroup(pokemon, moveGroupObj, move);
	} else if (dropsStats || furyCutter) {
		moveGroupObj.children(".move-hits").hide();
		moveGroupObj.children(".stat-drops").show();
	} else {
		moveGroupObj.children(".move-hits").hide();
		moveGroupObj.children(".stat-drops").hide();
	}
	moveGroupObj.children(".move-z").prop("checked", false);



	if (TITLE.includes("Cascade")) {
		setTimeout(function() {
			if ($(moveObj).parent().hasClass('move1')) {
				let pokeInfo = $(moveGroupObj).parents('.poke-info')
				let itemName = pokeInfo.find('.item').val()
				if (itemName) {
					if (itemName.includes("Tera ")) {
						teraType = move.type
						pokeInfo.find(".type1").val(teraType).css('border', '1px solid #bb86fc')
						pokeInfo.find('.type2').val("")
					} else {
						// let pokeName = pokeInfo.find('.select2-chosen').first().text().split(" (")[0]
						// if (pokedex[pokeName]) {
						// 	let oldTypes = pokedex[pokeName].types
						// 	pokeInfo.find('.type1').val(oldTypes[0]).css('border', '')
						// 	if (oldTypes.length > 1) {
						// 		pokeInfo.find('.type2').val(oldTypes[1])
						// 	}
						// }
						
					}
				}
			}
		}, 500)
		

	}
	

	

	syncItemEffectToggle($(moveObj).closest('.poke-info'));
}


function syncEmeraldBlitzMoveControls(poke) {
	if (TITLE !== EMERALD_BLITZ_TITLE) return;
	const hasRageFist = poke.find("select.move-selector").toArray().some(select => select.value === "Rage Fist");
	poke.find(".blitz-rage-fist").prop("hidden", !hasRageFist);
	if (!hasRageFist) poke.find(".blitz-rage-hit").prop("checked", false);
	const hasLastRespects = $("#p1 select.move-selector, #p2 select.move-selector").toArray()
		.some(select => select.value === "Last Respects");
	$("#blitz-run-faints-field").prop("hidden", !hasLastRespects);
}

// auto-update move details on select
$(".move-selector").change(function () {
	showMoveExtras(this);
	syncEmeraldBlitzMoveControls($(this).closest(".poke-info"));
});

$(".move-type-toggle").change(function () {
	var pokeObj = $(this).closest(".poke-info");
	if ($(this).prop("checked")) {
		pokeObj.find(".move-type-toggle").not(this).prop("checked", false);
	}
	updateMoveTypeSelectStyles(pokeObj);
});


var lastItem = {p1: "(none)", p2: "(none)"};
var UI_CONTROLS_LITTLE_EMERALD_ITEM_FORMES = {
	"Charcadet": {
		"Malicious Armor": "Charcadet-Ghost",
		"Auspicious Armor": "Charcadet-Psychic",
		"Auspiciuse Armor": "Charcadet-Psychic"
	},
	"Snorunt": {
		"Dusk Stone": "Snorunt-Ghost"
	},
	"Ralts": {
		"Dawn Stone": "Ralts-Fighting"
	},
	"Wurmple": {
		"Toxic Plate": "Wurmple-Poison"
	},
	"Nincada": {
		"Spooky Plate": "Nincada-Ghost"
	},
	"Exeggcute": {
		"Draco Plate": "Exeggcute-Alola"
	},
	"Koffing": {
		"Pixie Plate": "Koffing-Galar"
	},
	"Petilil": {
		"Fist Plate": "Petilil-Hisui"
	},
	"Rufflet": {
		"Mind Plate": "Rufflet-Hisui"
	},
	"Bergmite": {
		"Stone Plate": "Bergmite-Hisui"
	},
	"Goomy": {
		"Iron Plate": "Goomy-Hisui"
	},
	"Feebas": {
		"Prism Scale": "Feebas-Fairy"
	},
	"Eevee": {
		"Fire Stone": "Eevee-Fire",
		"Water Stone": "Eevee-Water",
		"Thunder Stone": "Eevee-Electric",
		"Sun Stone": "Eevee-Psychic",
		"Moon Stone": "Eevee-Dark",
		"Ice Stone": "Eevee-Ice",
		"Leaf Stone": "Eevee-Grass",
		"Shiny Stone": "Eevee-Fairy"
	}
};

function getControlsLittleEmeraldSpeciesName(pokeObj) {
	var setName = pokeObj.find("input.set-selector").val() || "";
	var baseName = setName.indexOf(" (") === -1 ? setName : setName.substring(0, setName.indexOf(" ("));
	var formeSelect = pokeObj.find(".forme");
	if (formeSelect.length && formeSelect.is(":visible") && formeSelect.val()) {
		return formeSelect.val();
	}
	return baseName;
}

function getControlsLittleEmeraldBaseSpeciesName(speciesName) {
	if (UI_CONTROLS_LITTLE_EMERALD_ITEM_FORMES[speciesName]) {
		return speciesName;
	}
	var dexEntry = pokedex && pokedex[speciesName];
	if (dexEntry && dexEntry.baseSpecies && UI_CONTROLS_LITTLE_EMERALD_ITEM_FORMES[dexEntry.baseSpecies]) {
		return dexEntry.baseSpecies;
	}
	return null;
}

function getUniqueSpeciesList(speciesNames) {
	var uniqueSpeciesNames = [];
	for (var i = 0; i < speciesNames.length; i++) {
		var speciesName = speciesNames[i];
		if (!speciesName || !pokedex[speciesName] || uniqueSpeciesNames.indexOf(speciesName) !== -1) {
			continue;
		}
		uniqueSpeciesNames.push(speciesName);
	}
	return uniqueSpeciesNames;
}

function getCalcEvolutionLine(speciesName) {
	if (!speciesName || typeof getEvolutionChain !== "function") {
		return speciesName && pokedex[speciesName] ? [speciesName] : [];
	}
	return getUniqueSpeciesList(getEvolutionChain(speciesName));
}

function getPokemonAltFormes(pokemon, baseFormeName) {
	var formes = [];
	if (baseFormeName && pokedex[baseFormeName]) {
		formes.push(baseFormeName);
	}
	if (pokemon && Array.isArray(pokemon.otherFormes)) {
		formes = formes.concat(pokemon.otherFormes);
	}
	return getUniqueSpeciesList(formes);
}

function getLeftPanelFormeGroups(pokemonName, pokemon, baseFormeName) {
	var altFormes = getPokemonAltFormes(pokemon, baseFormeName);
	var evoLine = getCalcEvolutionLine(pokemonName);
	var evoOnly = [];

	for (var i = 0; i < evoLine.length; i++) {
		if (altFormes.indexOf(evoLine[i]) === -1) {
			evoOnly.push(evoLine[i]);
		}
	}

	if (!altFormes.length && pokemonName && pokedex[pokemonName]) {
		altFormes.push(pokemonName);
	}

	return {
		altFormes: altFormes,
		evoLine: evoOnly,
		fullEvoLine: evoLine
	};
}

function appendFormeOption(parent, speciesName, selectedSpeciesName) {
	parent.append($("<option></option>")
		.val(speciesName)
		.text(speciesName)
		.prop("selected", speciesName === selectedSpeciesName));
}

function renderGroupedFormeOptions(formeSelect, groups, selectedSpeciesName) {
	formeSelect.empty();

	var altGroup = $("<optgroup></optgroup>").attr("label", "Alt Forms");
	for (var i = 0; i < groups.altFormes.length; i++) {
		appendFormeOption(altGroup, groups.altFormes[i], selectedSpeciesName);
	}
	formeSelect.append(altGroup);

	if (groups.evoLine.length) {
		var evoGroup = $("<optgroup></optgroup>").attr("label", "Evo Line");
		for (var j = 0; j < groups.evoLine.length; j++) {
			appendFormeOption(evoGroup, groups.evoLine[j], selectedSpeciesName);
		}
		formeSelect.append(evoGroup);
	}
}

function getLeftPokeSpriteName(pokemonName) {
	return getSpriteSpeciesName(pokemonName).toLowerCase().replace(" ", "").replace(".","").replace("’","");
}

function updateLeftPokeSprite(pokemonName) {
	if (!pokemonName) {
		return;
	}
	$('#p1 .poke-sprite').attr('src', `./img/${playerSprites}/${getLeftPokeSpriteName(pokemonName)}.${suffix}`);
	$('#p1 .poke-sprite').addClass('no-flip');
}

function getSpriteSpeciesName(pokemonName) {
	var name = String(pokemonName || "").replace(/-Totem$/i, "");
	if (typeof TITLE === "string" && (TITLE === "Fire Red Deluxe Hard Mode" || TITLE === "Fire Red Deluxe Normal Mode") && window.fireRedDeluxeSpriteAliases) {
		return window.fireRedDeluxeSpriteAliases[name] || name;
	}
	return name;
}

function getPspmTotemBoostKey(pokemonName) {
	if (typeof TITLE !== "string" || !["Photonic Sun/Prismatic Moon", "Photonic Sun Rebalanced"].includes(TITLE)) {
		return "";
	}

	var baseName = String(pokemonName || "");
	if (!/-Totem$/i.test(baseName)) {
		return "";
	}

	var normalizedName = baseName
		.replace(/-Totem$/i, "")
		.replace(/-(Alola|Galar|Hisui)$/i, "")
		.toLowerCase()
		.replace(/[^a-z0-9]/g, "");

	var knownTotems = ["raticate", "gumshoos", "araquanid", "marowak", "lurantis", "togedemaru", "mimikyu", "kommoo", "ribombee"];
	for (var i = 0; i < knownTotems.length; i++) {
		if (normalizedName.indexOf(knownTotems[i]) !== -1) {
			return knownTotems[i];
		}
	}

	return "";
}

function getPspmTotemBoosts(pokemonName) {
	var boostKey = getPspmTotemBoostKey(pokemonName);
	var omniBoostStats = ["at", "df", "sa", "sd", "sp"];

	if (boostKey === "raticate" || boostKey === "gumshoos") {
		return { df: 1 };
	}
	if (boostKey === "araquanid") {
		return { sp: 2 };
	}
	if (boostKey === "marowak" || boostKey === "lurantis") {
		return omniBoostStats.reduce(function(boosts, stat) {
			boosts[stat] = 1;
			return boosts;
		}, {});
	}
	if (boostKey === "togedemaru" || boostKey === "mimikyu" || boostKey === "kommoo") {
		return omniBoostStats.reduce(function(boosts, stat) {
			boosts[stat] = 2;
			return boosts;
		}, {});
	}
	if (boostKey === "ribombee") {
		return omniBoostStats.reduce(function(boosts, stat) {
			boosts[stat] = 3;
			return boosts;
		}, {});
	}

	return null;
}

function applyPspmTotemBoosts(pokeObj, pokemonName) {
	var boosts = getPspmTotemBoosts(pokemonName);
	if (!boosts) {
		return;
	}

	Object.keys(boosts).forEach(function(stat) {
		pokeObj.find("." + stat + " .boost").val(boosts[stat]);
	});
}

function syncControlsLittleEmeraldItemForme(pokeObj) {
	if (typeof TITLE !== "string" || TITLE.indexOf("Little Emerald") === -1) {
		return;
	}

	var currentSpecies = getControlsLittleEmeraldSpeciesName(pokeObj);
	var baseSpecies = getControlsLittleEmeraldBaseSpeciesName(currentSpecies);
	if (!baseSpecies) {
		return;
	}

	var formeSelect = pokeObj.find(".forme");
	if (!formeSelect.length || !formeSelect.is(":visible")) {
		return;
	}

	var itemName = pokeObj.find(".item").val();
	var targetSpecies = UI_CONTROLS_LITTLE_EMERALD_ITEM_FORMES[baseSpecies][itemName] || baseSpecies;
	if (!formeSelect.children('option[value="' + targetSpecies + '"]').length) {
		return;
	}

	if (formeSelect.val() !== targetSpecies) {
		formeSelect.val(targetSpecies).change();
	}
}

function syncItemEffectToggle(pokeInfo, resetChecked) {
	var $pokeInfo = $(pokeInfo);
	var $itemToggle = $pokeInfo.find('.itemToggle');
	if (!$itemToggle.length) {
		return;
	}

	var itemName = $pokeInfo.find('.item').val();
	if (resetChecked) {
		$itemToggle.prop('checked', !!itemName);
	}
	$itemToggle.show();
}

function showItemExtras(itemObj) {
	var itemName = $(itemObj).val();
	var $metronomeControl = $(itemObj).closest('.poke-info').find('.metronome');
	if (itemName === "Metronome") {
		$metronomeControl.show();
	} else {
		$metronomeControl.hide();
	}

	let pokeInfo = $(itemObj).parents('.poke-info')
	
	if (TITLE.includes("Cascade")) {
		if (itemName) {
			if (itemName.includes("Tera ")) {
				teraType = pokeInfo.find('.move1 .move-type').val()
				pokeInfo.find(".type1").val(teraType).css('border', '1px solid #bb86fc')
				pokeInfo.find('.type2').val("")
			} else {
				// let pokeName = pokeInfo.find('.select2-chosen').first().text().split(" (")[0]
				// console.log(pokeName)
				// if (pokedex[pokeName]) {
				// 	let oldTypes = pokedex[pokeName].types
				// 	pokeInfo.find('.type1').val(oldTypes[0]).css('border', '')
				// 	if (oldTypes.length > 1) {
				// 		pokeInfo.find('.type2').val(oldTypes[1])
				// 	}
				// }
				
			}
		}
	}
	
	
}

function syncItemState(itemObj) {
	var $itemObj = $(itemObj);
	var pokeObj = $itemObj.closest('.poke-info');
	if (!pokeObj.length) {
		return;
	}

	var itemName = $itemObj.val();
	showItemExtras(itemObj);

	if (itemName === "Flame Orb" && pokeObj.find(".ability").val() !== "Water Veil") {
		pokeObj.find(".status").val("Burned");
		pokeObj.find(".status").change();
	} else if (itemName === "Toxic Orb") {
		pokeObj.find(".status").val("Badly Poisoned");
		pokeObj.find(".status").change();
	} else if (
		(lastItem[pokeObj.attr('id')] === "Flame Orb" && pokeObj.find(".status").val() === "Burned") ||
		(lastItem[pokeObj.attr('id')] === "Toxic Orb" && pokeObj.find(".status").val() === "Badly Poisoned")
	) {
		pokeObj.find(".status").val("Healthy");
		pokeObj.find(".status").change();
	}

	syncControlsLittleEmeraldItemForme(pokeObj);

	for (var i = 1; i <= 4; i++) {
		var moveSelector = ".move" + i;
		var moveName = pokeObj.find(moveSelector).find(".select2-chosen").text();
		var move = moves[moveName] || moves['(No Move)'];
		if (move.multiaccuracy) {
			pokeObj.find(moveSelector).find(".move-hits").val(move.multihit);
			continue;
		}
		setDefaultMoveHitsForMoveGroup(pokeObj, pokeObj.find(moveSelector), move);
	}

	autosetQP(pokeObj);
	syncItemEffectToggle(pokeObj, true);
	lastItem[pokeObj.attr('id')] = itemName;
	renderPokeChipDamage(pokeObj);
}

$(".item").change(function () {
	syncItemState(this);
});

function smogonAnalysis(pokemonName) {
	var generation = ["rb", "gs", "rs", "dp", "bw", "xy", "sm", "ss"][gen - 1];
	return "https://smogon.com/dex/" + generation + "/pokemon/" + pokemonName.toLowerCase() + "/";
}




// auto-update set details on select

function getTrainerPreviewMeta(setId) {
	if (typeof setId !== "string" || !setId) {
		return {
			subIndex: null,
			trainerId: null
		};
	}

	var subIndexMatch = setId.match(/\[(\d+)\]$/);
	var trainerId = getTrainerPreviewTrainerIdFromSet(setId)

	return {
		subIndex: subIndexMatch ? parseInt(subIndexMatch[1], 10) : null,
		trainerId: trainerId || null
	};
}

function getTrainerPreviewName(setId) {
	if (!setId) {
		return ""
	}

	return getTrainerName(setId) || ""
}

function getTrainerPreviewPartnerNameFromSet(setId) {
	if (!setId) {
		return ""
	}

	var species = setId.split(" (")[0]
	var set_name = setId.split(" (")[1]

	if (!species || !set_name) {
		return ""
	}

	set_name = set_name.replace(/\)\[\d+\]$/, "").replace(/\)$/, "")

	if (!setdex[species] || !setdex[species][set_name] || !setdex[species][set_name].partner || typeof customLeads === "undefined" || !customLeads || !customLeads[setdex[species][set_name].partner]) {
		return ""
	}

	return getTrainerPreviewName(customLeads[setdex[species][set_name].partner])
}

function getTrainerPreviewPartnerIdFromSet(setId) {
	if (!setId) {
		return false
	}

	var species = setId.split(" (")[0]
	var set_name = setId.split(" (")[1]

	if (!species || !set_name) {
		return false
	}

	set_name = set_name.replace(/\)\[\d+\]$/, "").replace(/\)$/, "")

	if (!setdex[species] || !setdex[species][set_name]) {
		return false
	}

	return setdex[species][set_name].partner || false
}

function getTrainerPreviewDataId(setId) {
	if (typeof setId !== "string" || !setId) {
		return ""
	}

	return setId.split("[")[0]
}

function updateTrainerNavigation(set, order) {
	const trainer = order[set.tr_id]
	if (trainer) maybeRenderTeamVariations(set.tr_id)

	const entry = order[set.synthId] || trainer
	for (const direction of ['prev', 'next']) {
		const button = $('.nav-tag.' + direction)
		const id = entry?.[direction]
		if (id != null) button.attr('data-next', id).show()
		else button.hide().removeAttr('data-next')
	}
}

function getTrainerPreviewTrainerIdFromSet(setId) {
	if (!setId) {
		return false
	}

	var species = setId.split(" (")[0]
	var set_name = setId.split(" (")[1]

	if (!species || !set_name) {
		return false
	}

	set_name = set_name.replace(/\)\[\d+\]$/, "").replace(/\)$/, "")

	if (!setdex[species] || !setdex[species][set_name]) {
		return false
	}

	return Number(setdex[species][set_name].tr_id) || false
}

function getTrainerPreviewBattleType(setData) {
	if (typeof battle_type !== "undefined" && battle_type) {
		return battle_type
	}
	if (setData && setData.battle_type) {
		return setData.battle_type
	}
	if ($('#doubles-format').is(":checked")) {
		return "Doubles"
	}
	return "Singles"
}

function isTrainerPreviewLead(setData, inactiveTeam = false) {
	if (!setData || setData.sub_index == null || setData.sub_index === "") {
		return false
	}

	var slot = Number(setData.sub_index)
	var battleType = inactiveTeam ? setData.battle_type : getTrainerPreviewBattleType(setData)
	return slot === 0 ||
		(slot === 1 && (battleType === "Doubles" || battleType === "Triples") && !isPlatinumKaizoTitle(TITLE)) ||
		(slot === 2 && battleType === "Triples")
}

function getPlatinumKaizoWeatherForm(species, ability, otherPanel) {
	var forecast = species.startsWith("Castform") && ability === "Forecast"
	var flowerGift = species.startsWith("Cherrim") && ability === "Flower Gift"
	if (!forecast && !flowerGift) return null
	var suppressed = ["Cloud Nine", "Air Lock"].includes(otherPanel.find(".ability").val())
	var weather = suppressed ? undefined : $("input[name=weather]:checked").val()
	if (flowerGift) return weather === "Sun" ? "Cherrim-Sunshine" : "Cherrim"
	return calc.forecastForm(weather)
}

function getTrainerSpriteSpecies(species, set) {
	if (isPlatinumKaizoTitle(TITLE) && set?.form === 1) {
		if (species === "Shellos") return "Shellos-East"
		if (species === "Burmy") return "Burmy-Sandy"
	}
	return getSpriteSpeciesName(species)
}

function renderTrainerPreviewPok(next_pok, inactiveTeam = false) {
	if (!Array.isArray(next_pok) || typeof next_pok[0] !== "string" || !next_pok[0]) {
		return ""
	}

	if (!Array.isArray(next_pok[4])) {
		next_pok[4] = []
	}
	if (typeof next_pok[2] !== "string") {
		next_pok[2] = ""
	}
	if (typeof next_pok[5] === "undefined" || next_pok[5] === null) {
		next_pok[5] = ""
	} else if (typeof next_pok[5] !== "string") {
		next_pok[5] = String(next_pok[5])
	}

	for (let n = 0; n < 4; n++) {
		if (!next_pok[4][n]) {
			next_pok[4][n] = ""
		}
	}

	var dataID = getTrainerPreviewDataId(next_pok[0])
	var species = next_pok[0].split(" (")[0]
	var set_name = next_pok[0].split(" (")[1].split(")")[0]
	if (!setdex[species] || !setdex[species][set_name]) {
		return ""
	}
	var setData = setdex[species][set_name]
	var weatherForm = isPlatinumKaizoTitle(TITLE) && getPlatinumKaizoWeatherForm(species, setData.ability, $("#p1"))
	var pok_name = (weatherForm || getTrainerSpriteSpecies(species, setData)).toLowerCase().replace(" ","-").replace(".","").replace("’","").replace(":","-")

	var isFainted = ""
	if (fainted.includes(dataID)) {
		isFainted = "fainted"
	}

	var isLead = isTrainerPreviewLead(setData, inactiveTeam) ? "lead" : ""

	var pok = `<div class="trainer-pok-container ${isFainted}">
	<img class="trainer-pok right-side hl-disabled ${isFainted} ${isLead}" src="${getPartySpritePath(species, pok_name.replace(" ", "").replace(/-s$/, ""), sprite_style)}" data-id="${dataID}">`

	var item = setData["item"]

	if (item && item != "-" && !item.toLowerCase().includes("none")) {
		item_name = item.toLowerCase().replace(" ", "_").replace("'","") 
		pok += `<img class="trainer-pok-item" src="./img/items/${item_name}.png">`
	}

	if (inactiveTeam) return pok + '</div>'

	let pps = []
	if (movePPs[dataID]) {
		pps = movePPs[dataID]
	} else {
		pps = [1,1,1,1]
	}

	var showSwitchAiInfo = !inactiveTeam && settings.damageGen == 4 &&
		typeof shouldShowSwitchAiInfo === "function" &&
		shouldShowSwitchAiInfo()
	var showInclementPreviewDamage = typeof TITLE === "string" &&
		TITLE.includes("Inclement Emerald") &&
		Number.isFinite(Number(next_pok[10]))
	var hasSeMove = next_pok[2].trim().length > 0
	var p2SourceMoveName = showSwitchAiInfo && !hasSeMove && next_pok[5] !== ""
		? String(next_pok[6] || "")
		: ""

	function getTrainerPreviewDisplayMoveName(moveName) {
		return String(moveName || "").replace("Hidden Power", "HP")
	}

	function isTrainerPreviewP2SourceMove(moveName) {
		return p2SourceMoveName !== "" &&
			getTrainerPreviewDisplayMoveName(moveName) == getTrainerPreviewDisplayMoveName(p2SourceMoveName)
	}

	function renderTrainerPreviewMove(moveIndex, extraClass, strongOnlyForPlatinumKaizo) {
		var moveName = next_pok[4][moveIndex]
		var classes = ["bp-info"]
		if (extraClass) {
			classes.push(extraClass)
		}
		if (pps[moveIndex] == "0") {
			classes.push("nopp")
		}
		if (isTrainerPreviewP2SourceMove(moveName)) {
			classes.push("p2-source-move")
		}

		var isStrong = moveName != "" &&
			next_pok[2].includes(moveName) &&
			(!strongOnlyForPlatinumKaizo || isPlatinumKaizoTitle(TITLE))
		return `<div class="${classes.join(" ")}" data-strong="${isStrong}">${getTrainerPreviewDisplayMoveName(moveName)}</div>`
	}

	if (settings.gameSwitchIn == 5 || settings.gameSwitchIn == 4) { 
		pok += renderTrainerPreviewMove(0) +
			renderTrainerPreviewMove(1) +
			renderTrainerPreviewMove(2) +
			renderTrainerPreviewMove(3)
		if (showSwitchAiInfo && hasSeMove && typeof next_pok[9] !== "undefined") {
			pok += `<div class="bp-info switch-ai-info"><span class="type-mu">Type MU:</span> ${next_pok[9]}</div>`
		}
		if (showSwitchAiInfo && !hasSeMove && typeof next_pok[5] !== "undefined" && next_pok[5] !== "") {
			pok += `<div class="bp-info switch-ai-info"><span class="p2-dmg">P2 Dmg:</span> ${next_pok[5]}</div>`
		}
		if (showInclementPreviewDamage) {
			pok += `<div class="bp-info switch-ai-info trainer-preview-damage"><span class="p2-dmg">Damage:</span> ${Number(next_pok[10])}</div>`
		}
	} else {
		pok += `<div class="bp-infos">` +
			renderTrainerPreviewMove(0, "", true) +
			renderTrainerPreviewMove(1, "", true) +
			renderTrainerPreviewMove(2, "", true) +
			renderTrainerPreviewMove(3, "bp-last", true)

		if (showSwitchAiInfo && hasSeMove && typeof next_pok[9] !== "undefined") {
			pok += `<div class="bp-info switch-ai-info"><span class="type-mu">Type MU:</span> ${next_pok[9]}</div>`
		}
		if (showSwitchAiInfo && !hasSeMove && typeof next_pok[5] !== "undefined" && next_pok[5] !== "") {
			pok += `<div class="bp-info switch-ai-info"><span class="p2-dmg">P2 Dmg:</span> ${next_pok[5]}</div>`
		}
		if (showInclementPreviewDamage) {
			pok += `<div class="bp-info switch-ai-info trainer-preview-damage"><span class="p2-dmg">Damage:</span> ${Number(next_pok[10])}</div>`
		}
		pok += `</div>`
	}


	if (TITLE.includes("1.3") || TITLE.includes(" Null")) {
		pok += next_pok[5]
	}


	if ((settings.damageGen <= 4 || settings.damageGen == 5) &&
		typeof next_pok[8] !== "undefined" &&
		(typeof shouldShowTrainerPreviewExpBars !== "function" || shouldShowTrainerPreviewExpBars())) {
		var expGain = Number(next_pok[8]) || 0
		var expRatio = 0
		if (typeof expNeededToLevelFully !== "undefined" && expNeededToLevelFully > 0) {
			expRatio = Math.max(0, Math.min(1, expGain / expNeededToLevelFully))
		}

		pok += `<div class="exp-bar">
			<div class="exp-bar-fill" style="width:${(expRatio * 100).toFixed(1)}%"></div>
			<div class="exp-bar-label"><span class="exp-bar-sign">+</span><span class="exp-bar-value">${expGain}</span><span class="exp-bar-unit"> EXP</span></div>
		</div>`
	}

	pok += `</div>`



	return pok
}

function getTrainerPreviewExpTotal(nextPoks) {
	if (!Array.isArray(nextPoks)) {
		return null
	}

	var totalExp = 0
	var hasExpValue = false
	for (var i = 0; i < nextPoks.length; i++) {
		if (!Array.isArray(nextPoks[i]) || typeof nextPoks[i][8] === "undefined") {
			continue
		}

		var expGain = Number(nextPoks[i][8])
		if (!Number.isFinite(expGain)) {
			continue
		}

		totalExp += expGain
		hasExpValue = true
	}

	return hasExpValue ? Math.round(totalExp) : null
}

function refresh_next_in() {
	var next_poks = get_next_in()
	if (typeof g5ApplyDoubleKoPreview === "function") {
		next_poks = g5ApplyDoubleKoPreview(next_poks)
	}

	if (!Array.isArray(next_poks)) {
		$('#p2 .poke-sprite').removeClass('lead')
		$('.opposing.trainer-pok-list').removeClass('dual-trainer-preview').html("")
		if (typeof syncOpposingKoButton === "function") {
			syncOpposingKoButton()
		}
		return
	}

	var forceSingleTrainerPreview = typeof INC_EM !== "undefined" && INC_EM
	if (forceSingleTrainerPreview) {
		next_poks = next_poks.slice().sort(function(a, b) {
			var aDamage = Array.isArray(a) ? Number(a[10]) : NaN
			var bDamage = Array.isArray(b) ? Number(b[10]) : NaN
			aDamage = Number.isFinite(aDamage) ? aDamage : -Infinity
			bDamage = Number.isFinite(bDamage) ? bDamage : -Infinity
			return bDamage - aDamage
		})
	}

	function shouldShowGen4Phase2AccuracyWarning() {
		if (typeof gameGen === "undefined" || gameGen != 4 || !Array.isArray(CURRENT_TRAINER_POKS)) {
			return false
		}

		for (var i = 0; i < CURRENT_TRAINER_POKS.length; i++) {
			var setId = CURRENT_TRAINER_POKS[i]
			if (typeof setId !== "string") {
				continue
			}

			var species = setId.split(" (")[0]
			var set_name = setId.split(" (")[1]
			if (!species || !set_name) {
				continue
			}

			set_name = set_name.replace(/\)\[\d+\]$/, "").replace(/\)$/, "")
			if (!setdex[species] || !setdex[species][set_name] || !Array.isArray(setdex[species][set_name].moves)) {
				continue
			}

			var firstMoveName = setdex[species][set_name].moves[0]
			var isIgnoredPhase2Move = typeof isGen4Phase2IgnoredMove === "function"
				? isGen4Phase2IgnoredMove(firstMoveName)
				: firstMoveName && moves[firstMoveName] && (moves[firstMoveName].bp == 1 || moves[firstMoveName].basePower == 1)
			if (firstMoveName && isIgnoredPhase2Move) {
				return true
			}
		}

		return false
	}

	var trpok_html = ""
	var renderedEntries = []
	var subIndexCounts = {}
	var selectedOpposingSet = $('input.opposing').val()
	var selectedOpposingDataId = getTrainerPreviewDataId(selectedOpposingSet)
	var primaryTrainerName = getTrainerPreviewName(selectedOpposingSet)
	var primaryTrainerId = getTrainerPreviewTrainerIdFromSet(selectedOpposingSet)
	var setPartnerId = getTrainerPreviewPartnerIdFromSet(selectedOpposingSet)
	var resolvedPartnerName = getTrainerPreviewPartnerNameFromSet(selectedOpposingSet) || partnerName
	var fallbackPartnerNames = []
	var trainerIdCounts = {}
	var expTotal = typeof shouldShowTrainerPreviewExpBars === "function" && shouldShowTrainerPreviewExpBars()
		? getTrainerPreviewExpTotal(next_poks)
		: null
	var hasRenderedExpBar = false
	var hideCurrentAiMon = typeof canShowHideCurrentAiMonToggle === "function" &&
		canShowHideCurrentAiMonToggle() &&
		localStorage.hideCurrentAiMon == "1"
	var hiddenCurrentLead = false

	

	var playerPokSpeciesName = getCalcSpeciesFromSetId($('#p1 input.set-selector').val())

	try {
		if (playerPokSpeciesName.length > 0) {
			var playerLvl = parseInt($('#levelL1').val())
			var playerSpeciesIndex = sav_pok_names.indexOf(playerPokSpeciesName)
			var playerGrowthRate = typeof resolveSavGrowthRateBySpeciesId === "function"
				? resolveSavGrowthRateBySpeciesId(playerSpeciesIndex)
				: sav_pok_growths[playerSpeciesIndex]
			var expTable = expTables[playerGrowthRate]
			expNeededToLevelFully = expTable[playerLvl] - expTable[playerLvl - 1]
		}

	} catch {
		expNeededToLevelFully = 1
	}
	
	for (var i = 0; i < next_poks.length; i++) {
		var nextPok = next_poks[i]
		var setId = Array.isArray(nextPok) ? nextPok[0] : null
		if (typeof setId !== "string" || !setId) {
			console.warn("Skipping malformed trainer preview entry", nextPok)
			continue
		}
		if (hideCurrentAiMon && selectedOpposingDataId && getTrainerPreviewDataId(setId) === selectedOpposingDataId) {
			hiddenCurrentLead = isTrainerPreviewLead(getSetDataBySetId(setId))
			continue
		}

		var meta = getTrainerPreviewMeta(setId)
		var trainerName = getTrainerPreviewName(setId)
		if (meta.subIndex !== null) {
			subIndexCounts[meta.subIndex] = (subIndexCounts[meta.subIndex] || 0) + 1
		}
		if (meta.trainerId !== null) {
			trainerIdCounts[meta.trainerId] = (trainerIdCounts[meta.trainerId] || 0) + 1
		}

		var pok = renderTrainerPreviewPok(nextPok)
		if (!pok) {
			continue
		}
		if (pok.includes('class="exp-bar"')) {
			hasRenderedExpBar = true
		}

		renderedEntries.push({
			pok: pok,
			subIndex: meta.subIndex,
			trainerId: meta.trainerId,
			trainerName: trainerName
		})

		trpok_html += pok
	}

	var hasDuplicateSubIndex = Object.values(subIndexCounts).some(function(count) {
		return count > 1
	})
	var hasMultipleTrainerIds = Object.keys(trainerIdCounts).length > 1
	var useGenericTrainerLabels = !forceSingleTrainerPreview && !setPartnerId && !partnerName && (hasMultipleTrainerIds || hasDuplicateSubIndex)
	var primaryTrainerPoks = []
	var partnerTrainerPoks = []
	var genericSubIndexSeen = {}

	for (var i = 0; i < renderedEntries.length; i++) {
		var entry = renderedEntries[i]
		if (!resolvedPartnerName && entry.trainerName && entry.trainerName != primaryTrainerName && !fallbackPartnerNames.includes(entry.trainerName)) {
			fallbackPartnerNames.push(entry.trainerName)
		}

		if (primaryTrainerId && entry.trainerId) {
			if (entry.trainerId === primaryTrainerId) {
				primaryTrainerPoks.push(entry.pok)
			} else {
				partnerTrainerPoks.push(entry.pok)
			}
		} else if (useGenericTrainerLabels) {
			var genericIndex = entry.subIndex === null ? 0 : entry.subIndex
			genericSubIndexSeen[genericIndex] ||= 0
			if (subIndexCounts[genericIndex] > 1 && genericSubIndexSeen[genericIndex] === 0) {
				primaryTrainerPoks.push(entry.pok)
			} else {
				partnerTrainerPoks.push(entry.pok)
			}
			genericSubIndexSeen[genericIndex] += 1
		} else if (entry.trainerName == primaryTrainerName || !primaryTrainerName) {
			primaryTrainerPoks.push(entry.pok)
		} else {
			partnerTrainerPoks.push(entry.pok)
		}
	}

	if (!resolvedPartnerName && fallbackPartnerNames[0]) {
		resolvedPartnerName = fallbackPartnerNames[0]
	}

	var showPartnerSections = !forceSingleTrainerPreview && primaryTrainerPoks.length > 0 && partnerTrainerPoks.length > 0 && (hasMultipleTrainerIds || hasDuplicateSubIndex || resolvedPartnerName)
	var groupedTeamsHtml = renderOpposingPreviewTeams(next_poks.filter(function(entry) {
		return !hideCurrentAiMon || getTrainerPreviewDataId(entry[0]) !== selectedOpposingDataId
	}))
	if (groupedTeamsHtml !== null) {
		trpok_html = groupedTeamsHtml
		$('.opposing.trainer-pok-list').toggleClass('dual-trainer-preview', opposingPreviewState.mode === 'partner')
	} else if (showPartnerSections) {
		var trainerOneHtml = primaryTrainerPoks.join("")
		var trainerTwoHtml = partnerTrainerPoks.join("")
		var trainerOneLabel = useGenericTrainerLabels ? `<div class="trainer-preview-label">Trainer 1</div>` : ""
		var trainerSeparator = useGenericTrainerLabels ? `Trainer 2` : `Partner: ${resolvedPartnerName}`
		trpok_html = `${trainerOneLabel}<div class="trainer-preview-section trainer-preview-primary">${trainerOneHtml}</div>
		<div class="trainer-preview-separator">${trainerSeparator}</div>
		<div class="trainer-preview-section trainer-preview-partner">${trainerTwoHtml}</div>`
		$('.opposing.trainer-pok-list').addClass('dual-trainer-preview')
	} else {
		$('.opposing.trainer-pok-list').removeClass('dual-trainer-preview')
	}

	if (shouldShowGen4Phase2AccuracyWarning()) {
		trpok_html += `<div class="trainer-preview-warning">Please mark fainted pokemon for fully accurate phase 2 dmg simulations for this trainer</div>`
	}
	if (typeof g5DoubleKoPreviewState !== "undefined" && g5DoubleKoPreviewState.available) {
		trpok_html += `<div class="trainer-preview-warning trainer-preview-double-ko">
			<span>Switch-In order can be different if you double KO in this position</span>
			<label class="trainer-preview-double-ko-toggle">
				<span class="switch mini-switch"><input id="double-ko-preview-toggle" type="checkbox"${g5DoubleKoPreviewState.enabled ? ' checked' : ''}><span class="slider"></span></span>
				<span>Double KO</span>
			</label>
		</div>`
	}
	if (hasRenderedExpBar && expTotal !== null) {
		trpok_html += `<div class="trainer-preview-exp-total"><span class="trainer-preview-exp-total-label">Total: </span><span class="trainer-preview-exp-total-value">${expTotal}</span><span class="trainer-preview-exp-total-unit"> EXP</span></div>`
	}
	$('.opposing.trainer-pok-list').html(trpok_html)
	$('#p2 .poke-sprite').toggleClass('lead', hiddenCurrentLead)
	$('.opposing.trainer-pok-list').toggleClass('b2b-trainer-preview', opposingPreviewState.mode === 'b2b')
	if (typeof refreshEnemyPreviewBoxFiltersSafely === "function") {
		refreshEnemyPreviewBoxFiltersSafely()
	}

	// console.log(get_current_in().tr_id)

	if (localStorage.switchInfo == '1') {
		simplifySwitchScores()
	}
	if (typeof syncOpposingKoButton === "function") {
		syncOpposingKoButton()
	}
}

var queuedRefreshNextIn = null;
function queueRefreshNextIn() {
	if (queuedRefreshNextIn) {
		clearTimeout(queuedRefreshNextIn);
	}

	queuedRefreshNextIn = setTimeout(function() {
		queuedRefreshNextIn = null;
		refresh_next_in();
	}, 0);
}

function updateGen3BaitMoves() {
	if (typeof settings === "undefined" || settings.gameSwitchIn != 3) return;
	var p1 = createPokemon($('#p1'));
	var moveNames = [];
	for (var i in p1.moves) {
		if (p1.moves[i] && p1.moves[i].name) {
			moveNames.push(p1.moves[i].name);
		}
	}

	var p2 = createPokemon($('#p2'));
	for (var i in p2.moves) {
		if (p2.moves[i] && p2.moves[i].name) {
			moveNames.push(p2.moves[i].name);
		}
	}

	var selector = $('#gen3-switch-guide .last-move-used select.move-selector');
	if (!selector.length) return;

	var current = selector.val();
	var options = "";
	for (var j in moveNames) {
		var name = moveNames[j];
		options += `<option value="${name}">${name}</option>`;
	}
	selector.html(options);
	if (current && moveNames.includes(current)) {
		selector.val(current);
	}
}

$('#gen3-switch-guide .last-move-used .bait-trigger').on('change input', function() {
	if (typeof settings === "undefined" || settings.gameSwitchIn != 3) return;
	queueRefreshNextIn();
});

$('#p1 .move-selector, #p1 .set-selector, #p2 .move-selector, #p2 .set-selector').change(function() {
	updateGen3BaitMoves();
});

$('#p1 .move-bp, #p1 .move-type, #p2 .move-bp, #p2 .move-type').on('change input', function() {
	updateGen3BaitMoves();
});


$('#p1 .boost, #statusL1, #p1 .percent-hp').blur(function() {
	queueRefreshNextIn()
})


$(".set-selector").change(function () {
	refreshMyBoxSelectorLabel(this);
	// lock this event from firing multiple times from one action
	if (changingSets && !initializing) {
		// console.log("prevented")
		return;
	}


	$('.crit-text').removeClass('crit-text')
	changingSets = true

	// console.log("set changing")
	setTimeout(function() {
		changingSets = false
	}, 10)
	var fullSetName = $(this).val();
	var pokemonName = fullSetName.substring(0, fullSetName.indexOf(" ("));
	var setName = fullSetName.substring(fullSetName.indexOf("(") + 1, fullSetName.lastIndexOf(")"));
	var shouldAdjustWeather = false
	var selectedSet = setdex && setdex[pokemonName] ? setdex[pokemonName][setName] : null
	var isTemporaryOpponentSet = $(this).hasClass('opposing') && selectedSet && selectedSet.isTemporaryOpponentSet
	if ($(this).hasClass('opposing')) {
		$('#alt-team-bar').hide()
		if (!Number.isInteger(selectedSet?.tr_id) || isTemporaryOpponentSet) {
			applyPokewebOpening(null);
			applyHardloveOpening(null);
		}
		syncConfiguredTrainerAi(isTemporaryOpponentSet || !selectedSet ? null : selectedSet.ai, settings.damageGen)
	}

	if ($(this).hasClass('opposing') && typeof refreshChallengeModeLevelBadge === "function") {
		refreshChallengeModeLevelBadge(selectedSet)
	}

	if ($(this).hasClass('opposing') && !isTemporaryOpponentSet && typeof removeDdexTemporaryOpponentSet === "function") {
		removeDdexTemporaryOpponentSet()
	}



	var maybePartner = false
	if (setName != 'Blank Set' && selectedSet) {
		currentSetLevel = selectedSet["level"]
		maybePartner = selectedSet.partner
	}

	if ($(this).hasClass('opposing')) {
		if (isTemporaryOpponentSet) {
			syncOpposingPreviewState(fullSetName)
			CURRENT_TRAINER_POKS = []
			$(".nav-tag.next, .nav-tag.prev, .nav-tag.partner").hide().removeAttr('data-next')
			$('#ai-tags').html("")
			$('.opposing.trainer-pok-list').empty().removeClass('dual-trainer-preview')
			$('#trainer-sprite').hide()
			for (var tempAiIndex = 1; tempAiIndex <= 12; tempAiIndex++) {
				$(`#ai${tempAiIndex}`).hide()
			}
		} else {
			CURRENT_TRAINER_POKS = syncOpposingPreviewState(fullSetName)
			localStorage["right"] = fullSetName
			var currentOpposingTrainerIdentity = getOpposingTrainerIdentity(fullSetName, CURRENT_TRAINER_POKS)
			if (!initializing && lastOpposingTrainerIdentity && currentOpposingTrainerIdentity && lastOpposingTrainerIdentity !== currentOpposingTrainerIdentity) {
				resetAllPlayerCustomSetStatusesToHealthy({
					syncActiveUi: true
				});
			}
			if (currentOpposingTrainerIdentity) {
				lastOpposingTrainerIdentity = currentOpposingTrainerIdentity
			}

			var trName = stripTrainerLevelPrefix(setName)
			if (!prevTrainerName) {
				prevTrainerName = trName
			} else if (trName == prevTrainerName) {
			} else if (prevTrainerName && prevTrainerName != trName && !partnerName) {
				shouldAdjustWeather = true
				clearField({ preserveFormat: true, preserveWeather: true, preserveBadgeBoosts: true });
				prevTrainerName = trName
			}
		}


		var sprite = setdex
		var right_max_hp = $("#p2 .max-hp").text()
		$("#p2 .current-hp").val(right_max_hp)//.change()

		movePPs[fullSetName] ||= [];
		if (!isTemporaryOpponentSet) {
			refreshTagPartnerPreview()
		}


	} else {
		var currentOpposingSet = $('#p2 input.set-selector').val() || ""
		var currentOpposingPartner = getTrainerPreviewPartnerIdFromSet(currentOpposingSet)
		if (typeof CURRENT_TRAINER_POKS !== 'undefined' && CURRENT_TRAINER_POKS && CURRENT_TRAINER_POKS[0]) {
			CURRENT_TRAINER_POKS = opposingPreviewReady
				? getOpposingPreviewCalculationSets(currentOpposingSet)
				: get_trainer_poks(currentOpposingSet, currentOpposingPartner)
		}
		var left_max_hp = $("#p1 .max-hp").text()		
		$("#p1 .current-hp").val(left_max_hp)//.change()
	}
	


	if ($(this).hasClass('opposing')) {
		if (isTemporaryOpponentSet) {
			$(".nav-tag.next, .nav-tag.prev, .nav-tag.partner").hide().removeAttr('data-next')
			$('#ai-tags').html("")
			$('.opposing.trainer-pok-list').empty().removeClass('dual-trainer-preview')
			$('#trainer-sprite').hide()
			for (var tempHiddenAiIndex = 1; tempHiddenAiIndex <= 12; tempHiddenAiIndex++) {
				$(`#ai${tempHiddenAiIndex}`).hide()
			}
			$('#filter-move').html(`<option value="All Moves">All Moves</option>`)
			if (selectedSet && Array.isArray(selectedSet.moves)) {
				for (move of selectedSet.moves) {
					$('#filter-move').append(`<option value="${move}">${move}</option>`)
				}
			}
		} else if (setdex && setdex[pokemonName]) {
			if (setName != "Blank Set") {
				// var sprite = setdex[pokemonName][setName]["sprite"]
				
				battle_type = setdex[pokemonName][setName]["battle_type"]
				weather = setdex[pokemonName][setName]["weather"]
				var ai = setdex[pokemonName][setName]["ai_tags"] 
				


				if (CURRENT_TRAINER_POKS && CURRENT_TRAINER_POKS.length > 0 && TITLE.includes("1.3")) {
					
					let orderInfo = emImpOrders[CURRENT_TRAINER_POKS.find(str => str.includes("[0]")).split("[")[0]]



					if (orderInfo) {
						if (orderInfo.next) {
							$(".nav-tag.next").attr('data-next', orderInfo.next).show()
						}
						if (orderInfo.prev) {
							$(".nav-tag.prev").attr('data-next', orderInfo.prev).show()
						}
					} else {
						$('.nav-tag.next, .nav-tag.prev').hide()
					}	
				}

				if (npoint_data.order) {
					updateTrainerNavigation(setdex[pokemonName][setName], npoint_data.order)
				}

				if (setdex[pokemonName][setName]["partner"]) {
					$(".nav-tag.partner").show().attr('data-next', setdex[pokemonName][setName]["partner"])
				} else {
					$(".nav-tag.partner").hide()
				}


				if (settings.damageGen == 4 || settings.damageGen == 5) {
					// The configured mask and badges were synchronized above, including empty sets.
				} else {
					$('#ai-tags').html("")
					if (typeof ai != "undefined") {
						for (tag of ai) {
							if (tag == "Ace Pokemon" || tag == "Powerful Status" || tag == "Force Setup First Turn") {
								$('#ai-tags').append(`<div>${tag}</div>`)
							}	
						}
					}
				}

				
				if (opposingPreviewReady && (opposingPreviewState.mode || opposingPreviewState.suppressedPartner)) {
					applyOpposingPreviewFormat(fullSetName)
				} else if (!TITLE.includes(" Null")) {
					if (!(typeof partnerName != undefined && partnerName != null) && (battle_type == "Singles" || battle_type == undefined || battle_type == "Rotation")) {
						$('#singles-format').click()
					} else {
						$('#doubles-format').click()
					} 
				}
				

				var openingWeatherSeeded = applyHardloveOpening(selectedSet) || applyPokewebOpening(selectedSet);
				if (weather && !openingWeatherSeeded) {
					$(`#${weather.toLowerCase()}`).prop("checked", true);
				} else if (!openingWeatherSeeded && shouldAdjustWeather) {
					if (!["Drought", "Drizzle", "Sand Stream", "Snow Warning", "Desolate Land", "Primordial Sea", "Delta Stream", "Orichalcum Pulse"].includes(setdex[pokemonName][setName].ability)) {
						$(`#clear`).prop("checked", true);
					}
					
				}

				let enemy_moves = setdex[pokemonName][setName].moves

				$('#filter-move').html(`<option value="All Moves">All Moves</option>`)
				
				for (move of enemy_moves) {
					$('#filter-move').append(`<option value="${move}">${move}</option>`)
				}
			}
		} else {
			$('#trainer-sprite').hide()
		}
		var pokesprite = getTrainerSpriteSpecies(pokemonName, selectedSet).toLowerCase().replace(" ", "").replace(".","").replace("’","").replace(":","-").replace(/-s$/, "")

		if (pokesprite.includes("galarian-")) {
			pokesprite = pokesprite.split("galarian-")[1] +  "-galar"
		}

		if (pokesprite.includes("hisuian-")) {
			pokesprite = pokesprite.split("hisuian-")[1] +  "-hisui"
		}

		if ((pokesprite).includes("alolan-")) {
			pokesprite = pokesprite.split("alolan-")[1] +  "-alola"
		}

		$('#p2 .poke-sprite').attr('src', `./img/${trainerSprites}/${pokesprite.replace("-glitched", "").replace(/-s$/, "")}.${suffix}`)

		if ($('#player-poks-filter:visible').length > 0 && typeof queueBoxMatchupRefresh === "function") {
	       queueBoxMatchupRefresh()
	    } 
	} else {
		if (setdex) {
			updateLeftPokeSprite(pokemonName)

			let abilities = abilsPrimary[pokemonName]
			let uniqAbilities = []

			if (TITLE.includes("1.3") && localStorage.randomized != '1' && localStorage.filterAbilities == '1') {
				// $('#abilityL1').off('change keyup')
				
				if (abilities) {
					abilities = abilities.filter(item => item !== "None");
					uniqAbilities = [...new Set(abilities)]

					// console.log(uniqAbilities)

					let abilOptions = ""
					for (abil of uniqAbilities) {
						abilOptions += `<option value="${abil}">${abil}</option>`
					}
					$('#abilityL1').html(abilOptions)
				} else {
					$('#abilityL1').empty().append($('#abilityR1').html())
				}
				// $('#abilityL1').on('change keyup', detectAutoWeather)
			}
		}
	}



	var pokemon = pokedex[pokemonName];


	if (pokemon) {
		pokeObj = $(this).closest(".poke-info");
		if (stickyMoves.getSelectedSide() === pokeObj.prop("id")) {
			stickyMoves.clearStickyMove();
		}
		pokeObj.find(".analysis").attr("href", smogonAnalysis(pokemonName));


		pokeObj.find(".type1").val(pokemon.types[0]);
		pokeObj.find(".type2").val(pokemon.types[1]);
		pokeObj.find(".hp .base").val(pokemon.bs.hp);
		var i;
		for (i = 0; i < LEGACY_STATS[gen].length; i++) {
			pokeObj.find("." + LEGACY_STATS[gen][i] + " .base").val(pokemon.bs[LEGACY_STATS[gen][i]]);
		}
		pokeObj.find(".boost").val(0);
		if (TITLE === EMERALD_BLITZ_TITLE) pokeObj.find(".blitz-rage-hit").prop("checked", false);
		pokeObj.find(".percent-hp").val(100);
		// pokeObj.find(".status").val("Healthy").change();


		var moveObj;
		var abilityObj = pokeObj.find(".ability");
		var itemObj = pokeObj.find(".item");
		var randset = undefined;
		var regSets = pokemonName in setdex && setName in setdex[pokemonName];





		$(this).closest('.poke-info').find(".ability-pool").hide();
		$(this).closest('.poke-info').find(".item-pool").hide();

		if (regSets) {
			var set = regSets ? correctHiddenPower(setdex[pokemonName][setName]) : randset;
			

			if (set.level < 1) {
				pokeObj.find(".level").val(resolveRelativeSetLevel(set, $('#levelR1').val()));
			} else {
				pokeObj.find(".level").val(set.level);
			}
			


			if (settings.hasEvs) {
				pokeObj.find(".hp .evs").val((set.evs && set.evs.hp !== undefined) ? set.evs.hp : 0);
			}

			

			pokeObj.find(".hp .ivs").val((set.ivs && set.ivs.hp !== undefined) ? set.ivs.hp : 31);
			pokeObj.find(".hp .dvs").val((set.dvs && set.dvs.hp !== undefined) ? set.dvs.hp : 15);
			for (i = 0; i < LEGACY_STATS[gen].length; i++) {
				
				if (settings.hasEvs) {
					pokeObj.find("." + LEGACY_STATS[gen][i] + " .evs").val(
					(set.evs && set.evs[LEGACY_STATS[gen][i]] !== undefined) ?
						set.evs[LEGACY_STATS[gen][i]] : ($("#randoms").prop("checked") ? 84 : 0));
				}

				
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .ivs").val(
					(set.ivs && set.ivs[LEGACY_STATS[gen][i]] !== undefined) ? set.ivs[LEGACY_STATS[gen][i]] : 31);
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .dvs").val(
					(set.dvs && set.dvs[LEGACY_STATS[gen][i]] !== undefined) ? set.dvs[LEGACY_STATS[gen][i]] : 15);
			}
			setSelectValueIfValid(pokeObj.find(".nature"), set.nature, "Hardy");
			var abilityFallback = (typeof pokemon.abilities !== "undefined") ? pokemon.abilities[0] : "";

			selectSetAbility(abilityObj, set, abilityFallback, Boolean(set && set.isCustomSet));
			setSelectValueIfValid(itemObj, set.item, "");
			updateImportedAbilitySlotDisplay(pokeObj);

			var moves = randset ? selectMovesFromRandomOptions(randset.moves) : set.moves;
			for (i = 0; i < 4; i++) {
				moveObj = pokeObj.find(".move" + (i + 1) + " select.move-selector");
				moveObj.attr('data-prev', moveObj.val());
				setSelectValueIfValid(moveObj, moves[i], "(No Move)");

				if (i == 0) {
					pokeObj.find(".type1").css('border', '')
					if (itemObj.val().includes("Tera ")) {
						pokeObj.find(".type1").css('border', '1px solid #bb86fc')
						pokeObj.find(".type1").val(MOVES_BY_ID[gen][cleanString(moves[i])].type);	
						pokeObj.find(".type2").val("");	
					}
				}

				moveObj.prev().find('.select2-chosen').text(moveObj.val())
				ppObj = null


				
				if (typeof backup_moves != 'undefined' && typeof moves[i] != "undefined" && (typeof backup_moves[moves[i]] != 'undefined' || backup_moves[cleanString(moves[i])] != 'undefined') ) {
					ppObj = pokeObj.find(".move" + (i + 1) + " .move-pp");
				}
				showMoveExtras(moveObj, ppObj, fullSetName);
			}
		} else {
			pokeObj.find(".level").val(100);
			pokeObj.find(".hp .evs").val(0);
			pokeObj.find(".hp .ivs").val(31);
			pokeObj.find(".hp .dvs").val(15);
			for (i = 0; i < LEGACY_STATS[gen].length; i++) {
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .evs").val(0);
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .ivs").val(31);
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .dvs").val(15);
			}
			pokeObj.find(".nature").val("Hardy");
			selectSetAbility(abilityObj, {ability: pokemon.abilities[0],
				abilityId: typeof backup_data === "undefined" ? undefined : backup_data?.poks?.[pokemonName]?.abilityIds?.[0]}, "");
			// setSelectValueIfValid(abilityObj, pokemon.ab, "Torrent");
			itemObj.val("");
			for (i = 0; i < 4; i++) {
				moveObj = pokeObj.find(".move" + (i + 1) + " select.move-selector");
				moveObj.attr('data-prev', moveObj.val());
				moveObj.val("(No Move)");
				moveObj.change();
			}
			if ($("#randoms").prop("checked")) {
				$(this).closest('.poke-info').find(".move-pool").hide();
			}
		}

		syncEmeraldBlitzMoveControls(pokeObj);
		var formeObj = $(this).siblings().find(".forme").parent();
		itemObj.prop("disabled", false);
		var baseForme;
		if (pokemon.baseSpecies && pokemon.baseSpecies !== pokemon.name && !TITLE.includes("Lumi")) {
			baseForme = pokedex[pokemon.baseSpecies];
		}
		if (pokemon.otherFormes) {
			showFormes(formeObj, pokemonName, pokemon, pokemonName, pokeObj);
		} else if (baseForme && baseForme.otherFormes) {
			showFormes(formeObj, pokemonName, baseForme, pokemon.baseSpecies, pokeObj);
		} else if (isLeftPlayerPoke(pokeObj) && getCalcEvolutionLine(pokemonName).length > 1) {
			showFormes(formeObj, pokemonName, pokemon, pokemonName, pokeObj);
		} else {
			formeObj.children("label").text("Form");
			formeObj.hide();
		}
		
		calcHP(pokeObj);
		applyPspmTotemBoosts(pokeObj, pokemonName);
		calcStats(pokeObj);
		showAbilityExtras(abilityObj, true);
		abilityObj.trigger('recalc')
		if (pokemon.gender === "N") {
			pokeObj.find(".gender").parent().hide();
			pokeObj.find(".gender").val("");
		} else pokeObj.find(".gender").parent().show();

		if (typeof setdex[pokemonName] != "undefined" && typeof setdex[pokemonName][setName] != "undefined") {
			pokeObj.find(".status").val(getNormalizedSetStatus(setdex[pokemonName][setName]));
		} else {
			pokeObj.find(".status").val("Healthy");
		}
		syncStatusSelectUi(pokeObj.find(".status"));
		syncItemState(itemObj);
		if ($(this).hasClass("opposing") && selectedSet && (selectedSet.startingHp || selectedSet.startingHpPercent)) {
			const maximum = Number(pokeObj.find(".max-hp").text());
			const current = trainerOpeningHp(selectedSet, maximum);
			if (maximum > 0 && Number.isFinite(current)) {
				pokeObj.find(".current-hp").val(current);
				calcPercentHP(pokeObj, maximum, current);
			}
		}
		applyRememberedHpStatusToPokeInfo(pokeObj, fullSetName);
		syncEvColumnVisibility();

		if (typeof setdex[pokemonName] != "undefined" && typeof setdex[pokemonName][setName] != "undefined") {
			var sourceGender = setdex[pokemonName][setName]["gender"];
			var setGender = getGender(sourceGender);
			if (sourceGender === "Random") {
				pokeObj.find(".gender").val("Random");
			} else if (setGender === "M") {
				pokeObj.find(".gender").val("Male");
			} else if (setGender === "F") {
				pokeObj.find(".gender").val("Female");
			} else {
				pokeObj.find(".gender").val("");
			}
		}

		if ($(this).hasClass('opposing') && TITLE === 'Heart & Soul Difficult Teams') {
			var startingField = selectedSet && selectedSet.starting_field || {};
			$('#tailwindR').prop('checked', !!startingField.tailwind);
			// Reset trainer terrain before applying this team's starting condition.
			lastManualTerrain = startingField.terrain || 'No terrain';
			autosetTerrain(abilityObj.val(), 1);
			if (startingField.terrain) {
				$("input:checkbox[name='terrain']").prop('checked', false);
				$("input:checkbox[name='terrain'][value='" + startingField.terrain + "']").prop('checked', true);
			}
			$('#ai-tags .hns-field-note').remove();
			if (startingField.playerToxicSpikes) {
				$('#ai-tags').append('<div class="hns-field-note">2 Toxic Spikes layers on player side</div>');
			}
			getTerrainEffects.call(abilityObj[0]);
			$('#tailwindR').trigger('change');
		}


		
	}

	// if (typeof partnerName != undefined && partnerName != null) {
	// 	$('#doubles-format').click()	
	// }

	// don't get new switch ins if set was the same
	
	if (fullSetName != lastSetName) {
		queueRefreshNextIn()
	} else {
		return
	}
	lastSetName = fullSetName



	if ($(this).hasClass('opposing') && !isTemporaryOpponentSet) {
		let trainerName = getTrainerName(fullSetName)
		let currentPartyData = getPartyData()

		if (trainerName != lastAiTrainerName || currentPartyData.length < 6) {
			lastAiTrainerName = getTrainerName(fullSetName)
			consecutiveSetChangesOnAiTrainer = 0;
		} else {
			if (deepEqualJSON(currentPartyData, lastPartyData)) {
				consecutiveSetChangesOnAiTrainer++;
			} else {
				lastPartyData = currentPartyData
				consecutiveSetChangesOnAiTrainer = 0;
			}			
		}
	}
	if (!isTemporaryOpponentSet && consecutiveSetChangesOnAiTrainer >= 4) {
		let newSnapshot = getSnapshot()
		if (!deepEqualJSON(newSnapshot, lastSentSnapshot)) {
			if (localStorage.enableAnalytics == '1' && localStorage.randomized != '1') {	
				submitCurrentSnapshot().then(console.log);
			}
		} 
	}



	// end = performance.now()
	// console.log(`Execution time: ${end - start} ms`);
});

function highlightMoves() {
	if (localStorage.highlightMoves == '1') {
		let p1Hp = parseInt($('#p1 .percent-hp').val())
		let critMult = settings.critGen > 5 ? 1.5 : 2
		if (localStorage.highlightMoves) {
			for (let idx of [1,2,3,4]) {
				let resultText = $(`#resultDamageR${idx}`).text()
				// data-highlight says the same for layouts that show the damage elsewhere (the Gen 5 UI's move rows).
				$(`#resultDamageR${idx}`).css('border', '').removeAttr('data-highlight')
				if (resultText.includes(" - ")) {
					let highRoll = parseInt(resultText.split(" - ")[1].replace("%", ""))

					if (highRoll * critMult >= p1Hp && !["Shell Armor", "Battle Armor"].includes($('#abilityL1').val())) {
						$(`#resultDamageR${idx}`).css('border', '1px solid rgba(241,250,140,0.8)').attr('data-highlight', 'crit')
					} 
					if (highRoll >= p1Hp) {
						$(`#resultDamageR${idx}`).css('border', '1px solid rgba(255,85,85,0.8)').attr('data-highlight', 'kill')
					} 
				}
			}
		}	
	}
	
}

function formatMovePool(moves) {
	var formatted = [];
	for (var i = 0; i < moves.length; i++) {
		formatted.push(isKnownDamagingMove(moves[i]) ? moves[i] : '<i>' + moves[i] + '</i>');
	}
	return formatted.join(', ');
}

function isKnownDamagingMove(move) {
	var m = GENERATION.moves.get(calc.toID(move));
	return m && m.basePower;
}

function selectMovesFromRandomOptions(moves) {
	var selected = [];

	var nonDamaging = [];
	for (var i = 0; i < moves.length; i++) {
		if (isKnownDamagingMove(moves[i])) {
			selected.push(moves[i]);
			if (selected.length >= 4) break;
		} else {
			nonDamaging.push(moves[i]);
		}
	}

	while (selected.length < 4 && nonDamaging.length) {
		selected.push(nonDamaging.pop());
	}

	return selected;
}

function showFormes(formeObj, pokemonName, pokemon, baseFormeName, pokeObj) {
	var formeSelect = formeObj.children("select");
	if (isLeftPlayerPoke(pokeObj)) {
		var groups = getLeftPanelFormeGroups(pokemonName, pokemon, baseFormeName);
		renderGroupedFormeOptions(formeSelect, groups, pokemonName);
		formeObj.children("label").text(groups.fullEvoLine.length > 1 ? "Form/Evo" : "Form");
	} else {
		var formes = getPokemonAltFormes(pokemon, baseFormeName);
		var defaultForme = formes.indexOf(pokemonName);
		if (defaultForme < 0) defaultForme = 0;

		var formeOptions = getSelectOptions(formes, false, defaultForme);
		formeSelect.find("option").remove().end().append(formeOptions)//.change();
		formeObj.children("label").text("Form");
	}
	formeObj.show();
}

function selectHasOptionValue(select, value) {
	if (!select || !select.length) {
		return false;
	}

	var stringValue = String(value);
	var lazyMatch = false;
	select.each(function () {
		if (ensureLazySelectOption(this, stringValue)) lazyMatch = true;
	});
	if (lazyMatch) {
		return true;
	}
	return select.find("option").filter(function () {
		return String($(this).val()) === stringValue;
	}).length > 0;
}

function appendCustomSelectOption(select, value) {
	if (!select || !select.length || value == null || value === "") {
		return;
	}

	if (selectHasOptionValue(select, value)) {
		return;
	}

	select.append($("<option></option>")
		.val(value)
		.text(value)
		.attr("data-custom-option", "1"));
}

function setSelectValueIfValid(select, value, fallback, options) {
	var selectOptions = options || {};
	if (selectOptions.allowCustomValue && value) {
		appendCustomSelectOption(select, value);
		select.val(value);
		return;
	}

	select.val(!value ? fallback : selectHasOptionValue(select, value) ? value : fallback);
}

$(".forme").change(function () {
	var altForme = pokedex[$(this).val()],
		container = $(this).closest(".info-group").siblings(),
		fullSetName = $(this).closest(".poke-info").find("input.set-selector").val() || "",
		pokemonName = fullSetName.substring(0, fullSetName.indexOf(" (")),
		setName = fullSetName.substring(fullSetName.indexOf("(") + 1, fullSetName.lastIndexOf(")"));
	if (!altForme) {
		return;
	}

	var pokeInfo = $(this).closest(".poke-info");
	if (isLeftPlayerPoke(pokeInfo)) {
		updateLeftPokeSprite($(this).val());
	}

	$(this).parent().siblings().find(".type1").val(altForme.types[0]);
	$(this).parent().siblings().find(".type2").val(altForme.types[1] ? altForme.types[1] : "");
	for (var i = 0; i < LEGACY_STATS[8].length; i++) {
		var baseStat = container.find("." + LEGACY_STATS[8][i]).find(".base");
		baseStat.val(altForme.bs[LEGACY_STATS[8][i]]);
		baseStat.keyup();
	}
	var pokemonSets = setdex[pokemonName];
	var chosenSet = pokemonSets && pokemonSets[setName];
	var greninjaSet = $(this).val().indexOf("Greninja") !== -1;
	var isAltForme = $(this).val() !== pokemonName;
	if (chosenSet) {
		let abilityFallback = pokedex[pokemonName].abilities[0];
		selectSetAbility(container.find(".ability"), chosenSet, abilityFallback, Boolean(chosenSet.isCustomSet));
	} else if (isAltForme && abilities.indexOf(altForme.abilities[0]) !== -1 && !greninjaSet) {
		container.find(".ability").val(altForme.abilities[0]);
	} else if (greninjaSet) {
		$(this).parent().find(".ability");
	}
	container.find(".ability").keyup();

	if ($(this).val().indexOf("-Mega") !== -1 && $(this).val() !== "Rayquaza-Mega") {
		container.find(".item").val("").change();
	} else {
		container.find(".item").prop("disabled", false);
	}
});

function correctHiddenPower(pokemon) {
	return pokemon
	// After Gen 7 bottlecaps means you can have a HP without perfect IVs
	if (gen >= 7 && pokemon.level >= 100) return pokemon;

	// Convert the legacy stats table to a useful one, and also figure out if all are maxed
	var ivs = {};
	var maxed = true;
	for (var i = 0; i <= LEGACY_STATS[8].length; i++) {
		var s = LEGACY_STATS[8][i];
		var iv = ivs[legacyStatToStat(s)] = (pokemon.ivs && pokemon.ivs[s]) || 31;
		if (iv !== 31) maxed = false;
	}

	var expected = calc.Stats.getHiddenPower(GENERATION, ivs, trueHP);
	for (var i = 0; i < pokemon.moves.length; i++) {
		var m = pokemon.moves[i].match(HIDDEN_POWER_REGEX);
		if (!m) continue;
		// The Pokemon has Hidden Power and is not maxed but the types don't match we don't
		// want to attempt to reconcile the user's IVs so instead just correct the HP type
		if (!maxed && expected.type !== m[1]) {
			pokemon.moves[i] = "Hidden Power " + expected.type;
		} else {
			// Otherwise, use the default preset hidden power IVs that PS would use
			var hpIVs = calc.Stats.getHiddenPowerIVs(GENERATION, m[1]);
			if (!hpIVs) continue; // some impossible type was specified, ignore

			pokemon.ivs = pokemon.ivs || {hp: 31, at: 31, df: 31, sa: 31, sd: 31, sp: 31};
			pokemon.dvs = pokemon.dvs || {hp: 15, at: 15, df: 15, sa: 15, sd: 15, sp: 15};
			for (var stat in hpIVs) {
				pokemon.ivs[calc.Stats.shortForm(stat)] = hpIVs[stat];
				pokemon.dvs[calc.Stats.shortForm(stat)] = calc.Stats.IVToDV(hpIVs[stat]);
			}
			if (gen < 3) {
				pokemon.dvs.hp = calc.Stats.getHPDV({
					atk: pokemon.ivs.at,
					def: pokemon.ivs.df,
					spe: pokemon.ivs.sp,
					spc: pokemon.ivs.sa
				});
				pokemon.ivs.hp = calc.Stats.DVToIV(pokemon.dvs.hp);
			}
		}
	}
	return pokemon;
}

function autosetQP(pokemon) {
	var currentWeather = $("input:radio[name='weather']:checked").val();
	var currentTerrain = $("input:checkbox[name='terrain']:checked").val() || "No terrain";

	var item = pokemon.find(".item").val();
	var ability = pokemon.find(".ability").val();
	var boostedStat = pokemon.find(".boostedStat").val();

	if (!boostedStat || boostedStat === "auto") {
		if (
			(item === "Booster Energy") ||
			(ability === "Protosynthesis" && currentWeather === "Sun") ||
			(ability === "Quark Drive" && currentTerrain === "Electric")
		) {
			pokemon.find(".boostedStat").val("auto");
		} else {
			pokemon.find(".boostedStat").val("");
		}
	}
}

function refreshAbilitySlotDisplays() {
	updateImportedAbilitySlotDisplay($('#p1'));
	updateImportedAbilitySlotDisplay($('#p2'));

	if (typeof renderBoxView === 'function') {
		renderBoxView(true);
	}
}

function getActiveLevelCap(fallbackLevel) {
	var candidates = [];

	if (typeof lvlCap !== "undefined") {
		candidates.push(lvlCap);
	}

	if (typeof $ === "function") {
		var levelCapInput = $('#lvl-cap');
		if (levelCapInput.length) {
			candidates.push(levelCapInput.val());
			candidates.push(levelCapInput.text());
		}
	}

	if (typeof localStorage !== "undefined") {
		candidates.push(localStorage.lvlCap);
	}

	candidates.push(fallbackLevel);

	for (var i = 0; i < candidates.length; i++) {
		var candidate = parseInt(candidates[i], 10);
		if (Number.isFinite(candidate)) {
			return candidate;
		}
	}

	return null;
}

function resolveRelativeSetLevel(set, fallbackLevel) {
	var baseLevel = getActiveLevelCap(fallbackLevel);
	var relativeLevel = typeof set.sublevel !== "undefined" ? set.sublevel : set.level;
	var levelOffset = parseInt(relativeLevel, 10);

	if (!Number.isFinite(levelOffset)) {
		levelOffset = 0;
	}
	if (!Number.isFinite(baseLevel)) {
		return levelOffset;
	}

	return baseLevel + levelOffset;
}



function getCalcSpeciesFromSetId(setId) {
	var name = (setId || "").split(" (", 1)[0];
	if (pokedex?.[name]) return name;
	var legacyName = name.replace("n Z", "n-Z").replace("o o", "o-o");
	return pokedex?.[legacyName] ? legacyName : "";
}

function createPokemon(pokeInfo, customMoves=false, ignoreStatMods=false) {
	if (typeof pokeInfo === "string") { // in this case, pokeInfo is the id of an individual setOptions value whose moveset's tier matches the selected tier(s)
		var name = pokeInfo.substring(0, pokeInfo.indexOf(" ("));
		var setName = pokeInfo.substring(pokeInfo.indexOf("(") + 1, pokeInfo.lastIndexOf(")"));
		var set = setdex[name][setName];
		var ability = set.ability;
		var item = set.item || "";
		var speciesData = pokedex[name] || pokedex[name.replace(" ", "-")] || pokedex[name.replace("-", " ")] || pokedex[name.split("-")[0]];
		var speciesOverrides = {};

		if (speciesData) {
			var sourceBaseStats = speciesData.baseStats || speciesData.bs;
			if (sourceBaseStats) {
				speciesOverrides.baseStats = {
					hp: sourceBaseStats.hp,
					atk: typeof sourceBaseStats.atk !== "undefined" ? sourceBaseStats.atk : sourceBaseStats.at,
					def: typeof sourceBaseStats.def !== "undefined" ? sourceBaseStats.def : sourceBaseStats.df,
					spa: typeof sourceBaseStats.spa !== "undefined" ? sourceBaseStats.spa : sourceBaseStats.sa,
					spd: typeof sourceBaseStats.spd !== "undefined" ? sourceBaseStats.spd : sourceBaseStats.sd,
					spe: typeof sourceBaseStats.spe !== "undefined" ? sourceBaseStats.spe : sourceBaseStats.sp,
				};
			}

			if (speciesData.types && speciesData.types.length) {
				speciesOverrides.types = speciesData.types.filter(Boolean).slice(0, 2);
			}

			if (typeof speciesData.weightkg !== "undefined") {
				speciesOverrides.weightkg = speciesData.weightkg;
			}

			if (speciesData.abilities) {
				speciesOverrides.abilities = speciesData.abilities;
			}

			if (speciesData.gender) {
				speciesOverrides.gender = speciesData.gender;
			}
		}


		var ivs = {};
		var evs = {};
		for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
			var legacyStat = LEGACY_STATS[gen][i];
			var stat = legacyStatToStat(legacyStat);

			ivs[stat] = (gen >= 3 && set.ivs && typeof set.ivs[legacyStat] !== "undefined") ? set.ivs[legacyStat] : 31;
			evs[stat] = (set.evs && typeof set.evs[legacyStat] !== "undefined") ? set.evs[legacyStat] : 0;
		}

		var pokemonMoves = [];
		for (var i = 0; i < 4; i++) {

			var moveName = set.moves[i];
			var pokmove = new calc.Move(gen, normalizeMoveNameForCalc(moveName), {ability: ability, item: item})
			pokemonMoves.push(pokmove);
		}

		let tmpLvl = set.level

		if ((parseInt(set.level) < 1 || typeof set.sublevel != "undefined")) {
			tmpLvl = resolveRelativeSetLevel(set, $('#levelR1').val())
			set.level = tmpLvl	
			// console.log(`adjusting ${name} to level ${tmpLvl} for pokemon creation`)
		}

		let status = CALC_STATUS[getNormalizedSetStatus(set)]
		
		const opposingPokemon = new calc.Pokemon(gen, name, {
				level: tmpLvl,
				ability: set.ability,
				pokewebAbilityId: set.abilityId,
				abilityOn: set.ability !== 'Electromorphosis',
				item: item,
				gender: getGender(set.gender),
				nature: set.nature,
				ivs: ivs,
				evs: evs,
			moves: pokemonMoves,
			status: status,
			overrides: Object.keys(speciesOverrides).length ? speciesOverrides : undefined
		});
		opposingPokemon.originalCurHP = trainerOpeningHp(set, opposingPokemon.maxHP(true));
		return opposingPokemon;
	} else {
		var setName = pokeInfo.find("input.set-selector").val() || "";
		var name = getCalcSpeciesFromSetId(setName);
		if (name && setName.includes(" (") && !TITLE.includes("Lumi")) {
			var species = pokedex[name];
			var selectedForme = pokeInfo.find(".forme").is(":visible") ? pokeInfo.find(".forme").val() : null;
			if (selectedForme && (isLeftPlayerPoke(pokeInfo) || species.otherFormes || (species.baseSpecies && species.baseSpecies !== name))) {
				name = selectedForme;
			}
		}
		var baseStats = {};
		var ivs = {};
		var evs = {};
		var boosts = {};
		
		
		if (false) {
			var stat_abvs = {"hp": "hp", "atk": "at", "def": "df", "spa": "sa", "spd": "sd", "spe": "sp"}
			for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
				var stat = legacyStatToStat(LEGACY_STATS[gen][i]);
				baseStats[stat === 'spc' ? 'spa' : stat] = pokedex['Rotom']['bs'][stat_abvs[stat]];
				~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .base").val(pokedex['Rotom']['bs'][stat_abvs[stat]])
				ivs[stat] = gen > 2 ? ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .ivs").val() : ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .dvs").val() * 2 + 1;
				evs[stat] = ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .evs").val();
				boosts[stat] = ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .boost").val();
			}
		} else {
			for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
				var stat = legacyStatToStat(LEGACY_STATS[gen][i]);
				baseStats[stat === 'spc' ? 'spa' : stat] = ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .base").val();
				ivs[stat] = gen > 2 ? ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .ivs").val() : ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .dvs").val() * 2 + 1;
				evs[stat] = ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .evs").val();
				boosts[stat] = ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .boost").val();
			}
		}



		if (ignoreStatMods) {
			boosts = {};
		}





		
		if (gen === 1) baseStats.spd = baseStats.spa;

		var ability = pokeInfo.find(".ability").val();
		var rawItem = pokeInfo.find(".item").val();
		var itemOn = pokeInfo.find(".itemToggle").is(":checked") || !pokeInfo.find(".itemToggle").is(":visible");
		var item = itemOn ? rawItem : '';
		var isDynamaxed = pokeInfo.find(".max").prop("checked");
		pokeInfo.isDynamaxed = isDynamaxed;
		// Read before calcHP writes the HP fields, so these layout checks share one layout.
		var gender = pokeInfo.find(".gender").is(":visible") ? getGender(pokeInfo.find(".gender").val()) : "N";
		var boostedStat = pokeInfo.find(".boostedStat:visible").val() || undefined;
		calcHP(pokeInfo);
		var curHP = ~~pokeInfo.find(".current-hp").val();
		// FIXME the Pokemon constructor expects non-dynamaxed HP
		if (isDynamaxed) curHP = Math.floor(curHP / 2);
		var types = (TITLE === "Hardlove Gold" && getMoveTypeOverride(pokeInfo)) ||
			[pokeInfo.find(".type1").val(), pokeInfo.find(".type2").val()];
		
		if (customMoves) {
			var move1 = customMoves[0]
			var move2 = customMoves[1]
			var move3 = customMoves[2]
			var move4 = customMoves[3]
		} 

		var normalizedUiStatus = normalizeStoredStatus(pokeInfo.find(".status").val());

		return new calc.Pokemon(gen, name, {
			level: ~~pokeInfo.find(".level").val(),
			ability: ability,
			...readPokewebAbilityState(pokeInfo),
			abilityOn: pokeInfo.find(".abilityToggle:not([data-effect-index])").is(":checked"),
			item: item,
			itemOn: itemOn,
			gender: gender,
			nature: pokeInfo.find(".nature").val(),
			ivs: ivs,
			evs: evs,
			isDynamaxed: isDynamaxed,
			alliesFainted: parseInt(pokeInfo.find(".alliesFainted").val()),
			blitzRageFistHit: TITLE === EMERALD_BLITZ_TITLE && pokeInfo.find(".blitz-rage-hit").prop("checked"),
			boostedStat: boostedStat,
			boosts: boosts,
			curHP: curHP,
			status: CALC_STATUS[normalizedUiStatus],
			toxicCounter: normalizedUiStatus === 'Badly Poisoned' ? ~~pokeInfo.find(".toxic-counter").val() : 0,
			moves: [
				getMoveDetails(pokeInfo.find(".move1"), name, ability, item, isDynamaxed, move1),
				getMoveDetails(pokeInfo.find(".move2"), name, ability, item, isDynamaxed, move2),
				getMoveDetails(pokeInfo.find(".move3"), name, ability, item, isDynamaxed, move3),
				getMoveDetails(pokeInfo.find(".move4"), name, ability, item, isDynamaxed, move4)
			],
			overrides: {
				baseStats: baseStats,
				types: types
			}
		});
	}
}

function isActiveImposterPokemon(pokemon) {
	return Boolean(pokemon && pokemon.ability === "Imposter" && pokemon.abilityOn);
}

function cloneMoveForImposter(move) {
	return move && typeof move.clone === "function" ? move.clone() : move;
}

function applyImposterTransform(pokemon, target) {
	if (!isActiveImposterPokemon(pokemon) || !target) {
		return pokemon;
	}

	var transformedStats = ["atk", "def", "spa", "spd", "spe"];
	pokemon.moves = (target.moves || []).map(cloneMoveForImposter);

	if (pokemon.species && pokemon.species.baseStats && target.species && target.species.baseStats) {
		for (var i = 0; i < transformedStats.length; i++) {
			var stat = transformedStats[i];
			pokemon.species.baseStats[stat] = target.species.baseStats[stat];
		}
	}

	for (var j = 0; j < transformedStats.length; j++) {
		var stat = transformedStats[j];
		if (pokemon.ivs && target.ivs) pokemon.ivs[stat] = target.ivs[stat];
		if (pokemon.evs && target.evs) pokemon.evs[stat] = target.evs[stat];
		if (pokemon.boosts && target.boosts) pokemon.boosts[stat] = target.boosts[stat];
		if (pokemon.rawStats && target.rawStats) pokemon.rawStats[stat] = target.rawStats[stat];
		if (pokemon.stats && target.stats) pokemon.stats[stat] = target.stats[stat];
	}

	pokemon.imposterTarget = target.name;
	pokemon.preserveTransformedStatsOnClone = true;
	return pokemon;
}

function applyActiveImposterTransforms(p1, p2) {
	var p1Target = isActiveImposterPokemon(p1) && p2 && typeof p2.clone === "function" ? p2.clone() : p2;
	var p2Target = isActiveImposterPokemon(p2) && p1 && typeof p1.clone === "function" ? p1.clone() : p1;

	applyImposterTransform(p1, p1Target);
	applyImposterTransform(p2, p2Target);

	return [p1, p2];
}

function getGender(gender) {
	if (!gender || gender === 'genderless' || gender === 'N' || gender === 'Random') return 'N';
	if (gender.toLowerCase() === 'male' || gender === 'M') return 'M';
	return 'F';
}

function normalizeMoveNameForCalc(moveName) {
	if (!moveName || moveName === "-" || moveName === "(No Move)") {
		return "(No Move)";
	}

	if (typeof moves !== "undefined" && moves && !moves[moveName]) {
		return "(No Move)";
	}

	return moveName;
}

function getMoveDetails(moveInfo, species, ability, item, useMax, moveName=false) {
	if (moveName) {

	} else {
		var moveName = moveInfo.find("select.move-selector").val();
	}

	moveName = normalizeMoveNameForCalc(moveName);

	
	var isZMove = gen > 6 && moveInfo.find("input.move-z").prop("checked");
	var isCrit = moveInfo.find(".move-crit").prop("checked");

	if (limitHits) {
		var hits = 1
		// console.log("limit")
	} else {
	var hits = +moveInfo.find(".move-hits").val();
	}
	var timesUsed = +moveInfo.find(".stat-drops").val();
	var timesUsedWithMetronome = item === "Metronome" ? +moveInfo.find(".metronome").val() : 1;
	var inferredHiddenPower = getHiddenPowerDetailsFromIVs(moveInfo.closest(".poke-info"), moveName);
	
	if (inferredHiddenPower) {
		var overrides = {
			basePower: inferredHiddenPower.power,
			type: inferredHiddenPower.type
		};
	} else if (moveName != moveInfo.find("select.move-selector").val() || moveName.includes("Hidden Power")) {
		var overrides = {}
	} else {
		var overrides = {
			basePower: +moveInfo.find(".move-bp").val(),
			type: moveInfo.find(".move-type").val()
		};
	}
	
	if (gen >= 4) overrides.category = moveInfo.find(".move-cat").val();
	return new calc.Move(gen, moveName, {
		ability: ability, item: item, useZ: isZMove, species: species, isCrit: isCrit, hits: hits,
		timesUsed: timesUsed, timesUsedWithMetronome: timesUsedWithMetronome, overrides: overrides, useMax: useMax
	});
}

function createField() {
	var gameType = $("input:radio[name='format']:checked").val();
	var isMagicRoom = $("#magicroom").prop("checked");
	var isWonderRoom = $("#wonderroom").prop("checked");
	var isGravity = $("#gravity").prop("checked");
	var isInverse = $("#inverse").prop("checked") || Boolean(settings && settings.invertTypes && settings.damageGen >= 3 && settings.damageGen <= 8);
	var isShadowyVeil = $("#shadowy-veil").prop("checked");
	var isTabletsOfRuin = $('#tablets-of-ruin').prop("checked");
	var isBeadsOfRuin = $('#beads-of-ruin').prop("checked");
	var isVesselOfRuin = $('#vessel-of-ruin').prop("checked");
	var isSwordOfRuin = $('#sword-of-ruin').prop("checked");
	var isSR = [$("#srL").prop("checked"), $("#srR").prop("checked")];
	var weather;
	var spikes;
	if (gen === 2) {
		spikes = [$("#gscSpikesL").prop("checked") ? 1 : 0, $("#gscSpikesR").prop("checked") ? 1 : 0];
		weather = $("input:radio[name='gscWeather']:checked").val();
	} else {
		weather = $("input:radio[name='weather']:checked").val();
		spikes = [~~$("input:radio[name='spikesL']:checked").val(), ~~$("input:radio[name='spikesR']:checked").val()];
	}
	var steelsurge = [$("#steelsurgeL").prop("checked"), $("#steelsurgeR").prop("checked")];
	var vinelash = [$("#vinelashL").prop("checked"), $("#vinelashR").prop("checked")];
	var wildfire = [$("#wildfireL").prop("checked"), $("#wildfireR").prop("checked")];
	var cannonade = [$("#cannonadeL").prop("checked"), $("#cannonadeR").prop("checked")];
	var volcalith = [$("#volcalithL").prop("checked"), $("#volcalithR").prop("checked")];
	var terrain = ($("input:checkbox[name='terrain']:checked").val()) ? $("input:checkbox[name='terrain']:checked").val() : "";
	var isReflect = [$("#reflectL").prop("checked"), $("#reflectR").prop("checked")];
	var isLightScreen = [$("#lightScreenL").prop("checked"), $("#lightScreenR").prop("checked")];
	var isProtected = [$("#protectL").prop("checked"), $("#protectR").prop("checked")];
	var isSeeded = [$("#leechSeedL").prop("checked"), $("#leechSeedR").prop("checked")];
	var isForesight = [$("#foresightL").prop("checked"), $("#foresightR").prop("checked")];
	var isHelpingHand = [$("#helpingHandL").prop("checked"), $("#helpingHandR").prop("checked")];
	var isTailwind = [$("#tailwindL").prop("checked"), $("#tailwindR").prop("checked")];
	var isFriendGuard = [$("#friendGuardL").prop("checked"), $("#friendGuardR").prop("checked")];
	var isAuroraVeil = [$("#auroraVeilL").prop("checked"), $("#auroraVeilR").prop("checked")];
	var isBattery = [$("#batteryL").prop("checked"), $("#batteryR").prop("checked")];
	var isPowerSpot = [$("#powerSpotL").prop("checked"), $("#powerSpotR").prop("checked")];
	var isFlowerGift = [$("#flowerGiftL").prop("checked"), $("#flowerGiftR").prop("checked")];
	var isPowerTrick = [$("#powerTrickL").prop("checked"), $("#powerTrickR").prop("checked")];
	var is10Buff = [$("#is10BuffL").prop("checked"), $("#is10BuffR").prop("checked")];
	var is15Buff = [$("#is15BuffL").prop("checked"), $("#is15BuffR").prop("checked")];
	var is20Buff = [$("#is20BuffL").prop("checked"), $("#is20BuffR").prop("checked")];
	var is25Buff = [$("#is25BuffL").prop("checked"), $("#is25BuffR").prop("checked")];
	var is30Buff = [$("#is30BuffL").prop("checked"), $("#is30BuffR").prop("checked")];
	var is50Buff = [$("#is50BuffL").prop("checked"), $("#is50BuffR").prop("checked")];
	var isSwitchingOut = [$("#switchingL").prop("checked"), $("#switchingR").prop("checked")];
	var isSwitchingIn = (gameGen === 4 || gameGen === 5)
		? [$("#switchingInL").prop("checked"), $("#switchingInR").prop("checked")] : [];

	var isBadgeAtk = [$("#AtkL").prop("checked"), $("#AtkR").prop("checked")];
	var isBadgeSpec = [$("#SpecL").prop("checked"), $("#SpecR").prop("checked")];
	var isBadgeDef = [$("#DefL").prop("checked"), $("#DefR").prop("checked")];
	var isBadgeSpeed = [$("#SpeL").prop("checked"), $("#SpeR").prop("checked")];

	var createSide = function (i) {
		var opening = readPokewebOpening(pokewebOpening.side, i === 0 ? "L" : "R");
		if (i === 0 && hardloveOpening.playerToxicSpikes) opening.toxicspikes = Number($("#hardlove-toxic-spikes").val());
		return new calc.Side({
			pokeweb: opening,
			pokewebPosition: i,
			spikes: spikes[i], isSR: isSR[i], steelsurge: steelsurge[i], isPowerTrick: isPowerTrick[i],
			vinelash: vinelash[i], wildfire: wildfire[i], cannonade: cannonade[i], volcalith: volcalith[i],
			isReflect: isReflect[i], isLightScreen: isLightScreen[i],
			isProtected: isProtected[i], isSeeded: isSeeded[i], isForesight: isForesight[i], isFlowerGift: isFlowerGift[i],
			isTailwind: isTailwind[i], isHelpingHand: isHelpingHand[i], isFriendGuard: isFriendGuard[i], isBadgeAtk: isBadgeAtk[i],isBadgeSpec: isBadgeSpec[i], isBadgeDef: isBadgeDef[i], isBadgeSpeed: isBadgeSpeed[i],
			isAuroraVeil: isAuroraVeil[i], isBattery: isBattery[i], isPowerSpot: isPowerSpot[i],
			isSwitching: isSwitchingIn[i] ? 'in' : isSwitchingOut[i],
			is10Buff: is10Buff[i], is15Buff: is15Buff[i], is20Buff: is20Buff[i], is25Buff: is25Buff[i], is30Buff: is30Buff[i], is50Buff: is50Buff[i] ? 'out' : undefined
		});
	};
	var opening = readPokewebOpening(pokewebOpening.global, "");
	if (hardloveOpening.trickRoom) opening.trickroom = $("#hardlove-trick-room").prop("checked");
	// console.log(is10Buff)
	return new calc.Field({
		pokeweb: opening,
		blitzRunFaints: TITLE === EMERALD_BLITZ_TITLE ? Number($("#blitz-run-faints").val()) : undefined,
		gameType: gameType, weather: weather, terrain: terrain, isMagicRoom: isMagicRoom, isWonderRoom: isWonderRoom, isGravity: isGravity,
		isTabletsOfRuin: isTabletsOfRuin, isBeadsOfRuin: isBeadsOfRuin, isVesselOfRuin: isVesselOfRuin, isSwordOfRuin: isSwordOfRuin, isInverse: isInverse, isShadowyVeil: isShadowyVeil,
		attackerSide: createSide(0), defenderSide: createSide(1)
	});
}

["L", "R"].forEach(function (side) {
	var switchingOut = $("#switching" + side);
	var switchingIn = $("#switchingIn" + side);
	switchingOut.off("change.switchingState").on("change.switchingState", function () {
		if (this.checked) switchingIn.prop("checked", false);
	});
	switchingIn.off("change.switchingState").on("change.switchingState", function () {
		if (this.checked) switchingOut.prop("checked", false);
	});
});

function calcHP(poke) {
	var total = calcStat(poke, "hp");
	var $maxHP = poke.find(".max-hp");

	if (!total) {
		total = parseInt($maxHP.text())
	}

	var prevMaxHP = Number($maxHP.attr('data-prev')) || total;
	var $currentHP = poke.find(".current-hp");
	var prevCurrentHP = $currentHP.attr('data-set') ? Math.min(Number($currentHP.val()), prevMaxHP) : prevMaxHP;
	// NOTE: poke.find(".percent-hp").val() is a rounded value!
	var prevPercentHP = 100 * prevCurrentHP / prevMaxHP;

	// Unchanged values aren't written again: each write makes the next layout check lay out the page.
	if ($maxHP.text() !== String(total)) {
		$maxHP.text(total);
	}
	if ($maxHP.attr('data-prev') !== String(total)) {
		$maxHP.attr('data-prev', total);
	}

	var newCurrentHP = calcCurrentHP(poke, total, prevPercentHP);
	calcPercentHP(poke, total, newCurrentHP);

	$currentHP.attr('data-set', true);
	renderPokeChipDamage(poke);
}

function calcStat(poke, StatID) {
	var stat = poke.find("." + StatID);
	var base = ~~stat.find(".base").val();
	var level = ~~poke.find(".level").val();
	var nature, ivs, evs;
	if (gen < 3) {
		ivs = ~~stat.find(".dvs").val() * 2;
		evs = 252;
	} else {
		ivs = ~~stat.find(".ivs").val();
		evs = ~~stat.find(".evs").val();
		if (StatID !== "hp") nature = poke.find(".nature").val();
	}
	// Shedinja still has 1 max HP during the effect even if its Dynamax Level is maxed (DaWoblefet)
	var total = calc.calcStat(gen, legacyStatToStat(StatID), base, ivs, evs, level, nature);
	if (gen > 7 && StatID === "hp" && poke.isDynamaxed && total !== 1) {
		total *= 2;
	}

	stat.find(".total").text(total);
	// if (StatID == "at") {
	// 	console.log(`${StatID} ${total}`)
	// }
	
	return total;
}

var GENERATION = {
	'1': 1, 'rb': 1, 'rby': 1,
	'2': 2, 'gs': 2, 'gsc': 2,
	'3': 3, 'rs': 3, 'rse': 3, 'frlg': 3, 'adv': 3,
	'4': 4, 'dp': 4, 'dpp': 4, 'hgss': 4,
	'5': 5, 'bw': 5, 'bw2': 5, 'b2w2': 5,
	'6': 6, 'xy': 6, 'oras': 6,
	'7': 7, 'sm': 7, 'usm': 7, 'usum': 7,
	'8': 8, 'ss': 8
};

var SETDEX = [
	{},
	typeof SETDEX_RBY === 'undefined' ? {} : SETDEX_RBY,
	typeof SETDEX_GSC === 'undefined' ? {} : SETDEX_GSC,
	typeof SETDEX_ADV === 'undefined' ? {} : SETDEX_ADV,
	typeof SETDEX_DPP === 'undefined' ? {} : SETDEX_DPP,
	typeof setdex === 'undefined' ? {} : setdex,
	typeof SETDEX_XY === 'undefined' ? {} : SETDEX_XY,
	typeof SETDEX_SM === 'undefined' ? {} : SETDEX_SM,
	typeof SETDEX_SS === 'undefined' ? {} : SETDEX_SS,
	typeof SETDEX_SS === 'undefined' ? {} : SETDEX_SS,
];
var RANDDEX = [
	{},
	typeof GEN1RANDOMBATTLE === 'undefined' ? {} : GEN1RANDOMBATTLE,
	typeof GEN2RANDOMBATTLE === 'undefined' ? {} : GEN2RANDOMBATTLE,
	typeof GEN3RANDOMBATTLE === 'undefined' ? {} : GEN3RANDOMBATTLE,
	typeof GEN4RANDOMBATTLE === 'undefined' ? {} : GEN4RANDOMBATTLE,
	typeof GEN5RANDOMBATTLE === 'undefined' ? {} : GEN5RANDOMBATTLE,
	typeof GEN6RANDOMBATTLE === 'undefined' ? {} : GEN6RANDOMBATTLE,
	typeof GEN7RANDOMBATTLE === 'undefined' ? {} : GEN7RANDOMBATTLE,
	typeof GEN8RANDOMBATTLE === 'undefined' ? {} : GEN8RANDOMBATTLE,
	{},
];
var gen, genWasChanged, notation, pokedex, setdex, randdex, typeChart, moves, abilities, items, calcHP, calcStat, GENERATION;
// Load base tables before applying a ROM's overrides, without building the
// selectors for a generation that has no trainer data yet.
function initializeGenerationTables(generation) {
	/*eslint-disable */
	gen = Number(generation) || 8;
	GENERATION = calc.Generations.get(gen);
	genWasChanged = true;
	/* eslint-enable */
	// declaring these variables with var here makes z moves not work; TODO
	
	randdex = RANDDEX[gen];
	typeChart = calc.TYPE_CHART[settings.typeChart];
	
	items = calc.ITEMS[gen];
	if (isPlatinumKaizoTitle(TITLE)) {
		items = Array.from(new Set(items.concat(["RageCandyBar", "Pink Scarf", "Lucky Egg"])));
	}
	abilities = calc.ABILITIES[gen];

	if (!DEFAULTS_LOADED) {
		pokedex = calc.SPECIES[gen];
		setdex = SETDEX[gen];
		if (settings.useVanillaDataTables)
			moves = calc.MOVES[gen];
		else if (TITLE == "Ancestral X")
			moves = calc.MOVES[6];
		else
			moves = calc.MOVES[9];
		DEFAULTS_LOADED = true
	}
}

$(".gen").change(function () {
	initializeGenerationTables($(this).val());
	clearField();
	$("#importedSets").prop("checked", false);
	var displayGen = gameGen === 9 ? 8 : gameGen;
	$(".gen-specific.g" + displayGen).show();
	$(".gen-specific").not(".g" + displayGen).hide();
	if (TITLE === EMERALD_BLITZ_TITLE) {
		$("#terrain-bar").hide();
		$("select.boost option").filter((_, option) => Number(option.value) > 1).prop({disabled: true, hidden: true});
	}
	var typeOptions = getSelectOptions(Object.keys(typeChart));
	$("select.type1, select.move-type").find("option").remove().end().append(typeOptions);
	$("select.type2").find("option").remove().end().append("<option value=\"\">(none)</option>" + typeOptions);
	var moveOptions = getSelectOptions(Object.keys(moves), true);
	// The two sides' move lists start with only the moves their sets need, so the remembered sets show without
	// waiting for ~8,000 options; the full lists fill in after the page has shown them (see setLazySelectOptions).
	setLazySelectOptions($(LAZY_MOVE_SELECTS), moveOptions);
	$("select.move-selector").not(LAZY_MOVE_SELECTS).find("option").remove().end().append(moveOptions);
	var abilityOptions = getSelectOptions(abilities, true);
	$("select.ability").find("option").remove().end().append("<option value=\"\">(other)</option>" + abilityOptions);
	if (TITLE === EMERALD_BLITZ_TITLE && typeof backup_data !== "undefined" && backup_data.poks) {
		registerImportedAbilityOptions(backup_data.poks);
	}
	var itemOptions = getSelectOptions(items, true);
	$("select.item").find("option").remove().end().append("<option value=\"\">(none)</option>" + itemOptions);
	if (typeof backup_data !== "undefined") addPokewebEffectOptions(backup_data);
});

function getFirstValidSetOption(side="left") {
	var sets = getSetOptions();

	if (localStorage[side]) {
		var setData = {}
		setData["pokemon"] = localStorage[side].split(" (")[0]
		setData["set"] = localStorage[side].split(" (")[1].split(")")[0]
		setData["nickname"] = ""
		setData["text"] = localStorage[side]
		setData["id"] = localStorage[side]
		return setData
	} 

	return undefined;
}

$(".notation").change(function () {
	notation = $(this).val();
});

function clearField(options) {
	options = options || {};
	$("#pokeweb-opening-fields input").prop("checked", false);
	$("#pokeweb-opening-fields select").val(0);
	$("#hardlove-trick-room").prop("checked", false);
	$("#hardlove-toxic-spikes").val(0);
	if (!options.preserveFormat) {
		$("#singles-format").prop("checked", true);
		$("#doubles-format").prop("checked", false);
	}
	if (!options.preserveWeather) {
		$("#clear").prop("checked", true);
		$("#clear-cascade").prop("checked", true);
		$("#gscClear").prop("checked", true);
	}
	$("#magicroom").prop("checked", false);
	$("#wonderroom").prop("checked", false);
	$("#gravity").prop("checked", false);
	$("#inverse").prop("checked", false);
	$("#shadowy-veil").prop("checked", false);
	$("#tablets-of-ruin").prop("checked", false);
	$("#vessel-of-ruin").prop("checked", false);
	$("#sword-of-ruin").prop("checked", false);
	$("#beads-of-ruin").prop("checked", false);
	$("#srL").prop("checked", false);
	$("#srR").prop("checked", false);
	$("#spikesL0").prop("checked", true);
	$("#spikesR0").prop("checked", true);
	$("#gscSpikesL").prop("checked", false);
	$("#gscSpikesR").prop("checked", false);
	$("#steelsurgeL").prop("checked", false);
	$("#steelsurgeR").prop("checked", false);
	$("#vinelashL").prop("checked", false);
	$("#vinelashR").prop("checked", false);
	$("#wildfireL").prop("checked", false);
	$("#wildfireR").prop("checked", false);
	$("#cannonadeL").prop("checked", false);
	$("#cannonadeR").prop("checked", false);
	$("#volcalithL").prop("checked", false);
	$("#volcalithR").prop("checked", false);
	$("#reflectL").prop("checked", false);
	$("#reflectR").prop("checked", false);
	$("#lightScreenL").prop("checked", false);
	$("#lightScreenR").prop("checked", false);
	$("#protectL").prop("checked", false);
	$("#protectR").prop("checked", false);
	$("#leechSeedL").prop("checked", false);
	$("#leechSeedR").prop("checked", false);
	$("#flowerGiftL").prop("checked", false);
	$("#flowerGiftR").prop("checked", false);
	$("#powerTrickL").prop("checked", false);
	$("#powerTrickR").prop("checked", false);
	$("#steelySpiritL").prop("checked", false);
	$("#steelySpiritR").prop("checked", false);
	$("#saltCureL").prop("checked", false);
	$("#saltCureR").prop("checked", false);
	$("#foresightL").prop("checked", false);
	$("#foresightR").prop("checked", false);
	$("#helpingHandL").prop("checked", false);
	$("#helpingHandR").prop("checked", false);
	$("#tailwindL").prop("checked", false);
	$("#tailwindR").prop("checked", false);
	$("#friendGuardL").prop("checked", false);
	$("#friendGuardR").prop("checked", false);
	$("#auroraVeilL").prop("checked", false);
	$("#auroraVeilR").prop("checked", false);
	$("#batteryL").prop("checked", false);
	$("#batteryR").prop("checked", false);
	$("#powerSpotL").prop("checked", false);
	$("#powerSpotR").prop("checked", false);
	$("#switchingL, #switchingR, #switchingInL, #switchingInR").prop("checked", false);
	if (!options.preserveBadgeBoosts) {
		$("#AtkL").prop("checked", false);
		$("#AtkR").prop("checked", false);
		$("#DefL").prop("checked", false);
		$("#DefR").prop("checked", false);
		$("#SpeL").prop("checked", false);
		$("#SpeR").prop("checked", false);
		$("#SpecL").prop("checked", false);
		$("#SpecR").prop("checked", false);
	}
	$("input:checkbox[name='terrain']").prop("checked", false);
}

function getSetOptions(sets) {
	var setsHolder = sets;
	if (setsHolder === undefined) {
		setsHolder = pokedex;
	}
	var pokeNames = Object.keys(setsHolder);
	pokeNames.sort();
	var setOptions = [];
	for (var i = 0; i < pokeNames.length; i++) {
		var pokeName = pokeNames[i];
		setOptions.push({
			pokemon: pokeName,
			text: pokeName
		});
		if (pokeName in setdex) {
			var setNames = Object.keys(setdex[pokeName]);
			for (var j = 0; j < setNames.length; j++) {
				var setName = setNames[j];
				setOptions.push({
					pokemon: pokeName,
					set: setName,
					text: pokeName + " (" + setName + ")",
					id: pokeName + " (" + setName + ")",
					isCustom: setdex[pokeName][setName].isCustomSet,
					isCustomOpponentTeam: !!setdex[pokeName][setName].isCustomOpponentTeam,
					nickname: setName === "My Box" ? getBoxSetNickname(setdex[pokeName][setName]) : ""
				});
			}
		}
		setOptions.push({
			pokemon: pokeName,
			set: "Blank Set",
			text: pokeName + " (Blank Set)",
			id: pokeName + " (Blank Set)"
		});

	}
	return setOptions;
}

// ---------- Move lists that fill in after the page shows ----------
// Each move picker on the two sides would hold every move (~970 options, ~8,000 over the eight pickers), which made
// startup and every restyle of the panels slow. A lazy picker holds only the first move and the moves its sets have
// used; its full list goes in after the page has shown the remembered sets, one picker per idle moment, or at once
// when something needs it first (opening its dropdown). Code that picks a move doesn't notice: setting a value with
// .val(), or asking selectHasOptionValue, adds that move's option first if the full list has it.
var LAZY_MOVE_SELECTS = ["#p1", "#p2"].map(function (side) {
	return [1, 2, 3, 4].map(function (slot) { return side + " .move" + slot + " > select.move-selector"; }).join(", ");
}).join(", ");
var lazySelectFillScheduled;

function setLazySelectOptions(selects, html) {
	var template = document.createElement("select");
	template.innerHTML = html;
	var group = { html: html, options: new Map() };
	Array.prototype.forEach.call(template.options, function (option) {
		if (!group.options.has(option.value)) group.options.set(option.value, option);
	});
	var first = template.options[0];
	selects.each(function () {
		this.__lazyOptions = group;
		this.__lazyFilled = false;
		$(this).find("option").remove();
		// Replacing the list selects its first option, as filling the whole list did.
		if (first) this.appendChild(first.cloneNode(true));
	});
	scheduleLazySelectFill();
}

// Adds the option for a value the full list has; true if the select is still lazy and now has it.
function ensureLazySelectOption(select, value) {
	var group = select && select.__lazyOptions;
	if (!group || select.__lazyFilled) return false;
	var option = group.options.get(String(value));
	if (!option) return false;
	for (var i = 0; i < select.options.length; i++) {
		if (select.options[i].value === option.value) return true;
	}
	var index = select.selectedIndex;
	select.appendChild(option.cloneNode(true));
	// An added option can't change what is selected (a select with nothing selected would otherwise pick one).
	if (select.selectedIndex !== index) select.selectedIndex = index;
	return true;
}

function ensureFullSelectOptions(select) {
	var group = select && select.__lazyOptions;
	if (!group || select.__lazyFilled) return;
	var index = select.selectedIndex;
	var value = select.value;
	select.innerHTML = group.html;
	if (index === -1) {
		select.selectedIndex = -1;
	} else {
		select.value = value;
	}
	select.__lazyFilled = true;
}

function scheduleLazySelectFill() {
	if (lazySelectFillScheduled) return;
	lazySelectFillScheduled = true;
	var idle = window.requestIdleCallback ?
		function (step) { window.requestIdleCallback(step, { timeout: 1000 }); } :
		function (step) { setTimeout(step, 30); };
	var fillNext = function () {
		var next = $(LAZY_MOVE_SELECTS).filter(function () {
			return this.__lazyOptions && !this.__lazyFilled;
		})[0];
		if (!next) {
			lazySelectFillScheduled = false;
			return;
		}
		ensureFullSelectOptions(next);
		idle(fillNext);
	};
	// After the page has drawn the sets and run the calculation queued with them.
	requestAnimationFrame(function () {
		setTimeout(function () { idle(fillNext); }, 0);
	});
}

(function () {
	var hooks = jQuery.valHooks.select;
	if (!hooks || hooks.lazyOptions) return;
	var set = hooks.set;
	hooks.set = function (select, value) {
		if (select.__lazyOptions && !select.__lazyFilled) {
			(Array.isArray(value) ? value : [value]).forEach(function (one) {
				if (one != null) ensureLazySelectOption(select, one);
			});
		}
		return set.apply(this, arguments);
	};
	hooks.lazyOptions = true;
})();

// A dropdown about to open lists every move.
$(document).off("select2-opening.lazyOptions").on("select2-opening.lazyOptions", "select.move-selector", function () {
	ensureFullSelectOptions(this);
});

function getSelectOptions(arr, sort, defaultOption) {
	if (sort) {
		arr.sort();
	}
	var r = '';
	for (var i = 0; i < arr.length; i++) {
		r += '<option value="' + arr[i] + '" ' + (defaultOption === i ? 'selected' : '') + '>' + arr[i] + '</option>';
	}
	return r;
}
var stickyMoves = (function () {
	var lastClicked = 'resultMoveL1';
	$(".result-move").click(function () {
		if (this.id === lastClicked) {
			$(this).toggleClass("locked-move");
		} else {
			$('.locked-move').removeClass('locked-move');
		}
		lastClicked = this.id;
	});

	return {
		clearStickyMove: function () {
			lastClicked = null;
			$('.locked-move').removeClass('locked-move');
		},
		setSelectedMove: function (slot) {
			lastClicked = slot;
		},
		getSelectedSide: function () {
			if (lastClicked) {
				if (lastClicked.indexOf('resultMoveL') !== -1) {
					return 'p1';
				} else if (lastClicked.indexOf('resultMoveR') !== -1) {
					return 'p2';
				}
			}
			return null;
		}
	};
})();

function isPokeInfoGrounded(pokeInfo) {
	const opponent = pokeInfo.attr("id") === "p1" ? $("#p2") : $("#p1");
	const pokemon = {
		ability: gameGen >= 7 && pokeInfoHasAbility(opponent, "Neutralizing Gas") ? "" : getPokeInfoAbility(pokeInfo),
		item: getPokeInfoItem(pokeInfo),
		gen: {num: getChipDamageGenNum()},
		hasAbility(ability) { return this.ability === ability; },
		hasItem(item) { return this.item === item; },
		hasType(type) { return pokeInfoHasType(pokeInfo, type); }
	};
	calc.checkItem(pokemon, $("#magicroom").prop("checked"));
	return calc.isGrounded(pokemon, {isGravity: $("#gravity").prop("checked")});
}

function getTerrainEffects() {
	var className = $(this).prop("className");
	className = className.substring(0, className.indexOf(" "));
	switch (className) {
	case "type1":
	case "type2":
	case "item":
		var id = $(this).closest(".poke-info").prop("id");
		var terrainValue = $("input:checkbox[name='terrain']:checked").val();
		if (terrainValue === "Electric") {
			$("#" + id).find("[value='Asleep']").prop("disabled", isPokeInfoGrounded($("#" + id)));
		} else if (terrainValue === "Misty") {
			$("#" + id).find(".status").prop("disabled", isPokeInfoGrounded($("#" + id)));
		}
		break;
	case "ability":
		// with autoset, ability change may cause terrain change, need to consider both sides
		var terrainValue = $("input:checkbox[name='terrain']:checked").val();
		if (terrainValue === "Electric") {
			$("#p1").find(".status").prop("disabled", false);
			$("#p2").find(".status").prop("disabled", false);
			$("#p1").find("[value='Asleep']").prop("disabled", isPokeInfoGrounded($("#p1")));
			$("#p2").find("[value='Asleep']").prop("disabled", isPokeInfoGrounded($("#p2")));
		} else if (terrainValue === "Misty") {
			$("#p1").find(".status").prop("disabled", isPokeInfoGrounded($("#p1")));
			$("#p2").find(".status").prop("disabled", isPokeInfoGrounded($("#p2")));
		} else {
			$("#p1").find("[value='Asleep']").prop("disabled", false);
			$("#p1").find(".status").prop("disabled", false);
			$("#p2").find("[value='Asleep']").prop("disabled", false);
			$("#p2").find(".status").prop("disabled", false);
		}
		break;
	default:
		$("input:checkbox[name='terrain']").not(this).prop("checked", false);
		if ($(this).prop("checked") && $(this).val() === "Electric") {
			// need to enable status because it may be disabled by Misty Terrain before.
			$("#p1").find(".status").prop("disabled", false);
			$("#p2").find(".status").prop("disabled", false);
			$("#p1").find("[value='Asleep']").prop("disabled", isPokeInfoGrounded($("#p1")));
			$("#p2").find("[value='Asleep']").prop("disabled", isPokeInfoGrounded($("#p2")));
		} else if ($(this).prop("checked") && $(this).val() === "Misty") {
			$("#p1").find(".status").prop("disabled", isPokeInfoGrounded($("#p1")));
			$("#p2").find(".status").prop("disabled", isPokeInfoGrounded($("#p2")));
		} else {
			$("#p1").find("[value='Asleep']").prop("disabled", false);
			$("#p1").find(".status").prop("disabled", false);
			$("#p2").find("[value='Asleep']").prop("disabled", false);
			$("#p2").find(".status").prop("disabled", false);
		}
		break;
	}
}

function allPokemon(selector) {
	var allSelector = "";
	for (var i = 0; i < $(".poke-info").length; i++) {
		if (i > 0) {
			allSelector += ", ";
		}
		allSelector += "#p" + (i + 1) + " " + selector;
	}
	return allSelector;
}


var g = settings.gen

function refreshCalcControls() {
	g = settings.gen;
	syncEvColumnVisibility();
	syncItemEffectToggle($('#p1'));
	syncItemEffectToggle($('#p2'));

	if (!settings.damageGen) {
		settings.damageGen = Math.min(parseInt(g),5)
	} 

		if ((settings.damageGen <= 5 && settings.switchIn < 10 && !(typeof TITLE === "string" && TITLE.includes("Platinum Redux"))) || TITLE.includes("Lumi")) {
		trainerSprites = battleSpriteFolder("front")
		playerSprites = battleSpriteFolder("back")
		suffix = battleSpriteSuffix()
	} else {
		trainerSprites = battleSpriteFolder("front")
		playerSprites = battleSpriteFolder("back")
		$('.poke-sprite').css('background', 'none')
		suffix = battleSpriteSuffix()
	}
	console.log(`Initializing Calc with moves from gen ${g} and mechanics from gen ${settings.damageGen}`)
	$("#gen" + g).prop("checked", true);
	$("#gen" + g).change();
	$("#percentage").prop("checked", true);
	$("#percentage").change();
	loadDefaultLists();
	var restoredOpposingSet = restoreOpposingPreviewState();
	$(".move-selector").select2({
		dropdownAutoWidth: true,
		matcher: function (term, text) {
			// 2nd condition is for Hidden Power
			return text.toUpperCase().indexOf(term.toUpperCase()) === 0 || text.toUpperCase().indexOf(" " + term.toUpperCase()) >= 0;
		}
	});

    var savedLeftSet = localStorage.left;
    if (getCalcSpeciesFromSetId(savedLeftSet)) {
        $(`[data-id="${CSS.escape(savedLeftSet)}"]`).click()
    } else {
		refreshTagPartnerPreview()
	}

    if (restoredOpposingSet) {
      var set = restoredOpposingSet
      $('.opposing').val(set)
      $('.opposing').change()
      $('.opposing .select2-chosen').text(getSetSelectorLabel(set))
      if ($('.info-group.opp > * > .forme').is(':visible')) {
          $('.info-group.opp > * > .forme').change()
      }
    }         

	performCalculations();
}

$(document).ready(function () {
	$(".terrain-trigger").bind("change keyup", getTerrainEffects);
});
