"use strict";

const calc = require("../index");
const { isGrounded } = require("../mechanics/util");

const environment = {
    TITLE: "Hardlove Gold",
    gameGen: 8,
    settings: { damageGen: 8, typeChart: 6, critGen: 6 },
    typeChart: calc.TYPE_CHART[6],
};

describe("Hardlove Gold Eelevate", () => {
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

    const target = (options = {}) => new calc.Pokemon(8, "Eelektross", { ability: "Eelevate", ...options });
    const damage = (defender = target(), field = new calc.Field(), ability = "", move = "Earthquake") =>
        calc.calculate(8, new calc.Pokemon(8, "Garchomp", { ability }), defender, new calc.Move(8, move), field);

    test("blocks Ground damage and identifies the actual ability", () => {
        const result = damage();
        expect(result.range()).toEqual([0, 0]);
        expect(result.rawDesc.defenderAbility).toBe("Eelevate");
        expect(damage(target(), new calc.Field(), "", "Stone Edge").range()[0]).toBeGreaterThan(0);
    });

    test("supports Gravity, Iron Ball, Thousand Arrows and ability bypass", () => {
        expect(damage(target(), new calc.Field({ isGravity: true })).range()[0]).toBeGreaterThan(0);
        expect(damage(target({ item: "Iron Ball" })).range()[0]).toBeGreaterThan(0);
        expect(damage(target(), new calc.Field(), "", "Thousand Arrows").range()[0]).toBeGreaterThan(0);
        expect(damage(target(), new calc.Field(), "Mold Breaker").range()[0]).toBeGreaterThan(0);
        expect(damage(target(), new calc.Field(), "Neutralizing Gas").range()[0]).toBeGreaterThan(0);
    });

    test("uses grounded state for terrain and Spikes", () => {
        const field = new calc.Field({ terrain: "Electric", defenderSide: { spikes: 1 } });
        const regular = target({ ability: "No Ability" });
        const ironBall = target({ item: "Iron Ball" });
        expect(isGrounded(target(), field)).toBe(false);
        expect(isGrounded(ironBall, field)).toBe(true);
        expect(isGrounded(target(), new calc.Field({ isGravity: true }))).toBe(true);
        const chance = mon => damage(mon, field, "", "Stone Edge").kochance().text;
        expect(chance(regular)).toMatch(/Spikes/);
        expect(chance(target())).not.toMatch(/Spikes/);
        expect(chance(ironBall)).toMatch(/Spikes/);
    });

    test("does not apply to other calculator titles", () => {
        global.TITLE = "Heart Gold Engine Rom";
        expect(damage().range()[0]).toBeGreaterThan(0);
        expect(isGrounded(target(), new calc.Field())).toBe(true);
        expect(damage(target({ ability: "Levitate" })).range()).toEqual([0, 0]);
    });
});
