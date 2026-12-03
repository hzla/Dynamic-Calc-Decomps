const BLITZ_FLASH_SECTOR_SIZE = 0x1000;
const BLITZ_FLASH_DATA_SIZE = 0xF80;
const BLITZ_FLASH_SLOT_SECTORS = 14;
const BLITZ_BOX_MON_SIZE = 96;
const BLITZ_PARTY_MON_SIZE = 116;

function readEmeraldBlitzSlot(bytes, slot) {
    const start = slot * BLITZ_FLASH_SLOT_SECTORS * BLITZ_FLASH_SECTOR_SIZE;
    if (start + BLITZ_FLASH_SLOT_SECTORS * BLITZ_FLASH_SECTOR_SIZE > bytes.length) return null;

    const sectors = new Map();
    let counter;
    for (let i = 0; i < BLITZ_FLASH_SLOT_SECTORS; i++) {
        const offset = start + i * BLITZ_FLASH_SECTOR_SIZE;
        const sector = new DataView(bytes.buffer, bytes.byteOffset + offset, BLITZ_FLASH_SECTOR_SIZE);
        const id = sector.getUint16(0xFF4, true);
        const sectorCounter = sector.getUint32(0xFFC, true);
        if (sector.getUint32(0xFF8, true) !== 0x08012025 || id >= BLITZ_FLASH_SLOT_SECTORS ||
            sectors.has(id) || (counter !== undefined && counter !== sectorCounter)) return null;

        // Blitz zero-fills the main-data area before writing; the SaveBlock3 tail is not checksummed.
        let sum = 0;
        for (let j = 0; j < BLITZ_FLASH_DATA_SIZE; j += 4) sum = (sum + sector.getUint32(j, true)) >>> 0;
        if (((sum + (sum >>> 16)) & 0xFFFF) !== sector.getUint16(0xFF6, true)) return null;
        counter = sectorCounter;
        sectors.set(id, bytes.subarray(offset, offset + BLITZ_FLASH_DATA_SIZE));
    }
    return { counter, sectors };
}

function parseEmeraldBlitzSave(arrayBuffer, tables) {
    if (!tables?.species || !tables.moves || !tables.items || !tables.abilities) {
        throw new Error('Emerald Blitz save lookup tables are not loaded.');
    }
    const bytes = new Uint8Array(arrayBuffer);
    const slots = [readEmeraldBlitzSlot(bytes, 0), readEmeraldBlitzSlot(bytes, 1)].filter(Boolean);
    // The on-cart counter is unsigned and consecutive full saves alternate slots.
    slots.sort((a, b) => (b.counter - a.counter) | 0);
    let lastError;
    for (const { counter, sectors } of slots) {
        try {
            const party = sectors.get(1);
            const partyCount = party[0x234];
            if (partyCount > 6) throw new Error('Invalid party count.');
            const partyMons = [];
            for (let i = 0; i < partyCount; i++) {
                const mon = readEmeraldBlitzMon(party, 0x238 + i * BLITZ_PARTY_MON_SIZE, true, tables);
                if (mon) partyMons.push(mon);
            }

            const storage = new Uint8Array(9 * BLITZ_FLASH_DATA_SIZE);
            for (let id = 5; id <= 13; id++) storage.set(sectors.get(id), (id - 5) * BLITZ_FLASH_DATA_SIZE);
            const boxMons = [];
            for (let i = 0; i < 8 * 30; i++) {
                const mon = readEmeraldBlitzMon(storage, 4 + i * BLITZ_BOX_MON_SIZE, false, tables);
                if (mon) boxMons.push({ ...mon, box: Math.floor(i / 30) + 1, slot: i % 30 + 1 });
            }
            if (!partyMons.length && !boxMons.length) throw new Error('No readable Pokemon in this save slot.');
            return { counter, partyMons, boxMons };
        } catch (error) {
            lastError = error;
        }
    }
    throw lastError || new Error('No complete Emerald Blitz save slot found.');
}

function readEmeraldBlitzMon(bytes, offset, inParty, tables) {
    const raw = new DataView(bytes.buffer, bytes.byteOffset + offset, inParty ? BLITZ_PARTY_MON_SIZE : BLITZ_BOX_MON_SIZE);
    const flags = raw.getUint8(0x13);
    if ((flags & 7) !== 2) return null; // Ignore empty slots, eggs, and Bad Eggs.

    const pid = raw.getUint32(0, true);
    const key = pid ^ raw.getUint32(4, true);
    const data = new DataView(new ArrayBuffer(64));
    let checksum = 0;
    for (let i = 0; i < data.byteLength; i += 4) {
        const word = raw.getUint32(0x20 + i, true) ^ key;
        data.setUint32(i, word, true);
        checksum += (word & 0xFFFF) + (word >>> 16);
    }
    if ((checksum & 0xFFFF) !== raw.getUint16(0x1C, true)) throw new Error('Invalid Pokemon record checksum.');

    const [growth, attacks, , misc] = [1, 2, 3, 4].map(type => 16 * orderFormats[pid % 24].indexOf(type));
    const speciesId = data.getUint16(growth, true) & 0x7FF;
    const species = tables.species[speciesId];
    if (!species) throw new Error('Unknown Emerald Blitz species ID: ' + speciesId);
    const [speciesName, growthRate, genderRatio, abilities] = species;
    const ivWord = data.getUint32(misc + 4, true);
    if (ivWord & 0x40000000) return null;

    const growthWord = data.getUint32(growth + 4, true);
    const itemWord = data.getUint16(growth + 2, true);
    const itemId = itemWord & 0x3FF;
    const customAbilityId = (itemWord >>> 10) | ((growthWord >>> 29) << 6);
    const abilityIndex = (data.getUint32(misc + 8, true) >>> 29) & 3;
    const abilityName = tables.abilities[customAbilityId] ||
        (abilityIndex === 3 ? tables.abilities[3] : abilities[abilityIndex]) || abilities.find(Boolean);
    const natureName = natures[(pid % 25) ^ (raw.getUint8(0x12) >>> 3)] || natures[pid % 25];
    const gender = genderRatio === 255 ? '' : genderRatio === 254 || (pid & 0xFF) < genderRatio ? 'F' : 'M';
    const moveNames = [0, 2, 4, 6].map(i => tables.moves[data.getUint16(attacks + i, true) & 0x7FF] || '');
    const trained = [data.getUint8(attacks + 7) & 0x40, data.getUint8(attacks + 7) & 0x80,
        ...[8, 9, 10, 11].map(i => data.getUint8(attacks + i) & 0x80)];
    const ivs = trained.map((flag, i) => flag ? 31 : (ivWord >>> (5 * i)) & 31);

    let level = inParty ? raw.getUint8(0x64) : 0;
    if (level < 1 || level > 100) {
        const exp = growthWord & 0x1FFFFF;
        const curve = expTables[growthRate];
        level = 1;
        while (level < 100 && curve[level] <= exp) level++;
    }
    const nameBytes = Array.from({ length: 10 }, (_, i) => raw.getUint8(8 + i));
    const extra1 = (growthWord >>> 21) & 0xFF;
    const extra2 = (data.getUint16(growth + 10, true) >>> 6) & 0xFF;
    if (extra1 || extra2) nameBytes.push(extra1, extra2);
    const nickname = decodeEmeraldBlitzNickname(nameBytes);
    return { speciesId, speciesName, nickname, gender, level, abilityName, natureName, ivs, itemName: tables.items[itemId],
        moveNames, ...(inParty && { currentHp: raw.getUint16(0x66, true) }) };
}

function decodeEmeraldBlitzNickname(bytes) {
    let nickname = '';
    for (const value of bytes) {
        if (value === 0xFF) break;
        nickname += value >= 0xA1 && value <= 0xAA ? String(value - 0xA1) :
            ({ 0xAB: '!', 0xAC: '?', 0xAD: '.', 0xB4: "'", 0xB8: ',', 0xBA: '/' })[value] || gen3TextTable[value] || '';
    }
    return nickname.trim();
}

function emeraldBlitzMonToShowdown(mon) {
    const { speciesName, nickname, gender, itemName, abilityName, level, natureName, ivs, moveNames } = mon;
    // A default regional nickname may be identical to the species' name without its form suffix.
    const named = nickname && !speciesName.toLowerCase().includes(nickname.toLowerCase());
    const header = (named ? `${nickname} (${speciesName})` : speciesName) +
        (gender ? ` (${gender})` : '') + (itemName ? ` @ ${itemName}` : '');
    const stats = ['HP', 'Atk', 'Def', 'Spe', 'SpA', 'SpD'];
    return [header, ...(abilityName ? [`Ability: ${abilityName}`] : []), `Level: ${level}`,
        `${natureName} Nature`, 'IVs: ' + ivs.map((iv, i) => iv + ' ' + stats[i]).join(' / '),
        ...moveNames.filter(Boolean).map(move => '- ' + move)].join('\n');
}

$(function () {
    if (window.baseGame !== 'emerald_blitz') return;
    $('#read-save').on('click.emeraldBlitzSave', () => $('#save-upload').val(''));
    $('#save-upload').on('change.emeraldBlitzSave', async function () {
        const file = this.files?.[0];
        if (!file || window.baseGame !== 'emerald_blitz') return;
        try {
            const result = parseEmeraldBlitzSave(await file.arrayBuffer(), npoint_data?.saveTables);
            // My Box keeps one set per species. Prioritize the party's set when a box has another copy.
            const showdownImport = [...result.partyMons, ...result.boxMons].reverse()
                .map(emeraldBlitzMonToShowdown).join('\n\n');
            applyImportedSnapshot({ showdownImport, deadMons: [], source: 'save-file', replaceDeadMons: true });
            if (shouldImportPartyPreview()) {
                restorePartyPreviewSnapshot({ speciesList: result.partyMons.map(mon => mon.speciesName) });
            }
            saveUploaded = true;
            saveFileName = file.name;
            savExt = file.name.split('.').pop().toLowerCase();
            if (!$('#changelog').length) $('#clearSets').after($('<p>', { id: 'changelog' }));
            $('#changelog').text(`${file.name}: ${result.partyMons.length} party, ${result.boxMons.length} boxed.`).show();
        } catch (error) {
            console.error('Failed to parse Emerald Blitz save.', error);
            alert('Unable to read this Emerald Blitz save. Choose an in-game .sav or .srm file.');
        }
    });
});
