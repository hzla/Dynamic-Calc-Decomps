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
