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

test("Gen 4 Simple still obeys both critical-hit stage rules", () => {
    const crit = { isCrit: true };
    const defender = { game: 4, attacker: ["Machamp"], move: "Cross Chop", moveOptions: crit };
    const bibarel = (def) => ["Bibarel", { ability: "Simple", boosts: { def } }];
    assert.deepEqual(matchup({ ...defender, defender: bibarel(2) }).range(), [426, 504]);
    assert.deepEqual(matchup({ ...defender, defender: bibarel(2), moveOptions: {} }).range(), [72, 86]);
    assert.deepEqual(matchup({ ...defender, defender: bibarel(-2) }).range(),
        matchup({ ...defender, defender: ["Bibarel", { boosts: { def: -4 } }] }).range());

    const attacker = { game: 4, defender: ["Mew"], move: "Return", moveOptions: crit };
    assert.deepEqual(matchup({ ...attacker, attacker: ["Bibarel", { ability: "Simple", boosts: { atk: -2 } }] }).range(), [103, 123]);
    assert.deepEqual(matchup({ ...attacker, attacker: ["Bibarel", { ability: "Simple", boosts: { atk: 2 } }] }).range(),
        matchup({ ...attacker, attacker: ["Bibarel", { boosts: { atk: 4 } }] }).range());
});

test("Gen 5 Wonder Room reads the selected stat, its stages, and its defense modifiers", () => {
    const spec = {
        game: 5, attacker: ["Mewtwo"], defender: ["Blissey", { boosts: { def: 2 } }],
        move: "Psychic", field: { isWonderRoom: true },
    };
    assert.deepEqual(matchup(spec).range(), [147, 174]);
    assert.deepEqual(matchup({ ...spec, dataGen: 8 }).range(), matchup({ ...spec, moveOptions: { overrides: { basePower: 90 } } }).range());
    assert.deepEqual(matchup({ ...spec, game: 6 }).range(), [294, 346]);
    assert.deepEqual(matchup({ ...spec, move: "Psyshock" }).range(),
        matchup({ ...spec, field: {}, move: "Psychic", moveOptions: { overrides: { basePower: 80 } } }).range());

    const sand = { ...spec, attacker: ["Mew"], defender: ["Tyranitar"], move: "Tackle" };
    assert.ok(matchup({ ...sand, field: { isWonderRoom: true, weather: "Sand" } }).range()[1] < matchup(sand).range()[1]);
});

test("Gen 4 applies raw modifiers before stages and Light Ball before Heatproof", () => {
    assert.deepEqual(matchup({
        game: 4, attacker: ["Garchomp", { item: "Choice Band", boosts: { atk: 2 }, ivs: { atk: 29 } }],
        defender: ["Mew", { level: 51 }], move: "Earthquake",
    }).range(), [205, 243]);
    assert.deepEqual(matchup({
        game: 4, attacker: ["Pikachu", { item: "Light Ball" }], defender: ["Bronzong", { level: 52, ability: "Heatproof" }],
        move: "Hidden Power Fire", moveOptions: { overrides: { basePower: 69 } },
    }).range(), [28, 34]);
});

test("Gen 4 Gyro Ball, Payback, and Pursuit use the correct power and switching state", () => {
    const spec = { game: 4, attacker: ["Weavile"], defender: ["Mew"] };
    assert.equal(matchup({ ...spec, attacker: ["Bronzong"], move: "Gyro Ball" }).rawDesc.moveBP, 57);
    const switchingIn = { defenderSide: { isSwitching: "in" } };
    assert.deepEqual(matchup({ ...spec, move: "Payback", field: switchingIn }).range(), [134, 158]);
    assert.deepEqual(matchup({ ...spec, move: "Payback" }).range(), [66, 80]);
    assert.deepEqual(matchup({ ...spec, move: "Pursuit", field: switchingIn }).damage, matchup({ ...spec, move: "Pursuit" }).damage);
    assert.notDeepEqual(matchup({ ...spec, move: "Pursuit", field: { defenderSide: { isSwitching: true } } }).damage,
        matchup({ ...spec, move: "Pursuit" }).damage);
});

test("Gen 4 Feint requires Protect, and move sleep prerequisites are honored", () => {
    const protect = { defenderSide: { isProtected: true } };
    const feint = { game: 4, attacker: ["Hitmontop", { ability: "Technician" }], defender: ["Mew"], move: "Feint" };
    assert.deepEqual(matchup(feint).range(), [0, 0]);
    assert.deepEqual(matchup({ ...feint, field: protect }).range(), [28, 33]);
    assert.ok(matchup({ ...feint, game: 5 }).range()[1] > 0);
    const dreamEater = { ...feint, attacker: ["Hypno"], move: "Dream Eater" };
    assert.equal(matchup(dreamEater).damage, 0);
    assert.ok(matchup({ ...dreamEater, defender: ["Mew", { status: "slp" }] }).range()[1] > 0);
    for (const game of [4, 5]) {
        const snore = { game, attacker: ["Snorlax"], defender: ["Mew"], move: "Snore" };
        assert.equal(matchup(snore).damage, 0);
        assert.deepEqual(matchup({ ...snore, attacker: ["Snorlax", { status: "slp" }] }).range(), [16, 21]);
    }
});

test("Gen 4 and 5 Pain Split averages current HP unless the target is protected", () => {
    for (const game of [4, 5]) {
        const spec = { game, attacker: ["Dusclops", { curHP: 20 }], defender: ["Mew", { curHP: 121 }], move: "Pain Split" };
        assert.equal(matchup(spec).damage, 51);
        assert.equal(matchup({ ...spec, field: { defenderSide: { isProtected: true } } }).damage, 0);
        assert.equal(matchup({ ...spec, defender: ["Mew", { curHP: 5 }] }).damage, 0);
    }
});

test("Gen 4 and 5 delayed attacks hit through Protect, and Gen 4 cannot crit or use Life Orb", () => {
    const protect = { defenderSide: { isProtected: true } };
    const spec = { game: 4, attacker: ["Xatu"], defender: ["Umbreon"], move: "Future Sight" };
    assert.deepEqual(matchup({ ...spec, field: protect, moveOptions: { isCrit: true }, attacker: ["Xatu", { item: "Life Orb" }] }).range(), [23, 28]);
    for (const game of [4, 5]) {
        for (const move of ["Future Sight", "Doom Desire"]) {
            const delayed = { game, attacker: ["Jirachi"], defender: ["Mew"], move };
            assert.deepEqual(matchup({ ...delayed, field: protect }).damage, matchup(delayed).damage);
        }
    }
    assert.deepEqual(matchup({ game: 5, attacker: ["Reuniclus"], defender: ["Mew"], move: "Future Sight", field: protect }).range(), [34, 41]);
});

test("Damp stops self-KO attacks in both generations unless the attacker bypasses it", () => {
    for (const game of [4, 5]) {
        for (const move of ["Explosion", "Self-Destruct"]) {
            const spec = { game, attacker: ["Golem"], defender: ["Golduck", { ability: "Damp" }], move };
            assert.equal(matchup(spec).damage, 0);
            assert.ok(matchup({ ...spec, attacker: ["Golem", { ability: "Mold Breaker" }] }).range()[1] > 0);
            assert.equal(matchup({ ...spec, attacker: ["Golem", { ability: "Damp" }], defender: ["Mew"] }).damage, 0);
        }
    }
});

test("Early-generation Fling reads ROM item power and honors Gen 5 form item locks", () => {
    for (const game of [4, 5]) {
        assert.deepEqual(matchup({ game, attacker: ["Weavile", { item: "Grip Claw" }], defender: ["Mew"], move: "Fling" }).range(), [120, 144]);
    }
    const spec = { game: 5, attacker: ["Weavile", { item: "Burn Drive" }], defender: ["Mew"], move: "Fling" };
    assert.equal(matchup(spec).rawDesc.moveBP, 70);
    assert.equal(matchup({ ...spec, attacker: ["Genesect", { item: "Burn Drive" }] }).damage, 0);
});

test("Gen 5 Sky Drop has no weight limit and Beat Up defaults to the user only", () => {
    const skyDrop = { game: 5, attacker: ["Aerodactyl"], defender: ["Snorlax"], move: "Sky Drop" };
    assert.deepEqual(matchup(skyDrop).range(), [51, 60]);
    assert.equal(matchup({ ...skyDrop, game: 6 }).damage, 0);
    assert.equal(matchup({ ...skyDrop, defender: ["Pidgeot"] }).damage, 0);
    const beatUp = { game: 5, attacker: ["Weavile"], defender: ["Mew"], move: "Beat Up" };
    assert.deepEqual(matchup(beatUp).range(), [24, 30]);
    const party = [{ baseAttack: 120 }, { baseAttack: 60 }];
    const result = matchup({ ...beatUp, moveOptions: { beatUpParty: party } });
    assert.equal(result.damage.length, 2);
    assert.deepEqual(result.damage[0], matchup(beatUp).damage);
});

test("Dynamic Calc already handled Gen 4 Triple Kick, Smelling Salts, and the nonzero type floor", () => {
    const triple = matchup({ game: 4, attacker: ["Hitmontop"], defender: ["Mew"], move: "Triple Kick", moveOptions: { hits: 3 } });
    assert.deepEqual(triple.damage.map(rolls => [rolls[0], rolls[15]]), [[3, 4], [6, 7], [8, 10]]);
    assert.deepEqual(matchup({ game: 4, attacker: ["Exploud"], defender: ["Mew", { status: "par" }], move: "Smelling Salts" }).range(), [63, 75]);
    assert.deepEqual(matchup({ game: 4, attacker: ["Squirtle", { level: 5 }], defender: ["Torterra", { level: 100 }], move: "Water Gun" }).damage, Array(16).fill(2));
    assert.equal(matchup({ game: 4, attacker: ["Mew"], defender: ["Mew"], move: "Endure" }).move.priority, 3);
    assert.equal(matchup({ game: 5, attacker: ["Mew"], defender: ["Mew"], move: "Endure" }).move.priority, 4);
});
