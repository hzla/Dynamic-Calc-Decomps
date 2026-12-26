// Render the same pret/pokeplatinum instruction stream used by the move preview.
// Resolve the move here, but leave battle state and random rolls as readable branches.
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory(require("./platinum_ai_script.js"))
    else root.PlatinumAiReference = factory(root.PlatinumAiScript)
})(globalThis, function (script) {
    "use strict"
    const { code, constants: C, labels, moves, tables } = script
    const flags = ["basic", "strong", "expert", "setupFirstTurn", "risky", "damagePriority",
        "batonPass", "doubleEnemy", "checkHp", "weather", "harrassment"]
    const battler = ["the target", "the user", "the target's partner", "the user's partner"]
    const stat = ["HP", "Attack", "Defense", "Speed", "Sp. Atk", "Sp. Def", "accuracy", "evasion"]
    const normalize = name => String(name).toLowerCase().replace(/[^a-z0-9]/g, "")
    const moveIds = new Map(Object.entries(moves).map(([id, move]) => [normalize(move.name), Number(id)]))
    const names = new Map()
    const pretty = key => key.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())
    function nameOf(prefix, value) {
        if (prefix === "MOVE_") return pretty(moves[value]?.name || "move " + value)
        if (!names.has(prefix)) {
            const byId = new Map()
            for (const [key, id] of Object.entries(C)) {
                if (!key.startsWith(prefix) || (prefix === "TYPE_" && key.startsWith("TYPE_MULTI_"))) continue
                if (prefix === "ITEM_" && !Object.hasOwn(script.items, key)) continue
                if (!byId.has(id)) byId.set(id, pretty(key.slice(prefix.length)))
            }
            names.set(prefix, byId)
        }
        return names.get(prefix).get(value) || pretty(prefix) + value
    }

    function moveContext(name, data, replacements) {
        // Hacks can rename a move without changing the slot tested by IfMoveEqualTo.
        const slot = Object.keys(replacements || {}).find(key => replacements[key] === name)
        const id = Number(data.id) || moveIds.get(normalize(slot || name)) ||
            (name === "Drill Run" && Number(data.e_id) === 38 ? C.MOVE_HORN_DRILL : undefined)
        const original = moves[id]
        const effect = Number(data.e_id)
        const power = Number(data.basePower ?? data.bp ?? original?.power)
        // AICmd_FlagMoveDamageScore and AICmd_IfCurrentMoveKills in trainer_ai.c.
        const compare = script.altPowerEffects.includes(effect) || (power > 1 && !script.riskyEffects.includes(effect))
        const type = data.type ? C["TYPE_" + String(data.type).toUpperCase()] : original?.type
        return { id, effect, compare, type }
    }

    // A load writes one scratch register. Keep its meaning until a later load
    // overwrites it; several branches test the same register more than once.
    function load(op, [a, b], prev, move) {
        const who = battler[a]
        switch (op) {
        case "LoadCurrentMoveEffect": return { value: move.effect }
        case "LoadTypeFrom":
            if (a === C.LOAD_MOVE_TYPE) return { value: move.type ?? -1 }
            return { text: battler[a < 4 ? a % 2 : (a % 2 ? 2 : 3)] + "'s " +
                ([2, 3, 8].includes(a) ? "second" : "first") + " type", prefix: "TYPE_" }
        case "FlagMoveDamageScore":
        case "CheckIfHighestDamageWithPartner":
            return move.compare ? { damage: true, partner: op === "CheckIfHighestDamageWithPartner" } :
                { value: C.AI_NO_COMPARISON_MADE }
        case "LoadBattlerAbility": return { text: who + (a === 1 ? "'s ability" : "'s assumed ability"), prefix: "ABILITY_" }
        case "CheckBattlerAbility": return { ability: who + " has " + nameOf("ABILITY_", b) }
        case "FlagBattlerIsType": return { typeTest: who + " is " + nameOf("TYPE_", b) + " type" }
        case "CountAlivePartyBattlers": return { text: "the number of reserves alive for " + who }
        case "LoadCurrentWeather": return { text: "the weather", prefix: "AI_WEATHER_" }
        case "LoadSpikesLayers": return { text: "layers of " + nameOf("SIDE_CONDITION_", b) + " facing " + who }
        case "LoadGender": return { text: who + "'s gender", prefix: "GENDER_" }
        case "LoadIsFirstTurnInBattle": return { boolean: who + " is on its first active turn" }
        case "LoadStockpileCount": return { text: who + "'s Stockpile count" }
        case "LoadBattleType": return { text: "the battle format", prefix: "BATTLE_TYPE_" }
        case "LoadHeldItem": return { text: who + "'s item", prefix: "ITEM_" }
        case "LoadRecycleItem": return { text: who + "'s recyclable item", prefix: "ITEM_" }
        case "LoadHeldItemEffect": return { text: who + "'s held item effect", prefix: "HOLD_EFFECT_" }
        case "LoadFlingPower": return { text: who + "'s Fling power" }
        case "LoadTurnCount": return { text: "the number of completed turns" }
        case "LoadBattlerTurnCount": return { text: who + "'s completed turns on the field" }
        case "DiffStatStages": return { text: who + "'s " + stat[b] + " stage minus the user's" }
        case "SumPositiveStatStages": return { text: who + "'s total positive stat stages" }
        case "LoadBattlerPreviousMove": return { text: who + "'s last move", prefix: "MOVE_" }
        case "LoadPowerOfLoadedMove": return { text: "the power of " + prev.text }
        case "LoadEffectOfLoadedMove": return { text: "the effect of " + prev.text, prefix: "BATTLE_EFFECT_" }
        case "LoadDefenderLastUsedMoveClass": return { text: "the category of the target's last move", prefix: "CLASS_" }
        case "LoadProtectChain": return { text: who + "'s Protect chain" }
        case "LoadCurrentMovePP": return { text: "this move's remaining PP" }
        case "LoadBattlerSpeedRank": return { text: who + "'s Speed rank (0 is fastest)" }
        default: throw new Error("Unknown Platinum AI load: " + op)
        }
    }

    function comparison(op) {
        if (op.endsWith("GreaterThan")) return " > "
        if (op.endsWith("LessThan")) return " < "
        return op.endsWith("NotEqualTo") ? " is not " : " is "
    }

    function loadedTest(op, a, reg) {
        const table = op.endsWith("Table") ? tables[a] : null
        const negate = op.includes("Not")
        if (reg.value !== undefined) {
            return (table ? table.includes(reg.value) : reg.value === a) !== negate
        }
        if (reg.damage) {
            if (a === C.AI_NO_COMPARISON_MADE) return negate
            const subject = (a === C.AI_NOT_HIGHEST_DAMAGE) !== negate ? "another move" : "no other move"
            return subject + (reg.partner ? " from the user or its partner" : "") + " does more damage"
        }
        if (reg.ability) return "the AI " + (negate ? "cannot confirm" : "confirms") + " that " +
            (a === C.AI_HAVE ? reg.ability : reg.ability.replace(" has ", " lacks "))
        if (reg.boolean || reg.typeTest) {
            const text = reg.boolean || reg.typeTest
            return Boolean(a) !== negate ? text : text.replace(" is ", " is not ")
        }
        const format = value => reg.prefix ? nameOf(reg.prefix, value) : value
        if (table) {
            // Assurance compares a hold-effect number to item IDs, not to the berries.
            if (a === "Expert_Assurance_RecoilBerries") return reg.text + " ID is in [" + table.slice(0, -1).join(", ") + "]"
            const values = table.slice(0, -1).map(format)
            return reg.text + (negate ? " is not in " : " is in ") + "[" + values.join(", ") + "]"
        }
        if (op.endsWith("Mask")) return reg.text + (negate ? " excludes " : " includes ") + format(a)
        return reg.text + comparison(op) + format(a)
    }

    function test(op, [a, b, n], reg, move, partner) {
        const who = battler[a]
        if (op.startsWith("IfLoaded") || op === "IfTempEqualTo") return loadedTest(op, a, reg)
        if (op.startsWith("IfHPPercent")) return who + "'s HP" + comparison(op) + b + "%"
        if (op.startsWith("IfStatStage")) return who + "'s " + stat[b] + " stage" + comparison(op) + (n - 6)
        switch (op) {
        case "IfTargetIsPartner": return partner
        case "IfMoveEqualTo": return move.id === a
        case "IfCurrentMoveEffectEqualTo": return move.effect === a
        case "IfMoveEffectivenessEquals": return "the AI's type matchup is " + (a / C.TYPE_MULTI_BASE_DAMAGE) + "x"
        case "IfCurrentMoveKills": return move.compare && "the AI predicts a KO with maximum damage"
        case "IfRandomLessThan": return { chance: a }
        case "IfStatus":
        case "IfNotStatus": {
            const status = b === C.MON_CONDITION_ANY ? "a major status" :
                b === C.MON_CONDITION_FACADE_BOOST ? "poison, burn or paralysis" :
                b === C.MON_CONDITION_ANY_POISON ? "poison or bad poison" : nameOf("MON_CONDITION_", b)
            return who + (op === "IfStatus" ? " has " : " does not have ") + status
        }
        case "IfVolatileStatus":
        case "IfNotVolatileStatus":
        case "IfMoveEffect":
        case "IfNotMoveEffect": return who + (op.includes("Not") ? " is not under " : " is under ") +
            nameOf(op.includes("Volatile") ? "VOLATILE_CONDITION_" : "MOVE_EFFECT_", b)
        case "IfFieldConditionsMask": return nameOf("FIELD_CONDITION_", a) + " is active"
        case "IfSideCondition": return who + "'s side has " + nameOf("SIDE_CONDITION_", b)
        case "IfLevel": return "the user's level is lower than the target's"
        case "IfBattlerUnderEffect": return who + " is under " + (b === C.CHECK_DISABLE ? "Disable" : "Encore")
        case "IfPartyMemberStatus": return who + " has a living reserve with a major status"
        case "IfAnyPartyMemberIsWounded": return who + " has a wounded reserve"
        case "IfAnyPartyMemberUsedPP": return who + " has a reserve with spent PP"
        case "IfHeldItemEqualTo": return who + " holds " + nameOf("ITEM_", b)
        case "IfSpeedCompareEqualTo": return ["the user moves first", "the target moves first", "Speed is tied"][a]
        case "IfCanUseLastResort": return who + " can use Last Resort"
        case "IfMoveKnown":
        case "IfMoveNotKnown": return "the AI " + (op.includes("Not") ? "has not seen " : "knows of ") + nameOf("MOVE_", b) + " on " + who
        case "IfMoveEffectKnown":
        case "IfMoveEffectNotKnown": return "the AI " + (op.includes("Not") ? "has not seen " : "knows of ") +
            "a move with effect " + nameOf("BATTLE_EFFECT_", b) + " on " + who
        case "IfAttackerHasNoDamagingMoves": return "the user has no move with positive base power"
        case "IfTargetIsNotTaunted": return "the target is not taunted"
        case "IfHasSuperEffectiveMove": return "the user has a super effective move"
        case "IfPartyMemberDealsMoreDamage": return "a reserve can deal more damage than the user"
        case "IfBattlerDealsMoreDamage": return who + " can deal more damage than the user"
        case "IfActivatedFlashFire": return who + " has activated Flash Fire"
        case "IfBattlerFainted": return who + " has fainted"
        default: throw new Error("Unknown Platinum AI branch: " + op)
        }
    }

    function opposite(text) {
        if (/ or | and /.test(text)) return null
        if (text.includes(" is not ")) return text.replace(" is not ", " is ")
        if (text.includes(" is ")) return text.replace(" is ", " is not ")
        if (text === "the user moves first") return "the user does not move first"
        return null
    }

    // Collapse consecutive alternatives that share a destination. A random
    // check must remain its own roll, even when two thresholds are identical.
    function branch(condition, yes, no, intern) {
        if (yes === no) return yes
        if (typeof condition === "string" && typeof no?.condition === "string" && yes === no.no &&
            opposite(condition) && !/ or | and /.test(no.condition)) {
            condition = opposite(condition) + " and " + no.condition
            yes = no.yes
            no = no.no
        }
        if (typeof condition === "string" && typeof no?.condition === "string" && yes === no.yes) {
            const group = part => part.includes(" and ") ? "(" + part + ")" : part
            condition = group(condition) + " or " + group(no.condition)
            no = no.no
        }
        if (typeof condition === "string" && typeof yes?.condition === "string" && no === yes.no &&
            !condition.includes(" or ") && !yes.condition.includes(" or ")) {
            condition += " and " + yes.condition
            yes = yes.yes
        }
        const key = JSON.stringify([condition, yes?.id, no?.id])
        const tails = new Set()
        for (let it = yes; it; it = it.after) tails.add(it)
        let after = no
        while (after && !tails.has(after)) after = after.after
        return intern(key, { condition, yes, no, after })
    }

    // Specialize the acyclic scoring routines for one move. Keep shared tails
    // shared, so a check after two branches is displayed only once.
    function compile(move, flag, partner) {
        const memo = new Map()
        const nodes = new Map()
        function intern(key, node) {
            if (!nodes.has(key)) nodes.set(key, { ...node, id: nodes.size + 1 })
            return nodes.get(key)
        }
        function visit(pc, reg) {
            const key = pc + ":" + JSON.stringify(reg)
            if (memo.has(key)) return memo.get(key)
            const [op, args] = code[pc]
            const next = () => visit(pc + 1, reg)
            const jump = () => visit(labels[args[args.length - 1]], reg)
            let node
            if (op === "PopOrEnd") node = null
            else if (op === "GoTo") node = jump()
            else if (op === "AddToMoveScore") {
                const after = next()
                node = intern("score:" + args[0] + ":" + after?.id, { score: args[0], after })
            } else if (!op.startsWith("If")) node = visit(pc + 1, load(op, args, reg, move))
            else {
                const condition = test(op, args, reg, move, partner)
                if (typeof condition === "boolean") node = condition ? jump() : next()
                else {
                    const yes = jump()
                    if (op === "IfLoadedEqualTo") {
                        // Tests of the same register are mutually exclusive. Drop
                        // irrelevant absorptions and the duplicate Levitate case.
                        let end = pc + 1
                        while (code[end][0] === op) end++
                        const miss = code[pc + 1][0] === op && code[pc + 1][1][0] === args[0] ?
                            visit(pc + 2, reg) : next()
                        node = yes === visit(end, reg) ? miss : branch(condition, yes, miss, intern)
                    } else {
                        node = branch(condition, yes, next(), intern)
                    }
                }
            }
            memo.set(key, node)
            return node
        }
        return visit(labels[script.flags[flag]], null)
    }

    function sectionFor(tree) {
        const blocks = []
        const line = (indent, text) => blocks.push({ type: "line", indent, text })
        function render(node, until, depth) {
            const rules = []
            while (node && node !== until) {
                const { score, condition, yes, no, after } = node
                if (score !== undefined) {
                    line(depth, "Score " + (score > 0 ? "+" : "") + score)
                    rules.push({ type: "score", delta: score })
                } else {
                    const invert = yes === after
                    const chance = condition.chance
                    let heading
                    if (chance !== undefined) {
                        const count = invert ? 256 - chance : chance
                        heading = (count * 100 / 256).toFixed(1) + "% chance (" + count + "/256):"
                    } else {
                        const flipped = invert && !condition.includes(" and ") && condition.split(" or ").map(opposite)
                        heading = flipped && flipped.every(Boolean) ? "If " + flipped.join(" and ") + ":" :
                            (invert ? "Unless " : "If ") + condition + ":"
                    }
                    line(depth, heading)
                    const rule = { type: "if", heading, yes: render(invert ? no : yes, after, depth + 1), no: [] }
                    if (!invert && no !== after) {
                        line(depth, "Otherwise:")
                        rule.no = render(no, after, depth + 1)
                    }
                    rules.push(rule)
                }
                node = after
            }
            return rules
        }
        const rules = render(tree, null, 0)
        if (!blocks.length) line(0, "No score change.")
        return { blocks, rules }
    }

    function describeMove(name, data, sections, replacements) {
        const move = moveContext(name, data, replacements)
        const ai = {}
        for (const key of sections) {
            const partner = key === "doubleAlly"
            const index = flags.indexOf(partner ? "doubleEnemy" : key)
            ai[key] = sectionFor(compile(move, index, partner))
        }
        return { effectId: move.effect, ai }
    }

    return { describeMove, flags }
})
