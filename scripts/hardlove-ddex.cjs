"use strict";

const assert = require("node:assert/strict");

const evolutionMethods = {
    EVO_FRIENDSHIP: "levelFriendship", EVO_FRIENDSHIP_DAY: "levelFriendshipDay", EVO_FRIENDSHIP_NIGHT: "levelFriendshipNight",
    EVO_LEVEL: "level", EVO_TRADE: "trade", EVO_TRADE_ITEM: "tradeItem", EVO_STONE: "useItem",
    EVO_STONE_MALE: "useItemMale", EVO_STONE_FEMALE: "useItemFemale",
    EVO_LEVEL_ATK_GT_DEF: "levelAttackGreater", EVO_LEVEL_ATK_EQ_DEF: "levelAttackEqual", EVO_LEVEL_ATK_LT_DEF: "levelAttackLess",
    EVO_LEVEL_PID_LO: "levelPersonalityLow", EVO_LEVEL_PID_HI: "levelPersonalityHigh",
    EVO_LEVEL_NINJASK: "levelNinjask", EVO_LEVEL_SHEDINJA: "levelShedinja", EVO_BEAUTY: "beauty",
    EVO_ITEM_DAY: "levelHoldDay", EVO_ITEM_NIGHT: "levelHoldNight", EVO_HAS_MOVE: "levelMove",
    EVO_HAS_MOVE_TYPE: "levelMoveType", EVO_OTHER_PARTY_MON: "levelParty", EVO_LEVEL_MALE: "levelMale", EVO_LEVEL_FEMALE: "levelFemale",
    EVO_MAGNETIC_FIELD: "levelLocation", EVO_LEVEL_DAY: "levelDay", EVO_LEVEL_NIGHT: "levelNight", EVO_LEVEL_RAIN: "levelRain",
    EVO_TRADE_SPECIFIC_MON: "tradeSpecies", EVO_LEVEL_NATURE_AMPED: "levelNatureAmped", EVO_LEVEL_NATURE_LOW_KEY: "levelNatureLowKey",
    EVO_HURT_IN_BATTLE_AMOUNT: "damageTaken",
};

const cleanText = value => (value || "").replace(/\\[nr]|[\r\n]|\{COLOR \d+\}/g, " ").replace(/\s+/g, " ").trim();
const displayNameExists = name => typeof name === "string" && /[a-z]/i.test(name) && !/^(?:none|unused|item_\d+)$/i.test(name);

module.exports = function buildHardloveDdex(ctx) {
    const {backup, species, speciesName, speciesNames, moves, movesBySymbol, encounters, encounterNames,
        number, table, fields, initializer, text, readName, itemName, moveName, type, title, id, read, readStarters,
        compatibility} = ctx;
    const output = {poks: {}, moves: {}, abilities: {}, items: {}, encs: {rates: {}}, sourceRevision: backup.sourceRevision};
    const numById = new Map(backup.includes.poks.flatMap((key, index) => key ? [[key, index]] : []));
    // Match the slot ordering used by the upstream learnset builder, including unused slots.
    function moveSlots(file, declaration, firstPerLine) {
        const source = read(file).split(declaration)[1]?.split("};")[0];
        assert(source, `Missing move slot table in ${file}`);
        return source.split(/\r?\n/).flatMap(line => {
            const matches = line.match(/\bMOVE_[A-Z0-9_]+/g) || [];
            return firstPerLine ? matches.slice(0, 1) : matches;
        });
    }
    const slots = {
        tms: moveSlots("data/MachineMoves.c", "const u16 sMachineMoves[]", false),
        tutors: moveSlots("src/field/move_tutor.c", "TutorMove sTutorMoves[]", true),
    };
    function compatibleMoves(kind, symbol) {
        const row = compatibility[kind][symbol];
        if (!row) return []; // Uninitialized ROM table entries have no compatibility.
        const words = initializer(row).map(number);
        assert.equal(words.length, Math.ceil(slots[kind].length / 32), `${kind} slot count mismatch for ${symbol}`);
        return [...new Set(slots[kind].flatMap((move, index) => {
            if (!((words[index >>> 5] >>> (index & 31)) & 1)) return [];
            assert(movesBySymbol.has(move), `Missing ${kind} move: ${move}`);
            const name = movesBySymbol.get(move);
            return Object.hasOwn(backup.moves, name) ? [name] : [];
        }))];
    }
    const learnsetFor = (key, symbol) => {
        const {ls = [], egg = []} = backup.learnsets[key] || {};
        const actual = name => Object.hasOwn(backup.moves, name);
        return {learnset: ls.filter(([, name]) => actual(name)), tms: compatibleMoves("tms", symbol),
            tutors: compatibleMoves("tutors", symbol), eggMoves: egg.filter(actual)};
    };
    for (const [symbol, raw] of Object.entries(species)) {
        const name = speciesNames.get(symbol);
        if (!name || name === "None") continue;
        const key = id(name);
        const mon = backup.poks[key];
        const data = fields(fields(raw).speciesData);
        const held = fields(data.wildHeldItems);
        const base = mon.baseSpecies;
        output.poks[name] = {
            name, num: numById.get(base ? id(base) : key) ?? number(symbol),
            bs: mon.bs, types: mon.types, catchRate: number(data.catchRate), weightkg: mon.weightkg,
            abs: [0, 1, 2].map(slot => mon.abs[slot] === "None" ? "-" : mon.abs[slot] || "-"),
            items: [itemName(held.common) || null, itemName(held.rare) || null, null],
            learnset_info: learnsetFor(backup.learnsets[key] || !base ? key : id(base), symbol), prevo: "",
        };
        if (base) {
            output.poks[name].baseSpecies = base;
            output.poks[name].forme = name.startsWith(base + "-") ? name.slice(base.length + 1) : name;
        }
    }
    for (const [base, variants] of Object.entries(backup.includes.forms)) {
        const record = output.poks[backup.poks[base]?.name];
        if (!record) continue;
        const forms = [...new Set(variants.filter(name => output.poks[name]?.baseSpecies === record.name))];
        if (forms.length) record.otherFormes = forms;
    }

    const enumBody = /typedef enum EvoMethod\s*\{([\s\S]+?)\}\s*EvoMethod/.exec(read("include/pokemon.h"))[1];
    const evoIds = [...enumBody.matchAll(/^\s*(EVO_\w+)/gm)].map(match => match[1]);
    function formatEvolution(method, param) {
        if (/^(?:EVO_FRIENDSHIP(?:_DAY|_NIGHT)?|EVO_TRADE|EVO_LEVEL_SHEDINJA)$/.test(method)) return "";
        if (method === "EVO_MAGNETIC_FIELD") return "Magnetic field";
        if (param.startsWith("ITEM_")) return itemName(param);
        if (param.startsWith("MOVE_")) return moveName(param);
        if (param.startsWith("TYPE_")) return type(param);
        if (param.startsWith("SPECIES_") || param.startsWith("MON_WITH_FORM")) return speciesName(param);
        return number(param);
    }
    for (const [symbol, raw] of Object.entries(table("data/Evolutions.c", "__data"))) {
        const mon = output.poks[speciesNames.get(symbol)];
        if (!mon) continue;
        for (const branch of initializer(fields(raw).entries)) {
            const [method, param, target] = initializer(branch);
            if (method === "EVO_NONE") continue;
            const spinForm = /^MON_WITH_FORM\(SPECIES_ALCREMIE, (\d+)\)$/.exec(target);
            if (spinForm) {
                const form = backup.includes.forms.alcremie[Number(spinForm[1]) - 1];
                if (!form || form.endsWith("-Gmax")) {
                    console.warn(`Skipping ${method}: beta Alcremie form slot ${spinForm[1]} is missing or points at Gigantamax`);
                    continue;
                }
            }
            const targetName = speciesName(target);
            assert(output.poks[targetName], `Unknown evolution target ${targetName}`);
            const methodId = evoIds.indexOf(method);
            assert(methodId >= 0, `Unknown evolution enum ${method}`);
            const special = method.startsWith("EVO_SPIN_") ? title(method.slice(4)) : {
                EVO_FORM_ARGUMENT: `Special requirement (${param})`, EVO_LETS_GO: "Walk with the Pokemon",
            }[method];
            assert(special || evolutionMethods[method], `Unmapped evolution method ${method}`);
            (mon.evos ||= []).push(targetName);
            (mon.evoMethods ||= []).push(evolutionMethods[method] || "levelExtra");
            (mon.evoMethodIds ||= []).push(methodId);
            (mon.evoParams ||= []).push(special || formatEvolution(method, param));
            (mon.evoLevels ||= []).push(method === "EVO_LEVEL" ? number(param) : null);
            output.poks[targetName].prevo ||= mon.name;
        }
    }

    for (const [symbol, raw] of Object.entries(moves)) {
        const name = movesBySymbol.get(symbol);
        const move = backup.moves[name];
        if (!move || output.moves[name]) continue;
        const data = fields(raw);
        output.moves[name] = {
            name, num: number(symbol), t: move.type, bp: move.basePower, cat: move.category,
            pp: move.pp, acc: move.acc || true, prio: move.priority, target: move.target,
            desc: cleanText(readName(data.description)), e_chance: number(fields(data.data).effectChance), flags: move.flags,
        };
    }
    const abilityDescriptions = text("data/text/722.txt");
    assert.equal(text("data/text/720.txt").length, abilityDescriptions.length, "Ability name and description banks don't match");
    backup.includes.abilities.forEach((name, num) => {
        if (displayNameExists(name)) output.abilities[id(name)] = {name, num, desc: cleanText(abilityDescriptions[num])};
    });
    const itemDescriptions = text("data/text/221.txt");
    const firstCustomItem = number("ITEM_INFINITE_CANDY");
    backup.includes.items.forEach((name, num) => {
        if (displayNameExists(name)) output.items[id(name)] = {name, num,
            desc: num >= firstCustomItem ? cleanText(itemDescriptions[num - firstCustomItem]) : undefined};
    });

    const grass = [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1];
    const water = [60, 30, 5, 4, 1];
    output.encs.rates = {grass, time_morning: grass, time_day: grass, time_night: grass,
        surf: water, old_rod: water, good_rod: water, super_rod: water, rock_smash: [90, 10]};
    function addSlots(location, key, slots) {
        const rates = output.encs.rates[key];
        assert.equal(rates.length, slots.length, `${location.name} ${key} slot count`);
        const encs = [], usedRates = [];
        slots.forEach(([symbol, min, max], index) => {
            const s = speciesName(symbol);
            const mn = number(min), mx = number(max);
            if (s === "None" || !mn) return;
            encs.push(mn === mx ? {s, mn} : {s, mn, mx});
            usedRates.push(rates[index]);
        });
        if (encs.length) location[key] = encs.length === rates.length ? {encs} : {encs, rates: usedRates};
    }
    for (const [symbol, raw] of Object.entries(encounters)) {
        const name = encounterNames[symbol];
        const loc = {name};
        const data = fields(raw);
        if (number(data.rateWalk)) {
            const land = fields(data.landSlots);
            const levels = initializer(land.levels);
            const pools = ["Morning", "Day", "Night"].map(period => initializer(land["species" + period]));
            const common = pools.every(pool => pool.join() === pools[0].join());
            for (const [index, pool] of pools.entries()) {
                addSlots(loc, common ? "grass" : ["time_morning", "time_day", "time_night"][index],
                    pool.map((species, i) => [species, levels[i], levels[i]]));
                if (common) break;
            }
        }
        for (const [key, slot, rate] of [["surf", "surfSlots", "rateSurf"], ["rock_smash", "rockSmashSlots", "rateRockSmash"],
            ["old_rod", "oldRodSlots", "rateOldRod"], ["good_rod", "goodRodSlots", "rateGoodRod"], ["super_rod", "superRodSlots", "rateSuperRod"]]) {
            if (number(data[rate])) addSlots(loc, key, initializer(data[slot]).map(row => {
                const [min, max, species] = initializer(row);
                return [species, min, max];
            }));
        }
        if (Object.keys(loc).length > 1) {
            assert(!output.encs[id(name)], `Duplicate location id: ${name}`);
            output.encs[id(name)] = loc;
        }
    }
    const starterTable = /sStarterChoices\[3\]\s*=\s*(\{[^}]+\})/.exec(readStarters())[1];
    const gifts = initializer(starterTable).map(symbol => ({s: speciesName(symbol), mn: 5}));
    (output.encs.newbarktown ||= {name: "New Bark Town"}).gift = {name: "Starter", encs: gifts, rates: gifts.map(() => 100)};
    return output;
};
