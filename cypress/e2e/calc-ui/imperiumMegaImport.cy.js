describe('Emerald Imperium Mega ability imports', () => {
  const blaziken = '.player-megas [data-id="Blaziken-Mega (My Box)"]'

  beforeEach(() => {
    cy.visit('/?data=imp13&dmgGen=8&gen=8&types=6&view=calculator', {
      onBeforeLoad(win) {
        win.localStorage.autoImportMegas = '1'
        win.localStorage.filterAbilities = '1'
        win.localStorage.randomized = '0'
      },
    })
    cy.window({ timeout: 30000 }).should(win => {
      expect(win.TITLE).to.eq('Emerald Imperium 1.3')
      expect(win.setdex?.Parasect).to.exist
      expect(win.eval('initializing || changingSets')).to.eq(false)
    })
  })

  function checkStriker() {
    cy.get(blaziken).click()
    cy.get('#abilityL1').should('have.value', 'Striker')
    cy.get('#abilityL1 option').should('have.length', 1)
  }

  it('uses the ROM ability when deriving Mega Blaziken from an imported base form', () => {
    cy.window().then(win => {
      win.applyImportedSnapshot({
        showdownImport: 'Blaziken\nAbility: Speed Boost\nLevel: 50\nAdamant Nature\n- Blaze Kick',
        source: 'save-file',
      })
      const sets = JSON.parse(win.localStorage.customsets)
      expect(sets.Blaziken['My Box'].ability).to.eq('Speed Boost')
      expect(sets['Blaziken-Mega']['My Box']).to.include({ ability: 'Striker', megaImportMode: 'auto' })
    })
    checkStriker()
  })

  it('repairs saved auto-imports on reload without overwriting explicit sets', () => {
    cy.window().then(win => {
      const saved = mode => ({
        ability: 'Speed Boost', level: 50, nature: 'Adamant', moves: ['Blaze Kick'], isCustomSet: true,
        megaImportMode: mode,
      })
      win.localStorage.customsets = JSON.stringify({
        'Blaziken-Mega': { 'My Box': saved('auto') },
        'Charizard-Mega-X': { 'My Box': saved('explicit') },
      })
    })
    cy.reload()
    checkStriker()
    cy.window().then(win => {
      const sets = JSON.parse(win.localStorage.customsets)
      expect(sets['Blaziken-Mega']['My Box'].ability).to.eq('Striker')
      expect(sets['Charizard-Mega-X']['My Box'].ability).to.eq('Speed Boost')
    })
  })

  it('still derives the randomized Mega ability from the imported slot', () => {
    cy.window().then(win => {
      win.localStorage.randomized = '1'
      win.applyImportedSnapshot({
        showdownImport: 'Charizard @ Charizardite X\nAbility: Rivalry\nLevel: 50\n- Flamethrower',
        importedMonsMetadata: [{ speciesName: 'Charizard', abilityIndex: 2, trainerIdSecret: 4094867257 }],
        source: 'save-file',
      })
      expect(JSON.parse(win.localStorage.customsets)['Charizard-Mega-X']['My Box'].ability).to.eq('Hydration')
    })
  })
})
