function getGen4Phase2MoveTableName(moveName) {
    if (!moveName) {
        return moveName
    }
    if (/^(HP|Hidden Power)\s+\w+$/.test(moveName)) {
        // Only the short names are separate ROM moves in Kaizo. Long names
        // are generated Hidden Power aliases, not evidence of a fixed BP.
        if (moveName.startsWith("HP ") && typeof TITLE === "string" && isPlatinumKaizoTitle(TITLE) &&
            getGen4Phase2MoveSources(false).some(source => source[moveName]?.e_id === 0)) {
            return moveName
        }
        return "Hidden Power"
    }
    if (moveName == "HP") {
        return "Hidden Power"
    }
    if (moveName == "Sonicboom") {
        return "Sonic Boom"
    }
    return moveName
}

function getGen4Phase2MoveSources(includeCalcMoves = true) {
    var sources = []
    if (typeof jsonMoves !== "undefined" && jsonMoves) {
        sources.push(jsonMoves)
    }
    if (typeof backup_moves !== "undefined" && backup_moves) {
        sources.push(backup_moves)
    }
    if (includeCalcMoves && typeof moves !== "undefined" && moves) {
        sources.push(moves)
    }

    return sources
}

function getGen4Phase2MoveData(moveName, includeCalcMoves = true) {
    var tableName = getGen4Phase2MoveTableName(moveName)
    var sources = getGen4Phase2MoveSources(includeCalcMoves)

    for (var i = 0; i < sources.length; i++) {
        var source = sources[i]
        if (source[tableName]) {
            return source[tableName]
        }
        if (source[moveName]) {
            return source[moveName]
        }
    }

    return null
}

function getGen4Phase2MovePower(moveName, includeCalcMoves = true) {
    var move = getGen4Phase2MoveData(moveName, includeCalcMoves)
    if (!move) {
        return NaN
    }
    for (const power of [move.romPower, move.bp, move.basePower, move.power]) {
        if (typeof power === "number" || (typeof power === "string" && power.trim())) {
            const value = Number(power)
            if (Number.isFinite(value)) return value
        }
    }
    return NaN
}

var GEN4_PHASE2_SOURCE_POWER_ONE_MOVES = [
    "Bide",
    "Counter",
    "Crush Grip",
    "Dragon Rage",
    "Endeavor",
    "Fissure",
    "Flail",
    "Fling",
    "Frustration",
    "Grass Knot",
    "Guillotine",
    "Gyro Ball",
    "Hidden Power",
    "Horn Drill",
    "Low Kick",
    "Magnitude",
    "Metal Burst",
    "Mirror Coat",
    "Natural Gift",
    "Night Shade",
    "Present",
    "Psywave",
    "Punishment",
    "Return",
    "Reversal",
    "Seismic Toss",
    "Sheer Cold",
    "SonicBoom",
    "Sonic Boom",
    "Spit Up",
    "Super Fang",
    "Trump Card",
    "Wring Out"
]

function isGen4Phase2IgnoredMove(moveName) {
    if (!moveName || moveName === "-" || moveName === "(No Move)") return true
    // Cartridge eligibility uses the ROM's table, not UI overrides such as Return's power.
    const tablePower = getGen4Phase2MovePower(moveName, false)
    return Number.isFinite(tablePower)
        ? tablePower === 1
        : GEN4_PHASE2_SOURCE_POWER_ONE_MOVES.includes(getGen4Phase2MoveTableName(moveName))
}

function getGen4PlateType(item) {
    return item && item.endsWith(" Plate") ? calc.getItemBoostType(item) || "Normal" : "Normal"
}

function getGen4ReserveMoveType(name, reserve, defender, field) {
    if (!name || name === "-" || name === "(No Move)" || name === "Struggle") return null
    if (reserve.ability === "Normalize") return "Normal"
    if (name === "Judgment") return getGen4PlateType(reserve.item)
    if (name === "Weather Ball") {
        if (defender.hasAbility("Air Lock", "Cloud Nine")) return "Normal"
        const types = { Sun: "Fire", Hail: "Ice", Rain: "Water", Sand: "Rock" }
        return types[field.weather] || "Normal"
    }
    if (name === "Natural Gift") {
        if (TITLE === "Platinum Kaizo Nightmare" && reserve.item === "RageCandyBar") return "Normal"
        return calc.getNaturalGift(calc.Generations.get(4), reserve.item || "").t
    }
    if (name === "Hidden Power" || name === "HP") {
        const ivs = reserve.ivs || {}
        return calc.Stats.getHiddenPower({num: 4}, {
            hp: ivs.hp ?? 31, atk: ivs.at ?? ivs.atk ?? 31, def: ivs.df ?? ivs.def ?? 31,
            spe: ivs.sp ?? ivs.spe ?? 31, spa: ivs.sa ?? ivs.spa ?? 31, spd: ivs.sd ?? ivs.spd ?? 31
        }).type
    }
    const typed = name.match(/^(?:HP|Hidden Power) (\w+)$/)
    return typed ? typed[1] : (moves[name] || getGen4Phase2MoveData(name))?.type
}

function getGen4Matchups(type, defenderTypes, field) {
    const pairs = defenderTypes.map(t => ({ type: t, eff: getTypeChartEffectiveness(type, t, field) }))
    return calc.sortG4TypeMatchups(TITLE, type, pairs)
}

function getGen4MatchupScore(type, defenderTypes, field) {
    return getGen4Matchups(type, defenderTypes, field).reduce((score, pair) => Math.floor(score * pair.eff), 40)
}

function gen4HasSuperEffectiveFlag(type, matchups, scrappy, grounded) {
    // CalcEffectiveness checks the flag, not the final multiplier. An immunity
    // clears earlier flags, but a later weakness can set the flag again.
    let flag = 0
    for (const {type: defense, eff} of matchups) {
        if (eff === 0) {
            if (grounded && type === "Ground" && defense === "Flying") continue
            if (scrappy && defense === "Ghost" && (type === "Normal" || type === "Fighting")) continue
            flag = 0
        } else if (eff === 2) {
            flag++
        } else if (eff === 0.5) {
            flag--
        }
    }
    return flag > 0
}

function isGen4SuperEffectiveMove(name, reserve, defender, types, field) {
    const type = getGen4ReserveMoveType(name, reserve, defender, field)
    if (!type) return false
    const grounded = field.isGravity || (defender.hasItem("Iron Ball") && !defender.hasAbility("Klutz")) ||
        name === "Thousand Arrows"
    if (type === "Ground" && !grounded && calc.hasLevitateEffect(defender.ability) &&
        !["Mold Breaker", "Teravolt", "Turboblaze"].includes(reserve.ability)) return false
    return gen4HasSuperEffectiveFlag(type, getGen4Matchups(type, types, field), reserve.ability === "Scrappy", grounded)
}
function getGen4TrainerPreviewDataId(setId) {
    if (typeof getTrainerPreviewDataId === "function") {
        return getTrainerPreviewDataId(setId)
    }
    return typeof setId === "string" ? setId.split("[")[0] : ""
}

function getGen4CurrentOpposingDataId() {
    var selected = $('#p2 input.set-selector').val()
    if (selected) return getGen4TrainerPreviewDataId(selected)
    if (typeof getOpposingFaintDataId === "function") {
        return getOpposingFaintDataId()
    }

    var currentSet = ""
    var opposingSelector = $(".set-selector.opposing")
    if (opposingSelector.length) {
        currentSet = opposingSelector.last().val()
    }
    currentSet = currentSet || $("input.opposing").val() || ""
    return getGen4TrainerPreviewDataId(currentSet)
}

function isGen4TrainerPreviewFainted(setId, dataId) {
    if (typeof fainted === "undefined" || !Array.isArray(fainted)) {
        return false
    }
    return fainted.includes(dataId) || fainted.includes(setId)
}

function getGen4TrainerPreviewPartyIndex(setId, fallbackIndex) {
    if (typeof setId !== "string") {
        return fallbackIndex
    }

    var match = setId.match(/\[(\d+)\]\s*$/)
    if (!match) {
        return fallbackIndex
    }

    return parseInt(match[1])
}

function getGen4TrainerPoksInPartyOrder(trainerPoks) {
    return trainerPoks.map(function(setId, originalIndex) {
        return {
            setId: setId,
            originalIndex: originalIndex,
            partyIndex: getGen4TrainerPreviewPartyIndex(setId, originalIndex)
        }
    }).sort(function(a, b) {
        if (a.partyIndex === b.partyIndex) {
            return a.originalIndex - b.originalIndex
        }
        return a.partyIndex - b.partyIndex
    }).map(function(entry) {
        return entry.setId
    })
}

function gen4AiU8(value) {
    return Number(value) & 0xFF
}

function gen4AiDivide(dividend, divisor) {
    if (dividend == 0) {
        return dividend
    }

    var signedFloor = dividend < 0 ? -1 : 1
    var quotient = dividend < 0 ? Math.ceil(dividend / divisor) : Math.floor(dividend / divisor)
    return quotient == 0 ? signedFloor : quotient
}

function gen4AiApplyEffectiveness(score, effectiveness) {
    if (effectiveness == 0) {
        return 0
    }
    if (effectiveness == 0.5) {
        return gen4AiDivide(score * 5, 10)
    }
    if (effectiveness == 2) {
        return gen4AiDivide(score * 20, 10)
    }
    return score
}

function hasGen4Phase2BaseDamage(result) {
    var desc = result && result.rawDesc ? result.rawDesc : null
    return Boolean(desc && Number.isFinite(desc.g4Phase2BaseDamage))
}

function getGen4Phase2DamageScore(result) {
    var desc = result && result.rawDesc ? result.rawDesc : null
    if (desc && Number.isFinite(desc.g4Phase2Score)) {
        return desc.g4Phase2Score
    }

    if (hasGen4Phase2BaseDamage(result)) {
        var score = gen4AiU8(desc.g4Phase2BaseDamage)

        if (desc.g4Phase2StabMod == 2) {
            score *= 2
        } else if (desc.g4Phase2StabMod == 1.5) {
            score = Math.floor(score * 15 / 10)
        }

        score = gen4AiApplyEffectiveness(score, desc.g4Phase2Type1Effectiveness)
        score = gen4AiApplyEffectiveness(score, desc.g4Phase2Type2Effectiveness)

        if (desc.g4Phase2FilterMod == 0.75) {
            score = gen4AiDivide(score * 3, 4)
        }
        if (desc.g4Phase2ExpertBeltMod && desc.g4Phase2ExpertBeltMod != 1) {
            score = Math.floor(score * desc.g4Phase2ExpertBeltMod)
        }
        if (desc.g4Phase2TintedMod && desc.g4Phase2TintedMod != 1) {
            score = Math.floor(score * desc.g4Phase2TintedMod)
        }
        if (desc.g4Phase2BerryMod && desc.g4Phase2BerryMod != 1) {
            score = Math.floor(score * desc.g4Phase2BerryMod)
        }

        return gen4AiU8(score)
    }

    if (!result) {
        return 0
    }
    if (typeof result.damage === 'number') {
        return gen4AiU8(result.damage)
    }
    return gen4AiU8(result.damage[result.damage.length - 1])
}

function prepareGen4PostKOMove(move, name, reserveItem) {
    const table = getGen4Phase2MoveData(name)
    const power = getGen4Phase2MovePower(name)
    const overrides = {...move.overrides}
    if (Number.isFinite(power)) move.bp = overrides.basePower = power
    for (const key of ["type", "category", "target"]) {
        if (typeof table?.[key] === "string") overrides[key] = table[key]
    }
    // The replacement for Skull Bash shares Solar Beam's normalized ID,
    // but only the original Solar Beam is weakened by adverse weather.
    if (name === "Solar-Beam" && isPlatinumKaizoTitle(TITLE)) overrides.name = name
    if (name === "Judgment") overrides.g4Phase2ReserveItem = reserveItem || ""
    move.overrides = overrides
}

function getGen4ReserveScore(reserve, carry, player, field, dedicated) {
    // Score the reserve's moves with the fainted battler's stats, ability and item.
    const attacker = createPokemon($("#p2"), reserve.moves, true)
    attacker.originalCurHP = 1
    let results
    if (dedicated) {
        const defender = getDefensiveMoveTypeOverridePokemon(player, $("#p1"))
        const swapped = field.clone().swap()
        results = attacker.moves.map((move, index) => {
            const name = reserve.moves[index]
            if (isGen4Phase2IgnoredMove(name)) return null
            prepareGen4PostKOMove(move, name, reserve.item)
            return calc.calculate(settings.damageGen, attacker, defender, move, swapped)
        })
    } else {
        // Other damage profiles still use the regular battle engine.
        if (attacker.ability === "Reckless") attacker.ability = "Minus"
        if (attacker.item === "Life Orb") attacker.item = "Leftovers"
        for (const move of attacker.moves) {
            if (move.named("Judgment")) {
                move.overrides = {...move.overrides, g4Phase2ReserveItem: reserve.item || ""}
            }
        }
        results = calculateAllMoves(settings.damageGen, player, field, attacker, field.clone().swap(), false)[1]
    }

    const first = reserve.moves[0]
    let highest = isGen4Phase2IgnoredMove(first) ? carry : 0
    let best = highest ? first : ""
    results.forEach((result, index) => {
        const name = reserve.moves[index]
        if (!result || isGen4Phase2IgnoredMove(name)) return
        let score = getGen4Phase2DamageScore(result)
        if (!dedicated && !hasGen4Phase2BaseDamage(result)) {
            const moveName = result.move.name
            if (["Avalanche", "Payback", "Assurance"].includes(moveName) &&
                result.attacker.rawStats.spe < result.defender.rawStats.spe) score /= 2
            if (moves[moveName]?.multihit) score = Math.floor(score / 3)
        }
        if (score > highest) {
            highest = score
            best = name
        }
    })
    return [highest, best]
}

function get_next_in_g4() {
    if (typeof CURRENT_TRAINER_POKS === "undefined") return
    const player = createPokemon($("#p1"))
    const field = createField()
    const types = [...new Set(player.types.filter(Boolean))]
    const current = getGen4CurrentOpposingDataId()
    const dedicated = settings.damageGen == 4 && calc.usesDPPPostKO(getMechanicsProfile(TITLE, 4))
    const phase1 = []
    const phase2 = []
    const teams = new Map()

    const party = getGen4TrainerPoksInPartyOrder(CURRENT_TRAINER_POKS)
    party.forEach((id, index) => {
        const dataId = getGen4TrainerPreviewDataId(id)
        const species = dataId.split(" (")[0]
        const setName = dataId.slice(species.length + 2, -1)
        const reserve = SETDEX_BW[species]?.[setName]
        if (!pokedex[species] || !reserve?.moves) return
        const slot = getGen4TrainerPreviewPartyIndex(id, index)
        const base = pokedex[species].baseSpecies
        const yieldPerLevel = expYields[cleanString(species)] ??
            (isPlatinumKaizoTitle(TITLE) && base ? expYields[cleanString(base)] : undefined)
        const exp = Math.floor(Math.floor(yieldPerLevel * reserve.level / 7) * 1.5)
        const eligible = dataId !== current && !isGen4TrainerPreviewFainted(id, dataId)
        const teamId = typeof opposingPreviewState !== "undefined" && opposingPreviewState.mode === "partner"
            ? getOpposingPreviewTeamIndex(id) : reserve.tr_id
        if (!teams.has(teamId)) teams.set(teamId, {carry: Infinity, first: null})
        const team = teams.get(teamId)

        const [type1, type2 = type1] = reserve.ability === "Multitype"
            ? [getGen4PlateType(reserve.item)] : pokedex[species].types
        const score = gen4AiU8(getGen4MatchupScore(type1, types, field) + getGen4MatchupScore(type2 || type1, types, field))
        const se = score && reserve.moves.find(name => isGen4SuperEffectiveMove(name, reserve, player, types, field))
        if (se) {
            phase1.push([id, 0, se, slot, reserve.moves, score / 40, "", "", exp, score])
            if (eligible) team.carry = 0
        } else {
            if (eligible) {
                // Phase 1 eliminates the highest score each pass. If it runs out
                // of candidates, the last u8 score is the minimum, including zero.
                team.carry = Math.min(team.carry, score)
                if (!team.first) team.first = id
            }
            phase2.push({id, slot, reserve, team, exp})
        }
    })

    const previous = calcingForSwitchIns
    let other
    try {
        calcingForSwitchIns = true
        other = phase2.map(({id, slot, reserve, team, exp}) => {
            // A skipped first move leaves the previous score in the ROM's register.
            const carry = team.first === id ? team.carry : 0
            const [score, best] = getGen4ReserveScore(reserve, carry, player, field, dedicated)
            return [id, 0, "", slot, reserve.moves, score, best, "", exp, null]
        })
    } finally {
        calcingForSwitchIns = previous
    }
    if (settings.noSwitch) return phase1.concat(other).sort(sort_trpoks_g4)
    return phase1.sort(sort_trpoks_g4).concat(other.sort(sort_trpoks_g4))
}

function sort_trpoks_g4(a, b) {
    return (!settings.noSwitch && b[5] - a[5]) || a[3] - b[3]
}
