describe('Meissa Moon calc', () => {
  beforeEach(() => {
    cy.viewport(1440, 1000)
    cy.visit('./index.html?data=meissamoon&view=calculator', {
      onBeforeLoad(win) { win.localStorage.clear() }
    })
    cy.window({ timeout: 30000 }).should(win => {
      expect(win.backup_data?.title).to.eq('Meissa Moon')
      expect(win.eval('initializing || changingSets')).to.eq(false)
      expect(win.$('input.opposing.set-selector').data('select2')).to.exist
    })
  })

  it('loads with Gen 7 mechanics, save reader, and no Dex or AI controls', () => {
    cy.get('#rom-title').should('have.text', 'Meissa Moon')
    cy.get('#read-save').should('be.visible').and('have.attr', 'for', 'save-upload')
    cy.get('#main-nav-dex, #dex-show, #open-dex, #show-ai').should('not.be.visible')
    cy.window().then(win => {
      expect(win.gameGen).to.eq(7)
      expect(win.gen).to.eq(7)
      expect(win.eval('settings')).to.include({
        damageGen: 7, gameSwitchIn: 7, critGen: 7, typeChart: 6, sourceType: 'full'
      })
      expect(win.baseGame).to.eq('g7')
      expect(win.g67ShouldHandleSaveUpload(7, 'g7')).to.eq(true)
      expect(win.getBerryHealingGenNum()).to.eq(7)
    })
  })

  it('loads hack stats, trainer parties, and both distinct Land\'s Wrath entries', () => {
    cy.window().then(win => {
      const setId = 'Lillipup (Lvl 11 Ilima - Rowlet)'
      expect(win.getOpposingPreviewTeam(setId).setIds).to.deep.eq([
        'Lillipup (Lvl 11 Ilima - Rowlet)[0]',
        'Buizel (Lvl 11 Ilima - Rowlet)[1]',
        'Smeargle (Lvl 12 Ilima - Rowlet)[2]'
      ])
      win.setOpposing(setId)
      const pokemon = win.createPokemon(win.$('#p2'))
      expect(pokemon.level).to.eq(11)
      expect(pokemon.species.baseStats.atk).to.eq(70)
      expect(new win.calc.Move(7, 'Comet Punch')).to.include({ type: 'Fairy', bp: 22 })
      expect(new win.calc.Move(7, "Land's Wrath")).to.include({ category: 'Special', bp: 125 })
    })
    cy.window().should(win => expect(win.eval('changingSets')).to.eq(false)).then(win => {
      win.setOpposing('Maractus (Lvl 67 Dancer Julia)')
      expect(win.createPokemon(win.$('#p2')).moves[3]).to.include({
        name: "Land's Wrath (Physical)", type: 'Ground', category: 'Physical', bp: 125
      })
    })
  })

  it('lists Meissa Moon as its own game', () => {
    cy.get('#open-romhack-modal').click()
    cy.contains('#romhack-browser-content .romhack-browser-game-title', /^Meissa Moon$/).should('exist')
    cy.window().then(win => {
      const variant = win.romhackGameIndex['meissa-moon'].variants[0]
      expect(variant.source).to.include('?data=meissamoon&dmgGen=7&gen=7&types=6')
    })
  })
})
