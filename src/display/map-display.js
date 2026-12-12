const currentAppVersion = "5"

const urlParams = new URLSearchParams(window.location.search)

var currentMapCountry
var currentMapType

var mapSources
var mapSourceIDs
var currentCustomMapSource
var currentCompareMapSource

var mapRegionIDToName

var currentMapSource

var currentDisplayDate
var displayMapQueue = []
var isRunningDisplayMapQueue = false

var svgPanZoomController
var baseOutlineStrokeWidths = {} // map view ID -> #outlines stroke-width at 1x zoom
var svgPanZoomControllerOwnerID = null // which map (by ID) the current controller belongs to, so we know whose pan/zoom to remember
var savedMapZoomStates = {} // mapID -> {zoom, fx, fy}, so switching maps and coming back restores where you left off

// Raw pixel pan values are meaningless across two different SVGs (different natural sizes/viewBoxes) -
// copying them directly is what caused the "wrong zoom for a second" and clipping bugs. Instead we save
// zoom level (already relative - 1 means "the fit level", regardless of the SVG's actual size) plus the
// on-screen center point as a FRACTION of the SVG's own viewBox (fx, fy each 0-1). Restoring that same
// fraction on a different SVG lands on the same approximate position even if that SVG is a totally
// different size/shape.
function getRelativeZoomState(controller)
{
  var sizes = controller.getSizes()
  var pan = controller.getPan()

  var svgCenterX = (sizes.width/2 - pan.x) / sizes.realZoom
  var svgCenterY = (sizes.height/2 - pan.y) / sizes.realZoom

  return {
    zoom: controller.getZoom(),
    fx: (svgCenterX - sizes.viewBox.x) / sizes.viewBox.width,
    fy: (svgCenterY - sizes.viewBox.y) / sizes.viewBox.height
  }
}

function getCurrentMapViewID()
{
  return currentMapType.getID() + (currentViewingState == ViewingState.zooming ? ":" + (currentMapZoomRegion ?? "") : "")
}

function applyRelativeZoomState(controller, state)
{
  controller.zoom(state.zoom)

  var sizes = controller.getSizes()
  var targetSVGX = sizes.viewBox.x + state.fx*sizes.viewBox.width
  var targetSVGY = sizes.viewBox.y + state.fy*sizes.viewBox.height

  controller.pan({
    x: sizes.width/2 - targetSVGX*sizes.realZoom,
    y: sizes.height/2 - targetSVGY*sizes.realZoom
  })
}
var pannedDuringClick = false

var selectedParty

// DEFAULT VALUES
const standardMarginValues = {afe: 15, likely: 5, lean: 1, tilt: Number.MIN_VALUE}
const solidMarginValues = {solid: 30, safe: 15, likely: 5, lean: 1, tilt: Number.MIN_VALUE}

// === FOR PRESETS ===
// For Normal
const standardMarginPresetValues = [
  {safe: 15, likely: 5, lean: 1},
  {safe: 10, likely: 5, lean: 1},
  {safe: 20, likely: 10, lean: 3},
]

// For Solid
const solidMarginPresetValues = [
  {solid: 30, safe: 15, likely: 5, lean: 1},
  {solid: 20, safe: 10, likely: 5, lean: 1},
  {solid: 20, safe: 15, likely: 5, lean: 1},
  {solid: 15, safe: 10, likely: 5, lean: 1},
]

// Custom Presets for Maptypes
const mapTypeMarginPresets = [
  {sourceIDs: ["JJU-Past-House-Elections"], margins: {solid: 50, safe: 30, likely: 20, lean: 10}},
  {sourceIDs: ["JJU-Past-House-Elections"], margins: {safe: 30, likely: 20, lean: 10}}
]



const marginsCookieName = "global-margins"
const marginPresetCookieName = "margin-preset"
const mapSpecificMarginPresetCookieName = "map-specific-margin-presets"
var marginNames = {solid: "Solid", safe: "Safe", likely: "Likely", lean: "Lean", tilt: "Tilt"}
var solidMarginEnabled = false
var selectedMarginPresetIndices = {standard: null, solid: null}
var selectedMapSpecificMarginPresetIDs = {}

var defaultMarginValues
var marginValues
try
{
  const raw = getCookie(marginsCookieName)
  const parsed = raw ? JSON.parse(raw) : null
  if (parsed && typeof parsed === 'object')
  {
    if (parsed.marginValues)
    {
      solidMarginEnabled = !!parsed.solidEnabled
      defaultMarginValues = fillMissingSolidMarginValues(parsed.marginValues)
    }
    else
    {
      defaultMarginValues = fillMissingSolidMarginValues(parsed)
    }
  }
  else
  {
    defaultMarginValues = fillMissingSolidMarginValues(standardMarginValues)
  }
}
catch (e)
{
  defaultMarginValues = fillMissingSolidMarginValues(standardMarginValues)
}

marginValues = cloneObject(defaultMarginValues)

try
{
  const savedPreset = getCookie(marginPresetCookieName)
  if (savedPreset){
    const legacyPreset = savedPreset.match(/^(standard|solid):(\d+)$/)
    const [standardValue, solidValue] = legacyPreset
      ? [legacyPreset[1] === "standard" ? legacyPreset[2] : "", legacyPreset[1] === "solid" ? legacyPreset[2] : ""]
      : savedPreset.split(',')
    const standardIndex = standardValue ? Number(standardValue) : null
    const solidIndex = solidValue ? Number(solidValue) : null
    if (Number.isInteger(standardIndex) && standardMarginPresetValues[standardIndex])
    {
      selectedMarginPresetIndices.standard = standardIndex
    }
    if (Number.isInteger(solidIndex) && solidMarginPresetValues[solidIndex])
    {
      selectedMarginPresetIndices.solid = solidIndex
    }
  }
}
catch (error)
{
  console.error("Unable to read saved margin preset", error)
}

try
{
  const savedMapSpecificPresets = getCookie(mapSpecificMarginPresetCookieName)
  const parsedMapSpecificPresets = savedMapSpecificPresets ? JSON.parse(savedMapSpecificPresets) : null
  if (parsedMapSpecificPresets && typeof parsedMapSpecificPresets === "object" && !Array.isArray(parsedMapSpecificPresets))
  {
    selectedMapSpecificMarginPresetIDs = Object.fromEntries(
      Object.entries(parsedMapSpecificPresets).filter(([, presetID]) => typeof presetID === "string")
    )
  }
}
catch (error)
{
  console.error("Unable to read saved map-specific margin presets", error)
}

function getMarginPresetMode(){
  return solidMarginEnabled ? "solid" : "standard"
}

/* // StateLegCode
function isLegViewMarginProfile(){
  const mapSourceID = currentMapSource?.getID()
  return currentMapType?.getID() == USAStateLegislatureMapType.getID()
    && currentViewingState == ViewingState.viewing
    && (mapSourceID == "Past-State-Legislature" || mapSourceID == "Past-State-Legislature-Elections")
}

function shouldPersistMarginPreferences(){
  return !isLegViewMarginProfile()
}

function getLegViewMarginPreset(){
  return {
    ...(solidMarginEnabled ? {solid: 66.67} : {}),
    safe: 15,
    likely: 5,
    lean: 2,
    tilt: Number.MIN_VALUE
  }
}
*/

function getMapSpecificMarginPresetScopeKey(){
  const mapTypeID = currentMapType?.getID()
  const mapSourceID = currentMapSource?.getID()
  return mapTypeID && mapSourceID ? `${mapTypeID}:${mapSourceID}:${getMarginPresetMode()}` : null
}

function getMapSpecificMarginPresets(){
  const mapTypeID = currentMapType?.getID()
  const mapSourceID = currentMapSource?.getID()

  return mapTypeMarginPresets
    .filter(preset => preset && preset.margins &&
      preset.sourceIDs?.includes(mapSourceID) &&
      (preset.margins.solid != null) === solidMarginEnabled)
    .map(preset => ({
      ...preset.margins,
      mapSpecificPresetID: `${mapTypeID}:${mapSourceID}:${Object.entries(preset.margins).map(([key, value]) => `${key}-${value}`).join("/")}`
    }))
}

function getSelectedMarginPresetIndex(){
  const scopeKey = getMapSpecificMarginPresetScopeKey()
  const selectedPresetID = scopeKey ? selectedMapSpecificMarginPresetIDs[scopeKey] : null
  if (selectedPresetID)
  {
    const selectedIndex = getMarginPresetCycleValues().findIndex(preset => preset.mapSpecificPresetID === selectedPresetID)
    if (selectedIndex >= 0) { return selectedIndex }
  }

  return selectedMarginPresetIndices[getMarginPresetMode()]
}

function setSelectedMarginPresetIndex(index){
  /* // StateLegCode
  if (isLegViewMarginProfile()) { return }
  */

  const scopeKey = getMapSpecificMarginPresetScopeKey()
  const presets = getMarginPresetCycleValues()
  const selectedPreset = Number.isInteger(index) ? presets[index] : null
  if (scopeKey && getMapSpecificMarginPresets().length > 0)
  {
    if (selectedPreset?.mapSpecificPresetID)
    {
      selectedMapSpecificMarginPresetIDs[scopeKey] = selectedPreset.mapSpecificPresetID
      return
    }
    delete selectedMapSpecificMarginPresetIDs[scopeKey]
  }

  selectedMarginPresetIndices[getMarginPresetMode()] = index
}

function persistSelectedMarginPreset(){
  /* // StateLegCode
  if (isLegViewMarginProfile()) { return }
  */

  setCookie(marginPresetCookieName, `${selectedMarginPresetIndices.standard ?? ""},${selectedMarginPresetIndices.solid ?? ""}`)
  setCookie(mapSpecificMarginPresetCookieName, JSON.stringify(selectedMapSpecificMarginPresetIDs))
}

function fillMissingSolidMarginValues(values){
  values = values ? cloneObject(values) : {}

  const shouldForceSolidDefaults = solidMarginEnabled && (values.solid == null)
  const baseDefaults = shouldForceSolidDefaults || solidMarginEnabled ? solidMarginValues : standardMarginValues

  const orderedMarginValues = {}
  for (const marginID of Object.keys(marginNames))
  {
    if (marginID === "tilt")
    {
      orderedMarginValues[marginID] = values[marginID] ?? standardMarginValues[marginID]
      continue
    }

    orderedMarginValues[marginID] = shouldForceSolidDefaults ? (baseDefaults[marginID] ?? standardMarginValues[marginID]) : (values[marginID] ?? baseDefaults[marginID] ?? standardMarginValues[marginID])
  }

  return orderedMarginValues
}

function normalizeMarginPresetValues(values){
  if (!values || typeof values !== 'object')
  {
    return {tilt: Number.MIN_VALUE}
  }

  const normalized = cloneObject(values)
  if (normalized.tilt == null)
  {
    normalized.tilt = Number.MIN_VALUE
  }
  return normalized
}

function getMarginPresetLabel(values){
  if (values?.name) { return values.name }

  return ["lean", "likely", "safe", "solid", "tilt"]
    .map(marginID => values[marginID])
    .filter(value => value != null && value !== Number.MIN_VALUE)
    .join('/')
}

function getMarginPresetCycleValues(){
  /* // StateLegCode
  if (isLegViewMarginProfile())
  {
    return [getLegViewMarginPreset()]
  }
  */

  const presets = solidMarginEnabled ? [...solidMarginPresetValues] : [...standardMarginPresetValues]
  const customMargins = currentMapSource?.getCustomDefaultMargins()
  if (customMargins && (customMargins.solid != null) === solidMarginEnabled &&
      !presets.some(preset => ["solid", "safe", "likely", "lean"].every(key =>
        (preset[key] == null ? null : Number(preset[key])) === (customMargins[key] == null ? null : Number(customMargins[key])))))
  {
    presets.push(customMargins)
  }
  return [...presets, ...getMapSpecificMarginPresets()]
}

function getMarginPresetIndex(){
  /* // StateLegCode
  if (isLegViewMarginProfile()) { return 0 }
  */

  const presets = getMarginPresetCycleValues()
  const selectedIndex = getSelectedMarginPresetIndex()
  if (Number.isInteger(selectedIndex) && presets[selectedIndex])
  {
    return selectedIndex
  }

  const matchingIndex = presets.findIndex(preset => Object.entries(preset)
    .filter(([key]) => key !== "mapSpecificPresetID" && key !== "name")
    .every(([key, value]) => Number(marginValues[key]) === Number(value)))
  return matchingIndex < 0 ? 0 : matchingIndex
}

function getMarginValuesForPreset(baseValues, preset){
  const marginPresetValues = Object.fromEntries(Object.entries(preset).filter(([key]) =>
    Object.prototype.hasOwnProperty.call(marginNames, key)))
  return fillMissingSolidMarginValues({...baseValues, ...normalizeMarginPresetValues(marginPresetValues)})
}

function applyMarginPreset(preset){
  marginValues = getMarginValuesForPreset(marginValues, preset)

  persistSelectedMarginPreset()
  if (!currentMapSource || currentMapSource.getCustomDefaultMargins() == null)
  {
    defaultMarginValues = cloneObject(marginValues)
    setCookie(marginsCookieName, JSON.stringify({marginValues: marginValues, solidEnabled: solidMarginEnabled}))
  }

  if (showingDataMap)
  {
    displayDataMap()
  }

  createMarginEditDropdownItems(currentMapSource.getCustomDefaultMargins() == null)
}

function getActiveMarginKeys(){
  return Object.keys(marginNames).filter(marginID => marginID !== "solid" || solidMarginEnabled)
}

/* // StateLegCode
function getLegViewMarginValues(baseValues = defaultMarginValues){
  return fillMissingSolidMarginValues({...baseValues, ...getLegViewMarginPreset()})
}

function syncStateLegislatureMarginProfile(){
  if (currentMapType?.getID() != USAStateLegislatureMapType.getID()) { return false }

  const sourceMargins = currentMapSource?.getCustomDefaultMargins()
  const baseMargins = sourceMargins == null ? defaultMarginValues : fillMissingSolidMarginValues(sourceMargins)
  marginValues = isLegViewMarginProfile()
    ? getLegViewMarginValues(baseMargins)
    : fillMissingSolidMarginValues(baseMargins)
  return true
}
*/

const defaultRegionFillColor = TossupParty.getMarginColors().safe
const regionFillAnimationDuration = 0.1
const regionStrokeAnimationDuration = 0.06

const regionSelectColor = "#ffffff"
const regionDeselectColor = "#181922" //#555

const regionDisabledColor = "#202126"

const flipPatternBrightnessFactor = 0.825
const flipPatternHeight = 7
const flipPatternWidth = 7

const linkedRegions = [["MD", "MD-button"], ["DE", "DE-button"], ["NJ", "NJ-button"], ["CT", "CT-button"], ["RI", "RI-button"], ["MA", "MA-button", "MA-N"], ["VT", "VT-button"], ["NH", "NH-button"], ["HI", "HI-button"], ["DC", "DC-button"], ["AS", "AS-button"], ["GU", "GU-button"], ["MP", "MP-button"], ["VI", "VI-button"], ["ME-AL", "ME-AL-land", "ME"], ["ME-D1", "ME-D1-land"], ["ME-D2", "ME-D2-land"], ["NE-AL", "NE-AL-land", "NE"], ["NE-D1", "NE-D1-land"], ["NE-D2", "NE-D2-land"], ["NE-D3", "NE-D3-land"]]
/* // StateLegCode
const nonStateRegionIDs = new Set(["DC", "PR", "VI", "GU", "MP", "AS"])

function shouldHideNonStateRegion(regionID)
{
  return nonStateRegionIDs.has(regionID) && currentMapType.getMapSettingValue("showNonStates") === false
}
*/

const noInteractSVGRegionAttribute = "data-nointeract"
const noCountSVGRegionAttribute = "data-nocount"
const isDistrictBoxRegionAttribute = "data-isdistrictbox"

const subregionSeparator = "__"

var displayRegionDataArray
var selectedVoteshareRegionIDs = new Set()
const regionIDsToIgnore = [/.+-button/, /.+-N/, /.+-land/]

var showingDataMap = false

var shouldDragSelect = false

var editingRegionEVs = false
var overrideRegionEVs = {}

var editingRegionMarginValue = false
var editingRegionVotesharePercentages = false
var voteshareEditRegion
var selectedVoteshareCandidate

var ignoreMapUpdateClickArray

var currentSliderDate
const initialKeyPressDelay = 500
const zoomKeyPressDelayForHalf = 3000
const maxDateSliderTicks = 60

var currentRound

var progressCircleDiv
const progressCircleDuration = 100
var lastIndicatorCircleProgress

const downloadIndicatorColor = '#3498db'
const csvParseIndicatorColor = '#3ac635'

var loaderStack = [LoaderType.hidden]

var currentViewingState

var currentEditingState

var currentMapZoomRegion

var selectedDropdownDivID = null

var showingHelpBox = false
var currentHelpBoxPage = 0
const helpBoxPages = [
  {subtitle: "Map Selection", body: `
  [T] Change types with the <span style='text-decoration: underline'>type dropdown</span><br>
  [President] ⇒ [Senate] ⇒ [House] ⇒ [Govs]<br>
  <img style='width: 85%; margin-top: 5rem;' src='./assets/help/map-type.png' /><br>
  <br>

  [0️⃣-9️⃣] Select maps with the <span style='text-decoration: underline'>map dropdown</span><br>
  <img style='width: 85%; margin-top: 5rem;' src='./assets/help/map-source.png' />
  `},
  {subtitle: "Map Viewing", body: `
  [⬇️ -5, ⬅️ -1, ➡️ +1, ⬆️ +5] Change the date with the <span style='text-decoration: underline'>slider</span><br>
  <img style='width: 75%; margin-top: 5rem;' src='./assets/help/slider.png' /><br>
  <br>
  
  Change margin thresholds with the <span style='text-decoration: underline'>margins dropdown</span><br>
  [M+1️⃣] Std ⇒ Lean 1%, Likely 5%, Safe 15%<br>
  [M+2️⃣] Alt ⇒ Safe 5%, Likely 3%, Lean 1%<br>
  <img style='width: 80%; margin-top: 5rem;' src='./assets/help/margins.png' /><br>
  
  <!--
  Compare between preset maps using the <span style='text-decoration: underline'>compare dropdown</span><br>
  Compare between other maps by selecting two checkboxes in the <span style='text-decoration: underline'>map dropdown</span>
  -->
  `},
  {subtitle: "Editing", body: `
  Copy with the <span style='text-decoration: underline'>copy button</span>, or [Enter]<br>
  Switch the current editing mode by selecting [Edit by margin] or [Edit by voteshare] in the <span style='text-decoration: underline'>copy dropdown</span><br>
  <br>

  When editing, first select a party in the <span style='text-decoration: underline'>parties box</span> by clicking the respective button or using the number keys [1️⃣-4️⃣]<br>
  <br>

  If editing by margin, [Left Click] to cycle:<br>
  Safe ⇒ Likely ⇒ Lean ⇒ Tilt<br>
  and [Right Click] to cycle in reverse:<br>
  Tilt ⇒ Lean ⇒ Likely ⇒ Safe<br>
  <br>

  If editing by voteshare, click to begin editing a region, and click again to save<br>
  Control-click regions to select them; press [Escape] to clear the selection. Shift actions apply only to selected regions when any are selected.<br>
  Change the candidates with the cursor or by using the arrow keys [⬆️, ⬇️]<br>
  Set a candidate's voteshare to 0 to remove<br>
  `}
]

$(async function() {
  setMapCountries()
  
  currentMapCountry = mapCountries[getCookie("currentMapCountry") ?? mapCountryIDs[0]] ?? mapCountries[mapCountryIDs[0]]
  $("#cycleMapCountryButton").find("img").attr('src', currentMapCountry.getIconURL())

  await initializeDatabases()

  reloadForNewMapCountry(true)

  preloadAssets([
    "assets/icon-download-none.png",
    "assets/icon-download.png",
    "assets/icon-loading.png",
    "assets/icon-download-complete.png",

    "assets/fivethirtyeight-large.png",
    "assets/jhk-large.png",
    "assets/cookpolitical-large.png",
    "assets/wikipedia-large.png",
    "assets/lte-large.png"
  ])

  createMarginEditDropdownItems()
  updateSelectedEditMode()

  addDivEventListeners()

  addTextBoxSpacingCSS()

  updateCountdownTimer()
  setTimeout(function() {
    setInterval(function() {
      updateCountdownTimer()
    }, 1000)
  }, 1000-((new Date()).getTime()%1000))

  $.ajaxSetup({cache: false})
})

async function reloadForNewMapCountry(initialLoad, loadMapType = true)
{
  mapTypes = currentMapCountry.getMapTypes()
  mapTypeIDs = currentMapCountry.getMapTypeIDs()
  
  let { parties, dropdownIDs, mainIDs, majorThirdPartyCandidateIDs } = currentMapCountry.getPoliticalPartyData()
  politicalParties = parties
  mainPoliticalPartyIDs = mainIDs
  majorThirdPartyCandidates = majorThirdPartyCandidateIDs
  
  dropdownPoliticalPartyIDs = defaultDropdownPoliticalPartyIDs = dropdownIDs
  createPartyDropdowns()
  
  countdownTimes = currentMapCountry.getCountdownTimes()
  createCountdownDropdownItems()
  
  currentMapType = mapTypes[getCookie(`${currentMapCountry.getID()}-currentMapType`) ?? getCookie("currentMapType") ?? currentMapCountry.getDefaultMapTypeID()] ?? mapTypes[currentMapCountry.getDefaultMapTypeID()]
  $("#cycleMapTypeButton").find("img").attr('src', currentMapType.getIconURL())
  
  loadMapType && await reloadForNewMapType(initialLoad)
}

async function reloadForNewMapType(initialLoad, loadMapSource = true)
{
  var previousDateOverride
  if (!initialLoad)
  {
    previousDateOverride = currentSliderDate ? currentSliderDate.getTime() : null
    clearMap(true, false)
  }

  mapSources = currentMapType.getMapSources()
  mapSourceIDs = currentMapType.getMapSourceIDs()
  currentCustomMapSource = currentMapType.getCustomMapSource()
  currentCompareMapSource = currentMapType.getCompareMapSource()
  mapRegionIDToName = currentMapType.getRegionIDToName()

  if (currentMapType.getCustomMapEnabled())
  {
    $("#editDoneButton").removeClass('topnavdisable')
    $("#editDoneDropdownContent").removeClass('topnavdisable')
    $("#editDoneDropdownContent").css("opacity", "100%")
  }
  else
  {
    $("#editDoneButton").addClass('topnavdisable')
    $("#editDoneDropdownContent").addClass('topnavdisable')
    $("#editDoneDropdownContent").css("opacity", "0%")
  }

  if (currentMapType.getCompareMapEnabled())
  {
    $("#compareButton").removeClass('topnavdisable')
    $("#compareDropdownContent").removeClass('topnavdisable')
    $("#compareDropdownContent").css("opacity", "100%")
  }
  else
  {
    $("#compareButton").addClass('topnavdisable')
    $("#compareDropdownContent").addClass('topnavdisable')
    $("#compareDropdownContent").css("opacity", "0%")
  }

  selectedParty = null
  displayRegionDataArray = {}
  showingDataMap = false
  ignoreMapUpdateClickArray = []
  currentSliderDate = null
  currentEditingState = EditingState.viewing
  currentViewingState = currentMapType.getMapSettingValue("presViewingType") ? ViewingState.splitVote : ViewingState.viewing
  currentMapZoomRegion = null

  resetCompareVariables()
  
  createMapCountryDropdownItems()
  createMapTypeDropdownItems()
  createMapCycleDropdownItems()
  createComparePresetDropdownItems()
  createMapSourceDropdownItems()

  const savedMapSourceID = currentMapType.getCurrentMapSourceID()
  const customMapSource = currentMapType.getCustomMapSource()
  currentMapSource = (savedMapSourceID && savedMapSourceID in mapSources && !(customMapSource && !currentMapType.getCustomMapEnabled() && savedMapSourceID == customMapSource.getID())) ? mapSources[savedMapSourceID] : mapSources[currentMapType.getMapSourceIDs()[0]]
  
  if (initialLoad)
  {
    const mapID = urlParams.get('id')
    if (mapID)
    {
      currentMapSource = NullMapSource
      openUserMap(mapID)
    }
  }
  if (!loadMapSource)
  {
    currentMapSource = NullMapSource
  }
  updateCNNMapRefreshButtonVisibility()

  createSettingsDropdownItems()
  
  if (currentMapSource.getID() == NullMapSource.getID())
  {
    $("#sourceToggleButton").addClass('active')
  }
  
  currentMapType.resetOverrideSVGPath()
  await loadMapSVGFile()

  $("#totalsPieChart").remove()
  $("#totalsPieChartContainer").prepend('<canvas id="totalsPieChart"></canvas>')
  $("#totalsPieChartOverlayText").html("")

  loaderStack = [LoaderType.hidden]
  updateLoaderVisibility()
  
  updateSVGViewbox()

  $("#mapZoomControls").trigger('hide')

  populateRegionsArray()
  for (let partyID of dropdownPoliticalPartyIDs)
  {
    if (partyID == TossupParty.getID() || !politicalParties[partyID]) { continue }
    politicalParties[partyID].setCandidateName(politicalParties[partyID].getNames()[0])
  }
  displayPartyTotals()

  setupTotalsPieChart()
  updateTotalsPieChart()

  await updateIconsBasedOnLocalCSVData()

  if (currentMapSource.getID() != NullMapSource.getID())
  {
    updateNavBarForNewSource(false, false)
    loadDataMap(false, false, previousDateOverride)
  }
  else
  {
    updateNavBarForNewSource(true, false)
  }
}

function loadMapSVGFile(handleNewSVG, fadeForNewSVG)
{
  let loadSVGFilePromise = new Promise((resolve) => {
    addLoader(LoaderType.standard)

    if (fadeForNewSVG)
    {
      $("#svgdata").css('opacity', "0")
    }

    handleNewSVG = handleNewSVG || async function(resolve, svgPath) {
      if (svgPath instanceof Array)
      {
        await handleSVGZooming(resolve, svgPath, handleNewSVGFields, fadeForNewSVG)
      }
      else
      {
        handleNewSVGFields(resolve, fadeForNewSVG)
      }
    }

    currentMapType.loadSVG().then((svgPath) => {
      handleNewSVG(resolve, svgPath)
    })
  })

  return loadSVGFilePromise
}

function handleNewSVGFields(resolve, _, fadeForNewSVG, updateViewboxOutlines = false, zoomControlsVisibility = null)
{
  if (fadeForNewSVG)
  {
    $("#mapcontainertmp #svgdata").css('opacity', "0")
  }

  // updateSVGViewbox($("#mapcontainertmp #svgdata"), updateViewboxOutlines)

  $("#mapcontainer").html($("#mapcontainertmp").html())
  $("#mapcontainertmp").empty()
  
  updateSVGViewbox($("#mapcontainer #svgdata"), updateViewboxOutlines)

  setOutlineDivProperties()
  restoreVoteshareRegionSelection()
  updateMapElectoralVoteText()

  if (currentMapType.getMapSettingValue("flipStates"))
  {
    generateFlipPatternsFromPartyMap(politicalParties)
  }
  
  let shadowFilter = document.createElement('filter')
  document.getElementById("svgdefinitions").appendChild(shadowFilter)
  shadowFilter.outerHTML = '<filter id="text-shadow"><feDropShadow dx="0.1" dy="0.2" stdDeviation="0.1" /></filter>'
  
  setTimeout(() => $("#text text").css('filter', 'url(#text-shadow)'), 0)

  removeLoader(LoaderType.standard)
  
  if (zoomControlsVisibility != null) $("#mapZoomControls").trigger(zoomControlsVisibility ? 'show' : 'hide')
  if (fadeForNewSVG)
  {
    $("#svgdata").css('opacity', "1")
  }

  resolve()
}

async function handleSVGZooming(resolve, svgPath, handleNewSVG, fadeForNewSVG, zoomControlsVisibility)
{
  var handleSVGZoomingPromise = new Promise((innerResolve) => {
    var stateToShow = svgPath[1]
    if (stateToShow != null)
    {
      /* // StateLegCode
      const svgElement = $("#mapcontainertmp svg")[0]
      const firstOCDIDPath = svgElement?.querySelector("[id^='ocd-division/country:us/state:'][id*='/sldl:']")
      const isOCDIDMap = firstOCDIDPath != null
      if (isOCDIDMap)
      {
        svgElement.id = "svgdata"
        svgElement.setAttribute("data-fit-to-outlines", "true")
        svgElement.setAttribute("width", "100%")
        svgElement.setAttribute("height", "100%")
        svgElement.style.overflow = "visible"
        let svgDefinitions = svgElement.querySelector("defs")
        if (!svgDefinitions)
        {
          svgDefinitions = document.createElementNS(svgElement.namespaceURI || "http://www.w3.org/2000/svg", "defs")
          svgElement.insertBefore(svgDefinitions, svgElement.firstChild)
        }
        svgDefinitions.id = "svgdefinitions"

        if (!svgElement.querySelector("#outlines"))
        {
          const outlines = firstOCDIDPath.parentElement
          if (!outlines || outlines.tagName.toLowerCase() != "g")
          {
            throw new Error("OCDID district SVG paths must be inside an SVG group")
          }
          outlines.id = "outlines"
        }
        const outlines = svgElement.querySelector("#outlines")
        outlines.style.stroke = "rgb(24, 25, 34)"
        outlines.style.strokeWidth = "0.05rem"
      }
      */

      const outlines = $("#mapcontainertmp #outlines")[0]
      if (!outlines)
      {
        throw new Error("Zoom SVG is missing its #outlines group")
      }
      /* // StateLegCode
      const hasOCDIDPaths = outlines.querySelector("[id^='ocd-division/country:us/state:'][id*='/sldl:']") != null
      const ocdidStatePart = `/state:${String(stateToShow).toLowerCase()}/`
      */
      for (let districtPath of outlines.querySelectorAll("*"))
      {
        /* // StateLegCode
        if (hasOCDIDPaths)
        {
          if (districtPath.id.startsWith("ocd-division/country:us/state:") && districtPath.id.includes("/sldl:") && !districtPath.id.includes(ocdidStatePart))
          {
            districtPath.remove()
          }
          continue
        }
        */

        var splitArray = districtPath.id.split(subregionSeparator)
        if ((stateToShow != splitArray[0] && splitArray[0] != "use") || splitArray[1] == "button")
        {
          districtPath.remove()
        }
      }

      $("#mapcontainertmp #text").remove()
    }

    setTimeout(() => {
      handleNewSVG(() => {
        innerResolve()
        resolve()
      }, svgPath, fadeForNewSVG, true, zoomControlsVisibility)
    }, 0)
  })

  return handleSVGZoomingPromise
}

function setOutlineDivProperties()
{
  $('#outlines').children().each(function() {
    var outlineDiv = $(this)

    outlineDiv.css('cursor', "pointer")

    outlineDiv.css('transition', "fill " + regionFillAnimationDuration + "s linear, stroke " + regionStrokeAnimationDuration + "s linear")
    outlineDiv.css('fill', defaultRegionFillColor)

    outlineDiv.attr('onmouseenter', "mouseEnteredRegion(this)")
    outlineDiv.attr('onmouseleave', "mouseLeftRegion(this, event)")

    outlineDiv.on('mousedown.voteshareSelection', function(e) {
      if (e.which != 1 || !e.ctrlKey || !toggleVoteshareRegionSelection(e.target)) return

      e.preventDefault()
      e.stopPropagation()
    })

    outlineDiv.on('click', function(e) {
      if (!tapShouldClickRegion)
      {
        touchSelectedRegionID = getBaseRegionID(e.target.id).baseID
        return
      }
      if (e.altKey && e.shiftKey && altShiftClickRegion(e.target)) return
      if (e.altKey && altClickRegion(e.target)) return
      if (e.shiftKey && shiftClickRegion(e.target)) return
      if (e.which == 3 || e.ctrlKey) return // handled in contextmenu
      var isPannableMapState = currentViewingState == ViewingState.zooming || (currentViewingState == ViewingState.viewing && (currentMapType.getID() == UKHouseMapType.getID() || (currentMapType.getID() == USAHouseMapType.getID() && currentMapType.getMapSettingValue("showAllDistricts"))))
      if (!isPannableMapState || !(currentEditingState == EditingState.viewing && pannedDuringClick)) leftClickRegion(e.target)
    })

    outlineDiv.on('contextmenu', function(e) {
      if (e.ctrlKey && isVoteshareRegionSelectionEnabled())
      {
        e.preventDefault()
        return
      }
      rightClickRegion(e.target)
    })
  })
}

function updateSVGViewbox(svgDiv = $("#mapcontainer #svgdata"), setOutlines = false)
{
  if (svgDiv.length == 0) return
  const shouldFitToOutlines = setOutlines && svgDiv[0].getAttribute("data-fit-to-outlines") == "true"
  const boundsElement = shouldFitToOutlines ? svgDiv.children("#outlines")[0] : svgDiv[0]
  if (!boundsElement)
  {
    throw new Error("OCDID district SVG is missing its #outlines group")
  }
  var svgDataBoundingBox = boundsElement.getBBox()
  if (setOutlines)
  {
    let baseOutlineStrokeWidth
    if (shouldFitToOutlines)
    {
      baseOutlineStrokeWidth = 0.05
    }
    else
    {
      baseOutlineStrokeWidth = Math.max(svgDataBoundingBox.width/svgDiv.width(), svgDataBoundingBox.height/svgDiv.height())
    }
    baseOutlineStrokeWidths[getCurrentMapViewID()] = baseOutlineStrokeWidth
    svgDiv.children("#outlines").css("stroke-width", baseOutlineStrokeWidth + "rem")
  }
  
  let viewBoxString = (svgDataBoundingBox.x) + " " + (svgDataBoundingBox.y) + " " + (svgDataBoundingBox.width) + " " + (svgDataBoundingBox.height)
  svgDiv[0].setAttribute('viewBox', viewBoxString)
  svgDiv[0].setAttribute('data-viewBox', viewBoxString)
}

function setSliderTickMarginShift(sliderContainerDivID, sliderDivID, sliderTicksDivID)
{
  var shouldHideSlider = $("#" + sliderContainerDivID).is(":hidden")
  if (shouldHideSlider)
  {
    $("#" + sliderContainerDivID).show()
  }
  var marginShift = $("#" + sliderTicksDivID)[0].getBoundingClientRect().y-$("#" + sliderDivID)[0].getBoundingClientRect().y
  if (marginShift != 0)
  {
    $("#" + sliderTicksDivID).css("margin-top", "-" + marginShift + "px")
  }
  if (shouldHideSlider)
  {
    $("#" + sliderContainerDivID).hide()
  }
}

function setSliderDateDisplayMarginShift(dateDisplayDivID, sliderContainerDivID, sliderDivID, originalMapHeight, mapZoom)
{
  if (navigator.userAgent.indexOf("Firefox") != -1)
  {
    $("#" + dateDisplayDivID).css("transform", "scale(" + ($(window).width()*0.10/$("#" + dateDisplayDivID).width()) + ")")
    $("#" + dateDisplayDivID).css("transform-origin", "0 50%")
    $("#" + sliderContainerDivID).css("top", originalMapHeight*(mapZoom-1))
  }
  else
  {
    $("#" + dateDisplayDivID).css("zoom", (100*($(window).width()-1800)/6000+100) + "%")
  }

  $("#" + dateDisplayDivID).css("margin-top", ($("#" + sliderDivID).height()/4-1))
}

function preloadAssets(assetURLs)
{
  for (var urlNum in assetURLs)
  {
    (new Image()).src = assetURLs[urlNum]
  }
}

function addDivEventListeners()
{
  window.addEventListener("resize", () => {  
    displayPartyTotals()
    
    $('.dropdown').each(function () {
      const dropdown = $(this).children('.dropdown-content')
      
      if (dropdown.length > 0 && dropdown.css('display') != 'none')
      {
        updateDropdownFlip(dropdown)
      }
    })
  })
  
  $('.dropdown').each(function () {
    this.addEventListener('mouseenter', (e) => updateDropdownFlip($(e.target).children('.dropdown-content')))
  })
  
  document.getElementById("clearMapButton").addEventListener('click', function(e) {
    clearMap()

    if (e.altKey)
    {
      for (var mapSourceID in mapSources)
      {
        mapSources[mapSourceID].resetMapData()
        var divsToUpdateStatus = getIconDivsToUpdateArrayForSourceID(mapSourceID)
        for (let divID in divsToUpdateStatus)
        {
          setStatusImage(divID, divsToUpdateStatus[divID].error)
        }
      }
    }
  })

  document.getElementById("sourceToggleButton").addEventListener('click', function(e) {
    if (currentEditingState == EditingState.editing) { return }
    if (!e.altKey)
    {
      toggleMapSource(this)
    }
    else
    {
      downloadAllMapData()
    }
  })

  $("#uploadFileInput").change(function() {
    if (!this.files || this.files.length == 0) { return }
    loadUploadedFile(this.files[0])
  })

  document.getElementById("marginEditButton").addEventListener('click', function(e) {
    toggleMarginEditing()

    if (e.altKey)
    {
      marginValues = cloneObject(standardMarginValues)
      /* // StateLegCode
      syncStateLegislatureMarginProfile()
      */
      setSelectedMarginPresetIndex(null)
      persistSelectedMarginPreset()
      createMarginEditDropdownItems(currentMapSource.getCustomDefaultMargins() == null)

      if (showingDataMap)
      {
        displayDataMap()
      }
    }
  })

 let regionBoxHideTimeout = null

  $("#regionboxcontainer").on('show', function() {
    clearTimeout(regionBoxHideTimeout)
    regionBoxHideTimeout = null
    
    $(this).show()
    $(this).css('opacity', "1")
  })

  $("#regionboxcontainer").on('hide', function() {
    $(this).css('opacity', "0")

    clearTimeout(regionBoxHideTimeout)
    regionBoxHideTimeout = setTimeout(function() {
      regionBoxHideTimeout = null
      $("#regionboxcontainer").hide()
    }, 200)
  })

  $("#charttooltipcontainer").on('show', function() {
    $(this).show()
    $(this).css('opacity', "1")
  })

  $("#charttooltipcontainer").on('hide', function() {
    $(this).css('opacity', "0")

    setTimeout(function() {
      if ($("#charttooltipcontainer").css('opacity') == "0") { $("#charttooltipcontainer").hide() }
    }, 200)
  })

  let buttonImagePairs = [
  ["mapCloseButton", "close-icon"],
  ["mapResetZoomButton", "reset-icon"],
  ["cnnMapRefreshButton", "menu-icon"],
  ["cnnMapUpdateButton", "reset-icon"],
  ["mapZoomInButton", "zoom-in-icon"],
  ["mapZoomOutButton", "zoom-out-icon"],
  ["userMapsCloseButton", "close-icon"],
]
  buttonImagePairs.forEach(buttonData => {
    let [buttonID, image] = buttonData
    $("#" + buttonID).hover(function() {
      $("#" + buttonID + "Image").attr('src', "./assets/" + image + "-hover.png")
    }, function() {
      $("#" + buttonID + "Image").attr('src', "./assets/" + image + ".png")
    })
  })

  $("#mapZoomControls").on('show', function() {
    $("#mapZoomControls").css("display", "flex")
  })
  $("#mapZoomControls").on('hide', function() {
    $("#mapZoomControls").css("display", "none")
  })

  createPartyDropdownsBoxHoverHandler()
  
  let overlayShadowClass = 'chart-overlay-shadow-big'
  if (browserName == "Safari")
  {
    overlayShadowClass = 'chart-overlay-shadow-small'
  }
  $('#totalsPieChartOverlayText').addClass(overlayShadowClass)

  $("#modalsContainer").on('show', function() {
    $(this).show()
    $(this).css('opacity', "1")
  })
  
  $("#modalsContainer").on('hide', function() {
    $(this).css('opacity', "0")
    
    setTimeout(function() {
      if ($("#modalsContainer").css('opacity') == "0") { $("#modalsContainer").hide() }
    }, 200)
  })
  
  $("#profileDropdown").hover(null, function() {
    if ($(this).find(".jscolor-active").length > 0)
    {
      $(this).find(".dropdown-content").css("display", "block")
    }
  })
}

function updateDropdownFlip(dropdown)
{
  dropdown.removeClass('dropdown-content-flipped')
  
  const rect = dropdown[0].getBoundingClientRect()
  const over = rect.right - window.innerWidth

  if (over > 0)
  {
    dropdown.addClass('dropdown-content-flipped')
  }
  
  const newRect = dropdown[0].getBoundingClientRect()
  if (newRect.left < 0)
  {
    dropdown.removeClass('dropdown-content-flipped')
  }
}

function addTextBoxSpacingCSS()
{
  switch (browserName)
  {
    case "Chrome":
    $(".textbox").css('letter-spacing', "1rem")
    break

    case "Firefox":
    $(".textbox").css('letter-spacing', "0.8rem")
    break
  }
}

async function setMapCycle(mapCycle)
{
  currentMapType.setMapCycle(mapCycle)
  createMapCycleDropdownItems()

  mapSourceIDs = currentMapType.getMapSourceIDs(mapCycle)
  createMapSourceDropdownItems()
  await updateIconsBasedOnLocalCSVData()

  updateNavBarForNewSource(false, false)

  if (mapSourceIDs.includes(currentMapSource.getID())) return

  clearMap(true, false)
  await setMapSource(mapSources[mapSourceIDs[0]])
}

async function setMapSource(mapSource, ...loadDataMapArgs)
{
  stopCNNMapRefresh()

  currentMapSource.cancelDownload()

  if (currentMapSource != mapSource)
  {
    clearVoteshareRegionSelection()
  }
  currentMapSource = mapSource
  updateCNNMapRefreshButtonVisibility()
  createSettingsDropdownItems()
  
  if (!mapSource.isCompare())
  {
    currentRound = null
  }
  
  updateNavBarForNewSource(false, false)
  await loadDataMap(...loadDataMapArgs)

  if (currentMapSource == mapSource && mapSource.getID().startsWith("CNN-"))
  {
    startCNNMapRefresh(mapSource)
  }
}

async function loadDataMap(shouldSetToMax, forceDownload, previousDateOverride, resetCandidateNames, reloadPartyDropdowns)
{
  $("#sliderDateDisplayContainer").css('visibility', 'hidden')

  if (selectedDropdownDivID != "mapSourcesDropdownContent")
  {
    $("#sourceToggleButton").removeClass('active')
  }

  if (editMarginID)
  {
    toggleMarginEditing(editMarginID)
  }
  if (isEnteringShiftAmount)
  {
    toggleEnteringShiftAmount()
  }
  if (editCandidateNamePartyID)
  {
    toggleCandidateNameEditing(editCandidateNamePartyID, null, true)
  }
  if (editPartyMarginColor)
  {
    toggleMarginHexColorEditing()
  }
  if (editPartyPopularVote)
  {
    togglePartyPopularVoteEditing(editPartyPopularVote)
  }
  editingRegionEVs = false
  editingRegionMarginValue = false
  editingRegionVotesharePercentages = false
  voteshareEditRegion = null
  selectedVoteshareCandidate = null

  currentMapType.setCurrentMapSourceID(currentMapSource.getID())
  
  addLoader(LoaderType.standard)

  var iconDivDictionary = getIconDivsToUpdateArrayForSourceID(currentMapSource.getID())
  var loadedSuccessfully = await downloadDataForMapSource(currentMapSource.getID(), iconDivDictionary, null, forceDownload, null, null, resetCandidateNames)

  if (!loadedSuccessfully)
  {
    removeLoader(LoaderType.standard)
    return
  }
  
  if (currentMapSource.getCustomDefaultMargins() != null)
  {
    const srcDefaults = currentMapSource.getCustomDefaultMargins()
    // If the source lacked `solid` and the app is in solid mode, prefer the solid defaults
    if (solidMarginEnabled && (srcDefaults == null || srcDefaults.solid == null))
    {
      marginValues = cloneObject(solidMarginValues)
    }
    else
    {
      marginValues = fillMissingSolidMarginValues(srcDefaults)
    }
    const presets = getMarginPresetCycleValues()
    const selectedIndex = getSelectedMarginPresetIndex()
    if (Number.isInteger(selectedIndex) && presets[selectedIndex])
    {
      marginValues = getMarginValuesForPreset(marginValues, presets[selectedIndex])
    }
  }
  // else if (currentMapSource.isCustom() && showingCompareMap)
  // {
  //   marginValues = cloneObject(alternateMarginValues)
  // }
  else
  {
    marginValues = cloneObject(defaultMarginValues)
  }
  /* // StateLegCode
  syncStateLegislatureMarginProfile()
  */
  createMarginEditDropdownItems()

  // shouldSetToMax = currentMapType.getMapSettingValue("startAtLatest") ? true : shouldSetToMax
  shouldSetToMax = true

  setDataMapDateSliderRange(shouldSetToMax, null, null, null, previousDateOverride)
  await displayDataMap(null, reloadPartyDropdowns ?? true)
  $("#sliderDateDisplayContainer").css('visibility', 'visible')

  $("#totalsPieChart").attr('onclick', "!currentMapZoomRegion ? currentMapSource.openHomepageLink(currentSliderDate) : currentMapSource.openRegionLink(currentMapZoomRegion, currentSliderDate)")

  if (currentMapSource.getIconURL() != null && currentMapSource.getIconURL() != "none")
  {
    $("#totalsPieChart").css("background-image", "url(" + currentMapSource.getIconURL() + ")")
  }
  else
  {
    $("#totalsPieChart").css("background-image", "")
  }
  
  removeLoader(LoaderType.standard)
}

function addLoader(loaderType, progressColor)
{
  if (loaderType == LoaderType.progress)
  {
    createCSVParsingIndicator(progressColor)
  }
  else
  {
    loaderStack.unshift(loaderType)
  }
  
  updateLoaderVisibility()
}

function removeLoader(loaderType)
{
  const i = loaderStack.findIndex(l => l == loaderType)
  if (i !== -1) loaderStack.splice(i, 1)
  
  updateLoaderVisibility()
}

function updateLoaderVisibility()
{
  switch (loaderStack[0])
  {
    case LoaderType.hidden:
    $("#loader").hide()
    $("#loader-circle-container").hide()
    break
    
    case LoaderType.standard:
    $("#loader-circle-container").hide()
    $("#loader").show()
    break
    
    case LoaderType.progress:
    $("#loader").hide()
    $("#loader-circle-container").show()
    break
  }
}

function createCSVParsingIndicator(color)
{
  if (progressCircleDiv)
  {
    progressCircleDiv.destroy()
    lastIndicatorCircleProgress = null
  }

  progressCircleDiv = new ProgressBar.Circle('#loader-circle-container', {
    color: color,
    strokeWidth: 15,
  })
}

function updateCSVParsingIndicator(progress)
{
  if (lastIndicatorCircleProgress && progress-lastIndicatorCircleProgress < 0.01) return
  
  if (!loaderStack.includes(LoaderType.progress))
  {
    loaderStack.unshift(LoaderType.progress)
    updateLoaderVisibility()
  }

  progressCircleDiv.set(progress)
  progressCircleDiv.setText(Math.round(progress*100) + "%")

  lastIndicatorCircleProgress = progress
}

/* // StateLegCode
function getMapDatesForCurrentView()
{
  const mapDates = currentMapSource?.getMapDates()
  if (
    !Array.isArray(mapDates) ||
    currentViewingState != ViewingState.zooming ||
    currentMapType.getID() != USAStateLegislatureMapType.getID() ||
    !currentMapZoomRegion ||
    !currentMapSource.zoomingDataFunction
  )
  {
    return mapDates
  }

  const stateID = String(currentMapZoomRegion).toUpperCase()
  const mapData = currentMapSource.getMapData()
  return mapDates.filter(mapDate => Object.values(mapData?.[mapDate] || {}).some(regionData =>
    regionData.state == stateID && !regionData.isHold
  ))
  return mapDates
}
*/

/* // StateLegCode
function getLatestStateElectionDate(stateID, referenceDate)
{
  const mapDates = currentMapSource?.getMapDates()
  const mapData = currentMapSource?.getMapData()
  if (!Array.isArray(mapDates) || !mapData) { return null }

  const normalizedStateID = String(stateID).toUpperCase()
  const electionDates = mapDates
    .filter(mapDate => Object.values(mapData[mapDate] || {}).some(regionData =>
      regionData.state == normalizedStateID && !regionData.isHold
    ))
    .map(Number)
    .sort((date1, date2) => date1 - date2)
  if (electionDates.length == 0) { return null }

  const referenceTimestamp = referenceDate == null ? NaN : Number(referenceDate)
  const electionDatesBeforeReference = Number.isFinite(referenceTimestamp)
    ? electionDates.filter(mapDate => mapDate <= referenceTimestamp)
    : []
  return electionDatesBeforeReference[electionDatesBeforeReference.length - 1] ?? electionDates[0]
}
*/

function setDataMapDateSliderRange(shouldSetToMax, sliderDivID, sliderTickDivID, mapDates, previousDate)
{
  shouldSetToMax = shouldSetToMax == null ? false : shouldSetToMax
  sliderDivID = sliderDivID || "dataMapDateSlider"
  sliderTickDivID = sliderTickDivID || "dataMapSliderStepList"
  mapDates = mapDates || currentMapSource.getMapDates()
  previousDate = previousDate || (currentSliderDate ? currentSliderDate.getTime() : null)

  if (!Array.isArray(mapDates))
  {
    if (currentMapSource.getMapData() != null)
    {
      console.error(`Cannot set date slider for ${currentMapSource.getID()}: map dates are unavailable`)
    }
    return
  }
  if (mapDates.length == 0) { return }

  var endDate = new Date(mapDates[mapDates.length-1])

  var latestSliderTickEnabled = currentMapType.getMapSettingValue("latestTick")
  var previousValueWasLatest = $("#" + sliderDivID).val() != null && $("#" + sliderDivID).val() == $("#" + sliderDivID).attr('max') && latestSliderTickEnabled

  $("#" + sliderDivID).attr('max', mapDates.length+(latestSliderTickEnabled ? 1 : 0))

  if ((currentSliderDate == null && previousDate == null) || shouldSetToMax || previousValueWasLatest)
  {
    $("#" + sliderDivID).val(mapDates.length+(latestSliderTickEnabled ? 1 : 0))
    currentSliderDate = endDate
  }
  else
  {
    var closestDate = mapDates[0]
    var closestDateIndex = 0
    for (let dateNum in mapDates)
    {
      if (Math.abs(previousDate-mapDates[dateNum]) < Math.abs(closestDate-previousDate))
      {
        closestDate = mapDates[dateNum]
        closestDateIndex = dateNum
      }
    }

    $("#" + sliderDivID).val(parseInt(closestDateIndex)+1)
    currentSliderDate = new Date(closestDate)
  }

  $("#" + sliderTickDivID).empty()
  if (mapDates.length <= maxDateSliderTicks)
  {
    for (let _ in mapDates)
    {
      $("#" + sliderTickDivID).append("<span class='tick'></span>")
    }
    if (latestSliderTickEnabled)
    {
      $("#" + sliderTickDivID).append("<span class='tick'></span>")
    }
  }
}

function updateSliderDateDisplay(dateToDisplay, overrideDateString, sliderDateDisplayDivID)
{
  sliderDateDisplayDivID = sliderDateDisplayDivID || "dateDisplay"

  var dateString
  if (overrideDateString != null)
  {
    dateString = overrideDateString
  }
  else
  {
    dateString = getDateString(dateToDisplay, "/", false, true)
  }

  $("#" + sliderDateDisplayDivID).html(dateString)

  currentSliderDate = dateToDisplay
}

function addToDisplayMapQueue(index, reloadPartyDropdowns)
{
  displayMapQueue.unshift([index, reloadPartyDropdowns])
  executeDisplayMapQueue()
}

async function executeDisplayMapQueue()
{
  if (isRunningDisplayMapQueue) { return }

  isRunningDisplayMapQueue = true
  currentRound = null

  while (displayMapQueue.length > 0)
  {
    await displayDataMap(displayMapQueue[0][0], displayMapQueue[0][1])
    displayMapQueue.splice(-1, 1)
  }

  isRunningDisplayMapQueue = false
}

async function displayDataMap(dateIndex, reloadPartyDropdowns, fadeForNewSVG, preserveCurrentSVG = false)
{
  if (!currentMapSource) return

  dateIndex = dateIndex || $("#dataMapDateSlider").val()

  var mapDates = currentMapSource.getMapDates()
  if (!Array.isArray(mapDates)) { return }
  
  if (mapDates.length == 0)
  {
    clearMap()
    return
  }
  
  var dateToDisplay = new Date(mapDates[dateIndex-1])

  currentDisplayDate = dateToDisplay
  updateSubmissionCountDisplay(currentMapSource.getID(), dateToDisplay)

  updateSliderDateDisplay(dateToDisplay)

  var shouldReloadSVG = false
  var currentSVGPath = currentMapType.getSVGPath()
  var newOverrideSVGPath = preserveCurrentSVG
    ? currentSVGPath
    : await currentMapSource.getOverrideSVGPath(showingCompareMap && currentMapSource.isCompare() ? currentCompareSliderDate : dateToDisplay)

  if (newOverrideSVGPath != null && JSON.stringify(currentSVGPath) != JSON.stringify(newOverrideSVGPath))
  {
    currentMapType.setOverrideSVGPath(newOverrideSVGPath)
    shouldReloadSVG = true
  }
  else if (newOverrideSVGPath == null && currentSVGPath != null)
  {
    shouldReloadSVG = currentMapType.resetOverrideSVGPath()
  }

  var cachedSVGPathData
  if (shouldReloadSVG)
  {
    await loadMapSVGFile((resolve, svgPath) => {
      cachedSVGPathData = svgPath
      resolve()
    }, fadeForNewSVG)
  }
  var svgPathData = currentMapType.getSVGPath()
  var usedFallbackMap = svgPathData[2] || false
  var populateSVGBoxesFunction = svgPathData[3]

  var currentMapDataForDate = currentMapSource.getMapData()[dateToDisplay.getTime()]
  
  if (currentViewingState == ViewingState.zooming && !currentMapSource.zoomingDataFunction)
  {
    await zoomOutMap(false)
  }

  switch (currentViewingState)
  {
    case ViewingState.viewing:
    currentMapDataForDate = await currentMapSource.getViewingData(currentMapDataForDate)
    break

    case ViewingState.zooming:
    currentMapDataForDate = await currentMapSource.getZoomingData(currentMapDataForDate, currentMapZoomRegion, dateToDisplay.getTime())
    break

    case ViewingState.splitVote:
    currentMapDataForDate = await currentMapSource.getSplitVoteData(currentMapDataForDate)
    break
  }

  if (currentDisplayDate.getTime() != dateToDisplay.getTime())
  {
    // console.log(currentDisplayDate.getFullYear(), dateToDisplay.getFullYear())
    return
  }
  else if (shouldReloadSVG)
  {    
    if (cachedSVGPathData instanceof Array)
    {
      await handleSVGZooming(() => {}, cachedSVGPathData, handleNewSVGFields, fadeForNewSVG, currentViewingState == ViewingState.zooming)
    }
    else
    {
      handleNewSVGFields(() => {}, null, fadeForNewSVG, false, currentViewingState == ViewingState.zooming)
    }
  }

  if (currentViewingState == ViewingState.zooming && usedFallbackMap)
  {
    populateSVGBoxesFunction(currentMapDataForDate)
    setOutlineDivProperties()
  }
  
  displayRegionDataArray = {}
  populateRegionsArray()

  $('#outlines').children().each(function() {
    var regionDataCallback = getRegionData($(this).attr('id'))
    var regionIDsToFill = regionDataCallback.linkedRegionIDs
    var regionData = regionDataCallback.regionData

    updateRegionFillColors(regionIDsToFill, regionData, false)
  })
  
  let roundsForDate = []
  if (currentMapSource.isCompare())
  {
    roundsForDate = [...new Set([...compareRoundsForDates[0], ...compareRoundsForDates[1]])]
  }
  else
  {
    for (let regionID in currentMapDataForDate)
    {
      const round = currentMapDataForDate[regionID].round
      if (round && !roundsForDate.includes(round))
      {
        roundsForDate.push(round)
      }
    }
  }
  roundsForDate.sort()
  
  if (roundsForDate.length > 0)
  {
    if (!currentRound)
    {
      currentRound = roundsForDate[roundsForDate.length-1]
    }
    
    if (currentRound && !roundsForDate.includes(currentRound))
    {
      let foundValidRound = false
      for (let round of roundsForDate)
      {
        if (currentRound > round) continue
        
        currentRound = round
        foundValidRound = true
      }
      
      if (!foundValidRound)
      {
        currentRound = roundsForDate[0]
      }
    }
    
    updateRoundControls(roundsForDate)
    
    $("#mapRoundControls").css('display', 'flex')
  }
  else
  {
    currentRound = null
    $("#mapRoundControls").css('display', 'none')
  }

  for (let regionNum in currentMapDataForDate)
  {
    const currentRegionData = currentMapDataForDate[regionNum]
    if (!currentMapSource.isCompare() && currentRound && currentRound != currentRegionData.round)
    {
      continue
    }
    
    var regionDataCallback = getRegionData(currentRegionData.region)
    var regionData = regionDataCallback.regionData
    var regionsToFill = regionDataCallback.linkedRegionIDs

    if (regionData == null)
    {
      displayRegionDataArray[regionNum] = {}
      regionData = displayRegionDataArray[regionNum]
    }

    regionData.region = currentRegionData.region
    /* // StateLegCode
    regionData.state = currentRegionData.state
    regionData.district = currentRegionData.district
    */
    regionData.margin = currentRegionData.margin
    regionData.partyID = currentRegionData.partyID
    regionData.isHold = currentRegionData.isHold
    regionData.electionDate = currentRegionData.electionDate
    regionData.offYear = currentRegionData.offYear
    regionData.disabled = currentRegionData.disabled
    regionData.candidateName = currentRegionData.candidateName
    regionData.candidateMap = currentRegionData.candidateMap
    regionData.chanceIncumbent = currentRegionData.chanceIncumbent
    regionData.chanceChallenger = currentRegionData.chanceChallenger
    regionData.partyVotesharePercentages = currentRegionData.partyVotesharePercentages
    /* // StateLegCode
    regionData.isSeatCountData = currentRegionData.isSeatCountData
    regionData.seatCountTotal = currentRegionData.seatCountTotal
    regionData.seatCountLeadingSeats = currentRegionData.seatCountLeadingSeats
    */
    regionData.seatClass = currentRegionData.seatClass
    regionData.isSpecial = currentRegionData.isSpecial
    regionData.flip = currentRegionData.flip
    regionData.voteSplits = currentRegionData.voteSplits
    regionData.voteWorth = currentRegionData.voteWorth
    regionData.reportingPercent = currentRegionData.reportingPercent
    regionData.voteTimestamp = currentRegionData.voteTimestamp
    regionData.calledPartyID = currentRegionData.calledPartyID
    regionData.totalVotes = currentRegionData.totalVotes
    regionData.altData = currentRegionData.altData

    updateRegionFillColors(regionsToFill, regionData, false)
  }

  updatePoliticalPartyCandidateNames(dateToDisplay.getTime())
  displayPartyTotals(reloadPartyDropdowns)
  
  // console.log(Object.keys(displayRegionDataArray)[0])
  updateTotalsPieChart()
  
  let iconOverlayText = currentMapSource.getIconOverlayText()
  if (iconOverlayText != null)
  {
    $("#totalsPieChartOverlayText").html(iconOverlayText)
  }
  else
  {
    $("#totalsPieChartOverlayText").html(iconOverlayText)
  }

  updateMapElectoralVoteText()

  if (currentRegionID && currentEditingState == EditingState.viewing)
  {
    updateRegionBox()
  }
  
  updateShiftDropdownVisibility()

  if (currentViewingState == ViewingState.zooming)
  {
    // Key by map type + which region is zoomed into, so zooming into a *new* region still starts
    // fresh (fit to that region), but continuing to view the same zoomed region across a reload
    // (e.g. the date slider moving) keeps your pan/zoom instead of snapping back to fit.
    var zoomOwnerID = getCurrentMapViewID()

    if (!svgPanZoomController || svgPanZoomControllerOwnerID != zoomOwnerID || shouldReloadSVG)
    {
      var zoomStateToRestore = savedMapZoomStates[zoomOwnerID] ?? null
      if (svgPanZoomController)
      {
        // Reloading the same zoomed region (e.g. the date changed) - grab its live pan/zoom
        // rather than whatever was last saved, since that's more current.
        if (svgPanZoomControllerOwnerID == zoomOwnerID)
        {
          zoomStateToRestore = getRelativeZoomState(svgPanZoomController)
        }
        else if (svgPanZoomControllerOwnerID != null)
        {
          savedMapZoomStates[svgPanZoomControllerOwnerID] = getRelativeZoomState(svgPanZoomController)
        }
        svgPanZoomController.destroy()
      }

      const baseOutlineStrokeWidth = baseOutlineStrokeWidths[zoomOwnerID] ?? null
      svgPanZoomController = svgPanZoom('#svgdata', {
        controlIconsEnabled: false,
        fit: true,
        contain: true,
        minZoom: 1,
        maxZoom: 300,
        zoomScaleSensitivity: 0.4,
        panEnabled: true,
        dblClickZoomEnabled: false,
        preventMouseEventsDefault: false,
        beforePan: () => {
          if (mouseIsDown)
          {
            pannedDuringClick = true
          }
        },
        onZoom: (scale) => {
          document.getElementById("svgdefinitions").innerHTML = ""
          generateFlipPatternsFromPartyMap(politicalParties, 1/scale)

          if (getCurrentMapViewID() == zoomOwnerID && (currentMapType.getID() == USAHouseMapType.getID()
            /* // StateLegCode
            || currentMapType.getID() == USAStateLegislatureMapType.getID()
            */
          ) && baseOutlineStrokeWidth != null)
          {
            $("#outlines").css("stroke-width", (baseOutlineStrokeWidth/Math.pow(scale, 0.25)) + "rem")
          }
        }
      })
      svgPanZoomControllerOwnerID = zoomOwnerID

      if (document.getElementById("svgdata").getAttribute("data-fit-to-outlines") == "true")
      {
        svgPanZoomController.fit()
        svgPanZoomController.center()
      }

      if (zoomStateToRestore)
      {
        applyRelativeZoomState(svgPanZoomController, zoomStateToRestore)
      }

      $('#svgdata').css('touch-action', 'none')

      if (fadeForNewSVG)
      {
        $('.svg-pan-zoom_viewport').css('transition', 'transform 0.1s ease')
      }
      else
      {
        setTimeout(() => $('.svg-pan-zoom_viewport').css('transition', 'transform 0.1s ease'), 1)
      }
    }

    $("#mapCloseButton").css('display', currentMapZoomRegion != null ? 'block' : 'none')
  }
  else if (currentViewingState == ViewingState.viewing && (currentMapType.getID() == UKHouseMapType.getID() || (currentMapType.getID() == USAHouseMapType.getID() && currentMapType.getMapSettingValue("showAllDistricts"))))
  {
    var zoomOwnerID = getCurrentMapViewID()

    if (!svgPanZoomController || svgPanZoomControllerOwnerID != zoomOwnerID || shouldReloadSVG)
    {
      var zoomStateToRestore = savedMapZoomStates[zoomOwnerID] ?? null
      if (svgPanZoomController)
      {
        // Reloading the same map (e.g. the date changed) - grab its live pan/zoom rather than
        // whatever was last saved, since that's more current.
        if (svgPanZoomControllerOwnerID == zoomOwnerID)
        {
          zoomStateToRestore = getRelativeZoomState(svgPanZoomController)
        }
        else if (svgPanZoomControllerOwnerID != null)
        {
          savedMapZoomStates[svgPanZoomControllerOwnerID] = getRelativeZoomState(svgPanZoomController)
        }
        svgPanZoomController.destroy()
      }

      const baseOutlineStrokeWidth = baseOutlineStrokeWidths[zoomOwnerID] ?? null
      svgPanZoomController = svgPanZoom('#svgdata', {
        controlIconsEnabled: false,
        fit: true,
        contain: true,
        minZoom: 1,
        maxZoom: 25,
        zoomScaleSensitivity: 0.35,
        panEnabled: true,
        dblClickZoomEnabled: false,
        preventMouseEventsDefault: false,
        beforePan: () => {
          if (mouseIsDown)
          {
            pannedDuringClick = true
          }
        },
        onZoom: (scale) => {
          document.getElementById("svgdefinitions").innerHTML = ""
          generateFlipPatternsFromPartyMap(politicalParties, 1/scale)

          if (getCurrentMapViewID() == zoomOwnerID && currentMapType.getID() == USAHouseMapType.getID() && baseOutlineStrokeWidth != null)
          {
            $("#outlines").css("stroke-width", (baseOutlineStrokeWidth/Math.pow(scale, 0.375)) + "rem")
          }
        }
      })
      svgPanZoomControllerOwnerID = zoomOwnerID

      if (zoomStateToRestore)
      {
        applyRelativeZoomState(svgPanZoomController, zoomStateToRestore)
      }

      $('#svgdata').css('touch-action', 'none')

      if (fadeForNewSVG)
      {
        $('.svg-pan-zoom_viewport').css('transition', 'transform 0.1s ease')
      }
      else
      {
        setTimeout(() => $('.svg-pan-zoom_viewport').css('transition', 'transform 0.1s ease'), 1)
      }
    }

    $("#mapZoomControls").trigger('show')
    $("#mapCloseButton").css('display', 'none')
  }
  else if (svgPanZoomController)
  {
    if (svgPanZoomControllerOwnerID != null)
    {
      savedMapZoomStates[svgPanZoomControllerOwnerID] = getRelativeZoomState(svgPanZoomController)
    }

    svgPanZoomController.destroy()
    svgPanZoomController = null
    svgPanZoomControllerOwnerID = null

    $("#mapZoomControls").trigger('hide')
    $("#mapCloseButton").css('display', 'none')
  }

  showingDataMap = true
}

function updateMapElectoralVoteText()
{
  if (!currentMapType.getShouldDisplayEVOnMap()) { return }

  var regionIDs = Object.keys(mapRegionIDToName)
  for (var regionNum in regionIDs)
  {
    var regionID = regionIDs[regionNum]
    var regionChildren = $(document.getElementById(regionID + "-text")).children()

    const regionData = displayRegionDataArray[regionID] || {}
    var regionEV = currentMapType.getEV(getCurrentDecade(), regionID, regionData, true)
    if (regionEV === undefined || regionEV === null) { continue }
    const shouldZeroDisabledEVs = currentMapSource.getShouldSetDisabledWorthToZero() && regionData.disabled
    if (!shouldZeroDisabledEVs && currentViewingState == ViewingState.splitVote && regionData.voteSplits && regionData.voteSplits.length > 0)
    {
      regionEV = regionData.voteSplits.reduce((agg, curr) => agg + curr.votes, 0)
    }

    var regionText = /^ADD[1-6]$/.test(regionID) ? "" : regionID + " "

    if (regionChildren.length == 1)
    {
      regionChildren[0].innerHTML = regionText + regionEV
    }
    else if (regionChildren.length == 2)
    {
      regionChildren[1].innerHTML = regionEV
    }
  }
}

function updateNavBarForNewSource(revertToDefault, resetViewingState)
{
  revertToDefault = revertToDefault == null ? false : revertToDefault
  updateSubmissionCountVisibility(currentMapSource ? currentMapSource.getID() : null)
  $("#mapSourcesDropdownContainer .active").removeClass("active")
  if (revertToDefault)
  {
    $("#sourceToggleButton .topnav-text").html("Select Map")
  }
  else
  {
    $("#sourceToggleButton .topnav-text").html("Map: " + currentMapSource.getName())
    $("#" + currentMapSource.getID().replace(/\s/g, '')).addClass("active")
  }

  if (currentEditingState == EditingState.editing && currentMapSource.isCustom() && !currentMapSource.isCompare())
  {
    $("#editDoneButton .topnav-text").html("Save")
    $("#editDoneDropdown").css("order", 2)
    $("#saveCustomMapButton").hide()
    $("#doneEditingButton").css("display", "flex")
  }
  else if (currentEditingState == EditingState.editing && !currentMapSource.isCustom() && !currentMapSource.isCompare())
  {
    toggleEditing(EditingState.viewing)
  }
  else if (currentEditingState != EditingState.editing && currentMapSource.isCustom() && !currentMapSource.isCompare())
  {
    $("#editDoneButton .topnav-text").html("Edit")
    $("#editDoneDropdown").css("order", 1)
    $("#saveCustomMapButton").css({display: "flex", visibility: "visible"})
    $("#doneEditingButton").hide()
    $("#selectEditModeContainer").hide()
    $("#customMapActionsContainer").show()
  }
  else
  {
    $("#editDoneButton .topnav-text").html("Copy")
    $("#editDoneDropdown").css("order", 1)
    $("#saveCustomMapButton").css({display: "flex", visibility: "hidden"})
    $("#doneEditingButton").hide()
    $("#selectEditModeContainer").show()
    $("#customMapActionsContainer").hide()
  }
  
  if (currentMapType.getCustomMapEnabled())
  {
    $("#editDoneButton").removeClass('topnavdisable')
  }

  updatePartyDropdownVisibility()

  if (showingCompareMap && !currentMapSource.isCompare())
  {
    updateCompareMapSlidersVisibility(false)
  }
  else if (showingCompareMap && currentMapSource.isCompare())
  {
    updateCompareMapSlidersVisibility(true)
  }

  if (resetViewingState ?? true)
  {
    currentViewingState = ViewingState.viewing
    currentMapZoomRegion = null
  }
}

async function clearMap(fullClear, shouldResetCurrentMapSource)
{
  fullClear = fullClear == null ? false : fullClear
  shouldResetCurrentMapSource = shouldResetCurrentMapSource != null ? shouldResetCurrentMapSource : true

  if (!currentMapSource.isCustom() || currentCustomMapSource.getTextMapData().startsWith("date\n") || fullClear)
  {
    updateNavBarForNewSource(true)
    currentMapSource = NullMapSource
    if (shouldResetCurrentMapSource)
    {
      currentMapType.setCurrentMapSourceID(null)
    }

    toggleEditing(EditingState.viewing)
    if (currentViewingState != ViewingState.viewing)
    {
      currentViewingState = ViewingState.viewing
      currentMapZoomRegion = null
      currentMapType.resetOverrideSVGPath()
      await loadMapSVGFile()
    }

    currentSliderDate = null

    if (fullClear)
    {
      currentCustomMapSource.clearMapData(true)
    }
  }
  else if (currentMapSource.isCustom())
  {
    currentMapSource.clearMapData()
    await loadDataMap(false, true)
  }
  
  let sourceToSet = null 

  if (showingCompareMap)
  {
    sourceToSet = compareMapSourceIDArray[0] ? mapSources[compareMapSourceIDArray[0]] : null
    
    resetCompareVariables()
    
    $(".comparesourcecheckbox").prop('checked', false)

    updateCompareMapSlidersVisibility()

    $(".compareitemtext").html("&lt;Empty&gt;")
    $(".compareitemimage").css('display', "none")
    $(".compareitemimage").attr('src', "")

    toggleMapSettingDisable("seatArrangement", false)
    
    if (currentViewingState == ViewingState.zooming)
    {
      await zoomOutMap(false)
    }
  }

  marginValues = cloneObject(defaultMarginValues)
  createMarginEditDropdownItems()

  updatePoliticalPartyCandidateNames()
  updateMapElectoralVoteText()

  displayRegionDataArray = {}
  populateRegionsArray()

  for (var partyNum in dropdownPoliticalPartyIDs)
  {
    if (dropdownPoliticalPartyIDs[partyNum] == TossupParty.getID()) { continue }
    politicalParties[dropdownPoliticalPartyIDs[partyNum]].setCandidateName(politicalParties[dropdownPoliticalPartyIDs[partyNum]].getNames()[0])
  }

  $('#outlines').children().each(function() {
    var regionDataCallback = getRegionData($(this).attr('id'))
    var regionIDsToFill = regionDataCallback.linkedRegionIDs
    var regionData = regionDataCallback.regionData

    updateRegionFillColors(regionIDsToFill, regionData, false)
  })
  displayPartyTotals()

  updateTotalsPieChart()
  if (currentRegionID != null)
  {
    updateRegionBox()
  }

  $("#sliderDateDisplayContainer").css('visibility', 'hidden')

  $("#totalsPieChart").css("background-image", "")

  showingDataMap = false
  
  sourceToSet && await setMapSource(sourceToSet)
}

function toggleHelpBox()
{
  showingHelpBox = !showingHelpBox
  if (showingHelpBox)
  {
    $("#helpboxcontainer").show()
    $("#toggleHelpBoxButton").addClass('active')
    $("#totalsPieChartContainer").hide()
    $("#secondarySidebarContainer").hide()

    updateHelpBoxPage(0)
  }
  else
  {
    $("#helpboxcontainer").hide()
    $("#toggleHelpBoxButton").removeClass('active')
    $("#totalsPieChartContainer").show()
    $("#secondarySidebarContainer").show()
  }
}

function updateHelpBoxPage(increment)
{
  if (currentHelpBoxPage+increment > helpBoxPages.length-1 || currentHelpBoxPage+increment < 0) return
  currentHelpBoxPage += increment

  $("#helpboxSubtitle").html(helpBoxPages[currentHelpBoxPage].subtitle)
  $("#helpboxBody").html(helpBoxPages[currentHelpBoxPage].body)
  $("#helpboxPage").html('[' + (currentHelpBoxPage+1) + '/' + helpBoxPages.length + ']')

  if (currentHelpBoxPage-1 < 0)
  {
    $("#helpboxLeftButton").css('visibility', 'hidden')
  }
  else
  {
    $("#helpboxLeftButton").css('visibility', 'visible')
  }
  if (currentHelpBoxPage+1 > helpBoxPages.length-1)
  {
    $("#helpboxRightButton").css('visibility', 'hidden')
  }
  else
  {
    $("#helpboxRightButton").css('visibility', 'visible')
  }
}

function populateRegionsArray()
{
  $('#outlines').children().each(function() {
    var regionID = $(this).attr('id')
    for (var regexNum in regionIDsToIgnore)
    {
      if (regionIDsToIgnore[regexNum].test(regionID))
      {
        return
      }
    }
    if ($(this).attr(noCountSVGRegionAttribute) !== undefined || regionID === undefined)
    {
      return
    }

    displayRegionDataArray[regionID] = {partyID: TossupParty.getID(), margin: 0}
  })

  if (currentViewingState != ViewingState.zooming)
  {
    displayRegionDataArray[nationalPopularVoteID] = {partyID: TossupParty.getID(), margin: 0}
  }
}

function updateRoundControls(roundsForDate)
{
  $("#mapRoundControls").empty()
  
  for (const roundIndex in roundsForDate)
  {
    if (roundIndex > 0)
    {
      $("#mapRoundControls").append('<div class="dropdown-separator"></div>')
    }
    
    const round = roundsForDate[roundIndex]
    
    $("#mapRoundControls").append(`<a onclick="selectRound(${round})" data-round="${round}" class="${currentRound == round ? 'round-selected' : 'round'}" style="display: flex; justify-content: center; align-items: center; cursor: pointer; user-select: none; -webkit-user-select: none; aspect-ratio: 1/1; font-size: 25rem; border-radius: ${roundIndex == 0 ? '20rem 20rem' : '0 0'} ${roundIndex == roundsForDate.length-1 ? '20rem 20rem' : '0 0'};">R${round}</a>`)
  }
}

function selectRound(round)
{
  currentRound = round
  if (currentMapSource.isCompare())
  {
    applyCompareToCustomMap()
  }
  else
  {
    displayDataMap()
  }
}

async function toggleEditing(stateToSet, shouldSave = true)
{
  clearVoteshareRegionSelection()

  if (editMarginID)
  {
    toggleMarginEditing(editMarginID)
  }
  if (isEnteringShiftAmount)
  {
    toggleEnteringShiftAmount()
  }
  if (editCandidateNamePartyID)
  {
    toggleCandidateNameEditing(editCandidateNamePartyID, null, true)
  }
  if (editPartyMarginColor)
  {
    toggleMarginHexColorEditing()
  }
  if (editPartyPopularVote)
  {
    togglePartyPopularVoteEditing(editPartyPopularVote)
  }
  editingRegionEVs = false
  editingRegionMarginValue = false
  editingRegionVotesharePercentages = false
  voteshareEditRegion = null
  selectedVoteshareCandidate = null

  updateRegionBox()

  if (stateToSet == null)
  {
    switch (currentEditingState)
    {
      case EditingState.editing:
      currentEditingState = EditingState.viewing
      break

      case EditingState.viewing:
      currentEditingState = EditingState.editing
      break
    }
  }
  else
  {
    currentEditingState = stateToSet
  }

  switch (currentEditingState)
  {
    case EditingState.editing:
    $("#editDoneButton .topnav-text").html("Save")
    $("#editDoneDropdown").css("order", 2)
    $("#saveCustomMapButton").hide()
    $("#editDoneButton").addClass('active')
    $("#doneEditingButton").css({order: 1, display: "flex"})

    $("#selectEditModeContainer").hide()
    $("#customMapActionsContainer").hide()

    $("#marginEditButton").hide()
    $("#marginEditButton").addClass('topnavdisable')
    $("#marginsDropdownContainer").hide()

    $("#shiftContainer").show()
    updateShiftDropdownVisibility()

    $("#fillDropdownContainer").css('display', "block")

    $("#regionboxcontainer").css('pointer-events', "")

    var currentMapIsCustom = currentMapSource.isCustom() && !currentMapSource.isCompare()
    var currentMapDataForDate = cloneObject(currentSliderDate ? currentMapSource.getMapData()[currentSliderDate.getTime()] : displayRegionDataArray)
    
    if (currentRound)
    {
      for (let regionID in currentMapDataForDate)
      {
        if (currentMapDataForDate[regionID].round != currentRound)
        {
          delete currentMapDataForDate[regionID]
        }
      }
    }
    
    currentCustomMapSource.updateMapData(currentMapDataForDate, getCurrentDateOrToday(), !currentMapIsCustom, currentMapSource.getCandidateNames(getCurrentDateOrToday()), !currentMapIsCustom ? currentEditingMode : null)

    if (!currentMapIsCustom)
    {
      currentCustomMapSource.resetMapUUID()
      currentCustomMapSource.setCandidateNames(currentMapSource.getCandidateNames(getCurrentDateOrToday()), getCurrentDateOrToday())

      let dropdownPoliticalPartyIDsForEditing = currentMapType == USAPresidentMapType ? getNonEVDropdownCandidates(cloneObject(dropdownPoliticalPartyIDs)) : dropdownPoliticalPartyIDs
      currentCustomMapSource.setDropdownPartyIDs(dropdownPoliticalPartyIDsForEditing)

      await setMapSource(currentCustomMapSource)
      updatePoliticalPartyCandidateNames(getCurrentDateOrToday())
    }
    else
    {
      displayPartyTotals(true)
    }
    
    deselectAllParties()
    selectFirstParty()
    break

    case EditingState.viewing:
    if (currentMapSource.isCustom())
    {
      $("#editDoneButton .topnav-text").html("Edit")
      $("#editDoneDropdown").css("order", 1)
      $("#saveCustomMapButton").css({display: "flex", visibility: "visible"})
      $("#selectEditModeContainer").hide()
      $("#customMapActionsContainer").show()
    }
    else
    {
      $("#editDoneButton .topnav-text").html("Copy")
      $("#editDoneDropdown").css("order", 1)
      $("#saveCustomMapButton").css({display: "flex", visibility: "hidden"})
      $("#selectEditModeContainer").show()
      $("#customMapActionsContainer").hide()
    }
    $("#editDoneButton").removeClass('active')
    $("#doneEditingButton").css({order: 2, display: "none"})

    $("#marginEditButton").show()
    $("#marginEditButton").removeClass('topnavdisable')
    $("#marginsDropdownContainer").show()

    $("#shiftContainer").hide()
    $("#shiftButton").addClass('topnavdisable')
    $("#shiftDropdownContainer").hide()

    $("#fillDropdownContainer").css('display', "none")

    $("#regionboxcontainer").css('pointer-events', "none")

    if (currentMapSource.isCustom())
    {
      currentCustomMapSource.updateMapData(displayRegionDataArray, getCurrentDateOrToday(), false, currentMapSource.getCandidateNames(getCurrentDateOrToday()))
      await loadDataMap()
      displayPartyTotals(true)
          
      if (!currentCustomMapSource.getMapUUID())
      {
        currentCustomMapSource.resetMapUUID()
      }
      
      if (shouldSave)
      {
        await autoSaveCurrentUserMap()
      }
    }

    if (showingDataMap && currentRegionID)
    {
      updateRegionBox()
    }

    selectAllParties()
    break
  }

  updatePartyDropdownVisibility()
}

function updateShiftDropdownVisibility()
{
  if (currentEditingState == EditingState.editing && viewingDiscreteRegions())
  {
    $("#shiftButton").removeClass('topnavdisable')
    $("#shiftDropdownContainer").show()
  }
  else
  {
    $("#shiftButton").addClass('topnavdisable')
    $("#shiftDropdownContainer").hide()
  }
}

async function zoomOutMap(displayMap = true)
{
  currentViewingState = ViewingState.viewing
  currentMapZoomRegion = null
  /* // StateLegCode
  if (syncStateLegislatureMarginProfile())
  {
    createMarginEditDropdownItems(false)
  }
  */
  setDataMapDateSliderRange(false, null, null, currentMapSource.getMapDates())
  
  if (showingCompareMap && currentMapType.getID() == USAPresidentMapType.getID())
  {
    compareResultCustomMapSource = null
    getCompareMajorParties = null
    shouldSetCompareMapSource = currentMapSource.isCompare()
    
    await updateCompareMapSources([true, true], false, false, [$("#firstCompareDataMapDateSlider").val(), $("#secondCompareDataMapDateSlider").val()])
    shouldSetCompareMapSource = true
  }
  else if (currentMapSource.isCustom())
  {
    currentCustomMapSource.updateMapData(displayRegionDataArray, getCurrentDateOrToday(), false, currentMapSource.getCandidateNames(getCurrentDateOrToday()))
  }
  
  if (currentMapType.getID() == USAPresidentMapType.getID())
  {
    $("#editDoneButton").removeClass('topnavdisable')
    $("#editDoneDropdownContent").removeClass('topnavdisable')
    $("#editDoneDropdownContent").css("opacity", "")
  }

  displayMap && displayDataMap(null, null, true)
}

function getRegionData(regionID)
{
  var baseRegionIDCallback = getBaseRegionID(regionID)
  regionID = baseRegionIDCallback.baseID
  var linkedRegionIDs = baseRegionIDCallback.linkedIDs

  var regionData = displayRegionDataArray[regionID]
  /* // StateLegCode
  if (regionData == null && currentMapType.getID() == USAStateLegislatureMapType.getID())
  {
    const normalizedRegionID = normalizeStateLegislatureOCDID(regionID)
    if (normalizedRegionID)
    {
      const matchingRegionID = Object.keys(displayRegionDataArray).find(displayRegionID =>
        normalizeStateLegislatureOCDID(displayRegionID) == normalizedRegionID)
      if (matchingRegionID)
      {
        linkedRegionIDs.push(matchingRegionID)
        regionData = displayRegionDataArray[matchingRegionID]
      }
    }
  }
  */

  return {regionData: regionData, linkedRegionIDs: linkedRegionIDs}
}

/* // StateLegCode
function normalizeStateLegislatureOCDID(regionID)
{
  const ocdidMatch = /^ocd-division\/country:us\/state:([a-z]{2})\/sldl:(.+)$/i.exec(regionID || "")
  if (!ocdidMatch) { return null }

  const normalizedDistrict = ocdidMatch[2].split("_").map(districtPart =>
    /^\d+$/.test(districtPart) ? String(Number(districtPart)) : districtPart.toLowerCase()
  ).join("_")
  return `ocd-division/country:us/state:${ocdidMatch[1].toLowerCase()}/sldl:${normalizedDistrict}`
}
*/

function getBaseRegionID(regionID)
{
  var linkedRegionIDs = [regionID]
  var foundRegion = regionID in displayRegionDataArray

  for (var linkedRegionSetNum in linkedRegions)
  {
    for (var linkedRegionIDNum in linkedRegions[linkedRegionSetNum])
    {
      if (linkedRegions[linkedRegionSetNum][linkedRegionIDNum] == regionID)
      {
        for (var linkedRegionIDNum2 in linkedRegions[linkedRegionSetNum])
        {
          var linkedRegionToTest = linkedRegions[linkedRegionSetNum][linkedRegionIDNum2]
          if (regionID != linkedRegionToTest)
          {
            linkedRegionIDs.push(linkedRegionToTest)
          }
          if (!foundRegion && linkedRegionToTest in displayRegionDataArray)
          {
            regionID = linkedRegionToTest
          }
        }
        return {baseID: regionID, linkedIDs: linkedRegionIDs}
      }
    }
  }

  return {baseID: regionID, linkedIDs: linkedRegionIDs}
}

async function updateRegionFillColors(regionIDsToUpdate, regionData, shouldUpdatePieChart)
{
  if (regionData == null) { return }

  const mapCurrentSeatsSetting = currentMapType.getMapSettingValue("mapCurrentSeats")
  var fillColor
  var shouldUseSolidFullVoteShareColor = false
  /* // StateLegCode
  var shouldHide = shouldHideNonStateRegion(regionData.region)
  */
  var shouldHide = false

  var isDisabledOrTossup = regionData.partyID == null || regionData.partyID == TossupParty.getID() || (regionData.disabled == true && !currentMapType.getMapSettingValue("mapCurrentSeats"))
  var canUseVoteSplitsForColor = (regionData.margin == 0 || currentViewingState == ViewingState.splitVote) && regionData.voteSplits != null && regionData.voteSplits.length >= 2
  if (isDisabledOrTossup)
  {
    if (regionData.disabled == true)
    {
      fillColor = regionDisabledColor

      if (!currentMapSource.isCustom() || regionData.partyID != null)
      {
        var regionsToHide = currentMapType.getRegionsToHideOnDisable()
        for (var regexNum in regionsToHide)
        {
          if (regionsToHide[regexNum].test(regionData.region))
          {
            shouldHide = true
            break
          }
        }
      }
    }
    else
    {
      fillColor = TossupParty.getMarginColors().safe
    }
  }
  else if (canUseVoteSplitsForColor)
  {
    if (currentViewingState == ViewingState.splitVote)
    {
      let party1Color = politicalParties[regionData.voteSplits[0].partyID].getMarginColors().safe
      let party2Color = politicalParties[regionData.voteSplits[1].partyID].getMarginColors().safe
      let patternID = "split-" + party1Color + "-" + party2Color
      generateSVGPattern(patternID, party1Color, party2Color)
      fillColor = "url(#" + patternID + ")"
    }
    else if (regionData.voteSplits[0].votes == regionData.voteSplits[1].votes)
    {
      var voteSplitPartyIDs = regionData.voteSplits.map(partyVote => partyVote.partyID).slice(0, 2)
      voteSplitPartyIDs.sort()
      if (voteSplitPartyIDs[0] == DemocraticParty.getID() && voteSplitPartyIDs[1] == RepublicanParty.getID())
      {
        fillColor = PoliticalPartyColors.purple.likely
      }
      else if (voteSplitPartyIDs[0] == IndependentGenericParty.getID())
      {
        fillColor = politicalParties[voteSplitPartyIDs[1]].getMarginColors().lean
      }
    }
  }
  else
  {
    /* // StateLegCode
    var marginIndex = regionData.partyID == TiedParty.getID()
      ? (regionData.isSeatCountData && regionData.isHold && mapCurrentSeatsSetting === true ? "current" : "likely")
      : getMarginIndexForValue(regionData.margin, regionData)
    */
    var marginIndex = getMarginIndexForValue(regionData.margin, regionData)
    shouldUseSolidFullVoteShareColor = marginIndex == "solid" && hasFullVoteShareWin(regionData)
    fillColor = getMarginColorForIndex(politicalParties[regionData.partyID].getMarginColors(), marginIndex)
  }
  
  for (let regionID of regionIDsToUpdate)
  {
    const textID = regionID + "-text"
    let textLabel = document.getElementById(textID)

    if (textLabel == null)
    {
      for (let candidateLabel of document.getElementsByTagName("text"))
      {
        if (candidateLabel.getAttribute("inkscape:label") == textID)
        {
          textLabel = candidateLabel
          break
        }
      }
    }

    if (textLabel != null)
    {
      /* // StateLegCode
      const shouldShowHeldSeatLabel = mapCurrentSeatsSetting === "full"
        && regionData.isHold
        && regionData.partyID != TossupParty.getID()
      textLabel.style.fill = regionData.disabled && !shouldShowHeldSeatLabel ? "gray" : "white"
      textLabel.style.display = shouldHide ? "none" : ""
      */
      textLabel.style.fill = regionData.disabled ? "gray" : "white"
    }
  }

  // Call View: simple modes distinguish called races from uncalled leaders.
  const callViewMode = currentMapType.getMapSettingValue("callView")
  const isSimpleCallView = callViewMode == "simpleSafe" || callViewMode == "simpleSolid" || callViewMode == "simpleLock"
  if (callViewMode != "off" && regionData.calledPartyID != null && regionData.disabled != true && currentViewingState != ViewingState.splitVote)
  {
    const calledPartyColors = politicalParties[regionData.calledPartyID]?.getMarginColors()
    if (calledPartyColors != null)
    {
      if (isSimpleCallView)
      {
        const calledColor = callViewMode == "simpleSafe" ? "safe" : callViewMode == "simpleSolid" ? "solid" : "current"
        fillColor = calledPartyColors[calledColor] ?? calledPartyColors.safe
      }
      else
      {
        fillColor = callViewMode == "solid"
          ? calledPartyColors.solid ?? calledPartyColors.safe
          : calledPartyColors.current ?? calledPartyColors.safe
      }
    }
  }

  if (isSimpleCallView && regionData.calledPartyID == null && regionData.disabled != true && currentViewingState != ViewingState.splitVote && regionData.partyID != TossupParty.getID())
  {
    const leadingPartyColors = politicalParties[regionData.partyID]?.getMarginColors()
    if (leadingPartyColors != null)
    {
      fillColor = Math.abs(regionData.margin) < marginValues.lean ? leadingPartyColors.tilt : leadingPartyColors.likely
    }
  }

  if (fillColor == null) { return }

  if (!isDisabledOrTossup && currentMapType.getMapSettingValue("flipStates") && regionData.flip && !shouldUseSolidFullVoteShareColor && !(canUseVoteSplitsForColor && currentViewingState == ViewingState.splitVote))
  {
    var patternID = generateFlipPattern(fillColor)
    fillColor = "url(#" + patternID + ")"
  }
  
  for (var regionIDNum in regionIDsToUpdate)
  {
    var regionDiv = $(document.getElementById(regionIDsToUpdate[regionIDNum]))
    regionDiv.css('animation-fill-mode', 'forwards')
    regionDiv.css('fill', fillColor)

    regionDiv.css('display', shouldHide ? 'none' : 'inherit')

    /* // StateLegCode
    const shouldAllowHeldStateZoom = currentMapType.getID() == USAStateLegislatureMapType.getID()
      && currentViewingState == ViewingState.viewing
      && regionData.isHold
      && regionData.partyID != TossupParty.getID()
    */
    if (regionData.disabled == true && (!currentMapSource.isCustom() || mapCurrentSeatsSetting === false) && !(mapCurrentSeatsSetting && regionData.isHold)
      /* // StateLegCode
      && !shouldAllowHeldStateZoom
      */
    )
    {
      regionDiv.css('pointer-events', 'none')
    }
    else
    {
      regionDiv.css('pointer-events', 'inherit')
    }
  }

  if (shouldUpdatePieChart == null || shouldUpdatePieChart == true)
  {
    updateTotalsPieChart()
  }
}

function getRegionNameCandidates(regionData)
{
  if (regionData == null) { return [] }

  const regionNameCandidates = []
  if (typeof regionData.region === "string") { regionNameCandidates.push(regionData.region) }
  if (typeof regionData.name === "string") { regionNameCandidates.push(regionData.name) }
  if (regionData.region != null && mapRegionIDToName?.[regionData.region] != null) { regionNameCandidates.push(mapRegionIDToName[regionData.region]) }

  return regionNameCandidates
}

function isListSeatRegion(regionData)
{
  return getRegionNameCandidates(regionData).some(candidate => /\blist seat\b/i.test(String(candidate)))
}

function isAppropriationRegion(regionData)
{
  return getRegionNameCandidates(regionData).some(candidate => /\bappropriation\b/i.test(String(candidate)))
}

function isSittingRegion(regionData)
{
  return getRegionNameCandidates(regionData).some(candidate => /\bsitting\b/i.test(String(candidate)))
}

function hasFullVoteShareWin(regionData)
{
  /* // StateLegCode
  if (regionData?.isSeatCountData) { return false }
  */
  if (regionData == null) { return false }

  if (Number.isFinite(regionData.margin) && Math.abs(regionData.margin) >= 100)
  {
    return true
  }

  if (!Array.isArray(regionData.partyVotesharePercentages)) { return false }

  return regionData.partyVotesharePercentages.some(candidateData => {
    const voteshare = Number(candidateData?.voteshare)
    return Number.isFinite(voteshare) && voteshare >= 100
  })
}

function getMarginIndexForValue(margin, regionData)
{
  if (regionData.isHold || (regionData.disabled && regionData.partyID != TossupParty.getID()) || isSittingRegion(regionData))
  {
    return "current"
  }
  
  // Using real margin for colors now
  // const roundedMargin = getRoundedMarginValue(margin)
  
  const shouldSkipSolidColors = currentViewingState == ViewingState.splitVote || isListSeatRegion(regionData) || isAppropriationRegion(regionData)
  if (!shouldSkipSolidColors && hasFullVoteShareWin(regionData))
  {
    return "solid"
  }

  /* // StateLegCode
  if (regionData.isSeatCountData)
  {
    const seatMargin = Math.abs(Number(margin))
    const totalSeats = Number(regionData.seatCountTotal)
    const leadingSeats = Number(regionData.seatCountLeadingSeats ?? regionData.partyVotesharePercentages?.[0]?.voteshare)
    if (!Number.isFinite(seatMargin) || !Number.isFinite(totalSeats) || totalSeats <= 0 || !Number.isFinite(leadingSeats))
    {
      return "tilt"
    }

    const seatShare = leadingSeats / totalSeats
    const meetsSolidSeatThreshold = isLegViewMarginProfile()
      ? seatShare >= 2 / 3
      : seatShare > 2 / 3
    if (solidMarginEnabled && !shouldSkipSolidColors && meetsSolidSeatThreshold)
    {
      return "solid"
    }

    if (isLegViewMarginProfile())
    {
      if (seatMargin < marginValues.lean)
      {
        return "tilt"
      }
      if (seatMargin >= marginValues.safe)
      {
        return "safe"
      }
      if (seatMargin >= marginValues.likely)
      {
        return "likely"
      }
      return "lean"
    }

    if (seatMargin <= 1)
    {
      return "tilt"
    }
    if (seatMargin >= 15)
    {
      return "safe"
    }
    if (seatMargin >= 5)
    {
      return "likely"
    }
    return "lean"
  }
  */

  const marginNamesToConsider = shouldSkipSolidColors ? getActiveMarginKeys().filter(marginName => marginName !== "solid") : getActiveMarginKeys()
  for (var marginName of marginNamesToConsider)
  {
    if (Math.abs(margin) >= marginValues[marginName])
    {
      return marginName
    }
  }

  return "tilt"
}

function getMarginColorForIndex(marginColors, marginIndex)
{
  if (marginColors[marginIndex] != null)
  {
    return marginColors[marginIndex]
  }

  const firstColor = Object.values(marginColors)[0]
  return firstColor || null
}

function generateSVGPattern(patternID, fillColor, strokeColor, scale = 1)
{
  if ($("#" + patternID).length == 0)
  {
    let svgDiv = $("#svgdata")
    let boundingBoxParts = svgDiv[0].getAttribute("data-viewBox").split(" ").map(s => parseFloat(s))
    let svgBox = {x: boundingBoxParts[0], y: boundingBoxParts[1], width: boundingBoxParts[2], height: boundingBoxParts[3]}
    
    let sizeFactor = Math.max(svgBox.width/svgDiv.width(), svgBox.height/svgDiv.height())*(scale**(3/4))
    
    var patternHTML = '<pattern id="' + patternID + '" width="' + flipPatternWidth*sizeFactor + '" height="' + flipPatternHeight*sizeFactor + '" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">'
    patternHTML += '<rect x1="0" y1="0" width="' + flipPatternWidth*sizeFactor + '" height="' + flipPatternHeight*sizeFactor + '" style="fill: ' + fillColor + ';"></rect>'
    patternHTML += '<line x1="0" y1="0" x2="0" y2="' + flipPatternHeight*sizeFactor + '" style="stroke: ' + strokeColor + '; stroke-width: ' + flipPatternWidth*sizeFactor + '"></line>'
    patternHTML += '</pattern>'

    var tempDiv = document.createElement('div')
    document.getElementById("svgdefinitions").appendChild(tempDiv)
    tempDiv.outerHTML = patternHTML
  }
}

function generateFlipPattern(fillColor, scale)
{
  let patternID = "flip-" + fillColor.slice(1)

  generateSVGPattern(patternID, fillColor, multiplyBrightness(fillColor, flipPatternBrightnessFactor), scale)

  return patternID
}

function generateFlipPatternsFromPartyMap(partyMap, scale)
{
  for (let partyID in partyMap)
  {
    for (let marginIndex in partyMap[partyID].getMarginColors())
    {
      generateFlipPattern(partyMap[partyID].getMarginColors()[marginIndex], scale)
    }
  }
}

function getPartyTotals(includeFlipData, includeZeroVoteTossups = false)
{
  var partyTotals = {}
  var partyFlipTotals = {}
  var partyFlipData = {}

  for (var partyIDNum in mainPoliticalPartyIDs)
  {
    partyTotals[mainPoliticalPartyIDs[partyIDNum]] = 0
  }

  var shouldGetOriginalMapData = currentMapSource.getShouldUseOriginalMapDataForTotalsPieChart()
  var regionDataArray = shouldGetOriginalMapData && currentSliderDate ? currentMapSource.getMapData()[currentSliderDate.getTime()] : displayRegionDataArray
  var shouldIncludeZeroVoteTossups = includeZeroVoteTossups || currentMapSource.isCustom()

  for (var regionID in regionDataArray)
  {
    /* // StateLegCode
    if (shouldHideNonStateRegion(regionID)) { continue }
    */
    if (regionID == nationalPopularVoteID || regionID.endsWith(subregionSeparator + statePopularVoteDistrictID)) { continue }
    var regionData = regionDataArray[regionID]
    if (regionData.disabled && (!regionData.isHold || (regionData.partyID == TossupParty.getID() && !regionData.electionDate && !regionData.candidateName))) { continue }
    var candidateVoteshareData = regionData.partyVotesharePercentages
    var isUncalledCNNRace = isCNNRaceUncalled(regionData)
    var isTossup = isUncalledCNNRace || regionData.partyID == null || regionData.partyID == TossupParty.getID() || regionData.margin == 0
    if (Array.isArray(candidateVoteshareData) && candidateVoteshareData.reduce((total, candidate) => total + candidate.voteshare, 0) == 0 && !(shouldIncludeZeroVoteTossups && isTossup)) { continue }

    var regionDataForTotals = regionData.isHold && regionData.disabled ? {...regionData, disabled: false} : regionData
    var currentRegionEV = currentMapType.getEV(getCurrentDecade(), regionID, regionDataForTotals) ?? regionData.voteWorth

    if (isUncalledCNNRace)
    {
      partyTotals[TossupParty.getID()] = (partyTotals[TossupParty.getID()] ?? 0) + currentRegionEV
      continue
    }

    if (currentViewingState != ViewingState.splitVote)
    {
      var partyIDToSet = regionData.partyID
      if (regionData.partyID == null)
      {
        partyIDToSet = TossupParty.getID()
      }

      if (includeFlipData && regionData.flip)
      {
        if (!(partyIDToSet in partyFlipTotals))
        {
          partyFlipTotals[partyIDToSet] = 0
          partyFlipData[partyIDToSet] = []
        }
        partyFlipTotals[partyIDToSet] += currentRegionEV
        partyFlipData[partyIDToSet].push({region: regionID, margin: regionData.margin})
      }
      else
      {
        if (!(partyIDToSet in partyTotals))
        {
          partyTotals[partyIDToSet] = 0
        }
        partyTotals[partyIDToSet] += currentRegionEV
      }
    }
    else if (currentViewingState == ViewingState.splitVote)
    {
      if (!regionData.voteSplits) { continue }

      for (let partyVote of regionData.voteSplits)
      {
        let partyIDToSet = partyVote.partyID
        let votesWon = partyVote.votes

        if (!(partyIDToSet in partyTotals))
        {
          partyTotals[partyIDToSet] = 0
        }
        partyTotals[partyIDToSet] += votesWon
      }

      if (regionData.voteSplits.length == 0)
      {
        if (!(regionData.partyID in partyTotals))
        {
          partyTotals[regionData.partyID] = 0
        }
        partyTotals[regionData.partyID] += currentRegionEV
      }
    }
  }

  Object.values(partyFlipData).forEach((partyData) => {
    partyData.sort((regionData1, regionData2) => regionData1.margin-regionData2.margin)
  })

  return includeFlipData ? {nonFlipTotals: partyTotals, flipTotals: partyFlipTotals, flipData: partyFlipData} : partyTotals
}

function getPopularVotePartyVoteshareData(regionDataArray, enforceNationalPopularVote)
{
  regionDataArray = regionDataArray ? regionDataArray : displayRegionDataArray
  enforceNationalPopularVote = enforceNationalPopularVote === true

  let popularVoteData
  if (nationalPopularVoteID in regionDataArray && regionDataArray[nationalPopularVoteID].partyID != TossupParty.getID())
  {
    popularVoteData = regionDataArray[nationalPopularVoteID]
  }
  if (!enforceNationalPopularVote && currentViewingState == ViewingState.zooming && currentMapZoomRegion && currentMapZoomRegion + subregionSeparator + statePopularVoteDistrictID in regionDataArray && regionDataArray[currentMapZoomRegion + subregionSeparator + statePopularVoteDistrictID].partyID != TossupParty.getID())
  {
    popularVoteData = regionDataArray[currentMapZoomRegion + subregionSeparator + statePopularVoteDistrictID]
  }

  if (popularVoteData && "partyVotesharePercentages" in popularVoteData)
  {
    return popularVoteData.partyVotesharePercentages
  }
}

function getCurrentDecade()
{
  var dateForDecade
  if (currentMapSource.isCompare() && showingCompareMap)
  {
    var compareDate = mapSources[compareMapSourceIDArray[0]].getMapDates()[$("#firstCompareDataMapDateSlider")[0].value-1]
    if (compareDate != null)
    {
      dateForDecade = new Date(compareDate)
    }
  }
  else if ((currentMapType.getID() == USAPresidentMapType.getID() || currentMapType.getID() == YAPPresidentMapType.getID()) && currentMapType.getMapSettingValue("evDecadeOverrideToggle"))
  {
    return currentMapType.getMapSettingValue("evDecadeOverrideSelection")
  }
  else if (currentSliderDate != null)
  {
    dateForDecade = currentSliderDate
  }
  if (currentMapType.getID() == "YAP-President")
  {
    return (dateForDecade || new Date()).getFullYear()
  }
  return getDecadeFromDate(dateForDecade)
}

function getCurrentDateOrToday()
{
  var dateToUse = new Date(getTodayString("/", false, "mdy")).getTime()
  if (currentSliderDate && !(showingCompareMap && currentMapSource.isCompare()))
  {
    dateToUse = currentSliderDate.getTime()
  }

  return dateToUse
}