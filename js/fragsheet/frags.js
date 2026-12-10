dbName = "Frags"

function cloneEncounterSetData(setData) {
	if (!setData || typeof setData !== "object") {
		return {}
	}

	if (typeof structuredClone === "function") {
		return structuredClone(setData)
	}

	return JSON.parse(JSON.stringify(setData))
}

function sanitizeEncounterSetData(setData) {
	let sanitizedSetData = cloneEncounterSetData(setData)
	if (!sanitizedSetData["My Box"]) {
		sanitizedSetData["My Box"] = {}
	}

	delete sanitizedSetData["My Box"].moves
	delete sanitizedSetData["My Box"].isCustomSet
	delete sanitizedSetData["My Box"].level

	return sanitizedSetData
}

function cloneEncounterFragSplitIndexes(encounter) {
	const splits = encounter && encounter.fragSplitIndexes
	return splits && typeof splits === "object" && !Array.isArray(splits) ? { ...splits } : {}
}

function getStoredDeadMons() {
	if (!localStorage.deadMons) {
		return []
	}

	try {
		const parsed = JSON.parse(localStorage.deadMons)
		return Array.isArray(parsed) ? parsed : []
	} catch (_error) {
		return []
	}
}

function buildMinimalDeadEncounterSet(deadMon) {
	const speciesName = String(deadMon && deadMon.speciesName || "").trim()
	const met = String(deadMon && deadMon.met || "").trim()
	const nickname = String(deadMon && deadMon.nickname || "").trim()
	return {
		"My Box": {
			nn: nickname,
			met: met,
		}
	}
}

function syncImportedEncounterState(customsetsInput, deadMonsInput) {
	const currentEncounters = getEncounters()
	const nextEncounters = {}
	const customsetsMap = (customsetsInput && typeof customsetsInput === "object") ? customsetsInput : {}
	const deadMons = Array.isArray(deadMonsInput) ? deadMonsInput : getStoredDeadMons()
	const deadSpeciesLookup = {}
	const touchedSpecies = {}

	for (const [speciesName, encounter] of Object.entries(currentEncounters)) {
		nextEncounters[speciesName] = {
			setData: cloneEncounterSetData(encounter && encounter.setData),
			fragCount: typeof encounter.fragCount === "number" ? encounter.fragCount : 0,
			frags: Array.isArray(encounter.frags) ? [...encounter.frags] : [],
			fragSplitIndexes: cloneEncounterFragSplitIndexes(encounter),
			manualFrags: Array.isArray(encounter.manualFrags) ? [...encounter.manualFrags] : [],
			prevoFragCount: typeof encounter.prevoFragCount === "number" ? encounter.prevoFragCount : 0,
			alive: typeof encounter.alive === "boolean" ? encounter.alive : true,
			hide: Boolean(encounter.hide)
		}
	}

	for (const deadMon of deadMons) {
		const speciesName = String(deadMon && deadMon.speciesName || "").trim()
		if (!speciesName) {
			continue
		}
		deadSpeciesLookup[speciesName] = true
	}

	for (const [speciesName, setData] of Object.entries(customsetsMap)) {
		if (!setData || !setData["My Box"]) {
			continue
		}

		const previousEncounter = currentEncounters[speciesName] || {}
		const encounter = {
			setData: sanitizeEncounterSetData(setData),
			fragCount: typeof previousEncounter.fragCount === "number" ? previousEncounter.fragCount : 0,
			frags: Array.isArray(previousEncounter.frags) ? [...previousEncounter.frags] : [],
			fragSplitIndexes: cloneEncounterFragSplitIndexes(previousEncounter),
			manualFrags: Array.isArray(previousEncounter.manualFrags) ? [...previousEncounter.manualFrags] : [],
			prevoFragCount: typeof previousEncounter.prevoFragCount === "number" ? previousEncounter.prevoFragCount : 0,
			alive: !deadSpeciesLookup[speciesName],
			hide: Boolean(previousEncounter.hide)
		}

		nextEncounters[speciesName] = encounter
		touchedSpecies[speciesName] = true
	}

	for (const deadMon of deadMons) {
		const speciesName = String(deadMon && deadMon.speciesName || "").trim()
		if (!speciesName) {
			continue
		}

		if (!nextEncounters[speciesName]) {
			const previousEncounter = currentEncounters[speciesName] || {}
			nextEncounters[speciesName] = {
				setData: buildMinimalDeadEncounterSet(deadMon),
				fragCount: typeof previousEncounter.fragCount === "number" ? previousEncounter.fragCount : 0,
				frags: Array.isArray(previousEncounter.frags) ? [...previousEncounter.frags] : [],
				fragSplitIndexes: cloneEncounterFragSplitIndexes(previousEncounter),
				manualFrags: Array.isArray(previousEncounter.manualFrags) ? [...previousEncounter.manualFrags] : [],
				prevoFragCount: typeof previousEncounter.prevoFragCount === "number" ? previousEncounter.prevoFragCount : 0,
				alive: false,
				hide: Boolean(previousEncounter.hide)
			}
		} else {
			nextEncounters[speciesName].alive = false
			if (deadMon.met) {
				nextEncounters[speciesName].setData["My Box"].met = String(deadMon.met).trim()
			}
			if (deadMon.nickname) {
				nextEncounters[speciesName].setData["My Box"].nn = String(deadMon.nickname).trim()
			}
		}
		touchedSpecies[speciesName] = true
	}

	for (const [speciesName, encounter] of Object.entries(nextEncounters)) {
		if (!touchedSpecies[speciesName]) {
			continue
		}

		let preFrags = [0, [], false, false]
		try {
			preFrags = prevoData(speciesName, nextEncounters) || preFrags
		} catch (_error) {
			preFrags = [0, [], false, false]
		}

		encounter.prevoFragCount = Number(preFrags[0]) || 0
		if (!Array.isArray(encounter.frags)) {
			encounter.frags = []
		}
		encounter.fragCount = encounter.frags.length

		if (!encounter.setData["My Box"].met && preFrags[2]) {
			encounter.setData["My Box"].met = preFrags[2]
		}

		if (!encounter.setData["My Box"].nn && preFrags[3]) {
			encounter.setData["My Box"].nn = preFrags[3]
		}
	}

	localStorage.encounters = JSON.stringify(nextEncounters)
	window.encounters = nextEncounters
	if (typeof encounters !== "undefined") {
		encounters = nextEncounters
	}
	if (typeof window.refreshTables === "function" && window.gridApi) {
		try {
			window.refreshTables()
		} catch (_error) {
		}
	}

	return nextEncounters
}

window.syncImportedEncounterState = syncImportedEncounterState


// Add any new mons to encounters found in custom sets
// Adds frag count of prevos to any new mons found
function importEncounters() {
	return syncImportedEncounterState(customSets, getStoredDeadMons())
}

function watchLocalStorageProperty(propertyName, callback) {
  window.addEventListener('storage', (event) => {
    // The storage event only fires when localStorage is changed in OTHER tabs/windows
    if (event.key === propertyName) {
      callback({
        key: event.key,
        oldValue: event.oldValue,
        newValue: event.newValue,
        url: event.url
      });
    }
  });
}

function getEncounters() {
	if (localStorage.encounters && localStorage.encounters != "" ) {
		return JSON.parse(localStorage.encounters)
	} else {
		return {}
	}	
}

function resetEncounters() {
	localStorage.encounters = ""
	if (typeof customSets != "undefined") {
		return importEncounters()
	}
	console.log("Encounters cleared")
}

function extractLevel(str) {
    const match = str.match(/Lvl (-?\d+)/);
    return match ? match[1] : null;
}

function addFrag(e, options = {}) {
	// Retain the sprite-click exclusions; the explicit KO button may record any
	// imported player encounter without toggling away an existing credit.
	if (!options.addOnly && (TITLE == "Pokemon Null" || isPlatinumKaizoTitle(TITLE))) return
	if (e && typeof e.preventDefault === "function") e.preventDefault()
	const playerSet = $('.player.set-selector').first().val() || $('#p1 .select2-chosen').first().text() || ""
	const opposingSet = $('.opposing.set-selector').first().val() || $('#p2 .select2-chosen').first().text() || ""
	const speciesName = String(playerSet).split(" (")[0].trim()
	let fragged = String(opposingSet).replace(/\[[^\]]*\]$/, "").trim()
	if (!speciesName || !fragged) return
	let actualLevel = Number($('#levelR1').val())
	if (!Number.isFinite(actualLevel) || actualLevel <= 0) actualLevel = Number($('#levelL1').val()) || 1
	fragged = fragged.replace(/(Lvl\s+)-?\d+/, `$1${actualLevel}`)
	const currentEncounters = getEncounters()
	const encounter = currentEncounters[speciesName]
	if (!encounter) {
		alert(`${speciesName} not found in encounter list. Import your party/box first.`)
		return
	}
	encounter.frags = Array.isArray(encounter.frags) ? encounter.frags : []
	encounter.manualFrags = Array.isArray(encounter.manualFrags) ? encounter.manualFrags : []
	const alreadyRecorded = encounter.frags.includes(fragged)
	if (alreadyRecorded && options.addOnly) return currentEncounters
	if (alreadyRecorded) {
		encounter.frags = encounter.frags.filter(item => item !== fragged)
		encounter.manualFrags = encounter.manualFrags.filter(item => item !== fragged)
		if (encounter.fragSplitIndexes) delete encounter.fragSplitIndexes[fragged]
	} else {
		encounter.frags.push(fragged)
		if (!encounter.manualFrags.includes(fragged)) encounter.manualFrags.push(fragged)
		if (typeof getTrainerPreviewTrainerIdFromSet === "function" && typeof window.getManualFragTrainerSplitIndex === "function") {
			const splitIndex = window.getManualFragTrainerSplitIndex(getTrainerPreviewTrainerIdFromSet(opposingSet))
			if (splitIndex != null) {
				encounter.fragSplitIndexes = cloneEncounterFragSplitIndexes(encounter)
				encounter.fragSplitIndexes[fragged] = splitIndex
			}
		}
	}
	encounter.fragCount = encounter.frags.length
	localStorage.encounters = JSON.stringify(currentEncounters)
	window.encounters = currentEncounters
	if (typeof window.refreshTables === "function" && window.gridApi) window.refreshTables()
	const feedback = alreadyRecorded ? '#p2 .unfrag-text' : '#p2 .frag-text'
	$(feedback).show()
	setTimeout(function() { $(feedback).hide() }, 300)
	$('#frag-count').text(`Frags: ${encounter.fragCount}`).toggle(encounter.fragCount > 0 && $('#met-loc').is(':visible'))
	return currentEncounters
}

function toggleEncounterStatus(e) {
	e.preventDefault()
	if (!splitData[TITLE]) {
		return
	}
	let speciesName = getCalcSpeciesFromSetId($('#p1 input.set-selector').val())
	let currentEncounters = getEncounters()
	if (!currentEncounters[speciesName]) return

	currentEncounters[speciesName].alive = !currentEncounters[speciesName].alive
	localStorage.encounters = JSON.stringify(currentEncounters)

	if (currentEncounters[speciesName].alive) {
		$('#p1 .unfrag-text').show()

		setTimeout(function() {
			$('#p1 .unfrag-text').hide()
		},300)
	} else {
		$('#p1 .frag-text').show()

		setTimeout(function() {
			$('#p1 .frag-text').hide()
		},300)
	}

	console.log(`${speciesName} marked as alive: ${currentEncounters[speciesName].alive}`)
}

// Returns [fragCount, frags, met location, nickname]
function prevoData(speciesName, encounters) {
    let resolvedSpeciesName = speciesName
    let evoEntry = evoData[resolvedSpeciesName]

    if (!evoEntry && speciesName.includes("-")) {
        resolvedSpeciesName = speciesName.split("-")[0]
        evoEntry = evoData[resolvedSpeciesName]
    }

    if (!evoEntry) {
        return [0, [], false, false]
    }

    let ancestor = evoEntry["anc"] || resolvedSpeciesName
    let ancestorEntry = evoData[ancestor]

    if (!ancestorEntry && ancestor.includes("-")) {
        ancestor = ancestor.split("-")[0]
        ancestorEntry = evoData[ancestor]
    }

    if (!ancestorEntry) {
        return [0, [], false, false]
    }

    if (ancestor == resolvedSpeciesName) {
        return [0, [], false, false]
    }

    let evos = [ancestor].concat(ancestorEntry["evos"] || [])

    // Look for later evolutions first
    for (let i = evos.length - 1; i >= 0; i--) {
        mon = evos[i]
        if (encounters[mon] && mon != resolvedSpeciesName) {
            return [encounters[mon].fragCount, encounters[mon].frags, encounters[mon].setData["My Box"].met, encounters[mon].setData["My Box"].nn]
        }
    }

    return [0, [], false, false]
}

function shouldHidePrevo(speciesName) {
	if (typeof window.shouldHideImportedPrevo === "function") {
		return window.shouldHideImportedPrevo(speciesName, customSets)
	}

	return false
}


$(document).ready(function(){

	let url = location.href.replace("index.html", "frags.html")
	if (location.href.includes("Dynamic-Calc-Decomps/?data") || location.href.includes("localhost:3001/?data")){
	  url = url.split("?data").join("frags.html?data");
	}
	$('#fragsheet-link').attr('href', url)

	$(document).on('click', '#p2 .poke-sprite', addFrag)
	if (localStorage.encounters && localStorage.encounters != "") {
		$('#fragsheet-howto').show()
	}

	watchLocalStorageProperty('customsets', (data) => {
	  console.log("Customsets Updated, refreshing table")

	  customSets = JSON.parse(localStorage.customsets)

	  delete SETDEX_BW[localStorage.toDelete]['My Box']

            // $(`[data-id='${$('.set-selector')[0].value}']`).remove()

	  get_box()
      box_rolls()
	});

})
