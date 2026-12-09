"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const calc = require("../calc/index");

const [source, ...args] = process.argv.slice(2);
assert(source, "Usage: node scripts/update_hardlove_from_source.cjs <Hardlove checkout> [trainer ID list] [[data output] [order output] | --ddex <JSON output>]");
const trainerList = args.length && args[0] !== "--ddex" ? args.shift() : path.join(__dirname, "data/hardlove-trainer-order.txt");
const [output = path.join(__dirname, "../backups/hardlove.js"),
    orderOutput = path.join(__dirname, "../backups/trainer_orders/hardlove.js")] = args;
assert(output !== "--ddex" || args.length === 2, "--ddex requires a JSON output path");
const read = file => fs.readFileSync(path.join(source, file), "utf8");
const revision = execFileSync("git", ["-C", source, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const id = value => String(value).normalize("NFKD").replace(/[^a-z0-9]/gi, "").toLowerCase();
const title = symbol => symbol.toLowerCase().replace(/(^|_)([a-z])/g, (_, sep, letter) => (sep ? " " : "") + letter.toUpperCase()).replaceAll("_", " ");
const comments = /"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
const clean = input => input.replace(comments, text => text[0] === '"' ? text : "");

// Split only at the top level: trainer move lists, strings, and MON_WITH_FORM can all contain commas.
function split(text, separators = ",") {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '"') {
            while (++i < text.length && text[i] !== '"') if (text[i] === "\\") i++;
        } else if ("{([".includes(c)) depth++;
        else if ("})]".includes(c)) depth--;
        else if (!depth && separators.includes(c) && i > start) {
            parts.push(text.slice(start, i).trim());
            if (separators !== ",") parts.push(c);
            start = i + 1;
        }
    }
    parts.push(text.slice(start).trim());
    return parts.filter(Boolean);
}

function initializer(value) {
    assert(value?.startsWith("{") && value.endsWith("}"), "Not a C initializer: " + value?.slice(0, 90));
    return split(value.slice(1, -1));
}

function fields(value) {
    return Object.fromEntries(initializer(value).map(field => {
        const match = /^\.(\w+)\s*=\s*([\s\S]+)$/.exec(field);
        assert(match, "Unrecognized C field: " + field.slice(0, 80));
        return match.slice(1);
    }));
}

function parseTable(input, symbol) {
    const text = clean(input).replace(/^\s*#.*$/gm, "");
    const start = new RegExp("\\b" + symbol + "\\s*(?:\\[[^\\]]*\\]\\s*)*=\\s*\\{").exec(text);
    assert(start, "Table missing: " + symbol);
    const value = text.slice(start.index + start[0].length - 1).split(/^};/m)[0].trimEnd() + "}";
    return Object.fromEntries(initializer(value).map(entry => {
        const match = /^\[\s*(\w+)\s*\]\s*=\s*([\s\S]+)$/.exec(entry);
        assert(match, "Unrecognized table entry: " + entry.slice(0, 80));
        return match.slice(1);
    }));
}

function table(file, symbol) {
    return parseTable(read(file), symbol);
}

function buildCompatibilityTables() {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "hardlove-compat-"));
    const machines = path.join(temp, "machines.c");
    const tutors = path.join(temp, "tutors.c");
    try {
        execFileSync("python3", ["scripts/build_learnsets.py", "--learnsets", "data/learnsets/learnsets.json",
            "--machineout", machines, "--tutorout", tutors], {cwd: source});
        return {
            tms: parseTable(fs.readFileSync(machines, "utf8"), "MachineMoveLearnsets"),
            tutors: parseTable(fs.readFileSync(tutors, "utf8"), "TutorLearnsets"),
        };
    } finally {
        fs.rmSync(temp, {recursive: true, force: true});
    }
}

const macros = new Map();
const numbers = new Map();
for (const header of ["species", "moves", "ability", "item", "pokemon", "trainerclass"]) {
    for (const [, name, value] of clean(read(`include/constants/${header}.h`)).matchAll(/^#define[ \t]+(\w+)[ \t]+([^\n]+)$/gm)) {
        macros.set(name, value.trim());
    }
}
for (const header of ["include/trainer_data.h", "include/config.h"]) {
    for (const [, name, value] of clean(read(header)).matchAll(/^#define[ \t]+(\w+)[ \t]+([^\n]+)$/gm)) {
        macros.set(name, value.trim());
    }
}

function number(expression) {
    if (numbers.has(expression)) return numbers.get(expression);
    assert(expression, "Missing C value");
    if (/^-?(?:0x[\da-f]+|\d+)$/i.test(expression)) return Number(expression);
    const conditional = split(expression, "?:");
    if (conditional.length === 5) return number(conditional[number(conditional[0]) ? 2 : 4]);
    for (const op of ["|", "+-"]) {
        const parts = split(expression, op);
        if (parts.length > 1) {
            let result = number(parts[0]);
            for (let i = 1; i < parts.length; i += 2) {
                const operand = number(parts[i + 1]);
                result = parts[i] === "|" ? result | operand : parts[i] === "+" ? result + operand : result - operand;
            }
            return result;
        }
    }
    if (expression.startsWith("(") && expression.endsWith(")")) return number(expression.slice(1, -1).trim());
    const shift = /^(\w+)\s*<<\s*(\w+)$/.exec(expression);
    if (shift) return number(shift[1]) << number(shift[2]);
    assert(macros.has(expression), "Unrecognized C value: " + expression);
    const result = number(macros.get(expression));
    numbers.set(expression, result);
    return result;
}

const species = table("data/Species.c", "sSpeciesData");
const moves = table("data/Moves.c", "sMoveSource");
const hiddenAbilities = table("data/HiddenAbilityTable.c", "HiddenAbilityTable");
const forms = table("data/PokeFormDataTbl.c", "PokeFormDataTbl");
const trainers = table("data/Trainers.c", "sTrainerData");
const encounters = table("data/Encounters.c", "__data");
const text = file => read(file).trimEnd().split(/\r?\n/).map(line => line.replace(/\\r\\n$/, "").trim());
const itemText = text("data/text/222.txt");
const abilityText = text("data/text/720.txt");
const canonical = names => new Map(names.map(name => [id(name), name]));
const canonicalSpecies = canonical(Object.keys(calc.SPECIES[8]));
const canonicalMoves = canonical(Object.keys(calc.MOVES[8]));
const canonicalItems = canonical(calc.ITEMS[8]);
const canonicalAbilities = canonical(calc.ABILITIES[8]);

const old = JSON.parse(fs.readFileSync(path.join(__dirname, "../backups/hardlove.js"), "utf8")
    .replace(/^\s*backup_data\s*=\s*/, "").replace(/;?\s*$/, ""));
const trainerStats = ["hp", "at", "df", "sp", "sa", "sd"];
const type = symbol => title(symbol.replace(/^TYPE_/, ""));
const indexed = (list, i, value) => { list[i] = value; };
const readName = value => JSON.parse(value);
const poks = {};
const includes = { poks: [], moves: [], abilities: [], items: [], growths: [], forms: {} };
const speciesNames = new Map([["SPECIES_NONE", "None"]]);
const missingCanonical = [];
const expandedNames = [];
const formNames = {
    NIDORAN_F: "Nidoran-F", NIDORAN_M: "Nidoran-M", FARFETCHD: "Farfetch’d",
    TYPE_NULL: "Type: Null", PORYGON_Z: "Porygon-Z", HO_OH: "Ho-Oh", JANGMO_O: "Jangmo-o",
    HAKAMO_O: "Hakamo-o", KOMMO_O: "Kommo-o", FLABEBE: "Flabébé",
    FLOETTE_ETERNAL_FLOWER: "Floette-Eternal", DARMANITAN_ZEN_MODE: "Darmanitan-Zen",
    DARMANITAN_ZEN_MODE_GALARIAN: "Darmanitan-Galar-Zen", GRENINJA_BATTLE_BOND: "Greninja-Bond",
    EISCUE_NOICE_FACE: "Eiscue-Noice", CALYREX_ICE_RIDER: "Calyrex-Ice", CALYREX_SHADOW_RIDER: "Calyrex-Shadow",
    TAUROS_COMBAT: "Tauros-Paldea-Combat", TAUROS_BLAZE: "Tauros-Paldea-Blaze", TAUROS_AQUA: "Tauros-Paldea-Aqua",
    SHELLOS_EAST_SEA: "Shellos-East", GASTRODON_EAST_SEA: "Gastrodon-East",
    MEGA_MEOWSTIC_FEMALE: "Meowstic-F-Mega",
};

function canonicalSpeciesName(symbol, rawName) {
    const key = symbol.replace(/^SPECIES_/, "");
    if (formNames[key]) return formNames[key];
    const direct = canonicalSpecies.get(id(key));
    if (direct) return direct;
    const corrected = key
        .replace(/^MEGA_(.+)_(X|Y|Z)$/, "$1_MEGA_$2")
        .replace(/^MEGA_(.+)$/, "$1_MEGA")
        .replace(/^GIGANTAMAX_(.+)$/, "$1_GMAX")
        .replace(/_ALOLAN$/, "_ALOLA").replace(/_GALARIAN$/, "_GALAR").replace(/_HISUIAN$/, "_HISUI")
        .replace(/_PALDEAN$/, "_PALDEA")
        .replace(/_(FEMALE|MALE)$/, (_, sex) => sex === "FEMALE" ? "_F" : "_M")
        .replace(/_(WELLSPRING|HEARTHFLAME|CORNERSTONE)_MASK$/, "_$1")
        .replace(/_MASK_TERASTAL$/, "_TERA")
        .replace(/_10_PERCENT/, "_10").replace(/_50_PERCENT/, "")
        .replace(/_SINGLE_STRIKE$/, "").replace(/_FAMILY_OF_(THREE|FOUR)$/, "_$1");
    const adjusted = canonicalSpecies.get(id(corrected));
    if (adjusted) return adjusted;
    if (rawName && /^[a-z0-9]+$/i.test(key) && id(rawName) !== "") return rawName;
    missingCanonical.push({ symbol, rawName, fallback: corrected });
    return corrected.split("_").map(title).join("-");
}

const abilityName = symbol => {
    if (!symbol || symbol === "ABILITY_NONE") return "None";
    const raw = abilityText[number(symbol)];
    assert(raw, "Ability display name missing: " + symbol);
    return canonicalAbilities.get(id(raw)) || raw;
};
for (const symbol of macros.keys()) {
    if (symbol.startsWith("ABILITY_") && /^\d+$/.test(macros.get(symbol))) indexed(includes.abilities, number(symbol), abilityName(symbol));
}

for (const [symbol, raw] of Object.entries(species)) {
    const index = number(symbol);
    const parts = fields(raw);
    const data = fields(parts.speciesData);
    const stats = fields(data.baseStats);
    const bs = Object.fromEntries(["hp", "attack", "defense", "speed", "spAttack", "spDefense"]
        .map((key, i) => [trainerStats[i], number(stats[key])]));
    if (/^SPECIES_\d+$/.test(symbol) || symbol === "SPECIES_BAD_EGG") continue;
    if (symbol !== "SPECIES_NONE" && !Object.values(bs).some(Boolean)) continue;
    const rawName = readName(fields(parts.textData).name);
    const name = symbol === "SPECIES_NONE" ? "None" : canonicalSpeciesName(symbol, rawName);
    const key = id(name);
    assert(!poks[key], "Species name collision: " + symbol + " / " + name);
    speciesNames.set(symbol, name);
    indexed(includes.poks, index, key);
    indexed(includes.growths, index, number(data.expRate));
    if (rawName !== "-----" && rawName !== name && id(rawName) !== key) expandedNames.push({ symbol, rawName, name });
    const abs = initializer(data.abilities).map(abilityName);
    if (hiddenAbilities[symbol] && hiddenAbilities[symbol] !== "ABILITY_NONE") abs[2] = abilityName(hiddenAbilities[symbol]);
    const abilities = Object.fromEntries(abs.flatMap((ability, slot) =>
        ability === "None" ? [] : [[slot === 2 ? "H" : slot, ability]]));
    poks[key] = { name, bs, types: [...new Set(initializer(data.types).map(type))], gend: number(data.genderRatio), abs, abilities };
    if (parts.metricsData) poks[key].weightkg = number(fields(parts.metricsData).weightHectograms) / 10;
}

function speciesName(symbol) {
    const form = /^MON_WITH_FORM\(\s*(SPECIES_\w+)\s*,\s*(\d+)\s*\)$/.exec(symbol);
    if (form) {
        const formSymbol = initializer(forms[form[1]])[Number(form[2]) - 1]?.match(/\bSPECIES_\w+\b/)?.[0];
        assert(formSymbol, "Unknown form: " + symbol);
        return speciesName(formSymbol);
    }
    assert(speciesNames.has(symbol), "Unknown species: " + symbol);
    return speciesNames.get(symbol);
}

for (const [base, array] of Object.entries(forms)) {
    if (!speciesNames.has(base)) continue;
    const baseName = speciesName(base);
    includes.forms[id(baseName)] = initializer(array).map(entry => {
        const symbol = entry.match(/\bSPECIES_\w+\b/)?.[0];
        if (!symbol || symbol === "SPECIES_NONE") return null;
        const name = speciesName(symbol);
        if (name !== baseName) poks[id(name)].baseSpecies ??= baseName;
        return name;
    });
}

const movesBySymbol = new Map();
const moveData = {};
const moveAliases = { vicegrip: "Vise Grip", faintattack: "Feint Attack", selfdestruct: "Self-Destruct", featherdance: "Feather Dance" };
const targetNames = {
    RANGE_SINGLE_TARGET: "normal", RANGE_SINGLE_TARGET_SPECIAL: "normal", RANGE_RANDOM_OPPONENT: "randomNormal",
    RANGE_ADJACENT_OPPONENTS: "allAdjacentFoes", RANGE_ALL_ADJACENT: "allAdjacent", RANGE_USER: "self",
    RANGE_USER_SIDE: "allySide", RANGE_FIELD: "all", RANGE_OPPONENT_SIDE: "foeSide",
    RANGE_ALLY: "adjacentAlly", RANGE_USER_OR_ALLY: "adjacentAllyOrSelf", RANGE_ALL: "all",
};
for (const [symbol, raw] of Object.entries(moves)) {
    const parts = fields(raw);
    const names = fields(parts.names);
    const data = fields(parts.data);
    const battle = fields(parts.battle);
    const rawName = readName(names.fullName || names.name);
    if (!rawName || /^(?:-|MOVE_\d+)$/.test(rawName)) {
        movesBySymbol.set(symbol, "(No Move)");
        indexed(includes.moves, number(symbol), "-----");
        continue;
    }
    const name = moveAliases[id(rawName)] || canonicalMoves.get(id(rawName)) || rawName;
    movesBySymbol.set(symbol, name);
    indexed(includes.moves, number(symbol), name);
    // The cartridge has separate physical/special IDs for otherwise identical Z-Moves.
    if (moveData[name] && symbol.endsWith("_SPECIAL")) continue;
    assert(!moveData[name], "Move name collision: " + symbol + " / " + name);
    const makesContact = /\bFLAG_CONTACT\b/.test(battle.flags);
    moveData[name] = {
        category: title(data.split.replace("SPLIT_", "")), basePower: number(data.power), type: type(data.type),
        pp: number(data.pp), acc: number(data.accuracy), priority: number(battle.priority),
        makesContact, flags: { contact: makesContact },
    };
    if (targetNames[battle.target]) moveData[name].target = targetNames[battle.target];
}
const moveSymbols = new Map([...movesBySymbol.keys()].map(symbol => [id(symbol), symbol]));
moveSymbols.set("moveexploson", "MOVE_EXPLOSION");
const moveName = symbol => {
    if (symbol === "MOVE_NONE" || symbol === "0") return "(No Move)";
    const name = movesBySymbol.get(moveSymbols.get(id(symbol)));
    assert(name, "Unknown move: " + symbol);
    return name;
};

const itemName = symbol => {
    if (!symbol || /^ITEM_NONE(?:_\d+)?$/.test(symbol) || symbol === "0") return "";
    const raw = itemText[number(symbol)];
    assert(raw, "Item display name missing: " + symbol);
    return canonicalItems.get(id(raw)) || raw;
};
for (const symbol of macros.keys()) {
    if (symbol.startsWith("ITEM_") && /^\d+$/.test(macros.get(symbol))) indexed(includes.items, number(symbol), itemName(symbol) || "None");
}

const learnsets = {};
for (const [symbol, data] of Object.entries(JSON.parse(read("data/learnsets/learnsets.json")))) {
    const key = id(speciesName(symbol));
    learnsets[key] = {
        ls: data.LevelMoves.map(({ Level, Move }) => [Level, moveName(Move)]),
        tms: data.MachineMoves.map(moveName), tutors: data.TutorMoves.map(moveName), egg: data.EggMoves.map(moveName),
    };
}

const oldTrainerLabels = new Map();
for (const sets of Object.values(old.formatted_sets)) {
    for (const [label, set] of Object.entries(sets)) {
        if (!oldTrainerLabels.has(set.tr_id)) {
            oldTrainerLabels.set(set.tr_id, label.replace(/^Lvl \d+ /, "").replace(/ (?:\[\d+:\d+\]|#\d+-\d+)$/, ""));
        }
    }
}

const trainerRows = fs.readFileSync(trainerList, "utf8").split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    .map(line => {
        const match = /^(\d+)(?:\s+(.*))?$/.exec(line);
        assert(match, "Invalid trainer ID line: " + line);
        return {id: Number(match[1]), note: (match[2] || "").toLowerCase()};
    });
const trainerIds = trainerRows.map(row => row.id);
assert(trainerIds.length && new Set(trainerIds).size === trainerIds.length, "Empty or duplicate trainer IDs");

// IDs are ordered by the player's starter, not the rival's counter-starter.
const starters = ["Turtwig", "Litten", "Froakie"];
const rivalGroups = [
    [496, 497, 495],
    [266, 269, 1],
    [267, 270, 263],
    [286, 287, 285],
    [289, 271, 288],
    [268, 272, 264],
].filter(group => group.every(tid => trainerIds.includes(tid)));

const conditions = new Map([
    ["permanent rain", {weather: "rain"}],
    ["permanent sandstorm", {weather: "sand"}],
    ["permanent sun", {weather: "sun"}],
    ["permanent fog", {weather: "fog"}],
    ["permanent extremely harh sun (desolate land)", {weather: "harsh-sunshine"}],
    ["permanent thunderstorm (rain + electric terrain)", {weather: "rain", electricTerrain: true}],
    ["permanent trickroom", {trickRoom: true}],
    ["custom weather: 1x spikes + 1x toxic spikes", {playerSpikes: 1, playerToxicSpikes: 1}],
    ["custom weather: permanent enemy tailwind", {enemyTailwind: true}],
    ["custom weather: permanent +1 crit, enemy tailwind", {enemyTailwind: true}],
    ["custom weather: +1 crit", null],
    ["custom weather: permanent whirlpool", null],
    ["custom weather: perish song", null],
]);
const hardloveOpenings = {};
let range;
for (const {id, note} of trainerRows) {
    const [, condition, boundary] = /^(.*?)(?: (start|end))?$/.exec(note);
    if (/^(permanent |custom weather:)/.test(condition)) {
        assert(conditions.has(condition), `Unknown field condition for trainer ${id}: ${note}`);
        if (boundary === "start") {
            assert(!range, `Nested field range at trainer ${id}`);
            range = condition;
        }
        if (boundary === "end") assert(range === condition, `Mismatched field range at trainer ${id}`);
    }
    const opening = {...conditions.get(range), ...conditions.get(condition)};
    if (Object.keys(opening).length) hardloveOpenings[id] = opening;
    if (boundary === "end" && condition === range) range = undefined;
}
assert(!range, `Unclosed field range: ${range}`);

const tagSets = {};
const tagAliases = new Map();
for (let i = 0; i < trainerRows.length; i++) {
    if (trainerRows[i].note !== "tag 1") continue;
    const first = trainerRows[i].id;
    const second = trainerRows[++i];
    assert(second?.note === "tag 2", `Missing Tag 2 after trainer ${first}`);
    const partnerIds = [];
    while (/^(tag partner|partner rival [123])$/.test(trainerRows[i + 1]?.note)) {
        partnerIds.push(trainerRows[++i].id);
    }
    const rivalGroup = rivalGroups.find(group => group.every(id => partnerIds.includes(id)));
    assert(partnerIds.length === 1 || (partnerIds.length === 3 && rivalGroup), `Invalid partners for trainer ${first}`);
    const ally = rivalGroup
        ? {tagPartnerByStarter: Object.fromEntries(starters.map((name, index) => [name, rivalGroup[index]]))}
        : {tagPartner: partnerIds[0]};
    tagSets[first] = {partner: second.id, ...ally};
    tagSets[second.id] = {partner: first, ...ally};
    for (const id of [second.id, ...partnerIds]) tagAliases.set(id, first);
}
const route = trainerIds.filter(id => !tagAliases.has(id));
const order = Object.fromEntries(trainerIds.map(tid => {
    const index = route.indexOf(tagAliases.get(tid) ?? tid);
    return [tid, {id: tid, prev: route[index - 1] ?? null, next: route[index + 1] ?? null}];
}));

const formatted_sets = {};
const populatedTrainers = new Set();
const defaultNatures = new Set();
const calcItems = calc.Generations.get(8).items;
let teamSlots = 0;
for (const [rawId, raw] of Object.entries(trainers)) {
    const tid = Number(rawId);
    assert(Number.isInteger(tid), "Invalid trainer index " + rawId);
    const trainer = fields(raw);
    if (!trainer.party) continue;
    const data = fields(trainer.data);
    const className = title(data.trainerClass.replace(/^TRAINERCLASS_/, "").replace(/_[MF]$/, ""));
    const rawName = readName(trainer.name);
    const sourceLabel = id(className).endsWith(id(rawName)) ? className : `${className} ${rawName}`;
    const legacyLabel = oldTrainerLabels.get(tid);
    const cleanLabel = legacyLabel?.split("//", 1)[0].trim();
    // Repurposed Rocket slots inherit unrelated names in older calc exports.
    const rocket = /^TRAINERCLASS_(?:TEAM_ROCKET(?:_[MF])?|EXECUTIVE_\w+)$/.test(data.trainerClass);
    const sourceKey = id(sourceLabel);
    const legacyKey = id(cleanLabel || "");
    const rematchSuffix = !/\d$/.test(rawName) && legacyKey.startsWith(sourceKey) &&
        /^\d+$/.test(legacyKey.slice(sourceKey.length));
    let label = (rocket && !rematchSuffix ? sourceLabel : cleanLabel || sourceLabel).trim();
    if (legacyLabel?.includes("//") && id(cleanLabel) === id(className)) {
        const group = rivalGroups.findIndex(ids => ids.includes(tid));
        // Some legacy rivals used the comment as their only team identifier.
        label = group < 0 ? sourceLabel : `${sourceLabel} #${group + 1} - ${starters[rivalGroups[group].indexOf(tid)]}`;
    }
    initializer(trainer.party).forEach((member, sub_index) => {
        const mon = fields(member);
        const level = number(mon.level);
        let name = speciesName(mon.species);
        if (!level || name === "None") return;
        populatedTrainers.add(tid);
        teamSlots++;
        const item = itemName(mon.item);
        const baseName = name;
        const megaEvolves = item && calcItems.get(id(item))?.megaEvolves;
        const suffix = /ite ([XYZ])$/.exec(item)?.[1];
        const mega = megaEvolves === name ? name + "-Mega" + (suffix ? "-" + suffix : "")
            : megaEvolves?.startsWith(name + "-Mega") ? megaEvolves : null;
        if (mega && poks[id(mega)]) name = mega;
        const ivs = mon.setIvs ? initializer(mon.setIvs).map(number) : trainerStats.map(() => Math.floor(number(mon.ivs) * 31 / 255));
        const evs = mon.setEvs ? initializer(mon.setEvs).map(number) : trainerStats.map(() => 0);
        assert(ivs.length === 6 && evs.length === 6, "Invalid IV/EV row for trainer " + tid);
        if (!mon.nature && order[tid]) defaultNatures.add(tid);
        const abilitySlot = { TRAINER_POKEMON_ABILITY_1: 0, TRAINER_POKEMON_ABILITY_2: 1, TRAINER_POKEMON_ABILITY_HIDDEN: 2 }[mon.abilitySlot] ?? 0;
        const speciesAbilities = poks[id(name)].abs;
        const ability = name === baseName && mon.ability && mon.ability !== "ABILITY_NONE" ? abilityName(mon.ability)
            : name === baseName && speciesAbilities[abilitySlot] && speciesAbilities[abilitySlot] !== "None"
                ? speciesAbilities[abilitySlot] : speciesAbilities[0];
        // Encounters without a moveset use the last four distinct level-up moves.
        const defaultMoves = [...new Set((learnsets[id(baseName)]?.ls || [])
            .filter(([learnLevel]) => learnLevel <= level).map(([, move]) => move))].slice(-4);
        const sets = formatted_sets[name] ||= {};
        const setName = `Lvl ${level} ${label}`;
        const key = sets[setName] ? `${setName} #${tid}-${sub_index}` : setName;
        sets[key] = {
            ivs: Object.fromEntries(trainerStats.map((stat, i) => [stat, ivs[i]])),
            evs: Object.fromEntries(trainerStats.map((stat, i) => [stat, evs[i]])),
            item, level, moves: mon.moves ? initializer(mon.moves).map(moveName) : defaultMoves,
            tr_id: tid, nature: mon.nature ? title(mon.nature.replace(/^NATURE_/, "")) : "",
            ability, sub_index,
            battle_type: tagSets[tid] || number(data.battleType) > 0 ? "Doubles" : "Singles",
            ...tagSets[tid],
        };
        if (mon.status) {
            const status = number(mon.status);
            if (status === 16) sets[key].status = "Burned";
            else if (status) throw new Error("Unhandled opening status for trainer " + tid + ": " + status);
        }
    });
}
const missingTrainers = trainerIds.filter(tid => !populatedTrainers.has(tid));
assert(!missingTrainers.length, "Trainer list includes empty or unknown IDs: " + missingTrainers.join(", "));

const encs = {};
const encounterNames = {};
const oldLocations = canonical(Object.keys(old.encs));
const grassRates = [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1];
const waterRates = [60, 30, 5, 4, 1];
function addSlots(speciesSlots, rates, levels) {
    const entries = new Map();
    speciesSlots.forEach((symbol, i) => {
        const key = id(speciesName(symbol));
        if (key === "none" || !levels[i]) return;
        poks[key].eal = Math.min(poks[key].eal ?? 101, levels[i]);
        entries.set(key, (entries.get(key) || 0) + rates[i]);
    });
    return Array.from(entries, ([s, rate]) => ({ s, rate }));
}
for (const [symbol, raw] of Object.entries(encounters)) {
    const data = fields(raw);
    const label = title(symbol.replace(/^ENCDATA_[^_]+_/, "")).replace(/\b([bB]?\d+)[fF]\b/g, (_, floor) => floor.toUpperCase() + "F");
    const initialName = oldLocations.get(id(label)) || label;
    const name = encs[initialName] ? initialName + " (" + symbol.split("_")[1] + ")" : initialName;
    encounterNames[symbol] = name;
    const location = encs[name] = { grass: [], surf: [], rod: [] };
    const land = fields(data.landSlots);
    const levels = initializer(land.levels).map(number);
    if (number(data.rateWalk)) {
        const day = addSlots(initializer(land.speciesDay), grassRates, levels);
        for (const [kind, field] of [["grass_morning", "speciesMorning"], ["grass_night", "speciesNight"]]) {
            const slots = addSlots(initializer(land[field]), grassRates, levels);
            if (JSON.stringify(slots) !== JSON.stringify(day)) location[kind] = slots;
        }
        location.grass = day;
        if (day.length) location.grass_lvl = Math.min(...levels.filter(Boolean));
    }
    for (const [key, prop, rate] of [["surf", "surfSlots", "rateSurf"], ["rod", "oldRodSlots", "rateOldRod"]]) {
        if (!number(data[rate])) continue;
        const slots = initializer(data[prop]).map(initializer);
        const levels = slots.map(slot => Math.min(number(slot[0]), number(slot[1])));
        location[key] = addSlots(slots.map(slot => slot[2]), waterRates, levels);
        if (location[key].length) location[key + "_lvl"] = Math.min(...levels.filter(Boolean));
    }
}

const backup = { poks, moves: moveData, formatted_sets, includes, encs, learnsets, sourceRevision: revision, hardloveOpenings };
if (output === "--ddex") {
    const buildDdex = require("./hardlove-ddex.cjs");
    const dex = buildDdex({backup, species, speciesName, speciesNames, moves, movesBySymbol, encounters, encounterNames,
        number, table, fields, initializer, text, readName, itemName, moveName, type, title, id, read,
        compatibility: buildCompatibilityTables(),
        readStarters: () => execFileSync("git", ["-C", source, "show", "HEAD:src/starters.c"], {encoding: "utf8"})});
    fs.writeFileSync(orderOutput, JSON.stringify(dex) + "\n");
    console.log(`Exported Hardlove Gold Dex data from ${revision} to ${orderOutput}`);
    return;
}
console.log(JSON.stringify({
    revision, poks: Object.keys(poks).length, moves: Object.keys(moveData).length,
    trainers: populatedTrainers.size, teamSlots, order: trainerIds.length,
    encountersInOrder: route.length, trainerOpenings: Object.keys(hardloveOpenings).length,
    learnsets: Object.keys(learnsets).length, encounters: Object.keys(encs).length,
    orderedTrainersWithoutExplicitNatures: [...defaultNatures], expandedNames, missingCanonical,
}, null, 2));
fs.writeFileSync(output, "backup_data = " + JSON.stringify(backup, null, 4) + "\n");
fs.writeFileSync(orderOutput, [
    "starters = " + JSON.stringify(starters) + ";",
    "rivalVariations = Object.fromEntries([",
    rivalGroups.map(group => "    " + JSON.stringify(group)).join(",\n"),
    "].flatMap(group => group.map(id => [id, group])));",
    "",
    "trainerOrders = {",
    trainerIds.map(tid => "    " + JSON.stringify(String(tid)) + ": " + JSON.stringify(order[tid])).join(",\n"),
    "};\n",
].join("\n"));
