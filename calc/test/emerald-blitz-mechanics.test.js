"use strict";

const calc = require("../index");
const {getMechanicsProfile} = require("../mechanics/romhacks");

const environment = {
    TITLE: "Emerald Blitz",
    gameGen: 8,
    settings: { damageGen: 8, typeChart: 6, critGen: 6 },
    typeChart: calc.TYPE_CHART[6],
};
const mon = (name, options) => new calc.Pokemon(8, name, {ability: "No Ability", ...options});
const run = (attacker, defender, move, field = {}, options = {}) =>
    calc.calculate(8, attacker, defender, new calc.Move(8, move, options), new calc.Field(field));

describe("Emerald Blitz damage mechanics", () => {
    let previous;
    beforeEach(() => {
        previous = Object.fromEntries(Object.keys(environment).map(key => [key, global[key]]));
        Object.assign(global, environment);
    });
    afterEach(() => {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete global[key];
            else global[key] = value;
        }
    });

    test("limits Rage Fist to 100 BP and counts saved run faints for Last Respects", () => {
        const defender = mon("Blastoise");
        const calm = mon("Annihilape", {alliesFainted: 5});
        const hit = mon("Annihilape", {blitzRageFistHit: true});
        expect(run(calm, defender, "Rage Fist").rawDesc.moveBP).toBe(50);
        expect(run(hit, defender, "Rage Fist").rawDesc.moveBP).toBe(100);
        expect(run(hit, defender, "Rage Fist", {blitzRunFaints: 10}).rawDesc.moveBP).toBe(100);
        expect(run(calm, defender, "Last Respects").rawDesc.moveBP).toBe(50);
        expect(run(calm, defender, "Last Respects", {blitzRunFaints: 7}).rawDesc.moveBP).toBe(155);
        expect(run(calm, defender, "Last Respects", {blitzRunFaints: 255}).rawDesc.moveBP).toBe(3875);
    });

    test("caps imported and calculated boosts at +1 without changing negative stages", () => {
        const attacker = mon("Garchomp", {boosts: {atk: 6, spa: 5, spe: 3, spd: -6}});
        const defender = mon("Blastoise", {boosts: {def: 4, spd: 2}});
        const result = run(attacker, defender, "Earthquake");
        expect(result.attacker.boosts).toMatchObject({atk: 1, spa: 1, spe: 1, spd: -6});
        expect(result.defender.boosts).toMatchObject({def: 1, spd: 1});
        expect(attacker.boosts.atk).toBe(6);
        expect(run(mon("Golem", {ability: "Simple"}), defender, "Meteor Beam").attacker.boosts.spa).toBe(1);
        const stamina = mon("Mudsdale", {ability: "Stamina", boosts: {def: 1}});
        const hits = run(attacker, stamina, "Fury Attack", {}, {hits: 3});
        expect(hits.defender.boosts.def).toBe(1);
        expect(hits.damage[2]).toEqual(hits.damage[0]);
    });

    test("applies Grass Pelt in sun to Defense-based hits, not grassy terrain or Sp. Def hits", () => {
        const attacker = mon("Kecleon");
        const pelt = mon("Gogoat", {ability: "Grass Pelt"});
        const plain = mon("Gogoat");
        const sun = {weather: "Sun"};
        expect(run(attacker, pelt, "Strength", sun).range()[1]).toBeLessThan(run(attacker, plain, "Strength", sun).range()[1]);
        expect(run(attacker, pelt, "Psyshock", sun).range()[1]).toBeLessThan(run(attacker, plain, "Psyshock", sun).range()[1]);
        expect(run(attacker, pelt, "Ice Beam", sun).range()).toEqual(run(attacker, plain, "Ice Beam", sun).range());
        expect(run(attacker, pelt, "Strength", {terrain: "Grassy"}).range()).toEqual(run(attacker, plain, "Strength").range());
        const umbrella = mon("Gogoat", {ability: "Grass Pelt", item: "Utility Umbrella"});
        expect(run(attacker, umbrella, "Strength", sun).range()).toEqual(run(attacker, plain, "Strength", sun).range());
    });

    test("uses rain-boosted Surge Surfer speed for Electro Ball", () => {
        const surfer = mon("Raichu-Alola", {ability: "Surge Surfer"});
        const target = mon("Blastoise");
        const neutral = run(surfer, target, "Electro Ball");
        const rain = run(surfer, target, "Electro Ball", {weather: "Rain"});
        expect(rain.attacker.stats.spe).toBe(neutral.attacker.stats.spe * 2);
        expect(rain.rawDesc.moveBP).toBeGreaterThan(neutral.rawDesc.moveBP);
        expect(run(surfer, target, "Electro Ball", {terrain: "Electric"}).attacker.stats.spe).toBe(neutral.attacker.stats.spe);
    });

    test.each([["Ember", "Sun", "Fire"], ["Water Gun", "Rain", "Water"], ["Ice Beam", "Hail", "Ice"]])(
        "Forecast uses first-slot %s on switch-in from level 20", (firstMove, weather, type) => {
            const caster = options => mon("Castform", {level: 20, ability: "Forecast", abilityOn: true,
                moves: [new calc.Move(8, firstMove)], ...options});
            const target = mon("Blastoise");
            const active = run(caster(), target, "Weather Ball");
            expect(active.field.weather).toBe(weather);
            expect(active.attacker.types).toEqual([type]);
            expect(active.move.type).toBe(type);
            expect(run(caster({level: 19}), target, "Weather Ball").field.weather).toBeUndefined();
            expect(run(caster({abilityOn: false}), target, "Weather Ball").field.weather).toBeUndefined();
            expect(run(caster(), mon("Golduck", {ability: "Cloud Nine"}), "Weather Ball").field.weather).toBeUndefined();
        });

    test("protects Eelevate from Mold Breaker and models its post-KO boost when enabled", () => {
        const target = mon("Eelektross", {ability: "Eelevate"});
        const breaker = mon("Haxorus", {ability: "Mold Breaker"});
        expect(run(breaker, target, "Earthquake").range()).toEqual([0, 0]);
        expect(run(breaker, target, "Earthquake", {isGravity: true}).range()[0]).toBeGreaterThan(0);
        expect(run(breaker, mon("Eelektross", {ability: "Eelevate", item: "Iron Ball"}), "Earthquake").range()[0]).toBeGreaterThan(0);
        expect(run(mon("Weezing", {ability: "Neutralizing Gas"}), target, "Earthquake").range()[0]).toBeGreaterThan(0);
        const boostOptions = {ability: "Eelevate", overrides: {baseStats: {atk: 150}}, abilityOn: true};
        const postKo = boosts => mon("Eelektross", { ...boostOptions, boosts });
        expect(run(postKo({atk: -1}), breaker, "Tackle").attacker.boosts.atk).toBe(0);
        expect(run(postKo({atk: 1}), breaker, "Tackle").attacker.boosts.atk).toBe(1);
        const inactive = mon("Eelektross", {...boostOptions, abilityOn: false, boosts: {atk: -1}});
        expect(run(inactive, breaker, "Tackle").attacker.boosts.atk).toBe(-1);
    });

    test("uses Dragonize's Dragon typing and 1.2x power", () => {
        const dragonize = mon("Feraligatr", {ability: "Dragonize"});
        const target = mon("Dusclops");
        const result = run(dragonize, target, "Tackle");
        expect(result.move.type).toBe("Dragon");
        expect(result.range()).toEqual(run(mon("Feraligatr"), target, "Tackle", {}, {
            overrides: {type: "Dragon", basePower: 48},
        }).range());
        expect(run(dragonize, target, "Weather Ball").move.type).toBe("Normal");
    });

    test("uses Fire Mane's 1.5x attacking stat and Piercing Drill's contact-only Protect bypass", () => {
        const target = mon("Snorlax");
        const mane = mon("Pyroar", {ability: "Fire Mane"});
        expect(run(mane, target, "Flamethrower").range()).toEqual(
            run(mon("Pyroar", {item: "Choice Specs"}), target, "Flamethrower").range());
        expect(run(mane, target, "Tackle").range()).toEqual(run(mon("Pyroar"), target, "Tackle").range());
        const field = {defenderSide: {isProtected: true}};
        const drill = mon("Excadrill", {ability: "Piercing Drill"});
        expect(run(drill, target, "Drill Run", field).range()).toEqual(run(drill, target, "Drill Run").range());
        expect(run(drill, target, "Earthquake", field).range()).toEqual([0, 0]);
    });

    test("clears Freeze-Dry's Sheer Force boost only in Blitz", () => {
        const user = mon("Glalie", {ability: "Sheer Force"});
        const plain = mon("Glalie");
        const target = mon("Blastoise");
        expect(run(user, target, "Freeze-Dry").range()).toEqual(run(plain, target, "Freeze-Dry").range());
        expect(run(user, target, "Ice Beam").range()[1]).toBeGreaterThan(run(plain, target, "Ice Beam").range()[1]);
        global.TITLE = "Unrelated Hack";
        expect(run(user, target, "Freeze-Dry").range()[1]).toBeGreaterThan(run(plain, target, "Freeze-Dry").range()[1]);
        expect(run(mon("Glalie", {boosts: {spa: 4}}), target, "Ice Beam").attacker.boosts.spa).toBe(4);
        expect(getMechanicsProfile("Emerald Blitz", 8).id).toBe("emerald-blitz");
        expect(getMechanicsProfile("Not Emerald Blitz", 8).id).toBe("vanilla");
    });
});
