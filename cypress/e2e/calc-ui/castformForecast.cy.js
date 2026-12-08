describe('Castform Forecast typing', () => {
  const profiles = [
    ['Brutal Black', 'data=brutalblack&dmgGen=5&gen=5&types=5', 'Flying', type => [type, 'Flying']],
    ['Meissa Moon', 'data=meissamoon&dmgGen=7&gen=7&types=6', 'Flying', type => [type, 'Flying']],
    ['Cascade White', 'data=casc&critGen=5', 'Flying', type => ['Flying', type]],
    ['Blank Slate Dev Calc', 'dev=1&gen=5&dmgGen=5&types=5&forceBlankConfig=1', 'Normal', type => [type]],
  ]

  for (const [title, query, baseType, weatherTypes] of profiles) {
    it(`uses ${title}'s base and weather-form types for damage`, () => {
      cy.visit('/index.html?' + query, {
        onBeforeLoad(win) { win.localStorage.clear() },
      })
      cy.window({ timeout: 30000 }).should(win => {
        expect(win.backup_data?.title).to.eq(title)
        expect(win.eval('initializing || changingSets')).to.eq(false)
      })
      cy.window().then(win => {
        const { calc, gen } = win
        const earthquake = new calc.Move(gen, 'Earthquake')
        const aerialAce = new calc.Move(gen, 'Aerial Ace')
        const castform = options => new calc.Pokemon(gen, 'Castform', {
          ability: 'Forecast', level: 64, item: '', moves: [aerialAce], ...options,
        })
        const mamoswine = new calc.Pokemon(gen, 'Mamoswine', {
          ability: 'Thick Fat', level: 63, item: '', moves: [earthquake],
        })
        const groundDamage = (target, weather) => calc.calculate(gen, mamoswine, target, earthquake, new calc.Field({ weather }))

        for (const [weather, types] of [
          [undefined, [baseType]], ['Sand', [baseType]],
          ['Sun', weatherTypes('Fire')], ['Rain', weatherTypes('Water')], ['Hail', weatherTypes('Ice')],
        ]) {
          const result = groundDamage(castform(), weather)
          expect(result.defender.types, weather || 'no weather').to.deep.eq(types)
          if (baseType === 'Flying') expect(result.range()).to.deep.eq([0, 0])
          else expect(result.range()[0]).to.be.greaterThan(0)
        }

        const manuallySet = castform({ overrides: { types: ['Ghost'] } })
        expect(groundDamage(manuallySet).defender.types).to.deep.eq(['Ghost'])
        if (baseType === 'Flying') {
          const flyingDamage = attacker => calc.calculate(gen, attacker, mamoswine, aerialAce).range()[0]
          expect(flyingDamage(castform())).to.be.greaterThan(
            flyingDamage(castform({ overrides: { types: ['Normal'] } }))
          )
        }
      })
    })
  }
})
