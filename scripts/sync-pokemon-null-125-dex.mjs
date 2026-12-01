import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import species from '../calc/data/species.js';

const repo = fileURLToPath(new URL('../', import.meta.url));
const ddex = path.resolve(process.argv[2] || path.join(repo, '../ddex'));
const commit = '7c60a95b923d2a24f5786dbeae048b4a998b9830';
const overridePath = 'data/overrides/pokemonnull.js';
const override = execFileSync('git', ['-C', ddex, 'show', `${commit}:${overridePath}`], {maxBuffer: 16 * 1024 * 1024});
const sha256 = value => createHash('sha256').update(value).digest('hex');
const toID = name => name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
const readData = (source, variable) => JSON.parse(source.toString().replace(variable, '').trim().replace(/;$/, ''));
const dex = readData(override, /^var overrides\s*=\s*/);
const backupPath = path.join(repo, 'backups/null125.js');
const original = fs.readFileSync(backupPath, 'utf8');
const data = readData(original, /^backup_data\s*=\s*/);
assert.equal(data.title, 'Pokemon Null 1.2.5');
const trainerSetsSha256 = sha256(JSON.stringify(data.formatted_sets));
assert.equal(trainerSetsSha256, '09943316fe1dcd2ed9c3ac125a982d13ce15150fb8124478c604048fc8838577');

const abilityNames = {
    'Calyrex-Ice': {'As One': 'As One (Glastrier)'},
    'Calyrex-Shadow': {'As One': 'As One (Spectrier)'},
    'Ogerpon-Cornerstone-Tera': {'Embody Aspect': 'Embody Aspect (Cornerstone)'},
    'Ogerpon-Hearthflame-Tera': {'Embody Aspect': 'Embody Aspect (Hearthflame)'},
    'Ogerpon-Teal-Tera': {'Embody Aspect': 'Embody Aspect (Teal)'},
    'Ogerpon-Wellspring-Tera': {'Embody Aspect': 'Embody Aspect (Wellspring)'},
};

function syncAbilitySlots(mon, entry, name) {
    const slots = [...(mon.abilities || [])];
    for (const [i, ability] of entry.abs.entries()) {
        if (ability) {
            while (slots.length < i) slots.push('None');
            slots[i] = abilityNames[name]?.[ability] || ability;
        } else if (slots[i] && slots[i] !== entry.specialAbility && !(i === 1 && slots[i] === slots[0])) {
            slots[i] = 'None';
        }
    }
    if (entry.specialAbility && !slots.includes(entry.specialAbility)) {
        while (slots.length < 3) slots.push('None');
        slots[3] = entry.specialAbility;
    }
    mon.abilities = slots;
}

const speciesKeys = new Map(Object.keys(data.poks).map(name => [toID(name), name]));
const addedForms = [];
const addedToBase = new Map();
const updatedSpecies = [];
for (const [name, entry] of Object.entries(dex.poks)) {
    // Tier marks the records published by NullDex; the remaining entries are older ROM fallbacks.
    if (!entry.tier || !entry.bs || !entry.types?.length || !entry.abs?.length) continue;
    const key = speciesKeys.get(toID(name));
    if (!key) {
        const mon = {bs: entry.bs, types: entry.types};
        syncAbilitySlots(mon, entry, name);
        for (const field of ['baseSpecies', 'forme', 'otherFormes', 'weightkg']) {
            if (Object.hasOwn(entry, field)) mon[field] = entry[field];
        }
        data.poks[name] = mon;
        addedForms.push(name);
        if (entry.baseSpecies) {
            const names = addedToBase.get(entry.baseSpecies) || [];
            names.push(name);
            addedToBase.set(entry.baseSpecies, names);
        }
        continue;
    }

    const mon = data.poks[key];
    const before = JSON.stringify(mon);
    if (Object.keys(entry.bs).some(stat => mon.bs?.[stat] !== entry.bs[stat])) mon.bs = entry.bs;
    if (JSON.stringify(mon.types) !== JSON.stringify(entry.types)) mon.types = entry.types;
    syncAbilitySlots(mon, entry, name);
    if (before !== JSON.stringify(mon)) updatedSpecies.push(key);
}

for (const [base, names] of addedToBase) {
    const mon = data.poks[base];
    if (!mon) continue;
    const existingForms = mon.otherFormes || species.SPECIES[8][base]?.otherFormes || [];
    mon.otherFormes = [...new Set([...existingForms, ...names])].filter(name => data.poks[name] || species.SPECIES[8][name]);
}

const flagNames = {
    contact: 'makesContact',
    punch: 'isPunch',
    bite: 'isBite',
    bullet: 'isBullet',
    ballistic: 'isBullet',
    sound: 'isSound',
    pulse: 'isPulse',
    slicing: 'isSword',
    wind: 'isWind',
};
const spreadTargets = {MOVE_TARGET_BOTH: 'allAdjacentFoes', MOVE_TARGET_FOES_AND_ALLY: 'allAdjacent'};
const dexMoves = new Map(Object.values(dex.moves).map(move => [toID(move.name), move]));
let updatedMoves = 0;
for (const [id, move] of Object.entries(data.moves)) {
    if (id === 'none') continue;
    const entry = dexMoves.get(id);
    assert.ok(entry, `Missing Dex move: ${id}`);
    const before = JSON.stringify(move);
    Object.assign(move, {bp: entry.bp, pp: entry.pp, acc: entry.acc, type: entry.t, category: entry.cat});
    if (entry.prio || Object.hasOwn(move, 'priority')) move.priority = entry.prio;
    if (entry.critRatio !== 1 || Object.hasOwn(move, 'critRatio')) move.critRatio = entry.critRatio;
    if (entry.willCrit || Object.hasOwn(move, 'willCrit')) move.willCrit = entry.willCrit;
    for (const field of ['drain', 'multihit']) {
        if (entry[field]) move[field] = entry[field];
    }
    // Tera Starstorm becomes spread only for Terapagos-Stellar, handled by the damage engine.
    const spread = spreadTargets[entry.tar];
    if (spread || move.target) move.target = spread || 'any';
    for (const [flag, calcFlag] of Object.entries(flagNames)) {
        if (entry.flags?.[flag]) {
            move[calcFlag] = true;
            move.flags[calcFlag] = true;
            move.flags[flag === 'ballistic' ? 'bullet' : flag] = true;
        }
    }
    if (id === 'defendorder') {
        // The old export classified it as Protect because its priority was incorrect.
        delete move.isProtection;
        delete move.flags.isProtection;
    }
    if (before !== JSON.stringify(move)) updatedMoves++;
}

const formatted = JSON.stringify(data, null, 4).replace(/^( *)("(?:\\.|[^"])*":) ([{\[])/gm, '$1$2\n$1$3');
const output = `backup_data = ${formatted}\n`;
const trainerBlock = source => source.slice(source.indexOf('    "formatted_sets":'), source.indexOf('\n    "moves":'));
assert.equal(trainerBlock(output), trainerBlock(original), 'Trainer data must be byte-for-byte identical');
fs.writeFileSync(backupPath, output);

const provenancePath = path.join(repo, 'backups/null125-source.json');
const provenance = JSON.parse(fs.readFileSync(provenancePath, 'utf8'));
provenance.dexSync = {
    repository: 'https://github.com/hzla/ddex',
    commit,
    overridePath,
    overrideSha256: sha256(override),
    backupSha256: sha256(output),
    trainerSetsSha256,
};
fs.writeFileSync(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`);
console.log({updatedSpecies, addedForms, updatedMoves});
