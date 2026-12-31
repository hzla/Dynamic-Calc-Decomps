"use strict";
var __read = (this && this.__read) || function (o, n) {
    var m = typeof Symbol === "function" && o[Symbol.iterator];
    if (!m) return o;
    var i = m.call(o), r, ar = [], e;
    try {
        while ((n === void 0 || n-- > 0) && !(r = i.next()).done) ar.push(r.value);
    }
    catch (error) { e = { error: error }; }
    finally {
        try {
            if (r && !r.done && (m = i["return"])) m.call(i);
        }
        finally { if (e) throw e.error; }
    }
    return ar;
};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
exports.__esModule = true;

var items_1 = require("../items");
var result_1 = require("../result");
var util_1 = require("./util");
var advProfiles = require("./romhacks");
var advHooks = require("./romhacks/helpers");
var ADV_SPECIAL_TYPES = ['Water', 'Grass', 'Fire', 'Ice', 'Electric', 'Psychic', 'Dragon', 'Dark', 'Fairy'];
function isFireRedDeluxeWeatherBall(move) {
    return typeof TITLE === 'string' &&
        ['Fire Red Deluxe Hard Mode', 'Fire Red Deluxe Normal Mode'].includes(TITLE) &&
        move.named('Weather Ball', 'Weather Ball (Water)', 'Weather Ball (Fire)');
}
function shouldUsePhysSpecSplitADV() {
    if (typeof settings !== 'undefined' && settings && typeof settings.physSpecSplit !== 'undefined') {
        return !!settings.physSpecSplit;
    }
    return typeof settings !== 'undefined' && settings && settings.damageGen >= 4;
}
function getTypeBasedCategoryADV(move) {
    if (move.type === '???') {
        return move.category || 'Physical';
    }
    return ADV_SPECIAL_TYPES.includes(move.type) ? 'Special' : 'Physical';
}
function applyMoveCategoryADV(move) {
    if (move.category === 'Status') {
        return;
    }
    if (!shouldUsePhysSpecSplitADV()) {
        move.category = getTypeBasedCategoryADV(move);
    }
}
function calculateADV(gen, attacker, defender, move, field) {
    var _a;
    (0, util_1.applyBeatUpTitleOverride)(move, typeof TITLE === "string" ? TITLE : "");
    (0, util_1.checkAirLock)(attacker, field);
    (0, util_1.checkAirLock)(defender, field);
    (0, util_1.checkForecast)(attacker, field.weather);
    (0, util_1.checkForecast)(defender, field.weather);
    (0, util_1.checkIntimidate)(gen, attacker, defender);
    (0, util_1.checkIntimidate)(gen, defender, attacker);
    attacker.stats.spe = (0, util_1.getFinalSpeed)(gen, attacker, field, field.attackerSide);
    defender.stats.spe = (0, util_1.getFinalSpeed)(gen, defender, field, field.defenderSide);
    var desc = {
        attackerName: attacker.name,
        moveName: move.name,
        defenderName: defender.name
    };
    var result = new result_1.Result(gen, attacker, defender, move, field, 0, desc);
    if (move.category === 'Status' && !move.named('Nature Power')) {
        return result;
    }
    if (field.defenderSide.isProtected) {
        desc.isProtected = true;
        return result;
    }
    if (move.named('Beat Up') && Array.isArray(move.beatUpParty)) {
        if (move.hits > 1)
            desc.hits = move.hits;
        result.damage = (0, util_1.calculateLegacyBeatUpDamage)(gen, move, defender);
        return result;
    }
    if (move.name === 'Pain Split') {
        var average = Math.floor((attacker.curHP() + defender.curHP()) / 2);
        var damage_1 = Math.max(0, defender.curHP() - average);
        result.damage = damage_1;
        return result;
    }
    var deluxeWeatherBall = isFireRedDeluxeWeatherBall(move);
    if (move.named('Weather Ball') || deluxeWeatherBall) {
        move.type =
            field.hasWeather('Sun') ? 'Fire'
                : field.hasWeather('Rain') ? 'Water'
                    : field.hasWeather('Sand') ? 'Rock'
                        : field.hasWeather('Hail') ? 'Ice'
                            : deluxeWeatherBall ? move.type : 'Normal';
        move.category = move.type === 'Rock' || (deluxeWeatherBall && move.type === 'Normal') ? 'Physical' : 'Special';
        desc.weather = field.weather;
        desc.moveType = move.type;
        desc.moveBP = move.bp;
    }
    else if (move.named('Brick Break')) {
        field.defenderSide.isReflect = false;
        field.defenderSide.isLightScreen = false;
    }
    // The data generation may differ from the engine (Gaia uses Gen 8 data).
    var profile = advProfiles.getMechanicsProfile(typeof TITLE === "string" ? TITLE : "", 3);
    var ctx = { profile, attacker, defender, field, move, desc, state: {} };
    advHooks.runHooks(profile, "afterMoveType", ctx);
    var typeEffectivenessPrecedenceRules = ctx.state.typeOrder || [
        'Normal',
        'Fire',
        'Water',
        'Electric',
        'Grass',
        'Ice',
        'Fighting',
        'Poison',
        'Ground',
        'Flying',
        'Psychic',
        'Bug',
        'Rock',
        'Ghost',
        'Dragon',
        'Dark',
        'Steel',
    ];
    var firstDefenderType = defender.types[0];
    var secondDefenderType = defender.types[1];
    if (secondDefenderType && firstDefenderType !== secondDefenderType) {
        var firstTypePrecedence = typeEffectivenessPrecedenceRules.indexOf(firstDefenderType);
        var secondTypePrecedence = typeEffectivenessPrecedenceRules.indexOf(secondDefenderType);
        if (firstTypePrecedence > secondTypePrecedence) {
            _a = __read([secondDefenderType, firstDefenderType], 2), firstDefenderType = _a[0], secondDefenderType = _a[1];
        }
    }
    var revealed = field.defenderSide.isForesight || ctx.state.scrappy;
    var type1Effectiveness = (0, util_1.getMoveEffectiveness)(gen, move, firstDefenderType, revealed, false, false, false, false, false, null, ctx);
    var type2Effectiveness = secondDefenderType
        ? (0, util_1.getMoveEffectiveness)(gen, move, secondDefenderType, revealed, false, false, false, false, false, null, ctx)
        : 1;
    var typeEffectiveness = type1Effectiveness * type2Effectiveness;
    if (typeEffectiveness === 0) {
        return result;
    }
    if ((defender.hasAbility('Flash Fire') && move.hasType('Fire')) ||
        (defender.hasAbility('Levitate') && move.hasType('Ground')) ||
        (defender.hasAbility('Volt Absorb') && move.hasType('Electric')) ||
        (defender.hasAbility('Water Absorb') && move.hasType('Water')) ||
        (defender.hasAbility('Wonder Guard') && !move.hasType('???') && typeEffectiveness <= 1) ||
        (defender.hasAbility('Soundproof') && move.flags.sound)) {
        desc.defenderAbility = defender.ability;
        return result;
    }
    desc.HPEVs = (0, util_1.getStatDescriptionText)(gen, defender, 'hp');
    var fixedDamage = (0, util_1.handleFixedDamageMoves)(attacker, move);
    if (fixedDamage) {
        result.damage = fixedDamage;
        return result;
    }
    if (move.hits > 1) {
        desc.hits = move.hits;
    }
    var computeDamageArray = function (hitCount) {
        if (hitCount === void 0) { hitCount = 0; }
        var bp = calculateBasePowerADV(attacker, defender, move, desc, hitCount + 1);
        if (bp === 0) {
            return null;
        }
        bp = calculateBPModsADV(attacker, move, desc, bp);
        var isCritical = move.isCrit && !defender.hasAbility('Battle Armor', 'Shell Armor');
        ctx.hit = hitCount;
        ctx.isCritical = isCritical;
        bp = ctx.state.bp = advHooks.applyValueHooks(profile, "moveBasePower", ctx, bp);
        var at = calculateAttackADV(gen, attacker, defender, move, desc, isCritical, field, ctx);
        var df = calculateDefenseADV(gen, defender, move, desc, isCritical, field, ctx);
        var lv = attacker.level;

        var baseDamage = Math.floor(Math.floor((Math.floor((2 * lv) / 5 + 2) * at * bp) / df) / 50);
        baseDamage = calculateFinalModsADV(baseDamage, attacker, move, field, desc, isCritical, gen, ctx);
        baseDamage = Math.floor(baseDamage * type1Effectiveness);
        baseDamage = Math.floor(baseDamage * type2Effectiveness);
        var damage = [];
        for (var i = 85; i <= 100; i++) {
            var roll = Math.floor((baseDamage * i) / 100);
            if (profile.hooks.finalMods.length) roll = advHooks.applyValueHooks(profile, "finalMods", ctx, roll);
            damage[i - 85] = Math.max(1, roll);
        }
        return { damage: damage };
    };
    var hitResult = computeDamageArray(0);
    if (!hitResult) {
        return result;
    }
    var damage = hitResult.damage;
    result.damage = damage;
    if (move.timesUsed > 1 || move.hits > 1) {
        var origDefBoost = desc.defenseBoost;
        var origAtkBoost = desc.attackBoost;
        var numAttacks = 1;
        if (move.dropsStats && move.timesUsed > 1) {
            desc.moveTurns = "over ".concat(move.timesUsed, " turns");
            numAttacks = move.timesUsed;
        }
        else {
            numAttacks = move.hits;
        }
        var usedItems = [false, false];
        var damageMatrix = [damage];
        for (var times = 1; times < numAttacks; times++) {
            usedItems = (0, util_1.checkMultihitBoost)(gen, attacker, defender, move, field, desc, usedItems[0], usedItems[1]);
            var nextHit = computeDamageArray(times);
            if (!nextHit) {
                break;
            }
            damageMatrix[times] = nextHit.damage;
        }
        result.damage = damageMatrix;
        desc.defenseBoost = origDefBoost;
        desc.attackBoost = origAtkBoost;
    }
    return result;
}
exports.calculateADV = calculateADV;
function calculateBasePowerADV(attacker, defender, move, desc, hit) {
    if (hit === void 0) { hit = 1; }
    var bp = move.bp;
    switch (move.name) {
        case 'Flail':
        case 'Reversal':
            var p = Math.floor((48 * attacker.curHP()) / attacker.maxHP());
            bp = p <= 1 ? 200 : p <= 4 ? 150 : p <= 9 ? 100 : p <= 16 ? 80 : p <= 32 ? 40 : 20;
            desc.moveBP = bp;
            break;
        case 'Eruption':
        case 'Water Spout':
            bp = Math.max(1, Math.floor((150 * attacker.curHP()) / attacker.maxHP()));
            desc.moveBP = bp;
            break;
        case 'Low Kick':
            var w = defender.weightkg;
            bp = w >= 200 ? 120 : w >= 100 ? 100 : w >= 50 ? 80 : w >= 25 ? 60 : w >= 10 ? 40 : 20;
            desc.moveBP = bp;
            break;
        case 'Facade':
            if (attacker.hasStatus('par', 'psn', 'tox', 'brn')) {
                bp = move.bp * 2;
                desc.moveBP = bp;
            }
            break;
        case 'Nature Power':
            move.category = 'Physical';
            bp = 60;
            desc.moveName = 'Swift';
            break;
        case 'Triple Kick':
            bp = hit * 10;
            desc.moveBP = move.hits === 2 ? 30 : move.hits === 3 ? 60 : 10;
            break;
        default:
            bp = move.bp;
    }
    return bp;
}
exports.calculateBasePowerADV = calculateBasePowerADV;
function calculateBPModsADV(attacker, move, desc, basePower) {
    if (attacker.curHP() <= attacker.maxHP() / 3 &&
        ((attacker.hasAbility('Overgrow') && move.hasType('Grass')) ||
            (attacker.hasAbility('Blaze') && move.hasType('Fire')) ||
            (attacker.hasAbility('Torrent') && move.hasType('Water')) ||
            (attacker.hasAbility('Swarm') && move.hasType('Bug')))) {
        basePower = Math.floor(basePower * 1.5);
        desc.attackerAbility = attacker.ability;
    }
    return basePower;
}
exports.calculateBPModsADV = calculateBPModsADV;
function calculateAttackADV(gen, attacker, defender, move, desc, isCritical, field, ctx) {
    if (isCritical === void 0) { isCritical = false; }
    applyMoveCategoryADV(move);
    var isPhysical = move.category === 'Physical';
    var attackStat = isPhysical ? 'atk' : 'spa';
    desc.attackEVs = (0, util_1.getStatDescriptionText)(gen, attacker, attackStat, attacker.nature);
    var at = attacker.rawStats[attackStat];
    if (ctx?.state.attackScale) at = Math.floor(at * ctx.state.attackScale);
    if (field.attackerSide.isBadgeAtk) {
        if (isPhysical) {
            at = Math.floor(at * 1.1);
            desc.isBadgeAtk = true;
        }
    }
    if (field.attackerSide.isBadgeSpec) {
        if (!isPhysical) {
            at = Math.floor(at * 1.1);
            desc.isBadgeSpec = true;
        }
    }
    if (isPhysical && attacker.hasAbility('Huge Power', 'Pure Power')) {
        at *= 2;
        desc.attackerAbility = attacker.ability;
    }
    var typeItems = ctx?.profile.typeItems;
    var boost = typeItems?.[attacker.item];
    if (boost && move.hasType(boost[0])) {
        at = Math.floor(at * (100 + boost[1]) / 100);
        desc.attackerItem = attacker.item;
    }
    else if (!typeItems && !attacker.hasItem('Sea Incense') && move.hasType((0, items_1.getItemBoostType)(attacker.item))) {
        if (TITLE == "Autumn Red" || TITLE.includes("Colors")) {
           at = Math.floor(at * 1.2);
        } else {
           at = Math.floor(at * 1.1); 
        }
        
        desc.attackerItem = attacker.item;
    }
    else if (attacker.hasItem('Sea Incense') && move.hasType('Water')) {
        at = Math.floor(at * 1.05);
        desc.attackerItem = attacker.item;
    }
    else if ((isPhysical && attacker.hasItem('Choice Band')) || (!isPhysical && attacker.hasItem('Choice Specs')) ||
        (!isPhysical && attacker.hasItem('Soul Dew') && attacker.named('Latios', 'Latias'))) {
        at = Math.floor(at * 1.5);
        desc.attackerItem = attacker.item;
    }
    else if ((!isPhysical && attacker.hasItem('Deep Sea Tooth') && attacker.named('Clamperl')) ||
        (!isPhysical && attacker.hasItem('Light Ball') && attacker.named('Pikachu')) ||
        (isPhysical && attacker.hasItem('Thick Club') && attacker.named('Cubone', 'Marowak'))) {
        at *= 2;
        desc.attackerItem = attacker.item;
    }
    if (defender.hasAbility('Thick Fat') && (move.hasType('Fire', 'Ice'))) {
        at = Math.floor(at / 2);
        desc.defenderAbility = defender.ability;
    }
    if ((isPhysical &&
        (attacker.hasAbility('Hustle') || (attacker.hasAbility('Guts') && attacker.status))) ||
        (!isPhysical && attacker.abilityOn && attacker.hasAbility('Plus', 'Minus'))) {
        at = Math.floor(at * 1.5);
        desc.attackerAbility = attacker.ability;
    }
    var attackBoost = attacker.boosts[attackStat];
    if (ctx) at = advHooks.applyValueHooks(ctx.profile, "attackMods", ctx, at);
    if (attackBoost > 0 || (!isCritical && attackBoost < 0)) {
        at = (0, util_1.getModifiedStat)(at, attackBoost);
        desc.attackBoost = attackBoost;
    }
    return at;
}
exports.calculateAttackADV = calculateAttackADV;
function calculateDefenseADV(gen, defender, move, desc, isCritical, field, ctx) {
    if (isCritical === void 0) { isCritical = false; }
    var isPhysical = move.category === 'Physical';
    var defenseStat = isPhysical ? 'def' : 'spd';
    desc.defenseEVs = (0, util_1.getStatDescriptionText)(gen, defender, defenseStat, defender.nature);
    var df = defender.rawStats[defenseStat];
    if (field.defenderSide.isBadgeSpec) {
        if (!isPhysical) {
            df = Math.floor(df * 1.1);
        }
    }
    if (field.defenderSide.isBadgeDef) {
        if (isPhysical) {
            df = Math.floor(df * 1.1);
        }
    }
    if (!isPhysical && defender.hasItem('Soul Dew') && defender.named('Latios', 'Latias')) {
        df = Math.floor(df * 1.5);
        desc.defenderItem = defender.item;
    }
    else if ((!isPhysical && defender.hasItem('Deep Sea Scale') && defender.named('Clamperl')) ||
        (isPhysical && defender.hasItem('Metal Powder') && defender.named('Ditto'))) {
        df *= 2;
        desc.defenderItem = defender.item;
    }
    if (isPhysical && defender.hasAbility('Marvel Scale') && defender.status) {
        df = Math.floor(df * 1.5);
        desc.defenderAbility = defender.ability;
    }
    if (!ctx?.state.fullExplosionDefense && move.named('Explosion', 'Self-Destruct', 'Misty Explosion')) {
        df = Math.floor(df / 2);
    }
    if (ctx) df = advHooks.applyValueHooks(ctx.profile, "defenseMods", ctx, df);
    var defenseBoost = defender.boosts[defenseStat];
    if (defenseBoost < 0 || (!isCritical && defenseBoost > 0)) {
        df = (0, util_1.getModifiedStat)(df, defenseBoost);
        desc.defenseBoost = defenseBoost;
    }
    return df;
}
exports.calculateDefenseADV = calculateDefenseADV;
function calculateFinalModsADV(baseDamage, attacker, move, field, desc, isCritical, gen, ctx) {
    if (isCritical === void 0) { isCritical = false; }
    var isPhysical = move.category === 'Physical';
    if (!ctx.state.burnAttack && attacker.hasStatus('brn') && isPhysical && !attacker.hasAbility('Guts')) {
        baseDamage = Math.floor(baseDamage / 2);
        desc.isBurned = true;
    }
    var screen = isPhysical ? 'isReflect' : 'isLightScreen';
    if (!isCritical && !ctx.state.ignoreScreens && field.defenderSide[screen]) {
        var doubles = field.gameType !== 'Singles';
        baseDamage = doubles && ctx.state.floorBeforeDoublingScreen
            ? Math.floor(baseDamage / 3) * 2
            : Math.floor(baseDamage * (doubles ? 2 / 3 : 1 / 2));
        desc[screen] = true;
    }
    if (ctx.profile.hooks.baseDamage.length) {
        baseDamage = advHooks.applyValueHooks(ctx.profile, "baseDamage", ctx, baseDamage);
    }
    else if (field.gameType !== 'Singles' && move.target === 'allAdjacentFoes') {
        baseDamage = Math.floor(baseDamage / 2);
    }
    if ((field.hasWeather('Sun') && move.hasType('Fire')) ||
        (field.hasWeather('Rain') && move.hasType('Water'))) {
        baseDamage = Math.floor(baseDamage * 1.5);
        desc.weather = field.weather;
    }
    else if ((field.hasWeather('Sun') && move.hasType('Water')) ||
        (field.hasWeather('Rain') && move.hasType('Fire')) ||
        (move.named('Solar Beam') && field.hasWeather('Rain', 'Sand', 'Hail'))) {
        baseDamage = Math.floor(baseDamage / 2);
        desc.weather = field.weather;
    }
    if (attacker.hasAbility('Flash Fire') && attacker.abilityOn && move.hasType('Fire')) {
        baseDamage = Math.floor(baseDamage * 1.5);
        desc.attackerAbility = 'Flash Fire';
    }
    baseDamage = (isPhysical && !ctx.state.noPhysicalMinimum ? Math.max(1, baseDamage) : baseDamage) + 2;
    if (isCritical) {
        baseDamage = Math.floor(baseDamage * (0, util_1.getCriticalHitMultiplier)(gen));
        desc.isCritical = true;
    }
    // The calculator checkbox supplies a boolean; also accept the legacy API value.
    if (move.named('Pursuit') && (field.defenderSide.isSwitching === true || field.defenderSide.isSwitching === 'out')) {
        baseDamage = Math.floor(baseDamage * 2);
        desc.isSwitching = 'out';
    }
    if ((move.named('Weather Ball') || isFireRedDeluxeWeatherBall(move)) && field.weather) {
        baseDamage *= 2;
        desc.moveBP = move.bp * 2;
    }
    if (field.attackerSide.isHelpingHand) {
        baseDamage = Math.floor(baseDamage * 1.5);
        desc.isHelpingHand = true;
    }
    if (move.hasType.apply(move, __spreadArray([], __read(attacker.types), false))) {
        baseDamage = Math.floor(baseDamage * 1.5);
    }
    return baseDamage;
}
//# sourceMappingURL=gen3.js.map
