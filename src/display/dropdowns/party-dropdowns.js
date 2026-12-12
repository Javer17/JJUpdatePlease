let dropdownPoliticalPartyIDs = cloneObject(defaultDropdownPoliticalPartyIDs)
const addButtonPartyID = "ADDPARTY"
const customPartyIDPrefix = "CUSTOM"

const partyScrollbarThreshold = 12
const thirdRowParties = 8
const maxPartiesToDisplay = 6
const largeMaxPartiesToDisplay = 4
// More parties were required to be added due to the 7 in the November election (6 Parties and 1 Independent). But i felt why not add a few more cuz i like chaos.
const minDropdownWidth = 140

const largePartyButtonWidth = 40
const smallPartyButtonWidth = largePartyButtonWidth*2/3
const smallerPartyButtonWidth = largePartyButtonWidth*0.55

function getPartyButtonContainerHeight()
{
  const container = $("#partyDropdownsContainer")
  return container.length ? container.height() : $(window).height()
}

function getPartyButtonHeights()
{
  const containerHeight = getPartyButtonContainerHeight()
  return {
    normal: 410 * (containerHeight / 1080),
    thirdRow: 300 * (containerHeight / 1080)
  }
}

function positionPartyDropdownContent(dropdown)
{
  const button = dropdown.parent()[0].getBoundingClientRect()
  const width = Math.max(button.width, parseFloat(dropdown.css("min-width")) || 0)
  const height = dropdown.outerHeight()
  const left = Math.max(0, button.right + width > innerWidth ? button.right - width : button.left)
  const top = Math.max(0, button.bottom + height > innerHeight ? button.top - height : button.bottom)

  dropdown.removeClass("dropdown-content-flipped").css({
    position: "fixed", top, left, right: "auto", width: button.width, marginTop: 0
  })
}

const largePartyButtonVerticalPadding = 7
const smallPartyButtonVerticalPadding = 1
const smallerPartyButtonVerticalPadding = 1

const shouldReversePartyDropdownsIfNeeded = true
const shouldAlignPartyDropdownsToLeadingTrailing = true

let editCandidateNamePartyID = null
let editPartyMarginColor = null
let editPartyPopularVote = null

function setupPartyPickerEvents()
{
  $(document).off(".partyPicker")
    .on("mouseenter.partyPicker", "#" + addButtonPartyID, updatePartyPickerTooltip)
    .on("mouseleave.partyPicker", "#" + addButtonPartyID, hidePartyPickerTooltip)
    .on("keydown.partyPicker", event => {
      if (event.key == "Shift") { updatePartyPickerTooltip(event) }
      if (event.key == "Escape" && $("#partyPickerMenu").length)
      {
        event.preventDefault()
        closePartyPicker()
      }
    })
    .on("keyup.partyPicker", event => {
      if (event.key == "Shift") { updatePartyPickerTooltip(event) }
    })
    .on("click.partyPicker", event => {
      if (!$(event.target).closest("#partyPickerMenu, #" + addButtonPartyID).length) { closePartyPicker() }
    })
}

function createPartyDropdowns()
{
  setupPartyPickerEvents()

  const shouldEnablePartyScrolling = dropdownPoliticalPartyIDs.length >= partyScrollbarThreshold
  const shouldUseMultiRowSpacing = dropdownPoliticalPartyIDs.length > thirdRowParties
  $("#partyDropdownsContainer")
    .toggleClass("party-dropdowns-scrollable", shouldEnablePartyScrolling)
    .toggleClass("party-dropdowns-multi-row", shouldUseMultiRowSpacing)
    .css("padding", shouldEnablePartyScrolling ? "10px 0" : "0")
    .off("scroll.partyDropdowns")
    .on("scroll.partyDropdowns", function() {
      const dropdown = $(this).find(".dropdown:hover > .dropdown-content")
      if (dropdown.length) positionPartyDropdownContent(dropdown)
    })

  if (editCandidateNamePartyID)
  {
    toggleCandidateNameEditing(editCandidateNamePartyID, null, true)
  }
  if (editPartyMarginColor)
  {
    toggleMarginHexColorEditing()
  }
  
  const shouldUseSmallerButtons = dropdownPoliticalPartyIDs.length > maxPartiesToDisplay
  const shouldUseSmallButtons = dropdownPoliticalPartyIDs.length > largeMaxPartiesToDisplay && shouldUseSmallerButtons == false
  const partyButtonWidth = shouldUseSmallerButtons ? smallerPartyButtonWidth : shouldUseSmallButtons ? smallPartyButtonWidth : largePartyButtonWidth
  const { normal: normalPartyButtonHeight, thirdRow: thirdRowPartyButtonHeight } = getPartyButtonHeights()
  const partyButtonHeight = dropdownPoliticalPartyIDs.length > thirdRowParties ? thirdRowPartyButtonHeight : normalPartyButtonHeight
  // const partyButtonWidth = shouldUseSmallButtons ? smallPartyButtonWidth : largePartyButtonWidth
  // const shouldStackText = shouldUseSmallButtons
    const shouldStackText = dropdownPoliticalPartyIDs.length <= thirdRowParties && dropdownPoliticalPartyIDs.length > largeMaxPartiesToDisplay

  $("#partyDropdownsContainer").html("")
  for (let partyIDNum in dropdownPoliticalPartyIDs)
  {
    let dropdownDiv = ""

    if (dropdownPoliticalPartyIDs[partyIDNum] == addButtonPartyID)
    {
      const addButtonHeight = shouldUseMultiRowSpacing ? partyButtonHeight + "px" : "calc(35% - 4px)"
      dropdownDiv += '<a id="' + addButtonPartyID + '" class="partyDropdownButton active" onclick="addPartyButtonClick(event)" style="width: calc(' + partyButtonWidth + '% - 4px); height: ' + addButtonHeight + '; padding: 0; margin: 0; background-color: transparent; border: 2px dashed gray; color: gray; transition: all .1s linear">' + "+" + '</a>'
      $("#partyDropdownsContainer").append(dropdownDiv)
      continue
    }

    const currentPoliticalParty = politicalParties[dropdownPoliticalPartyIDs[partyIDNum]]
    if (currentPoliticalParty == null) { continue }
    const marginColors = currentPoliticalParty.getMarginColors()
    const candidateNameDoubleClickAction = currentEditingState == EditingState.editing
      && currentMapSource.isCustom()
      && currentMapType.getCustomMapEnabled()
      ? ' ondblclick="event.stopPropagation(); toggleCandidateNameEditing(\'' + currentPoliticalParty.getID() + '\', this)"'
      : ""
    const partyMenuNameDoubleClickAction = currentEditingState == EditingState.editing
      && currentMapSource.isCustom()
      && currentMapType.getCustomMapEnabled()
      ? ' ondblclick="toggleCandidateNameEditing(\'' + currentPoliticalParty.getID() + '\', document.getElementById(\'' + currentPoliticalParty.getID() + '-name\'))"'
      : ""

    dropdownDiv += '<div id="' + currentPoliticalParty.getID() + 'Dropdown" class="dropdown" style="width: ' + partyButtonWidth + '%; height: ' + partyButtonHeight + 'px;" onmouseenter="deselectDropdownButton()">'
    dropdownDiv += '<a id="' + currentPoliticalParty.getID() + '" class="partyDropdownButton active" onclick="selectParty(this)" style="width: 100%; display: flex; align-items: center; justify-content: ' + (shouldStackText ? 'center' : 'center') + '; flex-direction: ' + (shouldStackText ? 'column' : 'row') + '; gap: ' + (shouldStackText ? '0' : '10rem') + '; margin: 0; padding: 0; background-color: ' + marginColors.safe + ';"><span id="' + currentPoliticalParty.getID() + '-name" class="party-name"' + candidateNameDoubleClickAction + ' style="' + (shouldUseSmallButtons ? "max-width: 100%; " : "") + '">' + currentPoliticalParty.getID() + '</span><span id="' + currentPoliticalParty.getID() + '-votes" class="party-votes" style="' + (shouldUseSmallButtons ? "height: 50%;" : "") + '">0</span></a>'

    const shouldReverseOrder = shouldReversePartyDropdownsIfNeeded && (
      (!shouldUseSmallButtons && dropdownPoliticalPartyIDs.length > largeMaxPartiesToDisplay/2 && partyIDNum < largeMaxPartiesToDisplay/2)
      || (shouldUseSmallButtons && dropdownPoliticalPartyIDs.length > maxPartiesToDisplay/2 && partyIDNum < maxPartiesToDisplay/2)
    )
    dropdownDiv += '<div id="' + currentPoliticalParty.getID() + 'DropdownContent" class="dropdown-content" style="width: 100%; min-width: ' + minDropdownWidth + 'px;" >'
    dropdownDiv += '<div id="' + currentPoliticalParty.getID() + 'DropdownContainer" class="dropdown-container" style="margin-left: 0; overflow: hidden;">'

    if (!shouldReverseOrder)
    {
      dropdownDiv += '<div class="dropdown-separator"></div>'
    }

    switch (currentEditingState)
    {
      case EditingState.viewing:
      case EditingState.editing:
      dropdownDiv += '<a' + partyMenuNameDoubleClickAction + ' style="display:flex; justify-content:center; padding: 8px 0;">' + currentPoliticalParty.getNames()[0] + '</a>'
      dropdownDiv += '<div class="dropdown-separator"></div>'

      dropdownDiv += createPartyMarginColorPickers(currentPoliticalParty.getID())
      dropdownDiv += '<div class="dropdown-separator"></div>'

      const colorPreset = getKeyByValue(PoliticalPartyColors, currentPoliticalParty.getMarginColors(), true) || 'custom'
      dropdownDiv += '<a id="' + currentPoliticalParty.getID() + '-color-preset" onclick="cyclePartyColorPreset(\'' + currentPoliticalParty.getID() + '\', this, 1)" oncontextmenu="cyclePartyColorPreset(\'' + currentPoliticalParty.getID() + '\', this, -1); return false" style="display:flex; justify-content:center; padding: 8px 0;" data-color-preset="' + colorPreset + '">Preset: ' + colorPreset.toTitle() + '</a>'

      if (currentMapSource.isCustom() && currentMapType.getCustomMapEnabled())
      {
        dropdownDiv += '<div class="dropdown-separator"></div>'
        dropdownDiv += '<a onclick="deleteParty(\'' + currentPoliticalParty.getID() + '\')" class="deletebutton" style="display:flex; justify-content:center; padding: 8px 0">Delete</a>'
      }

      if (currentEditingState == EditingState.editing && displayRegionDataArray[nationalPopularVoteID] && displayRegionDataArray[nationalPopularVoteID].partyVotesharePercentages)
      {
        let currentPopularVote = getCurrentPopularVote(currentPoliticalParty.getID())
        dropdownDiv += '<a id="' + currentPoliticalParty.getID() + '-popular-vote" style="display:flex; justify-content:center; align-items: center; padding: 8px 0; min-height: 30px" onclick="togglePartyPopularVoteEditing(\'' + currentPoliticalParty.getID() + '\')">' + decimalPadding(roundValue(currentPopularVote, 2), 2) + '%</a>'
      }
      break
    }

    if (shouldReverseOrder)
    {
      dropdownDiv += '<div class="dropdown-separator"></div>'
    }

    dropdownDiv += '</div>'
    dropdownDiv += '</div>'
    dropdownDiv += '</div>'

    $("#partyDropdownsContainer").append(dropdownDiv)

    if (shouldReverseOrder && !shouldEnablePartyScrolling)
    {
      const currentPoliticalPartyID = currentPoliticalParty.getID()
      setTimeout(() => $("#" + currentPoliticalPartyID + 'DropdownContent').css('margin-top', -$("#" + currentPoliticalPartyID + 'DropdownContent').height()-$("#" + currentPoliticalPartyID + 'Dropdown').height()), 2)
    }

    $("#" + currentPoliticalParty.getID() + "Dropdown").hover(function() {

    }, function() {
      if ($(this).find(".jscolor-active").length > 0)
      {
        $(this).find(".dropdown-content").css("display", "block")
      }
    })
  }
  $("#partyDropdownsContainer").append("</div>")

  for (let partyIDNum in dropdownPoliticalPartyIDs)
  {
    $("#" + dropdownPoliticalPartyIDs[partyIDNum]).hover(function() {
      if (this.id == addButtonPartyID)
      {
        $(this).css("border-color", "#bbb")
        $(this).css("color", "#bbb")
      }
      if (politicalParties[this.id] == null) { return }

      const marginColors = politicalParties[this.id].getMarginColors()
      const partyButton = $(this)

      if (!partyButton.hasClass("active"))
      {
        partyButton.css("background-color", multiplySaturation(marginColors.safe, 0.8))
      }
      else
      {
        partyButton.css("background-color", marginColors.safe)
      }

      partyButton.addClass("hover")
    }, function() {
      if (this.id == addButtonPartyID)
      {
        $(this).css("border-color", "gray")
        $(this).css("color", "gray")
      }
      if (politicalParties[this.id] == null) { return }

      const marginColors = politicalParties[this.id].getMarginColors()
      const partyButton = $(this)

      if (!partyButton.hasClass("active"))
      {
        partyButton.css("background-color", multiplySaturation(marginColors.safe, 0.5))
      }
      else
      {
        partyButton.css("background-color", marginColors.safe)
      }

      partyButton.removeClass("hover")
    })
  }

  jscolor.install()

  let previousSelectedPartyID = selectedParty ? selectedParty.getID() : null
  if (currentEditingState == EditingState.editing)
  {
    deselectAllParties()
    if (previousSelectedPartyID != null && dropdownPoliticalPartyIDs.includes(previousSelectedPartyID))
    {
      selectParty($("#" + previousSelectedPartyID))
    }
  }
  
  $('#partyDropdownsContainer .dropdown').each(function () {
    this.addEventListener('mouseenter', (e) => {
      const dropdown = $(e.currentTarget).children('.dropdown-content')
      shouldEnablePartyScrolling ? positionPartyDropdownContent(dropdown) : updateDropdownFlip(dropdown)
    })
  })
}

function createPartyMarginColorPickers(partyID)
{
  const marginColors = politicalParties[partyID].getMarginColors()
  let pickersDiv = '<a id="' + partyID + '-color-pickers" style="display:flex; justify-content:center; align-items:center; padding: 0 0; height: 37px">'
  for (const marginName in marginColors)
  {
    pickersDiv += '<button id="' + partyID + '-' + marginName + '-color-picker" class="partyColorPickerButton" data-jscolor="{preset:\'small dark\', position:\'top\', value:\'' + marginColors[marginName] + '\', onChange:\'updatePartyColor(\\\'' + partyID + '\\\', \\\'' + marginName + '\\\')\'}" oncontextmenu="toggleMarginHexColorEditing(\'' + partyID + '\', \'' + marginName + '\'); jscolor.hide(); return false;"></button>'
  }
  pickersDiv += '</a>'
  return pickersDiv
}

async function updatePartyColor(partyID, margin, newColor)
{
  const party = politicalParties[partyID]
  const marginColors = party.getMarginColors()
  newColor = newColor || $("#" + partyID + "-" + margin + "-color-picker")[0].getAttribute('data-current-color')
  marginColors[margin] = newColor
  party.setMarginColors(marginColors)

  $("#" + partyID + "-color-preset").data("color-preset", "custom")
  $("#" + partyID + "-color-preset").html("Preset: " + "custom".toTitle())

  $("#" + partyID).css("background-color", marginColors.safe)

  refreshPartyColorsOnMap()
}

function refreshPartyColorsOnMap()
{
  if (!currentMapSource) { return }

  $('#outlines').children().each(function() {
    const regionDataCallback = getRegionData($(this).attr('id'))
    updateRegionFillColors(regionDataCallback.linkedRegionIDs, regionDataCallback.regionData, false)
  })

  updateTotalsPieChart()
}

async function toggleMarginHexColorEditing(partyID, margin)
{
  if (editPartyMarginColor)
  {
    const currentMarginColor = politicalParties[editPartyMarginColor.partyID].getMarginColors()[editPartyMarginColor.margin]
    let marginColorToSet = $("#" + editPartyMarginColor.partyID + "-hex-color-text").val()
    if (!marginColorToSet.startsWith("#"))
    {
      marginColorToSet = "#" + marginColorToSet
    }
    if (!/#([0-9a-fA-F]{3})\1?/.test(marginColorToSet))
    {
      marginColorToSet = currentMarginColor
    }

    if (marginColorToSet != currentMarginColor)
    {
      await updatePartyColor(editPartyMarginColor.partyID, editPartyMarginColor.margin, marginColorToSet)
    }

    $("#" + editPartyMarginColor.partyID + "-color-pickers").replaceWith(createPartyMarginColorPickers(editPartyMarginColor.partyID))
    jscolor.install()
  }

  if (editPartyMarginColor != null && partyID == editPartyMarginColor.partyID)
  {
    partyID = null
  }
  editPartyMarginColor = partyID ? {partyID: partyID, margin: margin} : null

  if (partyID)
  {
    $("#" + partyID + "-color-pickers").html("<input class='textInput' style='float: none; position: inherit; max-width: 90%; text-align: center' type='text' id='" + partyID + "-hex-color-text' value='" + politicalParties[partyID].getMarginColors()[margin] + "'>")
    $("#" + partyID + "-hex-color-text").focus().select()
  }
}

function cyclePartyColorPreset(partyID, div, incrementAmount)
{
  const currentPresetID = $(div).data("color-preset")

  const presetIDArray = Object.keys(PoliticalPartyColors)
  const nextPresetID = presetIDArray[(presetIDArray.indexOf(currentPresetID) || 0)+incrementAmount] || presetIDArray[incrementAmount > 0 ? 0 : presetIDArray.length-1]

  $(div).data("color-preset", nextPresetID)
  $(div).html("Preset: " + nextPresetID.toTitle())

  for (const marginName in PoliticalPartyColors[nextPresetID])
  {
    $("#" + partyID + "-" + marginName + "-color-picker")[0].jscolor.fromString(PoliticalPartyColors[nextPresetID][marginName])
  }

  $("#" + partyID).css("background-color", PoliticalPartyColors[nextPresetID].safe)

  politicalParties[partyID].setMarginColors(cloneObject(PoliticalPartyColors[nextPresetID]))

  refreshPartyColorsOnMap()
}

function updatePartyDropdownVisibility()
{
  if (currentEditingState != EditingState.editing || (displayRegionDataArray[nationalPopularVoteID] && displayRegionDataArray[nationalPopularVoteID].partyVotesharePercentages))
  {
    $(".partyDropdownContainer").each(function() {
      $(this).css("display", "block")
    })
  }
  else
  {
    $(".partyDropdownContainer").each(function() {
      $(this).css("display", "none")
    })
  }
}

function selectAllParties()
{
  $(".partyDropdownButton").each(function() {
    $(this).addClass('active')

    if (politicalParties[this.id] == null) { return }

    const marginColors = politicalParties[this.id].getMarginColors()
    $(this).css("background-color", marginColors.safe)
  })
}

function deselectAllParties()
{
  $(".partyDropdownButton").each(function() {
    $(this).removeClass('active')

    if (politicalParties[this.id] == null) { return }

    const marginColors = politicalParties[this.id].getMarginColors()
    if (!$(this).hasClass("hover"))
    {
      $(this).css("background-color", multiplySaturation(marginColors.safe, 0.5))
    }
    else
    {
      $(this).css("background-color", multiplySaturation(marginColors.safe, 0.8))
    }
  })
  selectedParty = null

  $(".partyShiftConstantButton").css('color', "gray")
  $(".partyShiftText").css('color', "gray")
}

function selectFirstParty()
{
  let firstPartyDiv = $(".partyDropdownButton")[0]
  if (firstPartyDiv != null)
  {
    selectParty(firstPartyDiv)
  }
}

function selectParty(div)
{
  const partyID = $(div).attr('id')

  if (currentEditingState == EditingState.editing)
  {
    let previousSelectedPartyID = selectedParty ? selectedParty.getID() : null
    if (selectedParty != null)
    {
      deselectAllParties()
    }

    if (previousSelectedPartyID != partyID)
    {
      selectedParty = politicalParties[partyID]
      $(div).addClass('active')

      const marginColors = politicalParties[partyID].getMarginColors()
      $(div).css("background-color", marginColors.safe)
    }

    if (!selectedParty)
    {
      $(".partyShiftConstantButton").css('color', "gray")
      $(".partyShiftText").css('color', "gray")
    }
    else
    {
      $(".partyShiftConstantButton").css('color', "white")
      $(".partyShiftText").css('color', selectedParty.getMarginColors().likely)
    }
  }
  else if (currentEditingState == EditingState.viewing && currentMapSource.isCustom() && currentMapType.getCustomMapEnabled() && !(showingCompareMap && currentMapSource.isCompare()))
  {
    toggleCandidateNameEditing(partyID, div)
  }
}

async function toggleCandidateNameEditing(partyID, div, skipReload)
{
  let shouldRefreshMap = false
  let shouldRefreshPartyDropdowns = false
  const isEditingCustomParty = editCandidateNamePartyID != null
    && currentEditingState == EditingState.editing
    && editCandidateNamePartyID.startsWith(customPartyIDPrefix)

  if (editCandidateNamePartyID)
  {
    const currentCandidateNames = currentMapSource.getCandidateNames(getCurrentDateOrToday())
    let candidateNameToSet = $("#" + editCandidateNamePartyID + "-candidate-text").val()
    if (candidateNameToSet == "" || Object.values(currentCandidateNames).includes(candidateNameToSet))
    {
      candidateNameToSet = currentCandidateNames[editCandidateNamePartyID]
    }

    const currentParty = politicalParties[editCandidateNamePartyID]
    if (isEditingCustomParty && currentParty && candidateNameToSet)
    {
      shouldRefreshPartyDropdowns = currentParty.getNames()[0] != candidateNameToSet
      currentParty.names[0] = candidateNameToSet
      currentParty.shortName = candidateNameToSet
      currentParty.defaultCandidateName = candidateNameToSet
      currentParty.setCandidateName(candidateNameToSet)
    }

    if (candidateNameToSet != currentCandidateNames[editCandidateNamePartyID])
    {
      currentCandidateNames[editCandidateNamePartyID] = candidateNameToSet
      currentMapSource.setCandidateNames(currentCandidateNames, currentSliderDate.getTime())
      shouldRefreshMap = true
    }
  }

  if (partyID == editCandidateNamePartyID)
  {
    partyID = null
    editCandidateNamePartyID = null
  }
  else if (partyID)
  {
    editCandidateNamePartyID = partyID
  }

  displayPartyTotals(shouldRefreshPartyDropdowns)
  if (shouldRefreshMap && showingDataMap && !skipReload)
  {
    if (currentMapSource.isCustom() && currentMapType.getCustomMapEnabled())
    {
      currentCustomMapSource.updateMapData(displayRegionDataArray, getCurrentDateOrToday(), false, currentMapSource.getCandidateNames(getCurrentDateOrToday()))
      await loadDataMap(null, null, null, false)

      await autoSaveCurrentUserMap()
    }
    else
    {
      await displayDataMap()
    }
  }

  if (partyID)
  {
    $(div).html("<input class='textInput' style='float: none; position: inherit; max-width: 90%; text-align: center' type='text' id='" + partyID + "-candidate-text' value='" + (currentMapSource.getCandidateNames(getCurrentDateOrToday())[partyID] ?? politicalParties[partyID].getNames()[0]) + "'>")
    $("#" + partyID + "-candidate-text").on("keydown", event => {
      if (event.key != "Enter") { return }
      event.preventDefault()
      event.stopPropagation()
      toggleCandidateNameEditing(partyID, document.getElementById(partyID + "-name"))
    }).focus().select()
  }
}

function createPartyDropdownsBoxHoverHandler()
{
  $("#partyDropdownsContainer").hover(function() {
    if (!(currentMapSource.isCustom() && currentMapType.getCustomMapEnabled()) || dropdownPoliticalPartyIDs.includes(addButtonPartyID)) { return }

    dropdownPoliticalPartyIDs.push(addButtonPartyID)
    $("#partyDropdownsContainer").addClass("showingAddPartyButton")
    displayPartyTotals(true)
  }, function() {
    if (!dropdownPoliticalPartyIDs.includes(addButtonPartyID)
      || $("#partyDropdownsContainer").find(".jscolor-active").length > 0
      || $("#partyPickerMenu").length > 0) { return }

    dropdownPoliticalPartyIDs.splice(dropdownPoliticalPartyIDs.indexOf(addButtonPartyID), 1)
    $("#partyDropdownsContainer").removeClass("showingAddPartyButton")
    displayPartyTotals(true)
  })
}

function addPartyButtonClick(event)
{
  event.stopPropagation()
  hidePartyPickerTooltip()
  if (event.shiftKey)
  {
    openPartyPicker()
  }
  else
  {
    closePartyPicker()
    createNewCustomParty()
  }
}

function updatePartyPickerTooltip(event)
{
  const button = document.getElementById(addButtonPartyID)
  if (!button || !button.matches(":hover") || $("#partyPickerMenu").length)
  {
    hidePartyPickerTooltip()
    return
  }

  const bounds = button.getBoundingClientRect()
  let tooltip = $("#partyPickerTooltip")
  if (!tooltip.length)
  {
    tooltip = $("<div id='partyPickerTooltip' class='party-picker-tooltip'>Shift for Presets</div>").appendTo("body")
  }
  const shiftHeld = event && event.shiftKey
  tooltip.css({
    left: bounds.left + bounds.width/2,
    top: bounds.top - 6,
    color: shiftHeld ? "white" : "gray"
  })
}

function hidePartyPickerTooltip()
{
  $("#partyPickerTooltip").remove()
}

function closePartyPicker()
{
  const wasOpen = $("#partyPickerMenu").length > 0
  $("#partyPickerMenu").remove()
  hidePartyPickerTooltip()

  const container = $("#partyDropdownsContainer")
  const addButtonIndex = dropdownPoliticalPartyIDs.indexOf(addButtonPartyID)
  if (wasOpen && addButtonIndex >= 0 && !container.is(":hover") && container.hasClass("showingAddPartyButton"))
  {
    dropdownPoliticalPartyIDs.splice(addButtonIndex, 1)
    container.removeClass("showingAddPartyButton")
    displayPartyTotals(true)
    return true
  }
  return false
}

function openPartyPicker()
{
  closePartyPicker()
  const button = document.getElementById(addButtonPartyID)
  if (!button) { return }

  const {coalitionPartyIDs, majorThirdPartyCandidateIDs} = currentMapCountry.getPoliticalPartyData()
  const showCoalitions = currentMapType.getMapSettingValue("coalitions")
  const availablePartyIDs = getDeclaredTotalsPieChartOrdering()
    .map(partyOrder => partyOrder.partyID)
    .filter(partyID => partyID != TossupParty.getID()
      && partyID != UnknownParty.getID()
      && partyID != TiedParty.getID()
      && partyID != OtherParty.getID()
      && (partyID == IndependentGenericParty.getID() || !partyID.startsWith("IND"))
      && !majorThirdPartyCandidateIDs.includes(partyID)
      && (showCoalitions || !coalitionPartyIDs.includes(partyID))
      && politicalParties[partyID]
      && !dropdownPoliticalPartyIDs.includes(partyID))
  const menu = $("<div id='partyPickerMenu' class='party-picker-menu' role='listbox'></div>")

  if (availablePartyIDs.length == 0)
  {
    menu.text("No parties available")
  }
  else
  {
    for (const partyID of availablePartyIDs)
    {
      const party = politicalParties[partyID]
      const item = $("<button type='button' class='party-picker-item' role='option'></button>")
      const logo = getPartyPickerLogo(party)
      item.append(logo
        ? $("<img class='party-picker-logo' alt=''>").attr("src", "./assets/partylogos/" + logo)
        : $("<span class='party-picker-logo-fallback'></span>").css("background-color", party.getMarginColors().safe))
      item.append($("<span class='party-picker-name'></span>").text(party.getNames()[0]).css("background-color", party.getMarginColors().safe))
      item.on("click", event => {
        event.stopPropagation()
        addPartyFromPicker(partyID)
      })
      menu.append(item)
    }
  }

  $("body").append(menu)
  const bounds = button.getBoundingClientRect()
  const left = Math.max(8, Math.min(bounds.left, innerWidth - menu.outerWidth() - 8))
  const top = bounds.bottom + menu.outerHeight() > innerHeight
    ? Math.max(8, bounds.top - menu.outerHeight() - 6)
    : bounds.bottom + 6
  menu.css({left, top})
}

function getPartyPickerLogo(party)
{
  if (party.getPartyLogo()) { return party.getPartyLogo() }
  const colorName = getKeyByValue(PoliticalPartyColors, party.getMarginColors(), true)
  return colorName ? "Color" + colorName.toTitle() + ".png" : null
}

function addPartyFromPicker(partyID)
{
  if (!politicalParties[partyID] || dropdownPoliticalPartyIDs.includes(partyID)) { return }

  const addButtonIndex = dropdownPoliticalPartyIDs.indexOf(addButtonPartyID)
  dropdownPoliticalPartyIDs.splice(addButtonIndex < 0 ? dropdownPoliticalPartyIDs.length : addButtonIndex, 0, partyID)
  currentMapSource.setDropdownPartyIDs(cloneObject(dropdownPoliticalPartyIDs))
  if (!closePartyPicker()) { displayPartyTotals(true) }
  autoSaveCurrentUserMap()
}

function createNewCustomParty()
{
  // Find first color which is not already in use by another dropdown party; Default to "gray"
  const colorIDToUse = Object.keys(PoliticalPartyColors).find(colorID => !dropdownPoliticalPartyIDs.some(partyID => politicalParties[partyID] != null && JSON.stringify(politicalParties[partyID].getMarginColors()) == JSON.stringify(PoliticalPartyColors[colorID]))) || "gray"

  let customPartyNumber = 1
  while (Object.keys(politicalParties).includes(customPartyIDPrefix + customPartyNumber))
  {
    customPartyNumber++
  }

  const customPoliticalParty = new PoliticalParty(
    customPartyIDPrefix + customPartyNumber,
    ["Custom"],
    "Custom",
    "Custom" + (customPartyNumber == 1 ? "" : " " + customPartyNumber),
    PoliticalPartyColors[colorIDToUse]
  )

  politicalParties[customPoliticalParty.getID()] = customPoliticalParty
  dropdownPoliticalPartyIDs.push(customPoliticalParty.getID())

  const currentCandidateNames = currentMapSource.getCandidateNames(getCurrentDateOrToday())
  currentCandidateNames[customPoliticalParty.getID()] = customPoliticalParty.getCandidateName()
  currentMapSource.setCandidateNames(currentCandidateNames, currentSliderDate.getTime())

  currentMapSource.setDropdownPartyIDs(cloneObject(dropdownPoliticalPartyIDs))

  displayPartyTotals(true)

  autoSaveCurrentUserMap()
}

async function deleteParty(partyID)
{
  dropdownPoliticalPartyIDs.splice(dropdownPoliticalPartyIDs.indexOf(partyID), 1)

  const currentCandidateNames = currentMapSource.getCandidateNames(getCurrentDateOrToday())
  if (partyID.startsWith(customPartyIDPrefix))
  {
    delete politicalParties[partyID]
    delete currentCandidateNames[partyID]
  }

  for (const regionID in displayRegionDataArray)
  {
    if (displayRegionDataArray[regionID].partyID == partyID)
    {
      displayRegionDataArray[regionID].margin = 0
      displayRegionDataArray[regionID].partyID = TossupParty.getID()
    }
  }

  currentMapSource.setDropdownPartyIDs(cloneObject(dropdownPoliticalPartyIDs))

  currentCustomMapSource.updateMapData(displayRegionDataArray, getCurrentDateOrToday(), false, currentCandidateNames)
  await loadDataMap(null, null, null, false)
}

function displayPartyTotals(overrideCreateDropdowns)
{
  let partyTotals = getPartyTotals()
  /* // StateLegCode
  const isStatePluralitiesOverview = currentMapType.getID() == USAStateLegislatureMapType.getID()
    && currentViewingState == ViewingState.viewing
  const partySeatTotals = isStatePluralitiesOverview ? getStateLegislaturePartySeatTotals() : {}

  if (isStatePluralitiesOverview)
  {
    if ($("#stateLegislaturePartyTotalsLabel").length == 0)
    {
      $("#partyDropdownsBoxContainer").prepend("<div id='stateLegislaturePartyTotalsLabel' style='height:18px; line-height:18px; text-align:center; font-weight:bold;'>State Pluralities (Seats)</div>")
    }
    $("#partyDropdownsContainer").css("height", "calc(100% - 18px)")
  }
  else
  {
    $("#stateLegislaturePartyTotalsLabel").remove()
    $("#partyDropdownsContainer").css("height", "100%")
  }
  */

  if (currentMapSource.getID() != NullMapSource.getID() && (!currentMapSource.isCustom() || (showingCompareMap && currentEditingState == EditingState.viewing)))
  {
    /* // StateLegCode
    const partyIDs = [...new Set([...Object.keys(partyTotals), ...Object.keys(partySeatTotals)])]
      .filter(partyID => partyID != TossupParty.getID()
        && ((partyTotals[partyID] ?? 0) > 0 || (isStatePluralitiesOverview && (partySeatTotals[partyID] ?? 0) > 0)))

    let topPartyIDs = partyIDs.sort((party1, party2) =>
      (partyTotals[party2] ?? 0) - (partyTotals[party1] ?? 0)
      || (partySeatTotals[party2] ?? 0) - (partySeatTotals[party1] ?? 0))
    */
    const partyIDs = Object.keys(partyTotals)
      .filter(partyID => partyID != TossupParty.getID() && (partyTotals[partyID] ?? 0) > 0)
    let topPartyIDs = partyIDs.sort((party1, party2) => partyTotals[party2] - partyTotals[party1])

    if (topPartyIDs.length == 0)
    {
      topPartyIDs = defaultDropdownPoliticalPartyIDs
    }

    if (JSON.stringify(topPartyIDs) != JSON.stringify(dropdownPoliticalPartyIDs) || overrideCreateDropdowns)
    {
      dropdownPoliticalPartyIDs = cloneObject(topPartyIDs)
      createPartyDropdowns()
    }
  }
  else if ((currentMapSource.isCustom() && currentMapType.getCustomMapEnabled() && currentEditingState != EditingState.editing) || overrideCreateDropdowns)
  {
    if (currentMapSource.getDropdownPartyIDs() != null)
    {
      dropdownPoliticalPartyIDs = cloneObject(currentMapSource.getDropdownPartyIDs())
    }
    if (!dropdownPoliticalPartyIDs.includes(addButtonPartyID) && $("#partyDropdownsContainer").hasClass("showingAddPartyButton"))
    {
      dropdownPoliticalPartyIDs.push(addButtonPartyID)
    }
    const sortedDropdownPartyIDs = cloneObject(dropdownPoliticalPartyIDs).sort((party1, party2) => {
      if (party1 == addButtonPartyID) { return 1 }
      if (party2 == addButtonPartyID) { return -1 }
      return partyTotals[party2]-partyTotals[party1]
    })
    if (JSON.stringify(sortedDropdownPartyIDs) != JSON.stringify(dropdownPoliticalPartyIDs) || overrideCreateDropdowns)
    {
      dropdownPoliticalPartyIDs = cloneObject(sortedDropdownPartyIDs)
      currentMapSource.setDropdownPartyIDs(cloneObject(dropdownPoliticalPartyIDs))
      createPartyDropdowns()
    }
  }
  
  const possibleFontSizes = ["18px", "17px", "16px", "15px", "14px", "13px", "12px", "11px", "10px", "9px", "8px"]
  const shouldUseSmallerButtons = dropdownPoliticalPartyIDs.length > thirdRowParties
  const shouldUseSmallButtons = dropdownPoliticalPartyIDs.length > largeMaxPartiesToDisplay && shouldUseSmallerButtons == false
  const minimumReadableFontSize = 12
  const buttonHeight = $("#partyDropdownsContainer").height()*0.35
  const buttonHeightFactor = shouldUseSmallerButtons ? 0.3 :shouldUseSmallButtons ? 0.35 : 0.60
  const maxNameFontSize = Math.max(minimumReadableFontSize, buttonHeight*buttonHeightFactor)

  const shouldDisplayCandidateNames = currentMapType.getName() == "President"
  
  for (const partyID of dropdownPoliticalPartyIDs)
  {
    if (politicalParties[partyID] == null) { continue }
    const party = politicalParties[partyID]
    const partyName = (shouldDisplayCandidateNames ? party.getCandidateName() : party.getNames()[0])
      ?? party.getNames()[0]
      ?? party.getShortName()
      ?? ""
    const nameElement = $("#" + partyID + "-name")
    const partyButton = $("#" + partyID + "Dropdown .partyDropdownButton")
    const partyButtonWidth = partyButton.width()
    const maxNameWidth = partyButtonWidth*(shouldUseSmallButtons ? 0.90 : 0.60)
    let displayName = partyName
    let nameFontSize = getMaxFontSize(partyName, possibleFontSizes, maxNameWidth)

    if (parseInt(nameFontSize) < minimumReadableFontSize && party.getShortName())
    {
      displayName = party.getShortName()
      nameFontSize = getMaxFontSize(displayName, possibleFontSizes, maxNameWidth)
    }

    nameElement.html(displayName)
    nameElement.css("font-size", Math.min(parseInt(nameFontSize), maxNameFontSize) + "px")
    const partyTotal = partyTotals[partyID] ?? 0
    /* // StateLegCode
    const totalDisplayText = isStatePluralitiesOverview
      ? `${partyTotal} (${partySeatTotals[partyID] ?? 0})`
      : String(partyTotal)
    */
    const totalDisplayText = String(partyTotal)
    $("#" + partyID + "-votes").html(totalDisplayText)
    
    let votesFontSize = getMaxFontSize(totalDisplayText, possibleFontSizes, partyButtonWidth*(shouldUseSmallButtons ? 0.9 : 0.25))
    $("#" + partyID + "-votes").css('font-size', votesFontSize)
  }
  
  const { normal: normalPartyButtonHeight, thirdRow: thirdRowPartyButtonHeight } = getPartyButtonHeights()
  const partyButtonHeight = dropdownPoliticalPartyIDs.length > thirdRowParties ? thirdRowPartyButtonHeight : normalPartyButtonHeight
  $("#partyDropdownsContainer .dropdown").css('height', partyButtonHeight + "px")

  for (const partyID of dropdownPoliticalPartyIDs)
  {
    $("#" + partyID + "-votes").css('font-size', Math.min(parseInt($("#" + partyID + "-votes").css('font-size')), buttonHeight*buttonHeightFactor) + "px")
  }
}

/* // StateLegCode
function getStateLegislaturePartySeatTotals()
{
  const partySeatTotals = {}
  for (const [regionID, regionData] of Object.entries(displayRegionDataArray))
  {
    if (shouldHideNonStateRegion(regionID) || !regionData.isSeatCountData) { continue }
    for (const partyData of regionData.partyVotesharePercentages || [])
    {
      const seatCount = Number(partyData.voteshare)
      if (!Number.isFinite(seatCount) || seatCount < 0) { continue }
      partySeatTotals[partyData.partyID] = (partySeatTotals[partyData.partyID] || 0) + seatCount
    }
  }
  return partySeatTotals
}
*/

function getNonEVDropdownCandidates(partyIDs)
{
  const nationalMinimumVoteshare = 2.0
  const stateMinimumVoteshare = 5.0
  // const isOtherCandidate = (candidate) => candidate.candidate == "Other" && candidate.partyID == IndependentGenericParty.getID()

  let candidatesWithNationalMinimumVoteshare = displayRegionDataArray[nationalPopularVoteID].partyVotesharePercentages?.filter(candidate => candidate.voteshare >= nationalMinimumVoteshare) ?? []
  let candidatesWithStateMinimumVoteshare = Object.values(displayRegionDataArray).flatMap(regionData => regionData.partyVotesharePercentages?.filter(candidate => candidate.voteshare >= stateMinimumVoteshare) ?? [])

  let candidatesToAdd = [...candidatesWithNationalMinimumVoteshare, ...candidatesWithStateMinimumVoteshare]
  candidatesToAdd.forEach(candidate => {
    if (!partyIDs.includes(candidate.partyID))
    {
      partyIDs.push(candidate.partyID)
    }
  })

  return partyIDs
}

function updatePoliticalPartyCandidateNames(mapDate)
{
  const candidateNames = (compareResultCustomMapSource != null && currentMapSource.isCompare() ? compareResultCustomMapSource : currentMapSource).getCandidateNames(mapDate)

  if (!candidateNames)
  {
    console.log("No candidate names found!")
    return
  }

  for (const partyID in politicalParties)
  {
    if (partyID in candidateNames)
    {
      politicalParties[partyID].setCandidateName(candidateNames[partyID])
    }
    else
    {
      politicalParties[partyID].setCandidateName()
    }
  }
}

function togglePartyPopularVoteEditing(partyID)
{
  if (editPartyPopularVote)
  {
    let currentPopularVote = getCurrentPopularVote(partyID)
    let popularVoteToSet = parseFloat($("#" + editPartyPopularVote + "-popular-vote-text").val())
    if (popularVoteToSet && popularVoteToSet != currentPopularVote)
    {
      let partyVotesharePercentages = displayRegionDataArray[nationalPopularVoteID].partyVotesharePercentages
      if (!partyVotesharePercentages)
      {
        displayRegionDataArray[nationalPopularVoteID].partyVotesharePercentages = {}
      }

      let candidateData = partyVotesharePercentages.find(candidateData => candidateData.partyID == editPartyPopularVote)
      if (!candidateData)
      {
        candidateData = {candidate: getRegionCandidateName(editPartyPopularVote, displayRegionDataArray[nationalPopularVoteID]), partyID: editPartyPopularVote}
        partyVotesharePercentages.push(candidateData)
      }
      candidateData.voteshare = popularVoteToSet

      displayRegionDataArray[nationalPopularVoteID].partyID = partyVotesharePercentages.reduce((topParty, currentParty) => topParty.voteshare > currentParty.voteshare ? topParty : currentParty, partyVotesharePercentages[0]).partyID

      updateTotalsPieChart()

      currentPopularVote = popularVoteToSet
    }

    $("#" + editPartyPopularVote + "-popular-vote").html(decimalPadding(roundValue(currentPopularVote, 2), 2) + "%")
  }

  if (editPartyPopularVote != null && partyID == editPartyPopularVote)
  {
    editPartyPopularVote = null
  }
  else
  {
    editPartyPopularVote = partyID
  }

  if (editPartyPopularVote)
  {
    let currentPopularVote = getCurrentPopularVote(partyID)
    $("#" + partyID + "-popular-vote").html("<input class='textInput' style='float: none; position: inherit; max-width: 90%; text-align: center' type='text' id='" + partyID + "-popular-vote-text' value='" + decimalPadding(roundValue(currentPopularVote, 2), 2) + "'>")
    $("#" + partyID + "-popular-vote-text").focus()
  }
}

function getCurrentPopularVote(partyID)
{
  if (displayRegionDataArray[nationalPopularVoteID] && displayRegionDataArray[nationalPopularVoteID].partyVotesharePercentages)
  {
    let candidateData = displayRegionDataArray[nationalPopularVoteID].partyVotesharePercentages.find(candidateData => candidateData.partyID == partyID)
    return candidateData ? candidateData.voteshare : 0.0
  }
  return null
}