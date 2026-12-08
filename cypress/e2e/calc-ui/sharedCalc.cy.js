describe('Published calcs', () => {
  const worker = 'https://calc-share.test'
  const id = 'ab'.repeat(16)
  const sets = {
    Pikachu: {
      'Lvl 5 Community Trainer': {
        level: 5, nature: 'Hardy', moves: ['Thunder Shock'], sub_index: 0, tr_id: 7,
      },
    },
  }
  const data = {
    title: 'Community Calc', formatted_sets: sets, poks: {}, moves: {},
    pokewebBattleRules: {
      version: 1, baseGame: 'BW2',
      names: { items: [[620, 'Fixture Vest']] },
      items: [[620, { effects: [{ kind: 'specialDefense', value: 1.5 }] }]],
      abilities: [], moves: [], moveData: [],
    },
  }
  const bridgeOrigin = 'https://ddex.example.invalid'
  const cors = { 'access-control-allow-origin': '*' }

  function expectCommunityTrainer() {
    cy.window({ timeout: 30000 }).should(win => {
      expect(win.setdex?.Pikachu?.['Lvl 5 Community Trainer']?.tr_id).to.eq(7)
    })
  }

  function mockSharing(expectedData) {
    cy.intercept('**/shared_calc_config.mjs', {
      headers: { 'content-type': 'text/javascript' },
      body: `export const CALC_SHARE_ORIGIN = "${worker}";`,
    })
    cy.intercept('https://challenges.cloudflare.com/turnstile/**', {
      headers: { 'content-type': 'text/javascript' },
      body: 'window.turnstile = { render(_, options) { options.callback("test-token"); return "widget"; }, reset() {} };',
    })
    cy.intercept('GET', worker + '/config', { headers: cors, body: { siteKey: 'test-key' } })
    cy.intercept('OPTIONS', worker + '/calcs', {
      statusCode: 204,
      headers: { ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'Content-Type,X-Turnstile-Token' },
    })
    cy.intercept('POST', worker + '/calcs', request => {
      expect(request.headers['x-turnstile-token']).to.eq('test-token')
      expect(typeof request.body === 'string' ? JSON.parse(request.body) : request.body).to.deep.eq(expectedData)
      request.reply({ statusCode: 201, headers: cors, body: { id } })
    }).as('publish')
    cy.intercept('GET', worker + '/calcs/' + id, { headers: cors, body: expectedData })
  }

  function selectCalcFile(contents) {
    cy.get('#publish-calc-file').selectFile({
      contents: Cypress.Buffer.from(contents),
      fileName: 'community.json',
      mimeType: 'application/json',
    })
  }

  it('publishes bridged data from the dev calc and reopens it with Pokeweb rules', () => {
    const published = { ...data, title: 'Renamed Pokeweb Calc' }
    mockSharing(published)
    cy.visit('/?data=null125&view=calculator')
    cy.get('#open-publish-calc').should('not.be.visible')
    cy.visit(`/?dev=1&view=calculator&ddexBridgeOrigin=${encodeURIComponent(bridgeOrigin)}`, {
      onBeforeLoad(win) { win.opener = win.parent },
    })
    cy.get('#open-publish-calc').should('be.visible')
    cy.window().then(win => {
      win.dispatchEvent(new win.MessageEvent('message', {
        origin: bridgeOrigin, source: win.opener,
        data: {
          type: 'ddex:calc-sync',
          config: { gen: 5, damageGen: 5, typeChart: 5, switchIn: 5, sourceType: 'full', baseGame: 'BW2' },
          backupData: { ...data, _meta: { raw: '<not published>' } },
        },
      }))
    })
    cy.get('#rom-title').should('have.text', 'Community Calc')
    expectCommunityTrainer()
    cy.window().then(win => {
      win.setdex.Pikachu['My Box'] = { level: 99, moves: ['Tackle'] }
    })
    cy.get('#open-publish-calc').click()
    cy.get('#publish-calc-name').should('have.text', 'Community Calc')
    selectCalcFile('{ invalid json')
    cy.get('#publish-calc-file-error').should('contain.text', 'valid JSON')
    cy.get('#publish-calc-submit').should('be.disabled')
    cy.get('#clear-publish-calc-file').click()
    cy.get('#publish-calc-name').should('have.text', 'Community Calc')
    cy.get('#publish-calc-title-input').type(published.title)
    cy.get('#rom-title').should('have.text', 'Community Calc')
    cy.get('#publish-calc-submit').click()
    cy.wait('@publish')
    cy.get('#published-calc-link').invoke('val').then(href => {
      const url = new URL(href)
      expect(url.searchParams.get('share')).to.eq(id)
      expect(url.searchParams.get('dmgGen')).to.eq('5')
      expect(url.searchParams.has('data')).to.eq(false)
      expect(url.searchParams.has('dev')).to.eq(false)
      expect(url.searchParams.has('ddexBridgeOrigin')).to.eq(false)
      cy.visit(href)
    })
    cy.get('#rom-title').should('have.text', published.title)
    expectCommunityTrainer()
    cy.window().should(win => {
      expect(win.eval('settings.damageGen')).to.eq(5)
      expect(win.backup_data.pokewebBattleRules).to.deep.eq(data.pokewebBattleRules)
      expect(win.setdex.Pikachu).not.to.have.property('My Box')
    })
    cy.get('#open-publish-calc').should('not.be.visible')
    cy.window().then(win => {
      win.devDataOverrides.clearStoredDevConfig()
      return win.devDataOverrides.clearStoredOverrideRecord()
    })
  })

  it('publishes and reopens a standalone 5 MB JSON file with the dev calc mechanics', () => {
    const standalone = { title: 'Standalone Calc', formatted_sets: sets, poks: {}, moves: {} }
    mockSharing(standalone)
    cy.viewport(375, 812)
    cy.visit('/index.html?dev=1&view=calculator&gen=8&dmgGen=5&types=5&switchIn=5&forceBlankConfig=1')
    cy.get('#main-view-menu-toggle').click()
    cy.get('#open-publish-calc').click()
    cy.get('#publish-calc-submit').should('be.disabled')

    selectCalcFile(JSON.stringify(standalone).padEnd(5_000_000))
    cy.get('#publish-calc-name').should('have.text', 'Standalone Calc')
    cy.get('#publish-calc-submit').click()
    cy.wait('@publish')
    cy.get('#published-calc-link').invoke('val').then(href => {
      const url = new URL(href)
      expect(Object.fromEntries(url.searchParams)).to.include({
        share: id, view: 'calculator', gen: '8', dmgGen: '5', types: '5', switchIn: '5',
      })
      expect(url.searchParams.has('dev')).to.eq(false)
      expect(url.searchParams.has('forceBlankConfig')).to.eq(false)
      cy.visit(href)
    })
    cy.get('#rom-title').should('have.text', 'Standalone Calc')
    expectCommunityTrainer()
    cy.get('#open-publish-calc').should('not.be.visible')
  })

  it('requires a title for a titleless JSON file and adds it to the published data', () => {
    const titleless = { formatted_sets: sets, poks: {}, moves: {} }
    mockSharing({ ...titleless, title: 'Nora' })
    cy.visit('/index.html?dev=1&view=calculator&forceBlankConfig=1')
    cy.get('#open-publish-calc').click()
    selectCalcFile(JSON.stringify(titleless))
    cy.get('#publish-calc-title-error').should('contain.text', 'Enter a title')
    cy.get('#publish-calc-submit').should('be.disabled')

    cy.get('#publish-calc-title-input').type('<b>Nora</b>', { parseSpecialCharSequences: false })
    cy.get('#publish-calc-title-error').should('contain.text', 'plain text')
    cy.get('#publish-calc-submit').should('be.disabled')

    cy.get('#publish-calc-title-input').clear().type('  Nora  ')
    cy.get('#publish-calc-title-error').should('not.be.visible')
    cy.get('#publish-calc-submit').click()
    cy.wait('@publish')
    cy.get('#published-calc-link').invoke('val').then(href => cy.visit(href))
    cy.get('#rom-title').should('have.text', 'Nora')
    expectCommunityTrainer()
  })

  it('rejects oversized and unsupported JSON files before uploading', () => {
    mockSharing(data)
    cy.visit('/?dev=1&view=calculator')
    cy.get('#open-publish-calc').click()
    selectCalcFile('{}'.padEnd(5_000_001))
    cy.get('#publish-calc-file-error').should('contain.text', 'exceeds 5 MB')
    cy.get('#publish-calc-submit').should('be.disabled')
    selectCalcFile('{"title":"Missing trainer data"}')
    cy.get('#publish-calc-file-error').should('contain.text', 'formatted_sets')
    cy.get('#publish-calc-submit').should('be.disabled')
    cy.get('@publish.all').should('have.length', 0)
  })

  it('continues to load trainer-only npoint IDs with the original defaults', () => {
    cy.intercept('GET', 'https://api.npoint.io/community-test-id', { headers: cors, body: sets })
    cy.visit('/?data=community-test-id&view=calculator')
    expectCommunityTrainer()
    cy.window().should(win => {
      expect(win.eval('settings.sourceType')).to.eq('onlyTrainers')
      expect(win.gameGen).to.eq(8)
    })
  })

  it('loads a full titleless npoint calc with its custom data and Gen 3 URL mechanics', () => {
    const legacy = {
      formatted_sets: sets,
      poks: {
        Pikachu: { types: ['Electric'], bs: { hp: 35, at: 55, df: 40, sa: 79, sd: 50, sp: 90 } },
      },
      moves: { 'Thunder Shock': { basePower: 65, type: 'Electric', category: 'Physical' } },
    }
    cy.intercept('GET', 'https://api.npoint.io/legacy-full-fixture', { headers: cors, body: legacy })
    cy.visit('/?data=legacy-full-fixture&dmgGen=3&gen=3&noSwitch=1&types=3')
    expectCommunityTrainer()
    cy.window().should(win => {
      expect(win.eval('settings')).to.include({
        sourceType: 'full', gen: 3, damageGen: 3, typeChart: 3, critGen: 3, noSwitch: true, physSpecSplit: false,
      })
      expect(win.gameGen).to.eq(3)
      const { calc } = win
      const attacker = new calc.Pokemon(3, 'Pikachu')
      const defender = new calc.Pokemon(3, 'Muk')
      const move = new calc.Move(3, 'Thunder Shock')
      expect(attacker.species.baseStats.spa).to.eq(79)
      expect(move.bp).to.eq(65)
      const result = calc.calculate(3, attacker, defender, move)
      expect(result.move.category).to.eq('Special')
      expect(result.range()[0]).to.be.greaterThan(0)
    })
  })

  it('loads Gen 9 shared data with Gen 4 damage mechanics outside dev mode', () => {
    const gen9Share = '09'.repeat(16)
    const shared = {
      title: 'Gen 9 Community Calc',
      formatted_sets: {
        Gholdengo: {
          'Lvl 50 Community Trainer': { level: 50, nature: 'Hardy', moves: ['Make It Rain'], sub_index: 0, tr_id: 7 },
        },
      },
      poks: {
        Gholdengo: { types: ['Steel', 'Ghost'], bs: { hp: 87, at: 60, df: 95, sa: 140, sd: 91, sp: 84 } },
      },
      moves: { 'Make It Rain': { basePower: 110, type: 'Steel', category: 'Special' } },
    }
    cy.intercept('**/shared_calc_config.mjs', {
      headers: { 'content-type': 'text/javascript' },
      body: `export const CALC_SHARE_ORIGIN = "${worker}";`,
    })
    cy.intercept('GET', '**/calcs/' + gen9Share, { headers: cors, body: shared }).as('gen9Share')
    cy.visit(`/?share=${gen9Share}&view=calculator&gen=9&dmgGen=4&types=4&critGen=3&switchIn=4&evs=0&psSplit=1`)
    cy.window({ timeout: 15000 }).should(win => {
      const status = win.document.querySelector('#mainResult').textContent
      expect(status).not.to.contain('Could not load shared calc')
      expect(win.TITLE, status).to.eq(shared.title)
    })
    cy.wait('@gen9Share')
    cy.get('#rom-title', { timeout: 15000 }).should('have.text', shared.title)
    cy.window().should(win => {
      expect(win.eval('settings.blankDevMode')).to.eq(false)
      expect(win.eval('settings.damageGen')).to.eq(4)
      expect(win.setdex?.Gholdengo?.['Lvl 50 Community Trainer']?.tr_id).to.eq(7)
      expect(new win.calc.Pokemon(9, 'Gholdengo').species.baseStats.spa).to.eq(140)
      expect(new win.calc.Move(9, 'Make It Rain').bp).to.eq(110)
    })
    cy.window().then(win => {
      win.$('.opposing.set-selector').val('Gholdengo (Lvl 50 Community Trainer)').trigger('change')
    })
    cy.get('#p2 .select2-chosen').should('contain.text', 'Gholdengo')
    cy.get('#dev-upload-data').should('not.be.visible')
  })
})
