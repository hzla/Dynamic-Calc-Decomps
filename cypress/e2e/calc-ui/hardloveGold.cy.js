describe('Hardlove Gold beta', () => {
  const selectTrainer = id => {
    cy.window().should(win => expect(win.eval('changingSets')).to.eq(false))
    cy.window().then(win => {
      const lead = win.get_custom_trainer_names()[id].split('[')[0]
      win.$('.opposing.set-selector').val(lead).trigger('change')
    })
    cy.window().should(win => expect(win.eval('changingSets')).to.eq(false))
  }

  beforeEach(() => {
    cy.visit('/?data=hardlove&view=calculator')
    cy.get('#rom-title', {timeout: 30000}).should('have.text', 'Hardlove Gold')
    cy.window({timeout: 30000}).should(win => {
      expect(win.eval('initializing || changingSets')).to.eq(false)
      expect(win.setdex?.Quaxwell).to.exist
    })
  })

  it('loads beta battle data and resolves abbreviated species and forms', () => {
    cy.window().then(win => {
      expect(win.baseGame).to.eq('HGSS')
      expect(win.eval('showDex')).to.eq(true)
      expect(win.getDexGameQuery()).to.eq('game=hardlove')
      expect(new URL(win.getDexFrameUrl('')).searchParams.get('game')).to.eq('hardlove')
      expect(new win.calc.Pokemon(win.gen, 'Bulbasaur').species.baseStats.hp).to.eq(45)
      expect(new win.calc.Move(win.gen, 'Slash').bp).to.eq(80)
      expect(new win.calc.Move(win.gen, 'Meteor Assault').bp).to.eq(170)
      expect(new win.calc.Move(win.gen, 'Sunsteel Strike').flags.contact).to.eq(false)
      expect(win.setdex['Roaring Moon']).to.exist
      expect(win.eval('sav_pok_names[1059]')).to.eq('walkingwake')
      expect(win.resolveHgeSaveFormName('Raichu', 3 << 3)).to.eq('Raichu-Mega-Y')

      const team = win.getTrainerSetsById(20)
      expect(team.map(set => set.speciesName)).to.include.members(['Farfetch’d-Galar', 'Quaxwell'])
      expect(team.find(set => set.speciesName === 'Quaxwell').setData).to.include({level: 15, item: 'Cell Battery'})
    })
  })

  it('uses vanilla Explosion and Self-Destruct damage while keeping the 50% gem boost', () => {
    cy.window().then(win => {
      const { calc, gen } = win
      const damage = (name, item, basePower, ability = 'No Ability') => {
        const move = new calc.Move(gen, name, { overrides: { basePower } })
        const attacker = new calc.Pokemon(gen, 'Snorlax', { ability, item, moves: [name] })
        const defender = new calc.Pokemon(gen, 'Slowbro', { ability: 'No Ability', boosts: { def: 2 } })
        return calc.calculate(gen, attacker, defender, move, new calc.Field()).damage
      }

      for (const name of ['Explosion', 'Self-Destruct']) {
        const power = new calc.Move(gen, name).bp
        const baseline = damage('Body Slam', '', power)
        expect(baseline[0]).to.be.greaterThan(0)
        expect(damage(name, '', power)).to.deep.eq(baseline)
        expect(damage(name, '', power, 'Reckless')).to.deep.eq(baseline)
        expect(damage(name, 'Fire Gem', power)).to.deep.eq(baseline)
        expect(damage(name, 'Normal Gem', power)).to.deep.eq(damage('Body Slam', '', power * 1.5))
      }
    })
  })

  it('uses the beta Rocket names and route for the same KOs in the battle log and fragsheet', () => {
    const fights = [
      [393, 'Super Nerd Teru', 'Yamask-Galar'],
      [371, 'Team Rocket Grunt East', 'Stufful'],
      [291, 'Team Rocket Grunt South', 'Machop'],
      [373, 'Executive Petrel', 'Golbat'],
      [49, null, null],
    ]
    cy.window().then(win => {
      win.encounters = { Poochyena: { alive: true, setData: {}, frags: [], fragCount: 0 } }
      win.localStorage.encounters = JSON.stringify(win.encounters)
      expect(win.getManualFragTrainerSplitIndex(373)).to.eq(0)
      expect(win.getManualFragTrainerSplitIndex(49)).to.eq(1)
      expect(win.getTrainerSetsById(573)[0].setId).to.include('Team Rocket Grunt 24')
    })
    cy.get('#main-nav-battle-log').click()
    cy.get('#battle-log-file-input').selectFile({
      contents: Cypress.Buffer.from(JSON.stringify({
        events: fights.flatMap(([enemyTrainerIdA, label, aiSpecies]) => [
          { type: 'session_start', enemyTrainerIdA, pParty: [{ species: 'Poochyena', level: 13 }] },
          ...(label ? [{ type: 'pKo', pSlot: 0, pSpecies: 'Poochyena', aiSpecies, turn: 1 }] : []),
          { type: 'session_end' },
        ]),
      })),
      fileName: 'hardlove-rocket-fights.json',
    }, { force: true })
    for (const [, name] of fights.filter(fight => fight[1])) {
      cy.contains('.battle-session-title-text', name).should('be.visible')
    }
    cy.get('.battle-log-split-tab[data-battle-log-split="0"]').should('contain.text', 'Falkner').click()
    cy.get('.battle-session').should('have.length', 4)
    cy.get('.main-view-tab[data-view="fragsheet"]').click()
    cy.get('#split-0-tab').should('be.visible').and('have.text', 'Falkner')
    cy.window().should(win => {
      const entry = win.encounters.Poochyena
      expect(entry.frags).to.include('Golbat (Lvl 25 Executive Petrel)')
      expect(Object.values(entry.fragSplitIndexes)).to.deep.eq([0, 0, 0, 0])
      expect(win.gridApi.getDisplayedRowAtIndex(0).data.split0).to.eq(4)
    })
  })

  it('models Gentleman Edward’s Eelevate and lets Ground moves hit under Gravity', () => {
    cy.window().then(win => {
      const team = win.getTrainerSetsById(231)
      expect(team.find(set => set.speciesName === 'Eelektross-Mega').setData.ability).to.eq('Eelevate')
      const gen = win.eval('gen')
      const attacker = new win.calc.Pokemon(gen, 'Garchomp', {ability: 'Rough Skin'})
      const defender = new win.calc.Pokemon(gen, 'Eelektross-Mega', {ability: 'Eelevate'})
      const earthquake = new win.calc.Move(gen, 'Earthquake')
      const field = win.createField()
      expect(win.calc.calculate(gen, attacker, defender, earthquake, field).range()).to.deep.eq([0, 0])
      expect(win.canTrap({ability: 'Arena Trap'}, defender, field)).to.eq(false)
      field.isGravity = true
      expect(win.calc.calculate(gen, attacker, defender, earthquake, field).range()[0]).to.be.greaterThan(0)
      expect(win.canTrap({ability: 'Arena Trap'}, defender, field)).to.eq(true)
    })
  })

  it('links the supplied trainer IDs in order for Prev and Next', () => {
    cy.window().then(win => {
      const order = win.npoint_data.order
      const leads = win.get_custom_trainer_names()
      const visited = new Set()
      let previous = null
      for (let id = 495; id !== null; id = order[id].next) {
        expect(visited.has(id), `cycle at trainer ${id}`).to.eq(false)
        expect(leads[id], `trainer ${id} has a lead set`).to.be.a('string')
        expect(order[id].prev).to.eq(previous)
        visited.add(id)
        previous = id
      }
      expect([...visited].slice(0, 6)).to.deep.eq([495, 496, 497, 47, 8, 249])
      expect(visited.size).to.eq(345)
      expect(Object.keys(order)).to.have.length(351)
      expect(previous).to.eq(260)
      expect([order[479].next, order[499].next, order[331].prev]).to.deep.eq([331, 331, 479])
      expect([order[298].next, order[676].next, order[714].prev]).to.deep.eq([714, 714, 298])
      expect([499, 675, 676, 285, 286, 287].every(id => !visited.has(id))).to.eq(true)
      win.$('.opposing').val(leads[495].split('[')[0]).trigger('change')
    })
    cy.get('#nav-tags .next').should('have.attr', 'data-next', '496')
    cy.window().should(win => expect(win.eval('changingSets')).to.eq(false))
    cy.window().then(win => win.$('#nav-tags .next').trigger('click'))
    cy.window().should(win => expect(win.$('.opposing.set-selector').val()).to.eq('Tepig (Lvl 5 Passerby Boy2)'))
    cy.get('#nav-tags .prev').should('have.attr', 'data-next', '495')
    cy.get('#nav-tags .next').should('have.attr', 'data-next', '497')
    cy.window().should(win => expect(win.eval('changingSets')).to.eq(false))
    cy.window().then(win => win.$('#nav-tags .prev').trigger('click'))
    cy.get('#nav-tags .next').should('have.attr', 'data-next', '496')
  })

  it('switches between rival teams by player starter without changing the fight', () => {
    const choices = '#alt-team-bar .rival'
    cy.window().then(win => {
      const groups = [[496, 497, 495], [266, 269, 1], [267, 270, 263], [286, 287, 285], [289, 271, 288], [268, 272, 264]]
      const variants = win.eval('rivalVariations')
      expect(Object.keys(variants)).to.have.length(18)
      for (const group of groups) {
        for (const id of group) expect(variants[id], `trainer ${id}`).to.deep.eq(group)
      }
    })

    selectTrainer(495)
    cy.get(choices).should($choices => {
      expect($choices.toArray().map(choice => choice.textContent)).to.deep.eq(['Turtwig', 'Litten', 'Froakie'])
    })
    cy.get(`${choices}.curr`).should('have.text', 'Froakie')
    cy.contains(choices, 'Turtwig').click()
    cy.get(`${choices}.curr`).should('have.text', 'Turtwig').and('have.attr', 'data-next', '496')
    cy.window().its('localStorage.right').should('include', 'Tepig (')
    cy.contains(choices, 'Litten').click()
    cy.get(`${choices}.curr`).should('have.text', 'Litten').and('have.attr', 'data-next', '497')
    cy.window().its('localStorage.right').should('include', 'Totodile (')

    selectTrainer(263)
    cy.contains(choices, 'Litten').click()
    cy.get(`${choices}.curr`).should('have.attr', 'data-next', '270')

    selectTrainer(2) // An unused rival set, not part of the supplied route.
    cy.get('#alt-team-bar').should('not.be.visible')
  })

  it('removes source comments from set names without merging rival teams', () => {
    cy.window().then(win => {
      const labels = Object.values(win.backup_data.formatted_sets).flatMap(Object.keys)
      expect(labels.some(label => label.includes('//'))).to.eq(false)
      expect(win.getTrainerSetsById(562).find(set => set.speciesName === 'Altaria').setId)
        .to.eq('Altaria (Lvl 48 Executive Ariana)')
    })

    for (const id of [1, 266, 263, 267]) {
      selectTrainer(id)
      cy.window().should(win => {
        expect(win.getCurrentTrainerPreviewIds()).to.deep.eq([id])
        expect(win.getOpposingPreviewCalculationSets(win.getSelectedTagPartnerSourceSetId())).to.have.length(6)
      })
    }
  })

  for (const [device, width, height] of [['desktop', 1280, 800], ['mobile', 390, 844]]) {
    it(`goes from trainer 198 to Grunt 33 with one Prev click on ${device}`, () => {
      cy.viewport(width, height)
      const opponent = id => cy.window().should(win => {
        expect(win.getTrainerIdFromSet(win.getSelectedTagPartnerSourceSetId())).to.eq(id)
        expect(win.getTrainerIdFromSet(win.localStorage.right)).to.eq(id)
      })
      selectTrainer(198)
      opponent(198)
      cy.get('.nav-tag.prev:visible').should('have.length', 1).and('have.attr', 'data-next', '185')
      cy.get('.nav-tag.prev:visible').click()
      opponent(185)
      cy.get('.opposing.set-selector').should('have.value', 'Maushold (Lvl 66 Team Rocket Grunt 33)')
      cy.get('.nav-tag.prev:visible').should('have.attr', 'data-next', '714')
      cy.get('.nav-tag.next:visible').click()
      opponent(198)
    })
  }

  it('sets weather across inclusive ranges and combines Rain with Electric Terrain', () => {
    const field = (weather, terrain = '') => cy.window().should(win => {
      expect(win.createField()).to.include({weather, terrain})
    })
    for (const id of [16, 9, 90, 154, 151, 147]) {
      selectTrainer(id)
      field('Rain')
    }
    selectTrainer(498)
    cy.get('#clear').should('be.checked')
    selectTrainer(732)
    field('Sand')
    selectTrainer(129)
    field('Sun')
    for (const id of [127, 116, 109]) {
      selectTrainer(id)
      field('Rain', 'Electric')
    }
    selectTrainer(564)
    cy.get('#clear').should('be.checked')
    cy.get('#electric').should('not.be.checked')
    selectTrainer(199)
    field('Fog')
    selectTrainer(485)
    field('Harsh Sunshine')
  })

  it('seeds Trick Room, player hazards and enemy Tailwind without carrying them to other fights', () => {
    selectTrainer(255)
    cy.get('#hardlove-trick-room').should('be.checked')
    cy.window().then(win => {
      const gen = win.eval('gen')
      const damage = field => win.calc.calculate(8,
        new win.calc.Pokemon(gen, 'Snorlax'), new win.calc.Pokemon(gen, 'Alakazam'),
        new win.calc.Move(gen, 'Payback'), field).range()[0]
      const field = win.createField()
      expect(field.pokeweb.trickroom).to.eq(true)
      expect(damage(field)).to.be.lessThan(damage(new win.calc.Field()))
    })
    selectTrainer(599)
    cy.get('#hardlove-opening-fields').should('not.be.visible')
    for (const id of [568, 468, 222]) {
      selectTrainer(id)
      cy.window().should(win => {
        const field = win.createField()
        expect(field.attackerSide.spikes).to.eq(1)
        expect(field.attackerSide.pokeweb.toxicspikes).to.eq(1)
        expect(field.defenderSide.spikes).to.eq(0)
      })
    }
    selectTrainer(488)
    cy.get('#spikesL0').should('be.checked')
    for (const id of [186, 192, 706]) {
      selectTrainer(id)
      cy.window().should(win => expect(win.createField().defenderSide.isTailwind).to.eq(true))
    }
    selectTrainer(191)
    cy.get('#tailwindR').should('not.be.checked')
  })

  it('shows preset Tailwind in the Gen 5 top bar while Side Conditions is closed', () => {
    cy.viewport(1280, 800)
    cy.visit('/?data=hardlove&view=calculator&gen5ui=1')
    cy.get('html').should('have.class', 'g5-band')
    cy.window({timeout: 30000}).should(win => expect(win.setdex?.Quaxwell).to.exist)

    selectTrainer(198)
    cy.get('#tailwindR').should('be.checked')
    cy.get('#g5-sidepop').should('not.be.visible')
    cy.get('#p2 .g5-sidesum').should('be.visible').and('have.text', 'Tailwind')
    cy.get('#p1 .g5-sidesum').should('not.contain.text', 'Tailwind')

    selectTrainer(185)
    cy.get('#tailwindR').should('not.be.checked')
    cy.get('#p2 .g5-sidesum').should('not.contain.text', 'Tailwind')
  })

  it('groups both enemy teams and loads the fixed or starter-dependent player ally', () => {
    cy.window().then(win => win.localStorage.removeItem('hardlove:starter'))
    const expectTag = (enemies, ally) => cy.window().should(win => {
      expect(win.getCurrentTrainerPreviewIds()).to.have.members(enemies)
      expect(win.createField().gameType).to.eq('Doubles')
      expect(win.getTagPartnerIdFromSet(win.getSelectedTagPartnerSourceSetId())).to.eq(ally)
      const first = win.getTrainerSetsById(ally)[0].setId
      expect(win.$('.tag-partner-preview .tag-partner-pok').first().attr('data-id')).to.eq(first)
    })
    selectTrainer(499)
    expectTag([479, 499], 675)
    cy.get('#tag-partner-starter').should('not.be.visible')
    selectTrainer(331)
    cy.get('.tag-partner-preview-wrapper').should('not.be.visible')

    selectTrainer(298)
    cy.get('#tag-partner-starter').should('be.visible').and('have.value', 'Turtwig')
    expectTag([298, 676], 286)
    cy.get('#tag-partner-starter').select('Litten')
    expectTag([298, 676], 287)
    selectTrainer(676)
    cy.get('#tag-partner-starter').should('have.value', 'Litten')
    expectTag([298, 676], 287)
    cy.get('#tag-partner-starter').select('Froakie')
    expectTag([298, 676], 285)
  })

  it('imports extended species and regional forms from party and PC slots', () => {
    cy.window().then(win => {
      const bytes = new Uint8Array(0x40000)
      const view = new DataView(bytes.buffer)
      view.setUint32(0xFFA0 - 16, 1, true)
      view.setUint32(0x10000 + 0x12310 - 16, 1, true)
      bytes[0x94] = 1

      for (const [offset, species, form] of [[0x98, 1059, 0], [0x10000, 83, 1]]) {
        const words = Array(64).fill(0)
        const exp = win.eval(`expTables[sav_pok_growths[${species}]][49]`)
        words[0] = species
        words[4] = exp & 0xFFFF
        words[5] = exp >>> 16
        words[28] = form << 3
        words[32] = 0xFFFF
        const checksum = win.getDsPkmChecksum(words)
        view.setUint16(offset + 6, checksum, true)
        win.encryptData(words, checksum).forEach((word, i) => view.setUint16(offset + 8 + i * 2, word, true))
      }
      cy.get('#save-upload-g45').selectFile({
        contents: Cypress.Buffer.from(bytes), fileName: 'hardlove-beta-fixture.sav',
      }, {force: true})
    })

    cy.window().should(win => {
      const sets = JSON.parse(win.localStorage.customsets || '{}')
      expect(sets['Walking Wake']?.['My Box']?.level, 'Walking Wake').to.eq(50)
      expect(sets['Farfetch’d-Galar']?.['My Box']?.level).to.eq(50)
      expect(win.partyMons['Walking Wake']).to.eq(0)
      expect(win.boxPokOffsets['Farfetch’d-Galar']?.offset).to.eq(0x10000)
    })
  })
})

if (Cypress.env('ddexUrl')) {
  describe('Hardlove Gold companion Dex', () => {
    it('loads the beta overrides and searchable records', () => {
      cy.visit(`${Cypress.env('ddexUrl')}/?game=hardlove`)
      cy.title({timeout: 30000}).should('eq', 'Hardlove Gold Dex')
      cy.window({timeout: 30000}).should(win => {
        expect(win.overrides?.poks?.['Walking Wake']?.name).to.eq('Walking Wake')
        expect(win.BattleMovedex?.meteorassault?.basePower).to.eq(170)
        expect(win.BattleLearnsets?.venusaur?.learnset?.seedbomb).to.include('M')
        expect(win.BattleLearnsets?.venusaur?.learnset?.terrainpulse || []).not.to.include('M')
        expect(win.BattleLearnsets?.ponytagalar?.learnset?.expandingforce || []).not.to.include('T')
        expect(win.localStorage.game).to.eq('hardlove')
        expect(win.BattleSearchIndex?.some(row => row[0] === 'infinitecandy' && row[1] === 'item')).to.eq(true)
      })
    })
  })
}
