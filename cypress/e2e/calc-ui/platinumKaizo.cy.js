describe('Platinum Kaizo calc configuration', () => {
  beforeEach(() => {
    cy.on('uncaught:exception', () => false)
    cy.clearLocalStorage()
    cy.viewport(1920, 1080)
    cy.visit('./?data=pk&view=calculator')
    cy.window({ timeout: 30000 }).should(win => {
      expect(win.TITLE).to.eq('Platinum Kaizo')
      expect(win.eval('initializing || changingSets')).to.eq(false)
      expect(win.setdex?.Clamperl).to.exist
    })
  })

  it('resolves calculator and in-game move names to exact scoring pages', () => {
    cy.window().then((win) => {
      const cases = [
        ['Aerial Ace', 'AerialAce'],
        ['Brave Bird', 'BraveBird'],
        ['Feint Attack', 'FaintAttack'],
        ['Faint Attack', 'FaintAttack'],
        ['High Jump Kick', 'HiJumpKick'],
        ['Hi Jump Kick', 'HiJumpKick'],
        ['Judgment', 'Judgement'],
        ['Self-Destruct', 'Selfdestruct'],
        [' Self-Destruct ', 'Selfdestruct'],
        ['Selfdestruct', 'Selfdestruct'],
        ['Smelling Salts', 'SmellingSalt'],
        ['SmellingSalt', 'SmellingSalt'],
        ['Smokescreen', 'SmokeScreen'],
        ['SmokeScreen', 'SmokeScreen'],
        ['Soft-Boiled', 'Softboiled'],
        ['Softboiled', 'Softboiled'],
        ['Solar Beam', 'SolarBeam2'],
        ['SolarBeam', 'SolarBeam2'],
        ['Solar-Beam', 'SolarBeam'],
        ['U-turn', 'U-turn'],
        ['Vise Grip', 'ViceGrip'],
        ['ViceGrip', 'ViceGrip'],
        ['Ancient Power', 'AncientPower'],
        ['AncientPower', 'AncientPower'],
        ['HP Ice', 'HPIce']
      ]

      cases.forEach(([move, page]) => {
        expect(win.getPlatinumKaizoMoveAiUrl(move), move).to.eq(
          `https://bparkpk.github.io/PKMoveScoring/move${page}.html`
        )
      })
      expect(win.getPlatinumKaizoMoveAiUrl('')).to.eq('')
    })
  })

  it('opens the selected scoring page when View AI is clicked', () => {
    cy.window().then((win) => {
      cy.stub(win, 'open').as('windowOpen').returns({ opener: win })
    })

    cy.wrap([
      ['Brave Bird', 'BraveBird'],
      ['Self-Destruct', 'Selfdestruct'],
      ['U-turn', 'U-turn'],
      ['Solar Beam', 'SolarBeam2'],
      ['Solar-Beam', 'SolarBeam']
    ]).each(([move, page]) => {
      cy.window().then((win) => {
        win.$('#resultMoveR1').prop('checked', true)
        win.$('label[for="resultMoveR1"]').text(move)
        win.$('#ai-container').show().html('<div>old AI modal content</div>')
      })

      cy.get('#show-ai').click()

      cy.get('@windowOpen').should(
        'have.been.calledWith',
        `https://bparkpk.github.io/PKMoveScoring/move${page}.html`,
        '_blank',
        'noopener,noreferrer'
      )
      cy.get('#ai-container').should('not.be.visible').and('be.empty')
    })
  })

  it('corrects Vice Grip imports to Vise Grip', () => {
    cy.window().then((win) => {
      expect(win.eval('normalizeImportedMoveName("Vice Grip", { applyRomReplacements: true })')).to.eq('Vise Grip')
    })
  })

  it('loads PKCalc recoil data', () => {
    cy.window().should((win) => {
      expect(win.eval('TITLE')).to.eq('Platinum Kaizo')
      expect(win.eval('moves["Superpower"].recoil')).to.deep.eq([1, 2])
      expect(win.eval('moves["Roar of Time"].recoil')).to.deep.eq([1, 3])
      expect(win.eval('moves["Submission"].recoil')).to.eq(undefined)
      expect(win.eval('MOVES_BY_ID[g].superpower.recoil')).to.deep.eq([1, 2])
      expect(win.eval('MOVES_BY_ID[g].submission.recoil')).to.eq(undefined)
    })
  })

  it('counts Surf against Dry Skin in phase 2 while the damage panel shows immunity', () => {
    cy.window().then(win => {
      win.$('#p1 .set-selector').val('Toxicroak (Blank Set)').trigger('change')
      win.$('#p2 .set-selector').val('Blastoise (Blank Set)').trigger('change')
      win.$('#p2 .move1 .move-selector').val('Surf').trigger('change')
    })
    cy.window().should(win => expect(win.eval('changingSets')).to.eq(false)).then(win => {
      win.$('#p1 .type1').val('Poison')
      win.$('#p1 .type2').val('Fighting')
      win.$('#p1 .ability').val('Dry Skin')
      expect(win.createPokemon(win.$('#p1')).ability).to.eq('Dry Skin')

      win.expYields ||= {}
      win.SETDEX_BW.Blastoise ||= {}
      win.SETDEX_BW.Blastoise['Phase 2 Dry Skin'] = {
        level: 50, sub_index: 0, moves: ['Surf', '(No Move)', '(No Move)', '(No Move)'],
      }
      win.CURRENT_TRAINER_POKS = ['Blastoise (Phase 2 Dry Skin)[0]']
      const [row] = win.get_next_in()
      expect(row[2]).to.eq('')
      expect(row[6]).to.eq('Surf')
      expect(row[5]).to.be.greaterThan(0)
      expect(win.eval('calcingForSwitchIns')).to.eq(false)

      const battle = win.calc.calculate(4, win.createPokemon(win.$('#p2')),
        win.createPokemon(win.$('#p1')), new win.calc.Move(win.gen, 'Surf'), new win.calc.Field())
      expect(battle.range()).to.deep.eq([0, 0])
    })
  })

  it('uses Pumpkin Patch move targets, contact flags, and hit counts', () => {
    cy.window().then(win => {
      const { calc, gen } = win
      const move = (name, options) => new calc.Move(gen, name, options)
      for (const name of ['Blizzard', 'Avalanche', 'Constrict', 'Supersonic', 'Roar of Time']) {
        expect(move(name).target, name).to.eq('allAdjacentFoes')
      }
      for (const name of ['Surf', 'Earthquake', 'Bulldoze', 'Chatter']) {
        expect(move(name).target, name).to.eq('allAdjacent')
      }
      for (const name of ['Frenzy Plant', 'Mystical Fire', 'Aqua Cutter', 'Accelerock']) {
        expect(Boolean(move(name).flags.contact), name).to.eq(true)
      }
      for (const name of ['Bide', 'Avalanche', 'Constrict']) {
        expect(Boolean(move(name).flags.contact), name).to.eq(false)
      }
      expect(move('Chatter').flags.sound).to.eq(1)
      expect(move('Double Slap').hits).to.eq(2)
      expect(move('Fury Cutter').hits).to.eq(3)
      expect(move('Shadow Claw', { hits: 5 }).hits).to.eq(5)
      expect(move('Rock Wrecker', { hits: 3 }).hits).to.eq(3)

      const defender = new calc.Pokemon(gen, 'Snorlax', { level: 50 })
      const giftRange = item => calc.calculate(
        win.eval('settings.damageGen'),
        new calc.Pokemon(gen, 'Torterra', { level: 50, item }),
        defender,
        move('Natural Gift'),
        new calc.Field()
      ).range()
      expect(giftRange('RageCandyBar')).to.deep.eq([0, 0])
      expect(giftRange('Oran Berry')[0]).to.be.greaterThan(0)
    })
  })

  it('loads the JAK7 level-up moves and derives Marco\'s updated Miltank set', () => {
    cy.window().then(win => {
      const learnset = name => win.backup_data.poks[name].learnset_info.learnset
      expect(learnset('Dewgong')).to.deep.include([34, 'Whirlpool'])
      expect(learnset('Dewgong')).not.to.deep.include([1, 'Whirlpool'])
      expect(learnset('Plusle')).to.deep.include([38, 'Discharge'])
      expect(learnset('Glaceon')).to.deep.include([1, 'Gravity'])
      expect(learnset('Glaceon')).not.to.deep.include([1, 'Ice Fang'])
      const miltank = win.getTrainerSetsById(682).find(entry => entry.speciesName === 'Miltank')
      expect(miltank.setData.moves).to.deep.equal(['Stomp', 'Milk Drink', 'Hammer Arm', 'Heal Bell'])
    })
  })

  it('links the three Clamberclaw fights from the Pumpkin Patch ROM into Prev and Next', () => {
    cy.wrap([
      [66, 70, 71, 'Carpo', ['Omastar', 'Cleffa', 'Gengar', 'Infernape', 'Chansey', 'Qwilfish']],
      [71, 488, 67, 'Adrastea', ['Roserade', 'Smeargle', 'Bastiodon', 'Dusknoir', 'Muk', 'Pinsir']],
      [74, 80, 78, 'Lysithea', ['Clefable', 'Ninjask', 'Gallade', 'Ursaring', 'Mamoswine', 'Skarmory']],
    ]).each(([prev, id, next, name, party]) => {
      cy.window().should(win => expect(win.eval('changingSets')).to.eq(false)).then(win => {
        const team = win.getTrainerSetsById(id)
        expect(team.map(set => set.speciesName)).to.deep.eq(party)
        expect(team.every(set => set.setId.includes(`Galactic ${name} |Clamberclaw Cliffs|`))).to.eq(true)
        expect(win.trainerOrders[id]).to.deep.eq({ id, prev, next })
        expect(win.trainerOrders[next].prev).to.eq(id)
        win.setOpposing(win.getTrainerSetsById(prev)[0].setId)
      })
      cy.get('#nav-tags .next').should('be.visible').and('have.attr', 'data-next', String(id)).click()
      cy.window().should(win => {
        expect(win.get_current_in(false).tr_id).to.eq(id)
        expect(win.createField().weather).to.eq('Fog')
      })
      cy.get('#nav-tags .prev').should('have.attr', 'data-next', String(prev)).click()
      cy.window().should(win => expect(win.get_current_in(false).tr_id).to.eq(prev))
    })
    cy.window().then(win => {
      expect(win.getTrainerSetsById(73)[0].setId).to.include('Galactic Venus |Clamberclaw Cliffs|')
    })
  })

  it('keeps the existing URLs on Pumpkin Patch and loads Nightmare separately', () => {
    cy.window().then(win => {
      const variants = win.romhackCatalog.games['platinum-kaizo'].variants
      expect(variants.map(variant => variant.label)).to.deep.eq(['Platinum Kaizo', 'Platinum Kaizo Nightmare'])
      expect(new URL(variants[0].source).searchParams.get('data')).to.eq('pk')
      expect(new URL(variants[1].source).searchParams.get('data')).to.eq('pknightmare')
      expect(win.eval('getCurrentBackupFileName()')).to.eq('pkv5h')
      expect(win.eval('moves["Pay Day"].bp')).to.eq(70)
      expect(win.eval('getDexGameQuery()')).to.eq('game=platinumkaizo')
    })

    cy.visit('./?data=pkv5h&view=calculator')
    cy.window({ timeout: 30000 }).should(win => {
      expect(win.TITLE).to.eq('Platinum Kaizo')
      expect(win.eval('moves["Pay Day"].bp')).to.eq(70)
      expect(win.trainerOrders?.[860]?.next).to.eq(859)
    })

    cy.visit('./?data=pknightmare&view=calculator')
    cy.window({ timeout: 30000 }).should(win => {
      expect(win.TITLE).to.eq('Platinum Kaizo Nightmare')
      expect(win.eval('initializing || changingSets')).to.eq(false)
      expect(win.eval('settings.damageGen')).to.eq(4)
      expect(win.baseGame).to.eq('Pt')
      expect(win.eval('showDex')).to.eq(true)
      expect(win.eval('getDexGameQuery()')).to.eq('game=platinumkaizonightmare')
      expect(win.getMechanicsProfile(win.TITLE, 4).id).to.eq('platinum-kaizo')
      expect(win.eval('moves["Pay Day"].bp')).to.eq(40)
      expect(win.trainerOrders?.[14]?.next).to.eq(296)
      expect(win.trainerOrders[860]).not.to.exist
      const originalFight = win.getTrainerSetsById(860)
      expect(originalFight.map(set => set.speciesName)).to.include('Banette')
      expect(originalFight.every(set => set.setId.includes('Leader Fantina2'))).to.eq(true)
    })
    cy.get('#rom-title').should('have.text', 'Platinum Kaizo Nightmare')
  })

  it('keeps the affected trainer held items and Empoleon move in the opponent panel', () => {
    cy.wrap([
      ['Clamperl', 47, 'Deep Sea Scale'],
      ['Clamperl', 304, 'Deep Sea Tooth'],
      ['Clamperl', 632, 'Deep Sea Tooth'],
      ['Buneary', 236, 'Pink Scarf'],
      ['Kadabra', 612, 'Pink Scarf'],
      ['Happiny', 608, 'Lucky Egg'],
      ['Misdreavus', 674, 'RageCandyBar'],
      ['Ursaring', 629, 'Flame Orb'],
      ['Wigglytuff', 650, 'RageCandyBar']
    ]).each(([species, trainerId, item]) => {
      cy.window().should(win => expect(win.eval('changingSets')).to.eq(false)).then(win => {
        const set = win.getTrainerSetsById(trainerId).find(entry => entry.speciesName === species)
        win.setOpposing(set.setId)
        expect(win.createPokemon(win.$('#p2')).item, set.setId).to.eq(item)
      })
      cy.get('#p2 select.item').should('have.value', item)
    })
    cy.window().should(win => expect(win.eval('changingSets')).to.eq(false)).then(win => {
      const set = win.getTrainerSetsById(229).find(entry => entry.speciesName === 'Empoleon')
      win.setOpposing(set.setId)
    })
    cy.get('#p2 .move4 select.move-selector').should('have.value', 'Feather Dance')
  })

  it('routes the first Mercury fight to the ROM trainer with the correct natures', () => {
    cy.window().then(win => {
      const id = win.trainerOrders[14].next
      expect(id).to.eq(296)
      expect(win.trainerOrders[id]).to.deep.eq({ id: 296, prev: 14, next: 297 })
      expect(win.trainerOrders[297].prev).to.eq(id)
      expect(win.setdex.Glameow['Lvl 18 Galactic Mercury2'].tr_id).to.eq(id)
      expect(win.getTrainerSetsById(211)).to.be.empty
      expect(win.getTrainerSetsById(id).map(({ speciesName, setData }) =>
        [speciesName, setData.nature, setData.gender || ''])).to.deep.eq([
        ['Glameow', 'Naughty', 'Female'],
        ['Wynaut', 'Timid', 'Male'],
        ['Skorupi', 'Bold', 'Male'],
        ['Staryu', 'Quirky', '']
      ])
    })
  })

  it('loads the Pumpkin trainer data without changing partner or tag battle assignments', () => {
    cy.window().then(win => {
      const party = (id, species) => win.getTrainerSetsById(id).find(set => set.speciesName === species)
      expect(party(269, 'Slowbro').setData).to.include({
        level: 73, nature: 'Relaxed', ability: 'Shell Armor'
      })
      expect(party(285, 'Jolteon').setData).to.include({
        nature: 'Relaxed', ability: 'Rough Skin'
      })
      expect(party(409, 'Cresselia').setData).to.include({
        nature: 'Naughty', ability: 'Levitate'
      })
      expect(party(201, 'Gulpin').setData).to.include({
        partner: 204, tagPartner: 608, battle_type: 'Doubles'
      })
      expect(party(650, 'Miltank').subIndex).to.eq(5)
      expect(new win.calc.Move(win.gen, 'Pay Day').bp).to.eq(70)
      expect(win.moves.Explosion.pp).to.eq(1)
    })
  })

  it('lists both Route 205 Blonde Guy battles and links them in script order', () => {
    cy.window().then(win => {
      const first = win.getTrainerSetsById(860)
      const second = win.getTrainerSetsById(859)
      expect(first.map(set => set.speciesName)).to.deep.eq([
        'Dragonite', 'Rhyperior', 'Milotic', 'Mismagius', 'Salamence', 'Weavile'
      ])
      expect(second.map(set => set.speciesName)).to.deep.eq(['Heatran', 'Raikou', 'Cresselia'])
      for (const set of first) expect(set.setId).to.include('Blonde Guy |Route 205|')
      for (const set of second) expect(set.setId).to.include('Blonde Guy 2 |Route 205|')
      expect(Object.values(win.setdex).flatMap(Object.keys).join('\n')).not.to.match(/Palmer/i)
      expect(first[0].setData).to.include({ nature: 'Modest', ability: 'Thick Fat', battle_type: 'Singles' })
      expect(second[0].setData).to.include({ nature: 'Calm', ability: 'Flash Fire', battle_type: 'Singles' })
      win.setOpposing(first[0].setId)
    })
    cy.get('#nav-tags .next').should('be.visible').and('have.attr', 'data-next', '859').click()
    cy.window().should(win => {
      expect(win.$('input.opposing').val()).to.include('Heatran (Lvl 100 Blonde Guy 2')
    })
    cy.get('#nav-tags .prev').should('have.attr', 'data-next', '860')
  })

  it('uses reference damage for Thief and Chatter and fixed power for typed Hidden Power', () => {
    cy.window().then(win => {
      const { calc, gen } = win
      const damageGen = win.eval('settings.damageGen')
      const chatot = new calc.Pokemon(gen, 'Chatot', { level: 50 })
      const snorlax = new calc.Pokemon(gen, 'Snorlax', { level: 50 })
      const range = (move, gameType) => calc.calculate(
        damageGen, chatot, snorlax, new calc.Move(gen, move), new calc.Field({ gameType })
      ).range()
      expect(range('Thief', 'Singles')).to.deep.eq([0, 0])
      expect(range('Chatter', 'Singles')).to.deep.eq([64, 76])
      expect(range('Chatter', 'Doubles')).to.deep.eq([48, 57])

      const types = [
        'Bug', 'Dark', 'Dragon', 'Electric', 'Fighting', 'Fire', 'Flying', 'Ghost',
        'Grass', 'Ground', 'Ice', 'Poison', 'Psychic', 'Rock', 'Steel', 'Water'
      ]
      types.forEach(type => {
        const move = new calc.Move(gen, `Hidden Power ${type}`)
        expect([move.type, move.bp], move.name).to.deep.eq([type, 70])
      })

      const set = win.setdex.Clamperl['Lvl 40 Ruin Maniac Calvin']
      const slot = set.moves.indexOf('HP Grass')
      expect(slot).to.be.gte(0)
      const originalMove = set.moves[slot]
      set.moves[slot] = 'Hidden Power Grass'
      try {
        win.setOpposing('Clamperl (Lvl 40 Ruin Maniac Calvin)')
        const move = win.createPokemon(win.$('#p2')).moves[slot]
        expect([move.name, move.type, move.bp]).to.deep.eq(['Hidden Power Grass', 'Grass', 70])
      } finally {
        set.moves[slot] = originalMove
      }
    })
  })
})

it('does not apply Platinum Kaizo typed Hidden Power to other calculators', () => {
  cy.visit('./?data=imp13&noSwitch=1&view=calculator')
  cy.window({ timeout: 30000 }).should(win => {
    expect(win.TITLE).to.eq('Emerald Imperium 1.3')
    expect(win.eval('initializing')).to.eq(false)
    expect(win.shouldUseTypedHiddenPowerMoveData('Hidden Power Water')).to.eq(false)
    expect(new win.calc.Move(win.gen, 'Hidden Power Water').bp).to.eq(60)
  })
})
