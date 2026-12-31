"use strict";
exports.__esModule = true;

var gaiaHelpers = require("../helpers");

// Gaia 3.2 checks the chart at 0x80e000 sequentially, flooring after each match.
const GAIA_TYPE_ORDER = {
    Normal: "Rock Steel Ghost",
    Fire: "Fire Water Grass Ice Bug Rock Dragon Steel",
    Water: "Fire Water Grass Ground Rock Dragon",
    Electric: "Water Electric Grass Ground Flying Dragon",
    Grass: "Fire Water Grass Poison Ground Flying Bug Rock Dragon Steel",
    Ice: "Water Grass Ice Ground Flying Dragon Steel Fire",
    Fighting: "Normal Ice Poison Flying Psychic Bug Rock Dark Steel Fairy Ghost",
    Poison: "Grass Poison Ground Rock Ghost Steel Fairy",
    Ground: "Fire Electric Grass Poison Flying Bug Rock Steel",
    Flying: "Electric Grass Fighting Bug Rock Steel",
    Psychic: "Fighting Poison Psychic Dark Steel",
    Bug: "Fire Grass Fighting Poison Flying Psychic Ghost Dark Steel Fairy",
    Rock: "Fire Ice Fighting Ground Flying Bug Steel",
    Ghost: "Normal Psychic Dark Ghost",
    Dragon: "Dragon Steel Fairy",
    Dark: "Fighting Psychic Ghost Dark Fairy",
    Steel: "Fire Water Electric Ice Rock Steel Fairy",
    Fairy: "Dark Dragon Fighting Fire Poison Steel"
};

// The loop at 0x3eee8 only reads 17 entries: Pink Bow boosts Fairy,
// but the final Normal entry (Silk Scarf / Polkadot Bow) isn't reached.
const GAIA_TYPE_ITEMS = {
    "Pink Bow": ["Fairy", 20], "Silver Powder": ["Bug", 10], "Metal Coat": ["Steel", 10],
    "Soft Sand": ["Ground", 20], "Hard Stone": ["Rock", 20], "Miracle Seed": ["Grass", 20],
    "Black Glasses": ["Dark", 20], "Black Belt": ["Fighting", 20], Magnet: ["Electric", 20],
    "Mystic Water": ["Water", 20], "Sea Incense": ["Water", 5], "Sharp Beak": ["Flying", 20],
    "Poison Barb": ["Poison", 20], "Never-Melt Ice": ["Ice", 20], "Spell Tag": ["Ghost", 20],
    "Twisted Spoon": ["Psychic", 20], Charcoal: ["Fire", 20], "Dragon Fang": ["Dragon", 20]
};

function gaiaPower({attacker, defender, move, field, desc, isCritical}, bp) {
    // These lists are from Gaia's power hook at 0xa696b0, not modern move flags.
    // Reckless and Mega Launcher both have empty lists in 3.2.
    let percent = 100;
    if (attacker.hasAbility("Sheer Force") && move.flags.gaiaSheerForce) percent = 130;
    if (attacker.hasAbility("Iron Fist") && move.flags.punch) percent = 120;
    if (attacker.hasAbility("Strong Jaw") && move.flags.bite) percent = 150;
    if (attacker.hasAbility("Tough Claws") && move.flags.gaiaToughClaws) percent = 133;
    if (attacker.hasAbility("Sniper") && isCritical) percent = 150;
    if (attacker.hasAbility("Sand Force") && field.hasWeather("Sand") && move.hasType("Ground", "Rock", "Steel")) percent = 130;
    if (attacker.hasAbility("Solar Power") && field.hasWeather("Sun") && move.category === "Special") percent = 150;
    if (attacker.hasAbility("Rivalry") && ["M", "F"].includes(attacker.gender) && ["M", "F"].includes(defender.gender)) {
        percent = attacker.gender === defender.gender ? 125 : 75;
    }
    if (percent !== 100) {
        desc.attackerAbility = attacker.ability;
        bp = Math.floor(bp * percent / 100);
    }
    if (move.hasType("Fire") && defender.hasAbility("Heatproof", "Dry Skin")) {
        desc.defenderAbility = defender.ability;
        bp = Math.floor(bp * (defender.hasAbility("Heatproof") ? 50 : 125) / 100);
    }
    return bp;
}

exports.gaiaProfile = gaiaHelpers.makeProfile({
    id: "gaia",
    gens: [3],
    titleMatchers: [{equals: "Pokemon Gaia 3.2"}],
    typeItems: GAIA_TYPE_ITEMS,
    hooks: {
        afterMoveType(ctx) {
            const {attacker, move, desc, state} = ctx;
            if (move.named("Weather Ball")) move.category = "Special";
            if (move.hasType("Normal") && !move.named("Weather Ball", "Hidden Power")) {
                const type = {Aerilate: "Flying", Pixilate: "Fairy", Refrigerate: "Ice"}[attacker.ability];
                if (type) {
                    state.attackScale = 167 / 128;
                    move.type = desc.moveType = type;
                    desc.attackerAbility = attacker.ability;
                }
            }
            state.typeOrder = GAIA_TYPE_ORDER[move.type]?.split(" ");
            state.scrappy = attacker.hasAbility("Scrappy");
            state.ignoreScreens = attacker.hasAbility("Infiltrator");
            state.fullExplosionDefense = true;
            state.burnAttack = true;
            state.noPhysicalMinimum = true;
            state.floorBeforeDoublingScreen = true;
        },
        moveBasePower: gaiaPower,
        attackMods({attacker, defender, move, desc, state, hit}, at) {
            if (attacker.hasAbility("Technician") && state.bp <= 60) {
                at = Math.floor(at * 3 / 2);
                desc.attackerAbility = attacker.ability;
            }
            if (defender.hasAbility("Multiscale") && !hit && defender.curHP() === defender.maxHP()) {
                at = Math.floor(at / 2);
                desc.defenderAbility = defender.ability;
            }
            // Adaptability scales the stat, then still gets ordinary STAB.
            if (attacker.hasAbility("Adaptability") && attacker.hasType(move.type)) {
                at = Math.floor(at * 4 / 3);
                desc.attackerAbility = attacker.ability;
            }
            if (move.category === "Physical" && attacker.hasStatus("brn") && !attacker.hasAbility("Guts")) {
                at = Math.floor(at / 2);
                desc.isBurned = true;
            }
            return at;
        },
        defenseMods({defender, move, field, desc}, df) {
            const special = move.category === "Special";
            // 0x9b8bbc and 0x9b8c00 test different evolution sentinels.
            const evolution = defender.species.gaiaEvolution;
            const eligible = evolution === undefined ? defender.species.nfe : evolution && (!special || evolution !== 254);
            if ((special && defender.hasItem("Assault Vest")) || (defender.hasItem("Eviolite") && eligible)) {
                df *= 2;
                desc.defenderItem = defender.item;
            }
            if (special && defender.hasType("Rock") && field.hasWeather("Sand")) {
                df = Math.floor(df * 3 / 2);
                desc.weather = field.weather;
            }
            return df;
        },
        baseDamage({move, field}, damage) {
            // Gaia 0x3f484 compares target bytes 0x08 and 0x32, not 0x20.
            if (field.gameType !== "Singles" && move.target === "allAdjacentFoes") {
                return damage - Math.floor(damage / 4);
            }
            return damage;
        },
        finalMods({attacker, defender, desc, field}, roll) {
            const last = field.isTrickRoom ? attacker.stats.spe > defender.stats.spe : attacker.stats.spe < defender.stats.spe;
            if (attacker.hasAbility("Analytic") && last) {
                desc.attackerAbility = attacker.ability;
                return Math.floor(roll * 13 / 10);
            }
            return roll;
        }
    }
});
