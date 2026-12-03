describe('Gen 4 save banks', () => {
  const bankSize = 0x40000
  const partyCountOffset = 0x9C
  const pcOffset = 0xCF30

  function openCalc(source) {
    cy.visit(`/?data=${source}&view=calculator`, {
      onBeforeLoad(win) {
        win.localStorage.clear()
      },
    })
    cy.window({timeout: 30000}).should(win => {
      expect(win.baseGame).to.eq('Pt')
      expect(win.eval('initializing || changingSets')).to.eq(false)
    })
  }

  function uploadSyntheticSave({secondBank = false} = {}) {
    cy.window().then(win => {
      const save = new Uint8Array(secondBank ? 2 * bankSize : bankSize)
      const view = new DataView(save.buffer)

      function writePokemon(offset, species, isParty) {
        const words = Array(64).fill(0)
        words[0] = species
        words[32] = 0xFFFF
        const checksum = win.getDsPkmChecksum(words)
        view.setUint16(offset + 6, checksum, true)
        win.encryptData(words, checksum).forEach((word, i) => view.setUint16(offset + 8 + i * 2, word, true))
        if (isParty) {
          win.encryptData(Array(50).fill(0), 0, 50)
            .forEach((word, i) => view.setUint16(offset + 136 + i * 2, word, true))
        }
      }

      view.setUint32(0xCF2C - 16, 1, true)
      view.setUint32(0xCF2C + 0x121E4 - 16, secondBank ? 3 : 1, true)
      save[partyCountOffset] = 1
      writePokemon(partyCountOffset + 4, 25, true) // Pikachu
      writePokemon(pcOffset, 133, false) // Eevee

      if (secondBank) {
        // The selected trainer counter matches the second PC bank, not the larger PC counter.
        view.setUint32(bankSize + 0xCF2C - 16, 2, true)
        view.setUint32(bankSize + 0xCF2C + 0x121E4 - 16, 2, true)
        save[bankSize + partyCountOffset] = 1
        writePokemon(bankSize + partyCountOffset + 4, 19, true) // Rattata
        writePokemon(bankSize + pcOffset, 41, false) // Zubat
      }

      cy.get('#save-upload-g45').selectFile({
        contents: Cypress.Buffer.from(save), fileName: 'gen4-save-banks.sav',
      }, {force: true})
    })
  }

  for (const source of ['pk', 'pt']) {
    it(`imports party and PC records from a single save bank in ${source}`, () => {
      openCalc(source)
      uploadSyntheticSave()
      cy.window().should(win => {
        const sets = JSON.parse(win.localStorage.customsets || '{}')
        expect(sets.Pikachu?.['My Box']?.level).to.eq(1)
        expect(sets.Eevee?.['My Box']?.level).to.eq(1)
        expect(win.partyMons.Pikachu).to.eq(0)
        expect(win.boxPokOffsets.Eevee?.offset).to.eq(pcOffset)
      })
    })
  }

  it('preserves active party and paired PC bank selection in full-size saves', () => {
    openCalc('pk')
    uploadSyntheticSave({secondBank: true})
    cy.window().should(win => {
      const sets = JSON.parse(win.localStorage.customsets || '{}')
      expect(sets.Pikachu).not.to.exist
      expect(sets.Eevee).not.to.exist
      expect(sets.Rattata?.['My Box']?.level).to.eq(1)
      expect(sets.Zubat?.['My Box']?.level).to.eq(1)
      expect(win.partyMons.Rattata).to.eq(0)
      expect(win.boxPokOffsets.Zubat?.offset).to.eq(bankSize + pcOffset)
    })
  })

  const platinumKaizoSave = Cypress.env('platinumKaizoSave')
  if (platinumKaizoSave) {
    it('imports the reported Platinum Kaizo Pumpkin Patch save', () => {
      openCalc('pk')
      cy.get('#save-upload-g45').selectFile(platinumKaizoSave, {force: true})
      cy.window().should(win => {
        expect(win.partyCount).to.eq(6)
        expect(win.partySlotMetadata.filter(slot => slot?.valid)).to.have.length(6)
        expect(Object.keys(win.boxPokOffsets).length).to.be.greaterThan(0)
        expect(Object.keys(JSON.parse(win.localStorage.customsets || '{}')).length).to.be.greaterThan(6)
      })
    })
  }
})
