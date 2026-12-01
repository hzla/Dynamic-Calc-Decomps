describe('Gen 4 phase 1 type chart', () => {
  for (const { source, title, defenderTypes, strongMove, ghostQualifies, score } of [
    { source: 'pt', title: 'Platinum', defenderTypes: ['Steel', 'Psychic'],
      strongMove: 'Fire Punch', ghostQualifies: false, score: 80 },
    { source: 'renegadeplatinum', title: 'Renegade Platinum', defenderTypes: ['Steel', 'Psychic'],
      strongMove: 'Fire Punch', ghostQualifies: true, score: 160 },
    { source: 'platredux', title: 'Platinum Redux', defenderTypes: ['Ghost', ''],
      strongMove: 'Crunch', ghostQualifies: false, score: 120 },
  ]) {
    it(`uses the ${title} chart for both move qualification and type matchup score`, () => {
      cy.visit(`./?data=${source}&view=calculator`, {
        onBeforeLoad(win) {
          win.localStorage.clear()
        },
      })
      cy.get('#rom-title').should('have.text', title)
      cy.window({ timeout: 30000 }).should(win => {
        expect(win.eval('initializing || changingSets')).to.eq(false)
        expect(win.pokedex?.Mew).to.be.an('object')
        expect(win.SETDEX_BW).to.be.an('object')
      }).then(win => {
        win.$('#p1 .set-selector, #p2 .set-selector').val('Mew (Blank Set)').trigger('change')
        win.$('#p1 .type1').val(defenderTypes[0])
        win.$('#p1 .type2').val(defenderTypes[1])
        win.$('#p1 .ability').val('')
        win.expYields = win.expYields || {}
        win.pokedex.Sableye = { ...win.pokedex.Sableye, types: ['Dark', 'Ghost'] }
        win.SETDEX_BW.Sableye ||= {}
        win.CURRENT_TRAINER_POKS = [strongMove, 'Shadow Ball'].map((move, index) => {
          const name = `Phase 1 type chart ${index}`
          win.SETDEX_BW.Sableye[name] = {
            level: 50, sub_index: index, moves: [move, '(No Move)', '(No Move)', '(No Move)'],
          }
          return `Sableye (${name})[${index}]`
        })
        const rankings = win.get_next_in_g4()
        const strong = rankings.find(row => row[3] === 0)
        const ghost = rankings.find(row => row[3] === 1)
        expect(strong[2]).to.eq(strongMove)
        expect(strong[9]).to.eq(score)
        expect(ghost[2]).to.eq(ghostQualifies ? 'Shadow Ball' : '')
        expect(ghost[9]).to.eq(ghostQualifies ? score : null)

        // The first ignored phase 2 move inherits the last phase 1 score.
        win.SETDEX_BW.Sableye['Phase 1 type chart 0'].moves[0] = 'Seismic Toss'
        win.CURRENT_TRAINER_POKS = ['Sableye (Phase 1 type chart 0)[0]']
        const carryover = win.get_next_in_g4()[0]
        expect(carryover[2]).to.eq('')
        expect(carryover[5]).to.eq(score)
      })
    })
  }
})
