describe('Switching In battle state', () => {
  for (const [source, gameGen] of [['pt', 4], ['bw', 5]]) {
    it(`distinguishes switching in from switching out in Gen ${gameGen}`, () => {
      cy.visit(`./?data=${source}&view=calculator`, {
        onBeforeLoad(win) {
          win.localStorage.clear()
        },
      })
      cy.window().should(win => {
        expect(win.gameGen).to.eq(gameGen)
        expect(win.eval('initializing || changingSets')).to.eq(false)
      })
      cy.get('#switchingInR').then($control => {
        if (!$control.siblings('label').is(':visible')) {
          cy.get('#toggle-additional-field-options').click()
        }
      })
      cy.get('label[for="switchingInR"]').click()
      cy.window().then(win => {
        expect(win.createField().defenderSide.isSwitching).to.eq('in')
      })
      cy.get('label[for="switchingR"]').click()
      cy.get('#switchingInR').should('not.be.checked')
      cy.window().then(win => {
        expect(win.createField().defenderSide.isSwitching).to.eq(true)
      })
      cy.get('label[for="switchingInR"]').click()
      cy.get('#switchingR').should('not.be.checked')
      cy.get('label[for="switchingInR"]').click()
      cy.window().then(win => {
        expect(win.createField().defenderSide.isSwitching).to.eq(false)
      })
    })
  }
})
