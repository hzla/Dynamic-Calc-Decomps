"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

global.settings = {};
global.pokedex = {};
const calc = require("../index");

function matchup({ game, dataGen = game, attacker, defender, move, moveOptions, field, preview = false }) {
    global.TITLE = { 4: "Platinum", 5: "Black 2/White 2", 6: "X/Y" }[game];
    global.gameGen = game;
    global.calcingForSwitchIns = preview;
    Object.assign(settings, { gen: dataGen, typeChart: game, type_chart: game, damageGen: game, critGen: game, switchIn: 0 });
    global.typeChart = calc.TYPE_CHART[game];
    const hit = new calc.Move(dataGen, move, moveOptions);
    const pokemon = ([name, options]) => new calc.Pokemon(dataGen, name, {
        level: 50, nature: "Serious", item: "", ability: "No Ability", moves: [hit], ...options,
    });
    return calc.calculate(dataGen, pokemon(attacker), pokemon(defender), hit, new calc.Field(field));
}

test("Gen 4 Technician skips Struggle but still boosts eligible moves", () => {
    const spec = { game: 4, attacker: ["Scizor", { ability: "Technician" }], defender: ["Mew"] };
    assert.deepEqual(matchup({ ...spec, move: "Struggle" }).range(), [24, 29]);
    assert.equal(matchup({ ...spec, move: "Bullet Punch" }).rawDesc.attackerAbility, "Technician");
});

test("Gen 4 Explosion and Self-Destruct halve Defense before applying its stage", () => {
    const spec = { game: 4, attacker: ["Metagross"], defender: ["Mew", { ivs: { def: 29 }, boosts: { def: 2 } }] };
    assert.deepEqual(matchup({ ...spec, move: "Explosion" }).range(), [124, 146]);
    assert.deepEqual(matchup({ ...spec, move: "Self-Destruct" }).range(), [99, 117]);
});

test("Gen 4 Metronome applies before random variance and STAB, but not in post-KO scoring", () => {
    const spec = { game: 4, attacker: ["Charizard", { item: "Metronome" }], defender: ["Mew"], move: "Flamethrower" };
    const stacked = { ...spec, moveOptions: { timesUsedWithMetronome: 1 } };
    assert.deepEqual(matchup(stacked).damage, [63, 64, 64, 66, 66, 67, 67, 69, 69, 70, 70, 72, 72, 73, 73, 75]);
    assert.equal(matchup({ ...stacked, preview: true }).damage, matchup({ ...spec, preview: true }).damage);
});

test("Gen 5 Payback stays at 50 BP on a switch-in, but still doubles against a faster foe that acts first", () => {
    const spec = { game: 5, attacker: ["Umbreon"], defender: ["Mew"], move: "Payback" };
    const incoming = { defenderSide: { isSwitching: "in" } };
    assert.deepEqual(matchup({ ...spec, field: incoming }).range(), [42, 50]);
    assert.deepEqual(matchup(spec).range(), [84, 98]);
    assert.equal(matchup({ ...spec, dataGen: 8, field: incoming }).rawDesc.moveBP, 50);

    const pursuit = { ...spec, move: "Pursuit" };
    assert.equal(matchup({ ...pursuit, field: incoming }).rawDesc.moveBP, 40);
    for (const isSwitching of ["out", true]) {
        assert.equal(matchup({ ...pursuit, field: { defenderSide: { isSwitching } } }).rawDesc.moveBP, 80);
    }
});

test("Gen 5 Analytic does not boost Future Sight or Doom Desire", () => {
    const spec = { game: 5, attacker: ["Beheeyem", { ability: "Analytic" }], defender: ["Mew"] };
    assert.deepEqual(matchup({ ...spec, move: "Future Sight" }).range(), [34, 41]);
    for (const move of ["Future Sight", "Doom Desire"]) {
        assert.equal(matchup({ ...spec, move }).rawDesc.attackerAbility, undefined);
        assert.equal(matchup({ ...spec, dataGen: 8, move }).rawDesc.attackerAbility, undefined);
    }
    assert.equal(matchup({ ...spec, move: "Psychic" }).rawDesc.attackerAbility, "Analytic");
});

test("Gen 5 applies minimum damage before final modifiers instead of after them", () => {
    const spec = { game: 5, attacker: ["Patrat", { level: 1 }], defender: ["Dragonite", { level: 100, ability: "Multiscale" }], move: "Tackle" };
    const rolls = [...Array(15).fill(0), 1];
    assert.deepEqual(matchup(spec).damage, rolls);
    assert.deepEqual(matchup({ ...spec, dataGen: 8 }).damage, rolls);
    assert.deepEqual(matchup({ ...spec, game: 6 }).damage, Array(16).fill(1));

    const allZero = matchup({ ...spec, attacker: ["Patrat", { level: 1, status: "brn" }] });
    assert.deepEqual(allZero.damage, Array(16).fill(0));
    assert.deepEqual(allZero.kochance(), { chance: 0, n: 0, text: "" });
    assert.match(allZero.fullDesc(), /0-0 \(0 - 0%\)/);

    // Resistance can go to zero during the type step. On the cartridge the
    // minimum restores it to one, then Tinted Lens doubles it.
    const resisted = { game: 5, attacker: ["Yanmega", { level: 1, ability: "Tinted Lens" }], defender: ["Moltres", { level: 100 }], move: "Struggle Bug" };
    assert.deepEqual(matchup(resisted).damage, Array(16).fill(2));
});
