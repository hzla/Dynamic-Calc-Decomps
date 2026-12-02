"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

global.settings = { gen: 4, type_chart: 4, typeChart: 4, damageGen: 4, critGen: 4 };
global.gameGen = 4;
global.pokedex = {};
const calc = require("../index");
const hack = vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../backups/absolutesoulsilver.js"), "utf8") + "\nbackup_data");

function matchup({ title, move, target, level, types, preview = false }) {
    global.TITLE = title;
    global.typeChart = title === hack.title ? hack.type_chart : calc.TYPE_CHART[4];
    global.calcingForSwitchIns = preview;
    const stats = title === hack.title && hack.poks[target].bs;
    const baseStats = stats && { hp: stats.hp, atk: stats.at, def: stats.df, spa: stats.sa, spd: stats.sd, spe: stats.sp };
    const attacker = new calc.Pokemon(4, "Mew", { level, ability: "No Ability", item: "" });
    const defender = new calc.Pokemon(4, target, {
        level: 35, ability: "No Ability", item: "", overrides: baseStats ? { types, baseStats } : { types }
    });
    return calc.calculate(4, attacker, defender, new calc.Move(4, move), new calc.Field());
}

test("vanilla Gen 4 rounds Fire vs Rock/Grass in ROM order for rolls and switch preview", () => {
    for (const types of [["Rock", "Grass"], ["Grass", "Rock"]]) {
        const spec = { title: "HeartGold/SoulSilver", move: "Flamethrower", target: "Cradily", level: 25, types };
        const battle = matchup(spec);
        assert.equal(battle.rawDesc.g4Phase2BaseDamage, 17);
        assert.deepEqual(battle.damage, Array.from({ length: 16 }, (_, i) => Math.floor(17 * (85 + i) / 100)));
        assert.equal(matchup({ ...spec, preview: true }).damage, 17);
    }
});

test("vanilla Gen 4 preserves a one-HP intermediate roll through a resistance", () => {
    const result = matchup({ title: "Platinum", move: "Ember", target: "Walrein", level: 1, types: ["Ice", "Water"] });
    assert.equal(result.rawDesc.g4Phase2BaseDamage, 2);
    assert.deepEqual(result.damage, Array(16).fill(2));
});

test("Platinum's Ice row applies Flying before Fire, not a global type order", () => {
    const result = matchup({ title: "Platinum", move: "Ice Beam", target: "Charizard", level: 25, types: ["Fire", "Flying"] });
    assert.equal(result.rawDesc.g4Phase2BaseDamage, 20);
    assert.deepEqual(result.damage, [17, 17, 17, 17, 17, 18, 18, 18, 18, 18, 19, 19, 19, 19, 19, 20]);
});

test("Absolute SoulSilver applies Poison's resistance before the Water boost", () => {
    for (const types of [["Water", "Poison"], ["Poison", "Water"]]) {
        const spec = { title: hack.title, move: "Poison Jab", target: "Tentacruel", level: 27, types };
        assert.deepEqual(matchup(spec).range(), [10, 13]);
        const preview = matchup({ ...spec, level: 24, preview: true });
        assert.equal(preview.rawDesc.g4Phase2BaseDamage, 17);
        assert.equal(preview.damage, 10);
    }
});

test("Absolute SoulSilver applies Steel's Fighting boost before the Water resistance", () => {
    for (const types of [["Water", "Fighting"], ["Fighting", "Water"]]) {
        const spec = { title: hack.title, move: "Iron Head", target: "Poliwrath", level: 27, types };
        assert.deepEqual(matchup(spec).range(), [9, 11]);
        assert.equal(matchup({ ...spec, preview: true }).damage, 11);
    }
});
