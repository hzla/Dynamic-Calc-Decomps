const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { SPECIES } = require('../calc/data/species');
const { MOVES } = require('../calc/data/moves');
const { ABILITIES } = require('../calc/data/abilities');
const { ITEMS } = require('../calc/data/items');

const [checkout, output = path.join(__dirname, '../backups/emeraldblitz.js')] = process.argv.slice(2);
assert(checkout, 'Usage: node scripts/update_emerald_blitz_from_source.cjs <EmeraldBlitz checkout> [output]');
const read = file => fs.readFileSync(path.join(checkout, file), 'utf8');
const id = name => name.normalize('NFKD').replace(/[^a-z\d]/gi, '').toLowerCase();
const title = symbol => symbol.toLowerCase().replace(/(^|_)([a-z])/g, (_, sep, letter) => (sep && ' ') + letter.toUpperCase());
const names = values => new Map(values.map(name => [id(name), name]));
const speciesNames = names(Object.keys(SPECIES[8]));
const moveNames = names(Object.keys(MOVES[9]));
const abilityNames = names(ABILITIES[9]);
const itemNames = names(ITEMS[9]);
const extraForms = {
    Tatsugiri: ['Tatsugiri-Droopy', 'Tatsugiri-Stretchy'],
    Deerling: ['Deerling-Summer', 'Deerling-Autumn', 'Deerling-Winter'],
    Sawsbuck: ['Sawsbuck-Summer', 'Sawsbuck-Autumn', 'Sawsbuck-Winter'],
};
const extraBaseSpecies = new Map(Object.entries(extraForms).flatMap(([base, forms]) => forms.map(form => [form, base])));
for (const name of extraBaseSpecies.keys()) speciesNames.set(id(name), name);
speciesNames.set('tatsugiricurly', 'Tatsugiri');
speciesNames.set('tatsugiricurlymega', 'Tatsugiri-Mega');
abilityNames.set('asoneicerider', 'As One (Glastrier)');
abilityNames.set('asoneshadowrider', 'As One (Spectrier)');
for (const mask of ['Teal', 'Wellspring', 'Hearthflame', 'Cornerstone']) {
    abilityNames.set(id('Embody Aspect ' + mask + ' Mask'), 'Embody Aspect (' + mask + ')');
}

function preprocess(input, headers) {
    return execFileSync('clang', ['-E', '-P', '-x', 'c', '-I', path.resolve(checkout, 'include'),
        ...headers.flatMap(header => ['-include', header]), '-'], { input, encoding: 'utf8', maxBuffer: 32 << 20 });
}

function number(expression) {
    if (!expression) return 0;
    const min = /^min\(\s*(\d+)\s*,\s*(.+)\)$/.exec(expression);
    if (min) return Math.min(Number(min[1]), number(min[2]));
    assert(/^[0-9a-fx.()+*/<>=!?&|~:% \t-]+$/i.test(expression), 'Unsupported C expression: ' + expression);
    return Math.trunc(Function('return (' + expression + ')')());
}

function types(expression) {
    const names = [];
    const encoded = expression.replace(/TYPE_(\w+)/g, (_, name) => {
        names.push(name === 'MYSTERY' ? '???' : title(name));
        return names.length - 1;
    });
    return (encoded.startsWith('{') ? splitInitializer(encoded.slice(1, -1)) : [encoded])
        .map(value => {
            const name = names[number(value)];
            assert(name, 'Invalid type: ' + expression);
            return name;
        });
}

function splitInitializer(body) {
    // Preprocessor macros can emit multiple fields on one line, or nested initializers.
    const fields = [];
    let depth = 0;
    let start = 0;
    for (const token of body.matchAll(/"(?:\\.|[^"\\])*"|[({\[)}\],]/g)) {
        if ('({['.includes(token[0])) depth++;
        else if (')}]'.includes(token[0])) depth--;
        else if (!depth && token[0] === ',') {
            fields.push(body.slice(start, token.index).trim());
            start = token.index + 1;
        }
    }
    assert(!depth, 'Unbalanced C initializer');
    if (body.slice(start).trim()) fields.push(body.slice(start).trim());
    return fields;
}

function table(file, symbol, headers) {
    const text = preprocess('#include ' + JSON.stringify(path.resolve(checkout, file)),
        ['gba/defines.h', 'metaprogram.h', 'constants/global.h',
        'constants/pokemon.h', ...headers]);
    const start = new RegExp('\\b' + symbol + '\\s*\\[[^\\]]*\\]\\s*=\\s*\\{').exec(text);
    assert(start, 'Missing C table: ' + symbol);
    const body = text.slice(start.index + start[0].length).split(/^};/m)[0];
    const entries = splitInitializer(body);
    assert(entries.length > 500, 'Unexpectedly small C table: ' + symbol);
    return entries.map(entry => {
        const match = /^\[([^\]]+)\]\s*=\s*\{([\s\S]*)\}$/.exec(entry);
        assert(match, 'Invalid ' + symbol + ' entry: ' + entry.slice(0, 80));
        const [, index, fields] = match;
        return [number(index), Object.fromEntries(splitInitializer(fields).map(value => {
            const field = /^\.([\w.]+)\s*=\s*([\s\S]+)$/.exec(value);
            assert(field, 'Invalid ' + symbol + ' field at ' + index + ': ' + value.slice(0, 60));
            return field.slice(1);
        }))];
    });
}

function constants(header, prefix) {
    const file = 'constants/' + header + '.h';
    const symbols = [...read('include/' + file).matchAll(new RegExp('^#define +(' + prefix + '_\\w+)\\s', 'gm'))]
        .map(([, symbol]) => symbol);
    const expanded = preprocess(symbols.map(symbol => 'BLITZ_CONSTANT "' + symbol + '" ' + symbol).join('\n'), [file]);
    return new Map([...expanded.matchAll(/^BLITZ_CONSTANT "(\w+)" (.+)$/gm)]
        .filter(([, , val]) => /^[0-9(]/.test(val))
        .map(([, symbol, value]) => [symbol, number(value)]));
}

function byIndex(constants, preferred = () => false) {
    const result = new Map();
    for (const [name, value] of constants) {
        if (!result.has(value) || (preferred(name) && !preferred(result.get(value)))) result.set(value, name);
    }
    return result;
}

const speciesIds = byIndex(constants('species', 'SPECIES'), symbol => speciesNames.has(id(symbol.slice(8))));
const moveIds = byIndex(constants('moves', 'MOVE'));
const trainerIds = constants('opponents', 'TRAINER');
const statFields = { hp: 'baseHP', at: 'baseAttack', df: 'baseDefense', sa: 'baseSpAttack', sd: 'baseSpDefense', sp: 'baseSpeed' };
const growthRates = read('include/constants/pokemon.h').match(/enum GrowthRate\s*\{([^}]+)\}/)[1].match(/GROWTH_\w+/g);
const saveTables = { species: {}, moves: {}, items: {}, abilities: {} };
for (const [symbol, index] of constants('items', 'ITEM')) {
    const name = itemNames.get(id(symbol.slice(5)));
    if (index && name) saveTables.items[index] = name;
}
for (const [, symbol, index] of read('include/constants/abilities.h').matchAll(/^\s*ABILITY_(\w+)\s*=\s*(\d+)\s*,/gm)) {
    if (Number(index)) saveTables.abilities[index] = abilityNames.get(id(symbol)) || title(symbol);
}
const poks = {};
const seenSpecies = new Set();
for (const [index, row] of table('src/data/pokemon/species_info.h', 'gSpeciesInfo', ['constants/species.h'])) {
    if (!index || !row.baseHP || !row.types) continue;
    const symbol = speciesIds.get(index)?.replace(/^SPECIES_/, '');
    assert(symbol, 'Missing species constant for ID ' + index);
    const display = row.speciesName?.match(/"([^"]+)"/)?.[1];
    const name = speciesNames.get(id(symbol)) ||
        // Some source constants carry a long form suffix, e.g. Castform Sunny Form.
        speciesNames.get(id(symbol.replace(/_(FORM|CLOAK|MODE|STYLE|FORME)$/, ''))) ||
        (id(display || '') === id(symbol) ? display : null);
    const abilities = Object.fromEntries([...row.abilities.matchAll(/ABILITY_(\w+)/g)]
        .map(([, ability], slot) => [slot === 2 ? 'H' : slot, ability])
        .filter(([, ability]) => ability !== 'NONE')
        .map(([slot, ability]) => [slot, abilityNames.get(id(ability)) || title(ability)]));
    const ratio = number(row.genderRatio);
    const growth = growthRates.indexOf(row.growthRate);
    const saveName = name || speciesNames.get(id(display || ''));
    if (saveName) {
        assert(growth >= 0, 'Unknown growth rate for ' + symbol);
        saveTables.species[index] = [saveName, growth, ratio, [abilities[0] || null, abilities[1] || null, abilities.H || null]];
    }
    if (!name) continue;
    assert(!seenSpecies.has(name), 'Multiple ROM entries mapped to ' + name);
    seenSpecies.add(name);
    const typeList = [...new Set(types(row.types))];
    const gender = { 0: 'M', 254: 'F', 255: 'N' }[ratio];
    poks[name] = { bs: Object.fromEntries(Object.entries(statFields).map(([stat, field]) => [stat, number(row[field])])),
        types: typeList, weightkg: number(row.weight) / 10, abilities, ...(gender && { gender }) };
    if (extraBaseSpecies.has(name)) poks[name].baseSpecies = extraBaseSpecies.get(name);
    if (extraForms[name]) poks[name].otherFormes = [...new Set([...(SPECIES[8][name].otherFormes || []), ...extraForms[name]])];
}

const targets = { 0: 'normal', 2: 'adjacentFoe', 4: 'randomNormal', 8: 'allAdjacentFoes', 16: 'self',
    32: 'allAdjacent', 64: 'foeSide', 128: 'adjacentAlly', 272: 'all' };
const flags = { contact: 'makesContact', punch: 'punchingMove', bite: 'bitingMove', bullet: 'ballisticMove',
    sound: 'soundMove', pulse: 'pulseMove', sword: 'slicingMove', wind: 'windMove' };
const moves = {};
for (const [index, row] of table('src/data/moves_info.h', 'gMovesInfo', [])) {
    if (!index || !row.category || !row.name || !row.type) continue;
    const symbol = moveIds.get(index)?.replace(/^MOVE_/, '');
    assert(symbol, 'Missing move constant for ID ' + index);
    const display = row.name.match(/"([^"]+)"/)?.[1];
    const name = moveNames.get(id(symbol)) || moveNames.get(id(display || '')) || display;
    assert(name && !moves[name], 'Missing or ambiguous move name for ' + symbol);
    saveTables.moves[index] = name;
    const bp = number(row.power);
    moves[name] = { bp, basePower: bp, type: types(row.type)[0],
        category: title(row.category.replace(/^DAMAGE_CATEGORY_/, '')), pp: number(row.pp),
        accuracy: number(row.accuracy), priority: number(row.priority),
        ...(targets[number(row.target)] && { target: targets[number(row.target)] }),
        ...(row.criticalHitStage && { critRatio: number(row.criticalHitStage) + 1 }),
        ...(symbol === 'FREEZE_DRY' && { secondaries: !!row.additionalEffects }),
        willCrit: !!number(row.alwaysCriticalHit),
        flags: Object.fromEntries(Object.entries(flags).map(([flag, field]) => [flag, !!number(row[field])])) };
}

// Gym leaders are randomized, so group the published variants by badge number.
const gyms = ['VIOLA', 'ROXANNE', 'BRAWLY', 'WATTSON', 'FLANNERY', 'NORMAN', 'WINONA', 'TATE_AND_LIZA', 'JUAN'];
const endgame = ['ARCHIE', 'MAXIE_MAGMA_HIDEOUT', 'SIDNEY', 'SPENSER', 'PHOEBE', 'LUCY',
    'GLACIA', 'TUCKER', 'DRAKE', 'BRANDON', 'STEVEN', 'WALLY'];
const orderedSymbols = [...Array.from({ length: 8 }, (_, i) => gyms.map(gym => gym + '_' + (i + 1))).flat(), ...endgame];
const source = new Map([...read('src/data/trainers.party').matchAll(/^=== TRAINER_(\w+) ===\r?\n([\s\S]*?)(?=^=== |$(?![\s\S]))/gm)]
    .map(([, symbol, block]) => [symbol, block.trim()]));
const formatted_sets = {};
const order = {};
const damageStats = { HP: 'hp', Atk: 'at', Def: 'df', SpA: 'sa', SpD: 'sd', Spe: 'sp' };
let members = 0;
for (const [index, symbol] of orderedSymbols.entries()) {
    const block = source.get(symbol);
    const tr_id = trainerIds.get('TRAINER_' + symbol);
    assert(block && tr_id, 'Missing documented trainer ' + symbol);
    const [meta, ...party] = block.split(/\r?\n\s*\r?\n/);
    const get = (lines, label) => lines.match(new RegExp('^' + label + ': (.+)$', 'm'))?.[1].trim();
    const rawName = get(meta, 'Name');
    const gym = /^(.*)_([1-8])$/.exec(symbol);
    const name = gym ? (gym[1] === 'JUAN' ? 'Juan & Wallace' : title(gym[1]).replace(' And ', ' & ').replace(' and ', ' & '))
        : title(rawName.replace(/ /g, '_'));
    const label = gym ? 'Gym ' + gym[2] + ' - ' + name : get(meta, 'Class') + ' ' + name;
    const battle_type = { Yes: 'Doubles', No: 'Singles' }[get(meta, 'Double Battle')];
    assert(battle_type && party.length > 0 && party.length <= 6, 'Unexpected party format for ' + symbol);
    order[tr_id] = { name: label, prev: trainerIds.get('TRAINER_' + orderedSymbols[index - 1]) || null,
        next: trainerIds.get('TRAINER_' + orderedSymbols[index + 1]) || null };
    party.forEach((member, sub_index) => {
        const [first, ...lines] = member.trim().split(/\r?\n/);
        const [, rawSpecies, gender, rawItem] = /^(.*?)(?:\s+\(([MF])\))?(?:\s+@\s+(.+))?$/.exec(first.trim());
        const species = speciesNames.get(id(rawSpecies)) || rawSpecies;
        const speciesData = poks[species];
        assert(speciesData, 'Missing ROM species: ' + rawSpecies + ' (' + symbol + ')');
        const item = rawItem ? itemNames.get(id(rawItem)) : '';
        assert(!rawItem || item, 'Unknown held item: ' + rawItem);
        const moveset = lines.filter(line => line.startsWith('- ')).map(line => {
            const move = moveNames.get(id(line.slice(2))) || line.slice(2);
            assert(moves[move], 'Missing ROM move: ' + move);
            return move;
        });
        const level = Number(get(member, 'Level'));
        const nature = get(member, 'Nature');
        const rawAbility = get(member, 'Ability');
        const ability = abilityNames.get(id(rawAbility)) || rawAbility;
        const ivs = Object.fromEntries([...get(member, 'IVs').matchAll(/(\d+) (\w+)/g)]
            .map(([, iv, stat]) => [damageStats[stat], Number(iv)]));
        assert(level && nature && ability && Object.keys(ivs).length === 6 && moveset.length > 0 && moveset.length <= 4,
            'Malformed trainer slot for ' + symbol + ': ' + first);
        const sets = formatted_sets[species] ||= {};
        let set = 'Lvl ' + level + ' ' + label;
        if (sets[set]) set += ' #' + (sub_index + 1);
        sets[set] = { level, item, moves: moveset, ability, nature, ivs, evs: {},
            gender: speciesData.gender || gender || '', tr_id, sub_index, battle_type };
        members++;
    });
}

const revision = execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const entries = (object, indent = '    ') => Object.entries(object)
    .map(([key, value]) => indent + JSON.stringify(key) + ': ' + JSON.stringify(value)).join(',\n');
const data = { title: 'Emerald Blitz', formatted_sets, order, poks, moves };
fs.writeFileSync(output, '// Generated by scripts/update_emerald_blitz_from_source.cjs from FranklyNathan/EmeraldBlitz @ ' + revision +
    '\nvar backup_data = {\n' + Object.entries(data).map(([key, value]) =>
        '  ' + JSON.stringify(key) + ': ' + (typeof value === 'string' ? JSON.stringify(value) : '{\n' + entries(value) + '\n  }')).join(',\n') +
    ',\n  "saveTables": {\n' + Object.entries(saveTables).map(([key, value]) =>
        '    ' + JSON.stringify(key) + ': {\n' + entries(value, '      ') + '\n    }').join(',\n') + '\n  }\n};\n');
console.log('Exported ' + orderedSymbols.length + ' trainers, ' + members + ' team slots, ' +
    Object.keys(poks).length + ' species/forms and ' + Object.keys(moves).length + ' moves.');
