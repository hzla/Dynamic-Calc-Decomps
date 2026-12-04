"use strict";

const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const parser = require("../../js/savereaders/gen5_save_battle_log.js");
const splitRules = require("../../js/fragsheet/battle_log_split_rules.js");

function writeU16(bytes, offset, value) {
    bytes[offset] = value & 0xFF;
    bytes[offset + 1] = (value >>> 8) & 0xFF;
}

function writeU32(bytes, offset, value) {
    writeU16(bytes, offset, value & 0xFFFF);
    writeU16(bytes, offset + 2, value >>> 16);
}

function readU16(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
}

function writeBits(bytes, bitOffset, width, value) {
    for (let bit = 0; bit < width; bit += 1) {
        const absoluteBit = bitOffset + bit;
        const byteIndex = absoluteBit >> 3;
        const bitIndex = absoluteBit & 7;
        if (((value >>> bit) & 1) !== 0) {
            bytes[byteIndex] |= 1 << bitIndex;
        }
    }
}

function encodeRecord(record) {
    const bytes = new Uint8Array(parser.RECORD_SIZE);
    writeBits(bytes, 0, 10, record.trainerId);
    writeBits(bytes, 10, 3, record.playerCount);
    for (let slot = 0; slot < 6; slot += 1) {
        writeBits(bytes, 13 + slot * 10, 10, record.playerSpeciesIds[slot] || 0);
        writeBits(bytes, 73 + slot * 3, 3, record.playerKoCreditsByEnemy[slot] || 0);
        writeBits(bytes, 91 + slot * 3, 3, record.aiKoCreditsByPlayer[slot] || 0);
    }
    return bytes;
}

function initializeCopy(bytes, copyOffset, blockCounts) {
    parser.BLOCKS.forEach((block, index) => {
        const offset = copyOffset + block.offset;
        writeU32(bytes, offset, parser.MAGIC);
        writeU16(bytes, offset + 4, parser.VERSION);
        writeU16(bytes, offset + 6, blockCounts[index] || 0);
        writeU16(bytes, offset + 8, block.capacity);
    });
}

function writeRecord(bytes, copyOffset, blockIndex, recordIndex, record) {
    const block = parser.BLOCKS[blockIndex];
    const offset = copyOffset + block.offset + parser.HEADER_SIZE + recordIndex * parser.RECORD_SIZE;
    bytes.set(encodeRecord(record), offset);
}

function makeRecord(trainerId, creditedSlot) {
    return {
        trainerId,
        playerCount: 3,
        playerSpeciesIds: [4, 5, 6, 0, 0, 0],
        playerKoCreditsByEnemy: [creditedSlot, 0, 0, 0, 0, 0],
        aiKoCreditsByPlayer: [0, 2, 0, 0, 0, 0],
    };
}

function makeBridgeSnapshot(save, baseVersion) {
    const secondCopyOffset = baseVersion === "BW2" ? 0x26000 : 0x24000;
    const ranges = [];
    for (const copyOffset of [0, secondCopyOffset]) {
        for (const block of parser.BLOCKS) {
            ranges.push({ offset: copyOffset + block.offset, size: block.size });
        }
    }
    const totalSize = 8 + ranges.reduce((sum, range) => sum + 8 + range.size, 0);
    const bridge = new Uint8Array(totalSize);
    bridge.set(Buffer.from(parser.BRIDGE_MAGIC, "ascii"), 0);
    bridge[4] = baseVersion === "BW2" ? 2 : 1;
    bridge[5] = ranges.length;
    let cursor = 8;
    ranges.forEach((range) => {
        writeU32(bridge, cursor, range.offset);
        writeU32(bridge, cursor + 4, range.size);
        cursor += 8;
        bridge.set(save.subarray(range.offset, range.offset + range.size), cursor);
        cursor += range.size;
    });
    return bridge;
}

function permutations(values) {
    if (values.length <= 1) return [values.slice()];
    const result = [];
    values.forEach((value, index) => {
        const rest = values.slice(0, index).concat(values.slice(index + 1));
        permutations(rest).forEach((tail) => result.push([value].concat(tail)));
    });
    return result;
}

function add16(bytes) {
    let sum = 0;
    for (let offset = 0; offset < bytes.length; offset += 2) {
        sum = (sum + readU16(bytes, offset)) & 0xFFFF;
    }
    return sum;
}

function cryptPk5Core(bytes, seed) {
    const output = new Uint8Array(bytes);
    let state = seed >>> 0;
    for (let offset = 0; offset < output.length; offset += 2) {
        state = (Math.imul(state, 0x41C64E6D) + 0x6073) >>> 0;
        writeU16(output, offset, readU16(output, offset) ^ (state >>> 16));
    }
    return output;
}

function makeCounterPk5() {
    const stored = new Uint8Array(136);
    const physicalCore = new Uint8Array(128);
    writeU16(physicalCore, 0, 4);
    physicalCore[0x20 + 0x1B] = 0x34;
    writeU16(physicalCore, 0x20 + 0x1C, 12);
    writeU16(physicalCore, 0x20 + 0x1E, 7);
    physicalCore[0x40 + 0x16] = 0x12;
    writeU16(physicalCore, 0x40 + 0x1C, 99);
    const checksum = add16(physicalCore);
    writeU16(stored, 6, checksum);
    stored.set(cryptPk5Core(physicalCore, checksum), 8);
    return stored;
}

function decryptStoredPk5(stored) {
    const checksum = readU16(stored, 6);
    const physicalCore = cryptPk5Core(stored.subarray(8, 136), checksum);
    expect(add16(physicalCore)).toBe(checksum);
    return physicalCore;
}

function loadBattleLogRuntime(data) {
    const stored = new Map();
    const context = {
        console,
        localStorage: {
            getItem: (key) => stored.has(key) ? stored.get(key) : null,
            setItem: (key, value) => stored.set(key, String(value)),
            removeItem: (key) => stored.delete(key),
        },
        window: {
            TITLE: data.title,
            sav_pok_names: ["Unknown", "Bulbasaur"],
            setdex: data.formatted_sets,
            backup_data: data,
            npoint_data: data,
            battleLogSplitRules: splitRules,
            getSpeciesFamilyMembers: (speciesName) => [speciesName],
        },
        document: {
            getElementById: () => null,
            addEventListener: () => {},
            querySelectorAll: () => [],
            body: { classList: { contains: () => false } },
        },
        $: () => ({ length: 0 }),
    };
    const source = readFileSync(resolve(__dirname, "../../js/fragsheet/battle_log.js"), "utf8");
    // Inspect private render helpers in this isolated test context, not the browser API.
    const anchor = '    document.addEventListener("DOMContentLoaded", initializeBattleLogUi);';
    expect(source).toContain(anchor);
    vm.runInNewContext(source.replace(anchor, `
        window.testHelpers = {
            buildBattleLogSessionsFromPayload, getCurrentTrainerOrder,
            rebuildEncounterFragsFromBattleLog,
            parseTrainerName, parseTrainerLeadLevel, trainerLeadSetHasHeldItem,
            getBattleLogSessionSplitIndex, getBattleLogSplitTabsConfig,
        };
    `), context);
    return { window: context.window, stored, helpers: context.window.testHelpers };
}

function makeLoadedCascadeData() {
    const data = { title: "Cascade White Dev", formatted_sets: {}, order: {} };
    const trainers = [
        [192, "Team Plasma Shadow5", ["Scizor", "Serperior", "Crawdaunt", "Hitmonlee", "Alakazam", "Banette"]],
        [292, "PkMn Ranger Richard", ["Leavanny", "Sawsbuck-Winter", "Victreebel", "Rotom-Mow", "Sceptile", "Ludicolo"]],
    ];
    trainers.forEach(([id, name, team]) => {
        // Deliberately insert in reverse order: sub_index, not enumeration order, is authoritative.
        team.slice().reverse().forEach((species, index) => {
            data.formatted_sets[species] = {
                [`Lvl 41 ${name}`]: { tr_id: id, sub_index: 5 - index, level: 41, item: "Leftovers" },
            };
        });
    });
    const orderIds = [156, 192, 157, 292, 154];
    orderIds.forEach((id, index) => {
        data.order[id] = { id, prev: orderIds[index - 1] || null, next: orderIds[index + 1] || null };
    });
    return data;
}

describe("Gen 5 save-file battle log decoder", function () {
    test.each([
        "Blaze Black 2/Volt White 2 Redux",
        "Blaze Black 2 Redux",
        "Blaze Black 2/Volt White 2 Redux 1.4",
    ])("uses Redux's level splits for %s even with a conflicting Cascade trainer order", function (title) {
        const source = {};
        vm.runInNewContext(readFileSync(resolve(__dirname, "../../backups/bb2redux1-4.js"), "utf8"), source);
        const cascade = {};
        vm.runInNewContext(readFileSync(resolve(__dirname, "../../backups/trainer_orders/casc2.js"), "utf8"), cascade);
        const splitConfig = {};
        vm.runInNewContext(readFileSync(resolve(__dirname, "../data/splits.js"), "utf8"), splitConfig);
        const runtime = loadBattleLogRuntime({
            title, formatted_sets: source.backup_data.formatted_sets, order: cascade.trainerOrders,
        });
        runtime.window.splitData = splitConfig.splitData;
        // Shared trainer IDs deliberately have different placements in Cascade.
        const ids = [160, 259, 156, 157, 154, 153, 158, 155, 159, 523, 19, 52, 38];
        const expected = [7, 3, 0, 1, 2, 3, 4, 5, 6, 5, 6, 7, 8];
        const leads = {};
        for (const [species, sets] of Object.entries(source.backup_data.formatted_sets)) {
            for (const [label, set] of Object.entries(sets)) {
                if (set.sub_index === 0 && !leads[set.tr_id]) leads[set.tr_id] = `${species} (${label})[0]`;
            }
        }
        runtime.stored.set("customLeads", JSON.stringify(leads));
        expect(splitRules.getProgressionForTitle(title)).toBeNull();
        expect(splitRules.assignSplitIndexes(ids, cascade.trainerOrders,
            splitRules.getProgressionForTitle("Cascade White Dev"))).not.toEqual(expected);

        runtime.window.updateSaveFileBattleLog({ valid: true, hasLogs: true, records: ids.map(trainerId => ({
            trainerId, playerCount: 1, playerSpeciesIds: [1, 0, 0, 0, 0, 0],
            playerKoCreditsByEnemy: [1, 0, 0, 0, 0, 0], aiKoCreditsByPlayer: [0, 0, 0, 0, 0, 0],
        })) }, [{ rawSpeciesId: 1, species: "Bulbasaur", level: 100 }], "redux.sav");
        const payload = JSON.parse(runtime.stored.get("saveFileBattleLogs"));
        for (let count = 0; count < 2; count++) {
            const sessions = runtime.helpers.buildBattleLogSessionsFromPayload(payload);
            expect(sessions.map(runtime.helpers.getBattleLogSessionSplitIndex)).toEqual(expected);
            expect(runtime.helpers.getBattleLogSplitTabsConfig().map(tab => tab.label)).toEqual([
                "Cheren", "Roxie", "Burgh", "Elesa", "Clay", "Skyla", "Drayden", "Marlon", "Elite 4",
            ]);
            runtime.window.encounters = { Bulbasaur: { setData: { "My Box": {} }, frags: [] } };
            runtime.helpers.rebuildEncounterFragsFromBattleLog(sessions, sessions);
            expect(Object.values(runtime.window.encounters.Bulbasaur.fragSplitIndexes)).toEqual(expected);
        }
    });

    test.each([
        ["Blaze Black 2/Volt White 2 Redux", "BW2"],
        ["Black/White", "BW"],
        ["Black 2/White 2", "BW2"],
        ["Brutal Black", "BW"],
        ["Unlisted Gen 5 Hack", "BW2"],
    ])("enables imported logs and rebuilds frags for %s without a title allowlist", function (title, baseVersion) {
        const runtime = loadBattleLogRuntime({
            title,
            formatted_sets: { Patrat: { Trainer: { tr_id: 1, sub_index: 0, level: 10 } } },
        });
        const refreshHeader = jest.fn();
        runtime.window.refreshMainPageHeaderState = refreshHeader;
        const enabledWithoutSave = runtime.window.isBattleLogEnabledForTitle();
        expect(enabledWithoutSave).toBe(title === "Black/White" || title === "Brutal Black");

        const bytes = new Uint8Array(0x80000);
        const copyOffset = baseVersion === "BW2" ? 0x26000 : 0x24000;
        initializeCopy(bytes, copyOffset, [1, 0, 0]);
        const record = {
            trainerId: 1, playerCount: 1, playerSpeciesIds: [1, 0, 0, 0, 0, 0],
            playerKoCreditsByEnemy: [1, 0, 0, 0, 0, 0],
            aiKoCreditsByPlayer: [0, 0, 0, 0, 0, 0],
        };
        writeRecord(bytes, copyOffset, 0, 0, record);
        const parsed = parser.parse(bytes, { baseVersion });
        expect(parsed.valid && parsed.hasLogs).toBe(true);
        runtime.window.updateSaveFileBattleLog(parsed,
            [{ rawSpeciesId: 1, species: "Bulbasaur" }], "other-game.sav");

        expect(runtime.window.isBattleLogEnabledForTitle()).toBe(true);
        expect(runtime.window.isSaveFileBattleLogActive()).toBe(true);
        expect(refreshHeader).toHaveBeenCalled();
        const payload = JSON.parse(runtime.stored.get("saveFileBattleLogs"));
        const sessions = runtime.helpers.buildBattleLogSessionsFromPayload(payload);
        expect(sessions).toHaveLength(1);
        expect(sessions[0].start.enemyTrainerIdA).toBe(1);
        expect(sessions[0].events).toContainEqual(expect.objectContaining({
            type: "pKo", pSpecies: "Bulbasaur", aiSpecies: "Patrat",
        }));
        runtime.window.encounters = { Bulbasaur: { setData: { "My Box": {} }, frags: [] } };
        runtime.helpers.rebuildEncounterFragsFromBattleLog(sessions, sessions);
        expect(runtime.window.encounters.Bulbasaur.fragCount).toBe(1);
        expect(runtime.window.encounters.Bulbasaur.frags[0]).toContain("Patrat");

        runtime.window.updateSaveFileBattleLog(parser.parse(new Uint8Array(0x80000), { baseVersion }), [], "no-logs.sav");
        expect(runtime.window.isBattleLogEnabledForTitle()).toBe(enabledWithoutSave);
        expect(runtime.window.isSaveFileBattleLogActive()).toBe(false);
    });

    test("retains manual KO credits across save-log rebuilds without duplicating matching entries", function () {
        const runtime = loadBattleLogRuntime(makeLoadedCascadeData());
        const payload = {
            version: "gen5-save-v2", sourceType: "save-file",
            events: [
                { type: "session_start", enemyTrainerIdA: 192, pParty: [{ species: "Bulbasaur" }] },
                { type: "pKo", pSlot: 0, pSpecies: "Bulbasaur", aiPartySlot: 0 },
                { type: "session_end" },
            ],
        };
        const sessions = runtime.helpers.buildBattleLogSessionsFromPayload(payload);
        runtime.window.encounters = { Bulbasaur: { frags: [] } };
        runtime.helpers.rebuildEncounterFragsFromBattleLog(sessions, sessions);
        const mon = runtime.window.encounters.Bulbasaur;
        const importedFrag = mon.frags[0];
        const manualFrag = "Patrat (Lvl 10 Youngster Joey)";
        mon.manualFrags = [importedFrag, manualFrag];
        mon.frags.push(manualFrag);
        mon.fragSplitIndexes[manualFrag] = 2;
        for (let count = 0; count < 2; count++) {
            runtime.helpers.rebuildEncounterFragsFromBattleLog(sessions, sessions);
            expect(mon.frags).toEqual([importedFrag, manualFrag]);
            expect(mon.fragCount).toBe(2);
            expect(mon.fragSplitIndexes[manualFrag]).toBe(2);
        }
    });

    test("assigns manual KO splits by trainer order and falls back to the latest logged gym", function () {
        const runtime = loadBattleLogRuntime(makeLoadedCascadeData());
        expect(runtime.window.getManualFragTrainerSplitIndex(192)).toBe(1);
        expect(runtime.window.getManualFragTrainerSplitIndex(292)).toBe(2);
        expect(runtime.window.getManualFragTrainerSplitIndex(null)).toBe(null);
        runtime.window.updateSaveFileBattleLog({ valid: true, hasLogs: true, records: [{
            trainerId: 157, playerCount: 1, playerSpeciesIds: [1, 0, 0, 0, 0, 0],
            playerKoCreditsByEnemy: [1, 0, 0, 0, 0, 0],
            aiKoCreditsByPlayer: [0, 0, 0, 0, 0, 0],
        }] }, [{ rawSpeciesId: 1, species: "Bulbasaur" }], "cascade.sav");
        expect(runtime.window.getManualFragTrainerSplitIndex(999)).toBe(2);
        // An earlier trainer still follows its ordered placement, not the latest gym.
        expect(runtime.window.getManualFragTrainerSplitIndex(156)).toBe(0);
    });

    test("uses all six loaded casc2 trainer slots for KOs and player deaths", function () {
        const data = makeLoadedCascadeData();
        const runtime = loadBattleLogRuntime(data);
        const records = [192, 292].map((id) => ({
            trainerId: id, playerCount: 1, playerSpeciesIds: [1, 0, 0, 0, 0, 0],
            playerKoCreditsByEnemy: [1, 1, 1, 1, 1, 1],
            aiKoCreditsByPlayer: [6, 0, 0, 0, 0, 0],
        }));
        runtime.window.updateSaveFileBattleLog({ valid: true, hasLogs: true, records },
            [{ rawSpeciesId: 1, species: "Bulbasaur" }], "cascade.sav");
        const payload = JSON.parse(runtime.stored.get("saveFileBattleLogs"));
        const sessions = runtime.helpers.buildBattleLogSessionsFromPayload(payload);
        expect(sessions[0].events.filter((event) => event.type === "pKo").map((event) => event.aiSpecies))
            .toEqual(["Scizor", "Serperior", "Crawdaunt", "Hitmonlee", "Alakazam", "Banette"]);
        expect(sessions[1].events.filter((event) => event.type === "pKo").map((event) => event.aiSpecies))
            .toEqual(["Leavanny", "Sawsbuck-Winter", "Victreebel", "Rotom-Mow", "Sceptile", "Ludicolo"]);
        expect(sessions.map((session) => session.events.find((event) => event.type === "aiKo").aiSpecies))
            .toEqual(["Banette", "Ludicolo"]);
        expect(runtime.helpers.getCurrentTrainerOrder()).toBe(data.order);
        expect(sessions.map((session) => session.trainerOrderSplitIndex)).toEqual([1, 2]);

        runtime.window.encounters = { Bulbasaur: { setData: { "My Box": {} }, frags: [] } };
        runtime.helpers.rebuildEncounterFragsFromBattleLog(sessions, sessions);
        expect(Object.values(runtime.window.encounters.Bulbasaur.fragSplitIndexes))
            .toEqual([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2]);

        runtime.stored.set("customLeads", JSON.stringify({ 192: "Scizor (Lvl 41 Team Plasma Shadow5)[0]" }));
        expect(runtime.helpers.parseTrainerName(192)).toBe("Team Plasma Shadow5");
        expect(runtime.helpers.parseTrainerLeadLevel(192)).toBe(41);
        expect(runtime.helpers.trainerLeadSetHasHeldItem(192)).toBe(true);
    });

    test("refreshes cached save-log enemy labels from the loaded team without changing KO credits", function () {
        const { helpers, window } = loadBattleLogRuntime(makeLoadedCascadeData());
        const payload = {
            version: "gen5-save-v2", sourceType: "save-file", preserveDuplicateTrainers: true,
            events: [
                { type: "session_start", enemyTrainerIdA: 192, pParty: [{ species: "Bulbasaur" }] },
                { type: "pKo", pSlot: 0, pSpecies: "Bulbasaur", aiPartySlot: 3, aiSpecies: "Alakazam" },
                { type: "partnerKo", aiPartySlot: 5, aiSpecies: "Unknown" },
                { type: "aiKo", pSlot: 0, pSpecies: "Bulbasaur", aiPartySlot: 5, aiSpecies: "Unknown" },
                { type: "session_end" },
            ],
        };
        const original = JSON.stringify(payload);
        const session = helpers.buildBattleLogSessionsFromPayload(payload)[0];
        expect(session.events.map((event) => event.aiSpecies)).toEqual(["Hitmonlee", "Banette", "Banette"]);
        expect(session.events.map((event) => [event.type, event.pSlot, event.aiPartySlot]))
            .toEqual([["pKo", 0, 3], ["partnerKo", undefined, 5], ["aiKo", 0, 5]]);
        expect(JSON.stringify(payload)).toBe(original);

        // Dataset replacement must not reuse a trainer lookup cached from the previous source.
        window.setdex = { Patrat: { Updated: { tr_id: 192, sub_index: 5 } } };
        expect(helpers.buildBattleLogSessionsFromPayload(payload)[0].events[1].aiSpecies).toBe("Patrat");
        const emulatorPayload = { version: 3, events: payload.events };
        expect(helpers.buildBattleLogSessionsFromPayload(emulatorPayload)[0].events[1].aiSpecies).toBe("Unknown");
    });

    test("leaves unmatched enemy slots Unknown instead of shifting sparse trainer teams", function () {
        const { window, stored } = loadBattleLogRuntime({
            title: "Other Game", order: {},
            formatted_sets: {
                Patrat: { Trainer: { tr_id: 1, sub_index: 0 } },
                Purrloin: { Trainer: { tr_id: 1, sub_index: 2 } },
            },
        });
        const record = makeRecord(1, 1);
        record.playerKoCreditsByEnemy = [1, 1, 1, 0, 0, 0];
        window.updateSaveFileBattleLog({
            valid: true,
            hasLogs: true,
            records: [record],
        }, [{ rawSpeciesId: 1, species: "Bulbasaur" }], "cascade.sav");
        const payload = JSON.parse(stored.get("saveFileBattleLogs"));
        expect(payload.events.filter((event) => event.type === "pKo").map((event) => event.aiSpecies))
            .toEqual(["Patrat", "Unknown", "Purrloin"]);
    });

    test("does not load a separately generated Cascade trainer snapshot", function () {
        const index = readFileSync(resolve(__dirname, "../../index.html"), "utf8");
        const source = readFileSync(resolve(__dirname, "../../js/fragsheet/battle_log.js"), "utf8");
        expect(index).not.toContain("cascade2_save_battle_log_data.js");
        expect(source).not.toContain("Cascade2SaveBattleLogData");
    });

    test("keeps the battle-session body inside a balanced session wrapper", function () {
        const source = readFileSync(resolve(__dirname, "../../js/fragsheet/battle_log.js"), "utf8");
        const functionStart = source.indexOf("function renderSession(");
        const functionEnd = source.indexOf("function renderBattleLogSessions(", functionStart);
        const renderSessionSource = source.slice(functionStart, functionEnd);
        const templateMatch = renderSessionSource.match(/return `([\s\S]*?)`;\n\s*}/);

        expect(functionStart).toBeGreaterThanOrEqual(0);
        expect(functionEnd).toBeGreaterThan(functionStart);
        expect(templateMatch).not.toBeNull();

        const template = templateMatch[1];
        const openingDivs = (template.match(/<div\b/g) || []).length;
        const closingDivs = (template.match(/<\/div>/g) || []).length;
        expect(closingDivs).toBe(openingDivs);
        expect(template).toMatch(/<div class="battle-session-body">[\s\S]*<\/div>\s*<\/div>\s*$/);
        expect(source).not.toMatch(/onerror="[^"\n]*>/);
    });

    test("decodes trainer, party, and both KO attribution directions", function () {
        const decoded = parser.decodeRecord(encodeRecord(makeRecord(219, 1)));
        expect(decoded).toEqual(makeRecord(219, 1));
    });

    test("preserves value 7 as an AI-partner KO attribution", function () {
        const record = makeRecord(219, parser.PARTNER_KO_CREDIT);
        const decoded = parser.decodeRecord(encodeRecord(record));
        expect(parser.PARTNER_KO_CREDIT).toBe(7);
        expect(decoded.playerKoCreditsByEnemy[0]).toBe(parser.PARTNER_KO_CREDIT);
    });

    test("selects the mirrored BW2 copy with the most complete log", function () {
        const mirrorOffset = 0x26000;
        const bytes = new Uint8Array(mirrorOffset + 0x1C000);
        initializeCopy(bytes, 0, [1, 0, 0]);
        writeRecord(bytes, 0, 0, 0, makeRecord(1, 1));
        initializeCopy(bytes, mirrorOffset, [2, 0, 0]);
        writeRecord(bytes, mirrorOffset, 0, 0, makeRecord(1, 1));
        writeRecord(bytes, mirrorOffset, 0, 1, makeRecord(2, 2));

        const result = parser.parse(bytes, { baseVersion: "BW2" });
        expect(result.valid).toBe(true);
        expect(result.copyOffset).toBe(mirrorOffset);
        expect(result.records.map((record) => record.trainerId)).toEqual([1, 2]);
    });

    test("uses Black/White's smaller mirror stride", function () {
        const mirrorOffset = 0x24000;
        const bytes = new Uint8Array(mirrorOffset + 0x1C000);
        initializeCopy(bytes, mirrorOffset, [1, 0, 0]);
        writeRecord(bytes, mirrorOffset, 0, 0, makeRecord(33, 2));

        const result = parser.parse(bytes, { baseVersion: "BW" });
        expect(result.valid).toBe(true);
        expect(result.copyOffset).toBe(mirrorOffset);
        expect(result.records[0].trainerId).toBe(33);
    });

    test("accepts the repairable legacy save with a missing middle block header", function () {
        const bytes = new Uint8Array(0x1C000);
        initializeCopy(bytes, 0, [1, 0, 0]);
        writeRecord(bytes, 0, 0, 0, makeRecord(7, 3));
        bytes.fill(0, parser.BLOCKS[1].offset, parser.BLOCKS[1].offset + parser.HEADER_SIZE);

        const result = parser.parse(bytes, { baseVersion: "BW2" });
        expect(result.valid).toBe(true);
        expect(result.records).toHaveLength(1);
        expect(result.headers[1].repairedLegacyHeader).toBe(true);
    });

    test("rejects records that skip an earlier block", function () {
        const bytes = new Uint8Array(0x1C000);
        initializeCopy(bytes, 0, [0, 1, 0]);
        writeRecord(bytes, 0, 1, 0, makeRecord(9, 1));

        const result = parser.parse(bytes, { baseVersion: "BW2" });
        expect(result.valid).toBe(false);
        expect(result.hasLogs).toBe(false);
    });

    test("decodes the split PK5 counters in every block permutation", function () {
        permutations([0, 1, 2, 3]).forEach((order) => {
            const words = new Array(64).fill(0);
            const blockB = order.indexOf(1) * 16;
            const blockC = order.indexOf(2) * 16;
            words[blockB + 13] = 0xEF00;
            words[blockC + 11] = 0x00BE;
            words[blockB + 14] = 321;
            words[blockB + 15] = 123;
            expect(parser.decodePokemonCounters(words, order)).toEqual({
                koCount: 0xBEEF,
                battlesBrought: 321,
                battlesUsed: 123,
            });
        });
    });

    test("falls back to the legacy contiguous PK5 KO counter", function () {
        const words = new Array(64).fill(0);
        const order = [0, 1, 2, 3];
        const blockC = order.indexOf(2) * 16;
        words[blockC + 14] = 47;
        expect(parser.decodePokemonCounters(words, order).koCount).toBe(47);
    });

    test("preserves the valid prefix and omits a structurally corrupt record tail", function () {
        const bytes = new Uint8Array(0x1C000);
        initializeCopy(bytes, 0, [3, 0, 0]);
        writeRecord(bytes, 0, 0, 0, makeRecord(156, 1));

        const corruptRecord = makeRecord(157, 1);
        corruptRecord.playerCount = 3;
        corruptRecord.playerSpeciesIds = [4, 5, 6, 0, 0, 0];
        corruptRecord.playerKoCreditsByEnemy = [1, 5, 0, 0, 0, 0];
        writeRecord(bytes, 0, 0, 1, corruptRecord);
        writeRecord(bytes, 0, 0, 2, makeRecord(154, 2));

        const result = parser.parse(bytes, { baseVersion: "BW2" });
        expect(result.valid).toBe(true);
        expect(result.records.map((record) => record.trainerId)).toEqual([156]);
        expect(result.declaredRecordCount).toBe(3);
        expect(result.corruptRecordIndex).toBe(1);
        expect(result.corruptRecordReason).toBe("player-ko-credit-outside-party");
        expect(result.omittedCorruptRecordCount).toBe(2);
    });

    test("recovers older tag-battle records that stored count two with a full party snapshot", function () {
        const bytes = new Uint8Array(0x1C000);
        initializeCopy(bytes, 0, [2, 0, 0]);

        const tagRecord = makeRecord(751, 1);
        tagRecord.playerCount = 2;
        tagRecord.playerSpeciesIds = [125, 16, 599, 127, 343, 541];
        tagRecord.playerKoCreditsByEnemy = [1, 2, 5, 3, 0, 0];
        writeRecord(bytes, 0, 0, 0, tagRecord);
        writeRecord(bytes, 0, 0, 1, makeRecord(170, 1));

        const result = parser.parse(bytes, { baseVersion: "BW2" });
        expect(result.valid).toBe(true);
        expect(result.records).toHaveLength(2);
        expect(result.corruptRecordIndex).toBeNull();
        expect(result.omittedCorruptRecordCount).toBe(0);
        expect(result.records[0]).toMatchObject({
            trainerId: 751,
            storedPlayerCount: 2,
            playerCount: 6,
            recoveredLegacyTagPlayerCount: true,
            playerSpeciesIds: [125, 16, 599, 127, 343, 541],
            playerKoCreditsByEnemy: [1, 2, 5, 3, 0, 0],
        });
    });

    test("clears both BW2 history mirrors and all individual PK5 battle counters", function () {
        const bytes = new Uint8Array(0x80000);
        const layout = parser.SAVE_LAYOUTS.BW2;
        layout.copyOffsets.forEach((halfOffset) => {
            initializeCopy(bytes, halfOffset, [1, 0, 0]);
            writeRecord(bytes, halfOffset, 0, 0, makeRecord(512, 1));
            bytes[halfOffset + 0x18E04] = 1;
            bytes.set(makeCounterPk5(), halfOffset + 0x18E08);
            bytes.set(makeCounterPk5(), halfOffset + 0x400);
        });
        const original = new Uint8Array(bytes);

        const result = parser.clearSaveBattleLogData(bytes, { baseVersion: "BW2" });
        expect(result).toMatchObject({
            baseVersion: "BW2",
            clearedRecordCount: 1,
            clearedPokemonInstances: 4,
            skippedInvalidPokemon: 0,
        });
        expect(bytes).toEqual(original);
        expect(parser.parse(result.bytes, { baseVersion: "BW2" })).toMatchObject({
            valid: true,
            hasLogs: false,
            records: [],
            declaredRecordCount: 0,
        });

        layout.copyOffsets.forEach((halfOffset) => {
            [halfOffset + 0x18E08, halfOffset + 0x400].forEach((pk5Offset) => {
                const physicalCore = decryptStoredPk5(result.bytes.subarray(pk5Offset, pk5Offset + 136));
                expect(parser.decodePokemonCounters(
                    Array.from({ length: 64 }, (_unused, word) => readU16(physicalCore, word * 2)),
                    [0, 1, 2, 3]
                )).toEqual({ koCount: 0, battlesBrought: 0, battlesUsed: 0 });
                expect(readU16(physicalCore, 0x40 + 0x1C)).toBe(0);
            });

            parser.BLOCKS.forEach((block) => {
                const start = halfOffset + block.offset;
                const expected = parser.crc16Ccitt(result.bytes.subarray(start, start + block.size));
                expect(readU16(result.bytes, start + block.size + 2)).toBe(expected);
                expect(readU16(
                    result.bytes,
                    halfOffset + layout.checksumTableOffset + block.id * 2
                )).toBe(expected);
            });
            const expectedTableChecksum = parser.crc16Ccitt(result.bytes.subarray(
                halfOffset + layout.checksumTableOffset,
                halfOffset + layout.checksumTableOffset + layout.checksumTableLength
            ));
            expect(readU16(result.bytes, halfOffset + layout.checksumTableChecksumOffset))
                .toBe(expectedTableChecksum);
        });
    });

    test("uses the Black/White mirror and checksum-table layout when clearing", function () {
        const bytes = new Uint8Array(0x80000);
        const layout = parser.SAVE_LAYOUTS.BW;
        layout.copyOffsets.forEach((halfOffset) => {
            initializeCopy(bytes, halfOffset, [1, 0, 0]);
            writeRecord(bytes, halfOffset, 0, 0, makeRecord(1, 1));
        });

        const result = parser.clearSaveBattleLogData(bytes, { baseVersion: "BW" });
        expect(result.baseVersion).toBe("BW");
        expect(result.copies.map((copy) => copy.halfOffset)).toEqual([0, 0x24000]);
        expect(parser.parse(result.bytes, { baseVersion: "BW" })).toMatchObject({
            valid: true,
            hasLogs: false,
            records: [],
        });
        layout.copyOffsets.forEach((halfOffset) => {
            const expectedTableChecksum = parser.crc16Ccitt(result.bytes.subarray(
                halfOffset + layout.checksumTableOffset,
                halfOffset + layout.checksumTableOffset + layout.checksumTableLength
            ));
            expect(readU16(result.bytes, halfOffset + layout.checksumTableChecksumOffset))
                .toBe(expectedTableChecksum);
        });
    });

    test("reconstructs battle history from a DeSmuME bridge snapshot", function () {
        const bytes = new Uint8Array(0x42000);
        initializeCopy(bytes, 0, [1, 0, 0]);
        writeRecord(bytes, 0, 0, 0, makeRecord(156, 1));

        const result = parser.parseBridgeSnapshot(makeBridgeSnapshot(bytes, "BW2"));
        expect(result.valid).toBe(true);
        expect(result.bridge).toBe(true);
        expect(result.baseVersion).toBe("BW2");
        expect(result.records).toEqual([makeRecord(156, 1)]);
    });

    test("rejects a truncated DeSmuME bridge snapshot", function () {
        const bytes = new Uint8Array(0x42000);
        initializeCopy(bytes, 0, [1, 0, 0]);
        writeRecord(bytes, 0, 0, 0, makeRecord(156, 1));
        const bridge = makeBridgeSnapshot(bytes, "BW2");

        const result = parser.parseBridgeSnapshot(bridge.subarray(0, bridge.length - 1));
        expect(result.valid).toBe(false);
        expect(result.reason).toBe("invalid-bridge-range");
    });

    test("converts partner credit into a history-only Partner KO event", function () {
        const stored = new Map();
        global.localStorage = {
            getItem: (key) => stored.has(key) ? stored.get(key) : null,
            setItem: (key, value) => stored.set(key, String(value)),
            removeItem: (key) => stored.delete(key),
        };
        global.window = {
            sav_pok_names: ["Unknown", "Bulbasaur"],
            setdex: { Patrat: { Trainer: { tr_id: 1, sub_index: 0 } } },
            getSpeciesFamilyMembers: () => ["Bulbasaur", "Ivysaur", "Venusaur"],
        };
        global.document = {
            getElementById: () => null,
            addEventListener: () => {},
            querySelectorAll: () => [],
            body: { classList: { contains: () => false } },
        };
        global.$ = () => ({ length: 0 });

        jest.resetModules();
        require("../../js/fragsheet/battle_log.js");
        window.updateSaveFileBattleLog({
            valid: true,
            hasLogs: true,
            records: [makeRecord(1, parser.PARTNER_KO_CREDIT)],
        }, [{
            rawSpeciesId: 1,
            species: "Bulbasaur",
            battleCounters: { koCount: 4, battlesBrought: 12, battlesUsed: 8 },
        }], "tag-battle.sav");

        const payload = JSON.parse(stored.get("saveFileBattleLogs"));
        expect(payload.pokemonBattleCounters).toEqual([{
            species: "Bulbasaur",
            rawSpeciesId: 1,
            koCount: 4,
            battlesBrought: 12,
            battlesUsed: 8,
        }]);
        expect(payload.events.filter((event) => event.type === "pKo")).toEqual([]);
        expect(payload.events.find((event) => event.type === "partnerKo")).toMatchObject({
            aiSpecies: "Patrat",
            aiPartySlot: 0,
        });
        expect(window.isSaveFileBattleLogActive()).toBe(true);
        expect(window.getSaveFileBattlesBroughtForSpecies("Ivysaur")).toBe(12);
    });

    test("keeps recorded evolution stages and only applies exact-ID imported forms", function () {
        const stored = new Map();
        stored.set("customsets", JSON.stringify({
            Charizard: { "My Box": { ability: "Blaze" } },
            "Rotom-Wash": { "My Box": { ability: "Levitate" } },
        }));
        global.localStorage = {
            getItem: (key) => stored.has(key) ? stored.get(key) : null,
            setItem: (key, value) => stored.set(key, String(value)),
            removeItem: (key) => stored.delete(key),
        };

        const speciesNames = new Array(488).fill("");
        speciesNames[4] = "Charmander";
        speciesNames[479] = "Rotom";
        speciesNames[487] = "Giratina";
        global.window = {
            sav_pok_names: speciesNames,
            setdex: {
                Purrloin: { Trainer: { tr_id: 1, sub_index: 0 } },
                Patrat: { Trainer: { tr_id: 1, sub_index: 1 } },
                Gible: { Trainer: { tr_id: 1, sub_index: 2 } },
            },
            getSpeciesFamilyMembers: (speciesName) => {
                if (["Charmander", "Charmeleon", "Charizard"].includes(speciesName)) {
                    return ["Charmander", "Charmeleon", "Charizard"];
                }
                if (["Rotom", "Rotom-Wash"].includes(speciesName)) {
                    return ["Rotom", "Rotom-Wash"];
                }
                if (["Giratina", "Giratina-Origin"].includes(speciesName)) {
                    return ["Giratina", "Giratina-Origin"];
                }
                return [speciesName];
            },
        };
        global.document = {
            getElementById: () => null,
            addEventListener: () => {},
            querySelectorAll: () => [],
            body: { classList: { contains: () => false } },
        };
        global.$ = () => ({ length: 0 });

        const record = makeRecord(1, 1);
        record.playerSpeciesIds = [4, 479, 487, 0, 0, 0];
        record.playerKoCreditsByEnemy = [1, 2, 3, 0, 0, 0];
        record.aiKoCreditsByPlayer = [0, 0, 0, 0, 0, 0];

        jest.resetModules();
        require("../../js/fragsheet/battle_log.js");
        window.updateSaveFileBattleLog({
            valid: true,
            hasLogs: true,
            records: [record],
        }, [
            { rawSpeciesId: 6, species: "Charizard", ability: "Blaze" },
            { rawSpeciesId: 479, species: "Rotom-Wash", ability: "Levitate" },
            { rawSpeciesId: 487, species: "Giratina-Origin", ability: "Pressure" },
        ], "historical-stages.sav");

        const payload = JSON.parse(stored.get("saveFileBattleLogs"));
        const party = payload.events.find((event) => event.type === "session_start").pParty;
        expect(party).toEqual(expect.arrayContaining([
            expect.objectContaining({
                species: "Charmander",
                loggedSpecies: "Charmander",
                currentSpecies: "Charizard",
                currentSpeciesId: 6,
                recordedSpeciesId: 4,
                rawSpeciesId: 4,
            }),
            expect.objectContaining({
                species: "Rotom-Wash",
                loggedSpecies: "Rotom",
                currentSpecies: "Rotom-Wash",
                currentSpeciesId: 479,
                recordedSpeciesId: 479,
                rawSpeciesId: 479,
            }),
            expect.objectContaining({
                species: "Giratina",
                loggedSpecies: "Giratina",
                currentSpecies: "Giratina-Origin",
                currentSpeciesId: 487,
                recordedSpeciesId: 487,
                rawSpeciesId: 487,
            }),
        ]));
        expect(payload.events.filter((event) => event.type === "pKo").map((event) => event.pSpecies))
            .toEqual(["Charmander", "Rotom-Wash", "Giratina"]);
    });

    test("normalizes cached save-log parties created before historical stages were authoritative", function () {
        const stored = new Map();
        stored.set("battleLogActiveSource", "save-file");
        stored.set("customsets", JSON.stringify({
            "Rotom-Wash": { "My Box": { ability: "Levitate" } },
        }));
        stored.set("saveFileBattleLogs", JSON.stringify({
            version: "gen5-save-v2",
            sourceType: "save-file",
            preserveDuplicateTrainers: true,
            events: [
                {
                    type: "session_start",
                    enemyTrainerIdA: 1,
                    pParty: [
                        { species: "Charizard", loggedSpecies: "Charmander", rawSpeciesId: 6 },
                        { species: "Rotom-Wash", loggedSpecies: "Rotom", rawSpeciesId: 479 },
                    ],
                },
                { type: "pKo", pSlot: 0, pSpecies: "Charizard", aiSpecies: "Patrat" },
                { type: "pKo", pSlot: 1, pSpecies: "Rotom-Wash", aiSpecies: "Purrloin" },
                { type: "session_end" },
            ],
        }));
        global.localStorage = {
            getItem: (key) => stored.has(key) ? stored.get(key) : null,
            setItem: (key, value) => stored.set(key, String(value)),
            removeItem: (key) => stored.delete(key),
        };

        const speciesNames = new Array(480).fill("");
        speciesNames[4] = "Charmander";
        speciesNames[6] = "Charizard";
        speciesNames[479] = "Rotom";
        global.window = {
            sav_pok_names: speciesNames,
            setdex: {},
            getSpeciesFamilyMembers: (speciesName) => [speciesName],
        };
        global.document = {
            getElementById: () => null,
            addEventListener: () => {},
            querySelectorAll: () => [],
            body: { classList: { contains: () => false } },
        };
        global.$ = () => ({ length: 0 });

        jest.resetModules();
        require("../../js/fragsheet/battle_log.js");

        expect(window.getBattleLogSpeciesBattleCounts()).toEqual({
            Charmander: 1,
            "Rotom-Wash": 1,
        });
        expect(Object.keys(window.getBattleLogPlayerPartyReconstructionSets()).sort())
            .toEqual(["Charmander", "Rotom-Wash"]);
    });
});
