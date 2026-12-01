describe('Opponent AI toolbar', () => {
  for (const theme of [0, 1]) {
    it('keeps all AI badges clear of trainer navigation in theme ' + theme, () => {
      cy.viewport(1920, 1080)
      cy.visit('./?data=pk&view=calculator&gen5ui=' + theme)
      cy.window().should(win => {
        expect(win.TITLE).to.eq('Platinum Kaizo')
        expect(win.eval('initializing || changingSets')).to.eq(false)
        expect(win.getTrainerSetsById(610)).not.to.be.empty
      }).then(win => {
        const marley = win.getTrainerSetsById(610).find(set => set.speciesName === 'Sneasel')
        win.setOpposing(marley.setId)
        win.syncConfiguredTrainerAi(2047, 4)
      })
      cy.get('#ai2').should('have.text', 'Eval').and('have.attr', 'title', 'Evaluate Attacks AI')

      for (const width of [1920, 1440]) {
        cy.viewport(width, 1080)
        cy.get('#opponent-tags-row').should($row => {
          const row = $row[0]
          const chips = [...row.querySelectorAll('.ai-tag')].filter(chip => chip.getClientRects().length)
          const nav = [...row.querySelectorAll('.nav-tag:is(.prev, .next)')]
          expect(chips).to.have.length(11)
          for (const button of nav) expect(button.getClientRects().length, button.textContent).to.eq(1)
          const left = Math.min(...nav.map(button => button.getBoundingClientRect().left))
          expect(Math.max(...chips.map(chip => chip.getBoundingClientRect().right))).to.be.at.most(left - 1)
          if (width === 1440) {
            expect(new Set(chips.map(chip => chip.offsetTop)).size).to.be.greaterThan(1)
            const fields = row.parentElement.querySelector('#p2 .info-group.top')
            if (fields.getClientRects().length) {
              expect(row.getBoundingClientRect().bottom).to.be.at.most(fields.getBoundingClientRect().top)
            }
          }
        })
      }
      if (theme) cy.get('#opponent-tags-row').screenshot('gen5-ai-toolbar-wrapped')
      cy.get('#nav-tags .next').click()
      cy.get('#nav-tags .prev').should('be.visible')
    })
  }
})
