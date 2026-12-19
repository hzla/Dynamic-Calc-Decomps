"use strict";
exports.__esModule = true;

var helpers_1 = require("../helpers");

function isCalcingForSwitchIns() {
    return typeof calcingForSwitchIns !== "undefined" && calcingForSwitchIns;
}

var platinumKaizoProfile = (0, helpers_1.makeProfile)({
    id: "platinum-kaizo",
    gens: [4],
    titleMatchers: [{ equals: "Platinum Kaizo" }, { equals: "Platinum Kaizo Nightmare" }],
    hooks: {
        moveBasePower: [
            function (ctx, basePower) {
                var move = ctx.move;
                var desc = ctx.desc;
                var hitCount = ctx.state.hitCount || 0;
                // Both Kaizo versions give Trump Card just one PP.
                if (move.named("Trump Card") && !isCalcingForSwitchIns()) {
                    desc.moveBP = 200;
                    return 200;
                }
                if (move.named("Eruption")) {
                    basePower = ctx.state.originalBasePower || basePower;
                    desc.moveBP = basePower;
                    return basePower;
                }
                if (move.named("Crush Grip")) {
                    basePower = 150;
                    desc.moveBP = basePower;
                    return basePower;
                }
                if (move.named("Wring Out")) {
                    basePower = move.bp || 75;
                    if (ctx.defender.curHP() <= ctx.defender.maxHP() / 2 && !isCalcingForSwitchIns()) {
                        basePower *= 2;
                    }
                    desc.moveBP = basePower;
                    return basePower;
                }
                if (move.named("Fury Cutter", "Triple Kick", "Rock Wrecker", "Triple Axel")) {
                    // Triple Kick and Rock Wrecker start at 20 in Pumpkin and 30 in Nightmare.
                    desc.moveBP = move.bp * move.hits * (move.hits + 1) / 2;
                    return (hitCount + 1) * move.bp;
                }
            }
        ],
        basePowerMods: [
            function (ctx, mods) {
                if (ctx.state.modifierId === "plateBoost" && ctx.attacker.item && ctx.attacker.item.includes("Plate")) {
                    return (0, helpers_1.pushMod)(mods, ctx.state.fixedMod || 1.5);
                }
            }
        ]
    }
});
exports.platinumKaizoProfile = platinumKaizoProfile;
