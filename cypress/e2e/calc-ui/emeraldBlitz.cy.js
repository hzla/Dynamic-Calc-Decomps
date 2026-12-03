function writeBlitzMon(bytes, {species, exp, partyLevel = 0, item = 0, ability = 0, mint = 0, abilitySlot = 0}) {
  // PID 1 orders the blocks Growth, Attacks, Misc, EVs.
  const mon = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const secure = new DataView(new ArrayBuffer(64))
  mon.setUint32(0, 1, true)
  mon.setUint32(4, 0xB1723912, true)
  bytes[8] = 0xFF
  bytes[0x12] = 2 | (mint << 3)
  bytes[0x13] = 2
  if (partyLevel) bytes[0x64] = partyLevel
  secure.setUint16(0, species, true)
  secure.setUint16(2, item | ((ability & 63) << 10), true)
  secure.setUint32(4, exp | ((ability >>> 6) << 29), true)
  secure.setUint16(16, 33, true)
  secure.setUint8(16 + 7, 0x40) // Maximize only the effective HP IV.
  secure.setUint32(32 + 4, 13 | (22 << 5), true)
  secure.setUint32(32 + 8, abilitySlot << 29, true)
  let checksum = 0
  for (let i = 0; i < 64; i += 4) {
    const word = secure.getUint32(i, true)
    checksum += (word & 0xFFFF) + (word >>> 16)
    mon.setUint32(0x20 + i, word ^ 0xB1723913, true)
  }
  mon.setUint16(0x1C, checksum, true)
}

function makeBlitzSave() {
  const save = new Uint8Array(0x20010) // Also exercises an emulator's RTC trailer.
  for (const [slot, counter] of [[0, 4], [1, 3]]) {
    const data = Array.from({length: 14}, () => new Uint8Array(0xF80))
    data[1][0x234] = 1
    writeBlitzMon(data[1].subarray(0x238, 0x238 + 116), {species: slot ? 587 : 1354, exp: 3375, partyLevel: 15})
    if (slot === 0) {
      const storage = new Uint8Array(0xF80 * 9)
      const crossing = 4 + 41 * 96
      writeBlitzMon(storage.subarray(crossing, crossing + 96), {
        species: 1094, exp: 3375, item: 472, mint: 2, ability: 65,
      })
      const last = 4 + 239 * 96
      writeBlitzMon(storage.subarray(last, last + 96), {species: 688, exp: 3375, abilitySlot: 1})
      for (let i = 0; i < 9; i++) data[i + 5].set(storage.subarray(i * 0xF80, (i + 1) * 0xF80))
    }
    for (const [id, sector] of data.entries()) {
      const start = (slot * 14 + (id + counter) % 14) * 0x1000
      save.set(sector, start)
      const view = new DataView(save.buffer, start, 0x1000)
      let sum = 0
      for (let i = 0; i < 0xF80; i += 4) sum = (sum + view.getUint32(i, true)) >>> 0
      view.setUint16(0xFF4, id, true)
      view.setUint16(0xFF6, sum + (sum >>> 16), true)
      view.setUint32(0xFF8, 0x08012025, true)
      view.setUint32(0xFFC, counter, true)
    }
  }
  return save
}

describe('Emerald Blitz', () => {
  beforeEach(() => {
    cy.visit('/?data=emeraldblitz&view=calculator', {
      onBeforeLoad(win) {
        win.localStorage.setItem('calcHasEvs', '1')
        win.localStorage.setItem('calcSwitchPreview:Emerald Blitz', '1')
        win.localStorage.setItem('switchInfo', '1')
      },
    })
    cy.get('#rom-title', {timeout: 30000}).should('have.text', 'Emerald Blitz')
    cy.window({timeout: 30000}).should(win => {
      expect(win.setdex?.Geodude).to.exist
      expect(win.eval('initializing || changingSets')).to.eq(false)
    })
  })

  const selectTrainer = id => {
    cy.window().then(win => {
      const lead = win.getTrainerSetsById(id)[0].setId
      win.$('.opposing.set-selector').val(lead).trigger('change')
    })
    cy.window().should(win => expect(win.eval('changingSets')).to.eq(false))
  }

  it('loads the modern ROM data with no EVs or AI preview', () => {
    cy.window().then(win => {
      const catalog = win.romhackCatalog
      expect(catalog.sections.find(section => section.id === 'more').gameIds).to.include('emerald-blitz')
      expect(new URL(catalog.games['emerald-blitz'].variants[0].source).searchParams.get('data')).to.eq('emeraldblitz')
      expect(win.eval('settings')).to.include({
        damageGen: 8, typeChart: 6, critGen: 6, hasEvs: false, noSwitch: true,
      })
      expect(win.moves.Recover.pp).to.eq(1)
      expect(new win.calc.Move(win.gen, 'Bite').type).to.eq('Dark')
      expect(new win.calc.Pokemon(win.gen, 'Growlithe-Hisui').types).to.deep.eq(['Fire', 'Rock'])
      win.autosetWeather('Snow Warning', 0)
      win.autosetTerrain('Electric Surge', 0)
      expect(win.createField().weather).to.eq('Hail')
      expect(win.createField().terrain).not.to.eq('Electric')
    })
    cy.get('#toggle-switch-preview, #toggle-switch-info, #toggle-switch-ai-info').each($toggle => {
      expect($toggle.css('display')).to.eq('none')
    })
    cy.get('#terrain-bar').should('not.be.visible')
    cy.get('label[for="snow"]').should('not.be.visible')
    cy.get('label[for="hail"]').should('be.visible')
  })

  it('links all documented bosses by stage and preserves party slots in doubles and singles', () => {
    cy.window().then(win => {
      const order = win.npoint_data.order
      const seen = new Set()
      let previous = null
      for (let id = 855; id !== null; id = order[id].next) {
        expect(seen.has(id), 'unique trainer ' + id).to.eq(false)
        seen.add(id)
        expect(order[id].prev).to.eq(previous)
        previous = id
      }
      expect(seen.size).to.eq(84)
      expect(previous).to.eq(656)
      expect(order[272].next).to.eq(856)
      expect(order[811].next).to.eq(804)
    })

    selectTrainer(272)
    cy.get('#doubles-format').should('be.checked')
    cy.get('.trainer-pok-list.opposing .trainer-pok').should($team => {
      expect($team.toArray().map(img => img.dataset.id.split(' (')[0])).to.deep.eq([
        'Luvdisc', 'Tatsugiri-Stretchy', 'Dondozo',
      ])
      expect($team.filter('.lead')).to.have.length(2)
    })
    cy.get('.trainer-pok-list.opposing .switch-score').should('not.exist')
    cy.get('#nav-tags .next').should('have.attr', 'data-next', '856').click()
    cy.get('#singles-format').should('be.checked')
    cy.get('#nav-tags .prev').should('have.attr', 'data-next', '272').click()
    cy.get('#doubles-format').should('be.checked')
  })

  it('uses the ROM Mega abilities and limits positive boosts to one stage', () => {
    cy.window().then(win => {
      expect(win.calc.getMechanicsProfile('Emerald Blitz', 8).id).to.eq('emerald-blitz')
      const abilities = {
        'Feraligatr-Mega': 'Dragonize',
        'Excadrill-Mega': 'Piercing Drill',
        'Eelektross-Mega': 'Eelevate',
        'Pyroar-Mega': 'Fire Mane',
      }
      for (const [species, ability] of Object.entries(abilities)) {
        expect(new win.calc.Pokemon(win.gen, species).ability).to.eq(ability)
        expect(win.$('#abilityL1 option').toArray().map(option => option.value)).to.include(ability)
      }
      expect(win.moves['Freeze-Dry'].secondaries).to.eq(false)
    })
    cy.get('#p1 .at .boost option[value="2"]').should('be.disabled')
    cy.get('#p1 .at .boost option[value="-6"]').should('not.be.disabled')
    cy.get('#abilityL1').select('Eelevate')
    cy.get('#p1 .blitz-ability-state').should('be.visible').and('have.text', 'After KO')
    cy.get('#abilityL1').select('Forecast')
    cy.get('#p1 .blitz-ability-state').should('be.visible').and('have.text', 'Switch-in')
  })

  it('passes Rage Fist and Last Respects battle state into the engine', () => {
    cy.get('#p1 .blitz-rage-fist, #blitz-run-faints-field').each(control => {
      expect(control).to.have.attr('hidden')
    })
    cy.window().then(win => {
      for (const [side, move] of [['#p1', 'Rage Fist'], ['#p2', 'Last Respects']]) {
        const select = win.$(`${side} .move1 select.move-selector`)
        win.ensureFullSelectOptions(select[0])
        select.val(move).trigger('change')
      }
    })
    cy.get('#p1 .blitz-rage-hit').should('be.visible').check()
    cy.get('#blitz-run-faints').should('be.visible').clear().type('4').blur()
    cy.window().then(win => {
      const left = win.createPokemon(win.$('#p1'))
      const right = win.createPokemon(win.$('#p2'))
      const field = win.createField()
      expect(left.blitzRageFistHit).to.eq(true)
      expect(field.clone().blitzRunFaints).to.eq(4)
      // Use a target without a Ghost immunity to exercise both move power formulas.
      const target = new win.calc.Pokemon(win.gen, 'Blastoise')
      const damageGen = win.eval('settings.damageGen')
      expect(left.moves[0]).to.include({name: 'Rage Fist', bp: 50, category: 'Physical'})
      expect(right.moves[0]).to.include({name: 'Last Respects', bp: 50, category: 'Physical'})
      expect(win.calc.calculate(damageGen, left, target, left.moves[0], field).rawDesc.moveBP).to.eq(100)
      expect(win.calc.calculate(damageGen, right, target, right.moves[0], field).rawDesc.moveBP).to.eq(110)
    })
  })

  it('imports expanded party and PC records, including a slot that crosses flash sectors', () => {
    const bytes = makeBlitzSave()
    cy.get('#read-save').should('have.attr', 'for', 'save-upload')
    cy.window().then(win => {
      const result = win.parseEmeraldBlitzSave(bytes.buffer, win.backup_data.saveTables)
      expect(result.counter).to.eq(4)
      expect(result.partyMons.map(mon => mon.speciesName)).to.deep.eq(['Varoom'])
      expect(result.boxMons[0]).to.include({
        speciesName: 'Deerling-Summer', level: 15, abilityName: 'Overgrow', natureName: 'Adamant',
        box: 2, slot: 12, itemName: 'Leftovers',
      })
      expect(result.boxMons[0].ivs.slice(0, 2)).to.deep.eq([31, 22])
      expect(result.boxMons[1]).to.include({speciesName: 'Binacle', abilityName: 'Sniper', box: 8, slot: 30})
      const corrupt = bytes.slice()
      corrupt[0] ^= 1
      const older = win.parseEmeraldBlitzSave(corrupt.buffer, win.backup_data.saveTables)
      expect(older.counter).to.eq(3)
      expect(older.partyMons.map(mon => mon.speciesName)).to.deep.eq(['Emolga'])
      expect(older.boxMons).to.have.length(0)
      expect(() => win.parseEmeraldBlitzSave(new ArrayBuffer(0x20000), win.backup_data.saveTables))
        .to.throw('No complete Emerald Blitz save slot')
    })
    cy.get('#save-upload').selectFile({contents: Cypress.Buffer.from(bytes), fileName: 'blitz-fixture.sav'}, {force: true})
    cy.get('#changelog').should('have.text', 'blitz-fixture.sav: 1 party, 2 boxed.')
    cy.window().then(win => {
      const sets = JSON.parse(win.localStorage.customsets)
      expect(sets['Deerling-Summer']['My Box']).to.include({level: 15, nature: 'Adamant', item: 'Leftovers'})
      expect(win.eval('currentParty')).to.deep.eq(['Varoom'])
    })
  })

  if (Cypress.env('emeraldBlitzSample')) {
    it('imports the supplied real save without replacing the party Blipbug with its boxed copy', () => {
      cy.get('#save-upload').selectFile(Cypress.env('emeraldBlitzSample'), {force: true})
      cy.get('#changelog').should('contain.text', '6 party, 17 boxed.')
      cy.window().then(win => {
        const sets = JSON.parse(win.localStorage.customsets)
        expect(Object.keys(sets).filter(name => sets[name]['My Box'])).to.have.length(21)
        expect(sets.Blipbug['My Box']).to.include({level: 15, nature: 'Hardy'})
        expect(sets['Deerling-Summer']['My Box'].level).to.eq(15)
        expect(win.eval('currentParty')).to.deep.eq(['Emolga', 'Blipbug', 'Varoom', 'Gossifleur', 'Litleo', 'Mudkip'])
      })
    })
  }
})
