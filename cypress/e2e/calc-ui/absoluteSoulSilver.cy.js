describe('Absolute SoulSilver: The End', () => {
  it('loads English game data, HGSS save IDs and the matching Dex', () => {
    cy.visit('/?data=absolutesoulsilver&view=calculator')
    cy.get('#rom-title', {timeout: 30000}).should('have.text', 'Absolute SoulSilver: The End')
    cy.window({timeout: 30000}).should(win => {
      expect(win.eval('initializing || changingSets')).to.eq(false)
      expect(win.setdex?.Typhlosion).to.exist
    })
    cy.window().then(win => {
      expect(win.baseGame).to.eq('HGSS')
      expect(win.eval('settings.damageGen')).to.eq(4)
      expect(win.eval('settings.critGen')).to.eq(4)
      expect(win.eval('getDexGameQuery()')).to.eq('game=absolutesoulsilver')
      expect(win.eval('sav_move_names[35]')).to.eq('Coil')
      expect(win.eval('sav_move_names[55]')).to.eq('Scald')
      expect(win.eval('sav_move_names[319]')).to.eq('Boomburst')
      expect(win.eval('getCurrentBackupFileName()')).to.eq('absolutesoulsilver')
      expect(win.backup_data.poks.Bulbasaur.abilities['0']).to.eq('Chlorophyll')
      expect(win.getTrainerSetsById(20).map(set => set.setId).join(' ')).to.include('Falkner')
      const move = name => new win.calc.Move(win.gen, name)
      expect(move('Scald')).to.include({bp: 80, category: 'Special', type: 'Water'})
      expect(move('Hurricane')).to.include({bp: 120, category: 'Special', type: 'Flying'})
      expect(move('Boomburst')).to.include({bp: 140, target: 'allAdjacentFoes'})
      expect(move('Wild Charge').recoil).to.deep.eq([1, 4])
      expect(move('Coil')).to.include({category: 'Status', type: 'Poison'})
      expect(move('Drill Run')).to.include({bp: 80, type: 'Ground', category: 'Physical'})
      expect(win.eval('moves["Drill Run"].acc')).to.eq(100)
      expect(win.eval('typeChart.Poison.Water')).to.eq(1.3)
      expect(win.eval('typeChart.Steel.Fighting')).to.eq(1.3)
      expect(win.eval('typeChart.Ghost.Steel')).to.eq(1)

      const damage = (type, item, ability) => win.calc.calculate(
        4,
        new win.calc.Pokemon(win.gen, 'Seviper', {level: 50, item}),
        new win.calc.Pokemon(win.gen, 'Blastoise', {level: 50, ability, overrides: {types: [type]}}),
        move('Poison Jab'),
        new win.calc.Field()
      ).range()
      expect(damage('Water')[0]).to.be.greaterThan(damage('Normal')[0])
      expect(damage('Water', 'Expert Belt')).to.deep.eq(damage('Water'))
      expect(damage('Water', '', 'Wonder Guard')).to.deep.eq([0, 0])
    })
  })

  it('uses confirmed English names without renaming unclear characters', () => {
    cy.visit('/?data=absolutesoulsilver&view=calculator')
    cy.window({timeout: 30000}).should(win => {
      expect(win.setdex?.Abomasnow).to.exist
      for (const [id, name] of [
        [579, 'Candice'], [632, 'Candice'], [440, 'Volkner'], [71, 'Cynthia'],
        [24, 'Alan'], [432, 'Alan'], [160, 'Naoko'], [87, 'Nuo Liu'],
        [142, 'Xiao Lan'], [140, 'Executive K'],
      ]) {
        const team = win.getTrainerSetsById(id)
        expect(team.length, name).to.be.greaterThan(0)
        expect(team.every(set => set.setId.includes(name)), name).to.eq(true)
      }
    })
  })

  it('imports the correct levels and forms for party and boxed Rotom', () => {
    cy.clearLocalStorage()
    cy.visit('/?data=absolutesoulsilver&view=calculator')
    cy.window({timeout: 30000}).should(win => {
      expect(win.eval('initializing || changingSets')).to.eq(false)
      expect(win.eval('sav_pok_growths[479]')).to.eq(5)
    })

    const forms = ['Rotom-Heat', 'Rotom-Wash', 'Rotom-Frost', 'Rotom-Fan', 'Rotom-Mow']
    const levels = [50, 49, 50, 49, 50]
    cy.window().then(win => {
      const save = new Uint8Array(0x80000)
      const view = new DataView(save.buffer)
      view.setUint32(0xF628 - 16, 1, true)
      view.setUint32(0xF700 + 0x12310 - 16, 1, true)
      save[0x94] = 2

      const characterIds = Object.fromEntries(Object.entries(win.textTable).map(([id, char]) => [char, Number(id)]))
      forms.forEach((_, index) => {
        const inParty = index < 2
        const offset = inParty ? 0x98 + index * 236 : 0xF700 + (index - 2) * 136
        const words = Array(64).fill(0)
        const exp = levels[index] === 50 ? 156250 : 156249
        words[0] = 479 // All appliances store the same species ID.
        words[4] = exp & 0xFFFF
        words[5] = exp >>> 16
        words[28] = ((index + 1) << 3) | 4
        words.splice(32, 6, ...Array.from('Rotom', char => characterIds[char]), 0xFFFF)
        const checksum = win.getDsPkmChecksum(words)
        view.setUint16(offset + 6, checksum, true)
        win.encryptData(words, checksum).forEach((word, i) => view.setUint16(offset + 8 + i * 2, word, true))
        if (inParty) {
          const stats = Array(50).fill(0)
          stats[2] = 53 // A stale party level must not replace the EXP-derived level.
          win.encryptData(stats, 0, 50).forEach((word, i) => view.setUint16(offset + 136 + i * 2, word, true))
        }
      })

      cy.get('#save-upload-g45').selectFile({
        contents: Cypress.Buffer.from(save), fileName: 'absolute-soulsilver-rotom.sav',
      }, {force: true})
    })

    cy.window().should(win => {
      const sets = JSON.parse(win.localStorage.customsets || '{}')
      forms.forEach((form, index) => {
        expect(sets[form]?.['My Box']?.level, form).to.eq(levels[index])
        if (index < 2) expect(win.partyMons[form], form).to.eq(index)
        else expect(win.boxPokOffsets[form]?.offset, form).to.eq(0xF700 + (index - 2) * 136)
      })
    })
  })

  if (Cypress.env('ddexUrl')) {
    it('loads the bundled English Dex and the Route 29 encounters', () => {
      cy.visit(`${Cypress.env('ddexUrl')}/?game=absolutesoulsilver`)
      cy.title({timeout: 30000}).should('eq', 'Absolute SoulSilver: The End Dex')
      cy.window({timeout: 30000}).should(win => {
        expect(win.overrides?.moves?.['Drill Run']?.bp).to.eq(80)
        expect(win.overrides?.encs?.route29?.time_morning?.encs).to.have.length(12)
        expect(win.BattleSearchIndex?.some(row => row[0] === 'boomburst' && row[1] === 'move')).to.eq(true)
      })
    })
  }
})
