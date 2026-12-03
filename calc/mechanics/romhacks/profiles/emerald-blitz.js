"use strict";
exports.__esModule = true;

var emeraldBlitzHelpers = require("../helpers");

const BLITZ_STARTING_WEATHER = {Fire: "Sun", Water: "Rain", Ice: "Hail"};
const BLITZ_BEAST_BOOST_ORDER = ["atk", "def", "spa", "spd", "spe"];
const BLITZ_MAX_BOOST = 1;

function applyBlitzForecast(ctx) {
    const {attacker, defender, field, gen, util} = ctx;
    if (field.hasWeather("Harsh Sunshine", "Heavy Rain", "Strong Winds")) return;
    const entrants = [[attacker, field.attackerSide], [defender, field.defenderSide]]
        .filter(([mon]) => mon.hasAbility("Forecast") && mon.abilityOn && mon.level >= 20 && BLITZ_STARTING_WEATHER[mon.moves[0]?.type]);
    // If both enter at once, the slower weather setter activates last.
    entrants.sort(([a, aSide], [b, bSide]) =>
        util.getFinalSpeed(gen, b, field, bSide) - util.getFinalSpeed(gen, a, field, aSide));
    for (const [mon] of entrants) field.weather = BLITZ_STARTING_WEATHER[mon.moves[0].type];
}

function limitBlitzBoosts({attacker, defender}) {
    for (const mon of [attacker, defender]) {
        for (const stat of Object.keys(mon.boosts)) {
            mon.boosts[stat] = Math.min(BLITZ_MAX_BOOST, mon.boosts[stat]);
        }
    }
}

function applyBlitzPreStatEffects(ctx) {
    limitBlitzBoosts(ctx);
    for (const mon of [ctx.attacker, ctx.defender]) {
        if (!mon.hasAbility("Eelevate") || !mon.abilityOn) continue;
        const best = BLITZ_BEAST_BOOST_ORDER.reduce((best, stat) =>
            mon.rawStats[stat] > mon.rawStats[best] ? stat : best);
        mon.boosts[best] = Math.min(BLITZ_MAX_BOOST, mon.boosts[best] + 1);
    }
    if (ctx.move.named("Freeze-Dry")) ctx.move.secondaries = false;
}

exports.emeraldBlitzProfile = emeraldBlitzHelpers.makeProfile({
    id: "emerald-blitz",
    gens: [8],
    titleMatchers: [{equals: "Emerald Blitz"}],
    hooks: {
        beforeWeather: applyBlitzForecast,
        beforeStats: applyBlitzPreStatEffects,
        limitBoosts: limitBlitzBoosts,
        breaksProtect(ctx, breaks) {
            if (ctx.attacker.hasAbility("Piercing Drill") && ctx.move.flags.contact) {
                if (ctx.field.defenderSide.isProtected) ctx.desc.attackerAbility = ctx.attacker.ability;
                return true;
            }
            return breaks;
        },
        afterMoveType(ctx) {
            if (ctx.state.abilityTypeChangeAllowed && ctx.attacker.hasAbility("Dragonize") &&
                ctx.move.hasType("Normal")) {
                ctx.move.type = "Dragon";
                ctx.state.dragonize = true;
                ctx.desc.attackerAbility = ctx.attacker.ability;
            }
        },
        moveBasePower(ctx, basePower) {
            if (ctx.move.named("Rage Fist")) {
                basePower = Math.min(100, basePower + (ctx.attacker.blitzRageFistHit ? 50 : 0));
            } else if (ctx.move.named("Last Respects")) {
                // The ROM stores one unsigned byte for the entire run, shared by both sides.
                basePower += 15 * Math.max(0, Math.min(255, Math.trunc(ctx.field.blitzRunFaints) || 0));
            } else {
                return basePower;
            }
            ctx.desc.moveBP = basePower;
            return basePower;
        },
        basePowerMods(ctx, mods) {
            if (ctx.state.dragonize && ctx.attacker.hasAbility("Dragonize")) mods.push(4915);
            return mods;
        },
        attackMods(ctx, mods) {
            if (ctx.attacker.hasAbility("Fire Mane") && ctx.move.hasType("Fire")) {
                mods.push(6144);
                ctx.desc.attackerAbility = ctx.attacker.ability;
            }
            return mods;
        },
        defenseMods(ctx, mods) {
            if (ctx.defender.hasAbility("Grass Pelt", "Grassy Pelt") &&
                ctx.state.hitsPhysical !== ctx.field.isWonderRoom &&
                ctx.field.hasWeather("Sun", "Harsh Sunshine") &&
                !ctx.defender.hasItem("Utility Umbrella")) {
                mods.push(6144);
                ctx.desc.defenderAbility = ctx.defender.ability;
                ctx.desc.weather = ctx.field.weather;
            }
            return mods;
        },
    },
});
