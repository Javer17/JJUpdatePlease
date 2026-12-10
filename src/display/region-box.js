async function updateRegionBox(regionID = currentRegionID)
{
  let currentMapDataForDate = currentSliderDate && currentMapSource.getMapData() ? currentMapSource.getMapData()[currentSliderDate.getTime()] : null
  let canZoomCurrently = await currentMapSource.canZoom(currentMapDataForDate, regionID)
  if (regionID != currentRegionID) { return }
  
  if (currentEditingState == EditingState.viewing)
  {
    $("#regionboxcontainer").css('pointer-events', touchSelectedRegionID != null ? "" : "none")
  }


  let isDiscreteRegion = viewingDiscreteRegions()

  var regionData = regionID ? getRegionData(regionID).regionData : null

  if (
    regionID == null ||
    regionData == null ||
    regionData.partyID == null ||
    (
      regionData.partyID == TossupParty.getID() &&
      (
        !regionData.partyVotesharePercentages ||
        regionData.partyVotesharePercentages.reduce((s, p) => s+p.voteshare, 0) == 0
      ) &&
      !canZoomCurrently &&
      !editingRegionVotesharePercentages &&
      regionData.reportingPercent == null
    ) ||
    (
      regionData.disabled == true &&
      (
        currentEditingState != EditingState.editing ||
        !altKeyDown
      ) &&
      !(
        (regionData.isHold || currentMapSource.isCustom()) &&
        currentMapType.getMapSettingValue("mapCurrentSeats")
      )
    ) ||
    (
      currentEditingState == EditingState.editing &&
      currentMapSource.getEditingMode() == EditingMode.margin &&
      !shiftKeyDown &&
      !altKeyDown &&
      !editingRegionMarginValue)
    )
  {
    $("#regionboxcontainer").trigger('hide')
    return
  }
  $("#regionboxcontainer").trigger('show')

  // "Fancy Regionboxes" ON: always color by the winning/leading party. OFF: only color once the race is called (winner).
  const fancyRegionBoxes = currentMapType.getMapSettingValue("fancyRegionBoxes") == true
  const regionBoxPartyID = regionData?.partyID == TossupParty.getID() ? null : (regionData?.calledPartyID ?? (fancyRegionBoxes ? regionData?.partyID : null))
  const calledParty = regionBoxPartyID != null ? politicalParties[regionBoxPartyID] : null
  const calledPartyColors = calledParty ? calledParty.getMarginColors() : null
  const regionBoxCalledStyle = calledPartyColors ? {background: calledPartyColors.current ?? calledPartyColors.safe, border: calledPartyColors.safe} : null
  for (const regionBoxElement of [document.getElementById("regionboxcontainer"), document.getElementById("regionbox")])
  {
    if (!regionBoxElement) { continue }
    if (regionBoxCalledStyle)
    {
      regionBoxElement.style.setProperty("background", regionBoxCalledStyle.background, "important")
      regionBoxElement.style.setProperty("border-color", regionBoxCalledStyle.border, "important")
    }
    else
    {
      regionBoxElement.style.removeProperty("background")
      regionBoxElement.style.removeProperty("border-color")
    }
  }
  // Guarantees a visible colored border even if the box's CSS has no border of its own
  const regionBoxInner = document.getElementById("regionbox")
  if (regionBoxCalledStyle) { regionBoxInner?.style.setProperty("box-shadow", "inset 0 0 0 2px " + regionBoxCalledStyle.border, "important") }
  else { regionBoxInner?.style.removeProperty("box-shadow") }

  let showingAltData = false
  if (altKeyDown && regionData.altData)
  {
    regionData = regionData.altData
    showingAltData = true
  }

  var formattedRegionID = mapRegionIDToName[regionID] ?? regionID
  if (currentMapSource.getFormattedRegionName)
  {
    formattedRegionID = currentMapSource.getFormattedRegionName(formattedRegionID, regionData)
  }

  if (editingRegionEVs)
  {
    $("#regionbox").html(formattedRegionID + "<div style='height: 10px'></div>" + "EV: <input id='regionEV-text' class='textInput' style='float: none; position: inherit; font-size: 17px' type='text' oninput='applyRegionEVEdit(\"" + regionID + "\")' value='" + currentMapType.getEV(getCurrentDecade(), regionID, regionData) + "'>")
    $("#regionEV-text").focus().select()
    return
  }
  
  const shouldShowVotes = !(showingCompareMap && currentMapSource.isCompare())
  let voteshareSortedData = regionData.partyVotesharePercentages ? cloneObject(regionData.partyVotesharePercentages).sort((voteData1, voteData2) => voteData2.voteshare-voteData1.voteshare) : []
  var roundedMarginValue = shouldShowVotes && shiftKeyDown && voteshareSortedData.length >= 2 && voteshareSortedData.every(voteData => voteData.votes != null)
  ? addCommaFormatting(voteshareSortedData[0].votes-voteshareSortedData[1].votes)
  : getRoundedMarginValue(regionData.margin, regionData)
  
  var regionMarginString = getRegionCandidateName(regionData.partyID, regionData) + " " + currentMapSource.getVotesharePrefix()

  if (editingRegionMarginValue)
  {
    $("#regionbox").html(formattedRegionID + "<div style='height: 10px'></div>" + "<span style='color: " + politicalParties[regionData.partyID].getMarginColors().lean + ";'>" + regionMarginString + "<input id='regionMargin-text' class='textInput' style='float: none; position: inherit; font-size: 17px' type='text' oninput='applyRegionMarginValue(\"" + regionID + "\")' value='" + roundedMarginValue + "'></span>")
    $("#regionMargin-text").select()
    return
  }

  if (editingRegionVotesharePercentages)
  {
    let candidateDataToSelect = (selectedParty == null || selectedParty == TossupParty.getID()) ? regionData.partyVotesharePercentages[0] : regionData.partyVotesharePercentages.find(candidateData => candidateData.partyID == selectedParty.getID())
    if (!candidateDataToSelect && selectedParty)
    {
      regionData.partyVotesharePercentages.push({candidate: getRegionCandidateName(partyID, regionData), partyID: selectedParty.id, voteshare: 0.0})
      candidateDataToSelect = regionData.partyVotesharePercentages[regionData.partyVotesharePercentages.length-1]
    }

    let regionBoxHTML = formattedRegionID
    regionBoxHTML += "<div style='border-radius: 50px; color: white; font-size: 17px; line-height: 100%; margin-top: 5px; margin-bottom: 8px; display: block;'>"
    for (let candidateOn in regionData.partyVotesharePercentages)
    {
      let candidateData = regionData.partyVotesharePercentages[candidateOn]
      let candidateName = getRegionCandidateName(candidateData.partyID, regionData, candidateData)
      regionBoxHTML += "<div style='display: flex; justify-content: space-between; align-items: center; padding: 1px 4px; margin: 2px 0px; border-radius: " + (candidateOn == 0 ? "3px 3px" : "0px 0px") + (candidateOn == regionData.partyVotesharePercentages.length-1 ? " 3px 3px" : " 0px 0px") + "; background: " + getGradientCSS(politicalParties[candidateData.partyID].getMarginColors().safe, politicalParties[candidateData.partyID].getMarginColors().lean, candidateData.voteshare) + ";'><span style='margin-right: 5px;'>" + candidateName + "</span>"
      regionBoxHTML += "<span><input id='regionVoteshare-" + candidateName.replaceAll(/[\s\.]/g, "_") + "' class='textInput' style='float: none; position: inherit; min-width: 40px; max-height: 20px; font-size: 17px' type='text' oninput='applyRegionVotesharePercentage(this, \"" + regionID + "\")' onclick='this.select()' onselect='selectedVoteshareCandidate = $(this).data(\"candidate\")' value='" + candidateData.voteshare + "' data-candidate='" + candidateName + "'>" + currentMapSource.getVoteshareSuffix() + "</span>"
      regionBoxHTML += "</div>"
    }
    regionBoxHTML += "</div>"

    regionBoxHTML += "<div style='color: gray; font-size: 15px; font-style: italic'>"
    regionBoxHTML += "Click to save voteshare"
    regionBoxHTML += "</div>"
    regionBoxHTML += "<div style='padding-bottom: 3px;'></div>"

    $("#regionbox").html(regionBoxHTML)

    if (candidateDataToSelect)
    {
      $("#regionVoteshare-" + getRegionCandidateName(candidateDataToSelect.partyID, regionData).replaceAll(/[\s\.]/g, "_")).select()
    }

    return
  }
  
  // if (regionData.isHold && regionData.electionDate)
  // {
  //   formattedRegionID += ` (${new Date(regionData.electionDate).getFullYear()})`
  // }

  regionMarginString += roundedMarginValue + (currentMapSource.getCustomVoteshareSuffix() ?? "")

  let regionBoxHTML = (/* // StateLegCode
    !regionData.hideMarginText &&
    */ currentEditingState == EditingState.viewing || (isDiscreteRegion && currentMapSource.getEditingMode() == EditingMode.margin)) ? "<span style='white-space: nowrap;'>" + regionMarginString + "</span>" : ""

  const isTouchPinned = touchSelectedRegionID == regionID
  const altDataText = (regionData.altData ?? regionData).altText ?? " alt race"
  const linkIconURL = currentMapSource.getIconURL(true)
  const linkIconHTML = "<img style='position: relative; left: 5px; top: 3px; height: 16px; width: 16px;' src='" + linkIconURL + "'>"
  const linkButtonIconHTML = "<img style='height: 1em; width: 1em;' src='" + linkIconURL + "'>"
  const openRegionLinkAction = () => currentMapSource.openRegionLink(regionID, currentSliderDate)

  let tooltipsToShow = {
    shiftForVotes: {show: false, hintHTML: "<span class='shifttext'>Shift</span> to show votes", buttonHTML: shiftKeyDown ? "Show percents" : "Show votes", buttonAction: () => { shiftKeyDown = !shiftKeyDown; updateRegionBox() }},
    altForAlternateData: {show: false, hintHTML: "<span class='alttext'>Alt</span> to show " + altDataText, buttonHTML: (altKeyDown ? "Hide " : "Show ") + altDataText.trim(), buttonAction: () => { altKeyDown = !altKeyDown; updateRegionBox() }},
    shiftClickToEditEVs: {show: false, hintHTML: "<span class='shifttext'>Shift</span> click to edit EVs"},
    clickToZoom: {show: false, hintHTML: "<span class='clicktext'>Click</span> to expand", buttonHTML: "Expand", buttonAction: async () => {
      const regionElement = document.getElementById(regionID)
      if (!regionElement) { throw new Error(`Cannot zoom to missing map region: ${regionID}`) }
      await leftClickRegion($(regionElement))
      clearTouchSelectedRegion()
    }},
    clickToOpenLink: {show: false, hintHTML: "<span class='clicktext'>Click</span> to open" + linkIconHTML, buttonHTML: "Open" + linkButtonIconHTML, buttonAction: openRegionLinkAction},
    rightClickToOpenLink: {show: false, hintHTML: "<span class=''>Right-click</span> to open" + linkIconHTML, buttonHTML: "Open" + linkButtonIconHTML, buttonAction: openRegionLinkAction},
    clickToEditVoteshare: {show: false, hintHTML: "<span class='clicktext'>Click</span> to edit voteshare"},
    ctrlClickToSelectRegion: {show: false, hintHTML: "<span class='ctrltext'>Ctrl</span> <span class='clicktext'>click</span> to select"},
    shiftClickToEditMargin: {show: false, hintHTML: "<span class='shifttext'>Shift</span> <span class='clicktext'>click</span> to edit margin"},
    altClickToFlip: {show: false, hintHTML: "<span class='alttext'>Alt</span> <span class='clicktext'>click</span> to flip"},
    altShiftClickToDisable: {show: false, hintHTML: "<span class='alttext'>Alt</span>+<span class='shifttext'>shift</span> <span class='clicktext'>click</span> to disable"}
  }

  /* // StateLegCode
  if (!regionData.hideMarginText)
  */
  {
    if (currentEditingState == EditingState.viewing)
    {
      regionBoxHTML += "<br></span>"
    }
    else
    {
      regionBoxHTML += "</span>"
    }
  }

  if (regionData.chanceChallenger && regionData.chanceIncumbent)
  {
    regionBoxHTML += "<span style='font-size: 17px; padding-top: 5px; padding-bottom: 5px; display: block; line-height: 100%;'>Chances<br>"
    regionBoxHTML += "<span style='color: " + politicalParties[incumbentChallengerPartyIDs.challenger].getMarginColors().lean + ";'>" // Hardcoding challenger first
    regionBoxHTML += decimalPadding(Math.round(regionData.chanceChallenger*1000)/10)
    regionBoxHTML += "%</span>&nbsp;&nbsp;&nbsp;<span style='color: " + politicalParties[incumbentChallengerPartyIDs.incumbent].getMarginColors().lean + ";'>"
    regionBoxHTML += decimalPadding(Math.round(regionData.chanceIncumbent*1000)/10)
    regionBoxHTML += currentMapSource.getVoteshareSuffix() + "</span></span>"
  }

  if (regionData.partyVotesharePercentages && regionData.partyVotesharePercentages.length > 0 && regionData.partyVotesharePercentages.every(candidateData => candidateData.winPercentage != null))
  {
    regionBoxHTML += "<span style='font-size: 17px; padding-top: 8px; padding-bottom: 1px; display: block; line-height: 100%;'>Probability<br></span>"

    let sortedPercentages = regionData.partyVotesharePercentages.sort((voteData1, voteData2) => voteData2.winPercentage-voteData1.winPercentage)
    let filteredSortedPercentages = []
    for (let voteData of sortedPercentages)
    {
      let existingVoteData = filteredSortedPercentages.find(existingVoteData => existingVoteData.partyID == voteData.partyID)
      if (!existingVoteData)
      {
        filteredSortedPercentages.push({...voteData})
      }
      else
      {
        existingVoteData.winPercentage += voteData.winPercentage
      }
    }

    let colorPercentages = []
    colorPercentages = filteredSortedPercentages.map(voteData => {
      return {color: politicalParties[voteData.partyID].getMarginColors().likely, percentage: voteData.winPercentage}
    })

    regionBoxHTML += "<div style='font-size: 17px; padding-top: 2px; padding-bottom: 5px; padding-right: 8px; display: block; line-height: 100%; border-radius: 50px;'>"
    regionBoxHTML += "<span class='regionbox-text-shadow' id='win-percentage-" + regionID + "' style='display: inline-block; padding: 4px; color: #fff; border-radius: 3px; " + "background: " + getGradientCSS(colorPercentages[0].color, (colorPercentages[1] ?? colorPercentages[0]).color, colorPercentages[0].percentage) + "; " + " width: 100%'>"
    regionBoxHTML += "<span style='float: left;'>" + decimalPadding(Math.round(filteredSortedPercentages[0].winPercentage*10)/10, 1) + currentMapSource.getVoteshareSuffix() + "</span>"
    if (filteredSortedPercentages[1])
    {
      regionBoxHTML += "<span style='float: right;'>" + decimalPadding(Math.round(filteredSortedPercentages[1].winPercentage*10)/10, 1) + currentMapSource.getVoteshareSuffix() + "</span>"
    }
    regionBoxHTML += "</span>"
    regionBoxHTML += "</div>"
  }

  let showedVoteshareBars = false
  if (regionData.partyVotesharePercentages && currentMapSource.getShouldShowVoteshare() == true)
  {
    let sortedPercentages
    if (regionData.partyVotesharePercentages?.[0]?.order != null)
    {
      sortedPercentages = regionData.partyVotesharePercentages.sort((voteData1, voteData2) => {
        return voteData1.order - voteData2.order
      })
    }
    else
    {
      sortedPercentages = regionData.partyVotesharePercentages.sort((voteData1, voteData2) => {
        return voteData2.voteshare - voteData1.voteshare
      })
    }

    if (currentEditingState == EditingState.viewing && !sortedPercentages.some(voteData => voteData.displayValue != null))
    {
      regionBoxHTML += "<span style='font-size: 17px; padding-top: 5px; padding-bottom: 1px; display: block; line-height: 100%;'>Voteshare<br></span>"
    }

    regionBoxHTML += "<div style='font-size: 17px; padding-top: 2px; padding-bottom: 5px; padding-right: 8px; display: block; line-height: 100%; border-radius: 50px;'>"

    let hasVoteCountsForAll = shouldShowVotes
    showedVoteshareBars = sortedPercentages.some(voteData => !(voteData.voteshare === 0 && !currentMapSource.isCustom() && regionData.reportingPercent == null))

    sortedPercentages.forEach((voteData, i) => {
      const roundedVoteshare = Math.round(voteData.voteshare*100)/100
      if (voteData.voteshare === 0 && !currentMapSource.isCustom() && regionData.reportingPercent == null) { return }
      
      const candidateName = getRegionCandidateName(voteData.partyID, regionData, voteData)
      /* // StateLegCode
      const barPercentage = voteData.barPercentage ?? voteData.voteshare
      */
      const displayedVoteshare = shiftKeyDown && shouldShowVotes && voteData.votes != null
        ? addCommaFormatting(voteData.votes)
        : voteData.displayValue != null
          ? voteData.displayValue + (voteData.displaySuffix ?? currentMapSource.getVoteshareSuffix())
          : (showingCompareMap && currentMapSource.isCustom() && voteData.voteshare > 0.0 ? "+" : "") + decimalPadding(roundedVoteshare, 2) + currentMapSource.getVoteshareSuffix()

      if (currentMapType.getMapSettingValue("showPartyLogos"))
      {
        // Party logo next to each voteshare bar - each PoliticalParty now carries its own logo
        // filename (e.g. "REP.png"), set on the party itself (see the partyLogo constructor arg
        // in political-party.js). If the party has no logo set, or the CSV's party text didn't
        // resolve to any known party at all, no image is shown for that row.
        const resolvedParty = voteData.partyID != null ? politicalParties[voteData.partyID] : null
        const partyLogoFilename = resolvedParty ? resolvedParty.getPartyLogo() : null
        const voteshareImageURL = partyLogoFilename ? ("assets/partylogos/" + partyLogoFilename) : null

        regionBoxHTML += "<div style='display: flex; align-items: center; width: 100%; margin: 2px 0px;'>"
        if (voteshareImageURL)
        {
          regionBoxHTML += "<img src='" + voteshareImageURL + "' style='width: 20px; height: 20px; flex: 0 0 auto; margin-right: 4px; object-fit: cover; border-radius: 2px;'>"
        }
        else
        {
          regionBoxHTML += "<span style='width: 20px; height: 20px; flex: 0 0 auto; margin-right: 4px;'></span>"
        }
        regionBoxHTML += "<span class='regionbox-text-shadow' id='voteshare-" + (voteData.partyID + "-" + candidateName.replaceAll(/[\s\.]/g, "_")) + "' style='display: flex; justify-content: space-between; align-items: center; padding: 4px; color: #fff; border-radius: " + (i == 0 ? "3px 3px" : "0px 0px") + " " + (i == sortedPercentages.length-1 ? "3px 3px" : "0px 0px") + "; " + "background: " + getGradientCSS(politicalParties[voteData.partyID].getMarginColors().safe, politicalParties[voteData.partyID].getMarginColors().lean, (showingCompareMap && currentMapSource.isCustom() ? 50 : 0) + voteData.voteshare) + "; " + " flex: 1 1 0%; min-width: 0;'><span>" + candidateName + "</span><span style='padding-left: 12px;'>"
        regionBoxHTML += displayedVoteshare
        regionBoxHTML += "</span></span></div>"
      }
      else
      {
        regionBoxHTML += "<span class='regionbox-text-shadow' id='voteshare-" + (voteData.partyID + "-" + candidateName.replaceAll(/[\s\.]/g, "_")) + "' style='display: inline-block; padding: 4px; color: #fff; border-radius: " + (i == 0 ? "3px 3px" : "0px 0px") + " " + (i == sortedPercentages.length-1 ? "3px 3px" : "0px 0px") + "; " + "background: " + getGradientCSS(politicalParties[voteData.partyID].getMarginColors().safe, politicalParties[voteData.partyID].getMarginColors().lean, (showingCompareMap && currentMapSource.isCustom() ? 50 : 0) + voteData.voteshare) + "; " + " width: 100%'><span style='float: left;'>" + candidateName + "</span><span style='float: right;'>"
        regionBoxHTML += displayedVoteshare
        regionBoxHTML += "</span></span><br>"
      }

      hasVoteCountsForAll = hasVoteCountsForAll && voteData.votes != null
    })

    tooltipsToShow.shiftForVotes.show = hasVoteCountsForAll

    regionBoxHTML += "</div>"
  }

  let splitVoteDisplayOptions = currentMapSource.getSplitVoteDisplayOptions()

  if (regionData.voteSplits && regionData.voteSplits.length > 0 && ((canZoomCurrently && splitVoteDisplayOptions.showSplitVotesOnCanZoom) || currentViewingState == ViewingState.splitVote))
  {
    let voteSplitDataToDisplay = regionData.voteSplits
    regionBoxHTML = "</span>"
    showedVoteshareBars = false // voteshare bars were replaced by the split vote display
    
    regionBoxHTML += "<div style='margin-top: 6px; margin-bottom: 6px; font-size: 17px; padding-top: 2px; padding-bottom: 5px; padding-right: 8px; display: block; line-height: 100%; border-radius: 50px;'>"
    
    const totalVotes = voteSplitDataToDisplay.reduce((agg, curr) => agg+curr.votes, 0)
    
    voteSplitDataToDisplay.forEach((candidateSplitVoteData, i) => {
      const candidateName = getRegionCandidateName(candidateSplitVoteData.partyID, regionData, candidateSplitVoteData)
      
      regionBoxHTML += "<span class='regionbox-text-shadow' id='votesplit-" + (candidateSplitVoteData.partyID + "-" + candidateName.replaceAll(/[\s\.]/g, "_")) + "' style='display: inline-block; padding: 4px; color: #fff; border-radius: " + (i == 0 ? "3px 3px" : "0px 0px") + " " + (i == voteSplitDataToDisplay.length-1 ? "3px 3px" : "0px 0px") + "; " + "background: " + getGradientCSS(politicalParties[candidateSplitVoteData.partyID].getMarginColors().safe, politicalParties[candidateSplitVoteData.partyID].getMarginColors().lean, candidateSplitVoteData.votes/totalVotes*100) + "; " + " width: 100%'><span style='float: left;'>" + candidateName + "</span><span style='float: right;'>"
      regionBoxHTML += candidateSplitVoteData.votes
      regionBoxHTML += "</span></span><br>"
    })
    
    regionBoxHTML += "</div>"
  }

  if (regionData.voteSplits && regionData.voteSplits.length > 0 && canZoomCurrently && splitVoteDisplayOptions.showSplitVoteBoxes && currentSliderDate && currentMapSource.getMapData())
  {
    let zoomingData = await currentMapSource.getZoomingData(currentMapDataForDate, regionID)
    if (regionID != currentRegionID) { return }
    if (zoomingData)
    {
      const districtsPerLine = 4

      Object.keys(zoomingData).filter(districtID => !districtID.endsWith(subregionSeparator + statePopularVoteDistrictID)).forEach((districtID, i, districtIDs) => {
        if (i % districtsPerLine == 0 && i != 0)
        {
          regionBoxHTML += "</div>"
        }
        if (i % districtsPerLine == 0)
        {
          var isLastDistrictLine = (i+((districtIDs.length-1) % districtsPerLine)) == districtIDs.length-1
          regionBoxHTML += "<div style='display: flex; justify-content: center; align-items: center; " + (isLastDistrictLine ? "margin-bottom: 6px" : "margin-bottom: 6px") + "; gap: 6px;'>"
        }

        var districtNumber = districtID.split(subregionSeparator)[1]
        var marginIndex = getMarginIndexForValue(zoomingData[districtID].margin, zoomingData[districtID])
        var marginColor = politicalParties[zoomingData[districtID].partyID].getMarginColors()[marginIndex]

        regionBoxHTML += "<div style='border-radius: 2px; border: solid " + (zoomingData[districtID].flip ? "gold 3px; width: 20px; height: 20px;" : "gray 1px; width: 24px; height: 24px;") + " background-color: " + marginColor + "; display: flex; justify-content: center; align-items: center;'><span class='regionbox-text-shadow' style='margin-bottom: 2px; margin-left: 1px; font-size: 16px;'>" + (districtNumber == 0 ? "AL" : zeroPadding(districtNumber)) + "</span></div>"
      })
    }
    regionBoxHTML += "</div>"
  }
  
  if (regionData.reportingPercent != null)
  {
    const reportingPercentValue = Math.min(100, Math.max(0, parseFloat(regionData.reportingPercent) || 0))

    // Long separation line between the voteshare bars and the % reporting section
    if (showedVoteshareBars)
    {
      regionBoxHTML += "<div style='width: 100%; height: 0px; border-top: 1px solid gray; margin: 6px 0px 8px 0px;'></div>"
    }

    const timestampValue = regionData.voteTimestamp
    const numericTimestamp = typeof timestampValue == "number" || (typeof timestampValue == "string" && /^\d+$/.test(timestampValue))
      ? Number(timestampValue)
      : null
    const voteTimestamp = timestampValue == null
      ? null
      : new Date(numericTimestamp == null ? timestampValue : numericTimestamp < 1e12 ? numericTimestamp * 1000 : numericTimestamp)
    const lastUpdateDateTime = voteTimestamp && Number.isFinite(voteTimestamp.getTime())
      ? voteTimestamp
      : (currentSliderDate ? new Date(currentSliderDate) : null)
    const dateFormat = currentMapType.getMapSettings()["dateFormat"]
    const lastUpdateTime = lastUpdateDateTime
      ? dateFormat == "mdy"
        ? zeroPadding(lastUpdateDateTime.getHours() % 12 || 12) + ":" + zeroPadding(lastUpdateDateTime.getMinutes()) + (lastUpdateDateTime.getHours() < 12 ? " AM" : " PM")
        : zeroPadding(lastUpdateDateTime.getHours()) + ":" + zeroPadding(lastUpdateDateTime.getMinutes())
      : null
    const lastUpdateDate = lastUpdateDateTime ? getDateString(lastUpdateDateTime, "/", false, true) : null

    regionBoxHTML += "<div style='display: flex; align-items: center; gap: 8px;'>"
    regionBoxHTML += "<span style='color: #cccccc; font-size: 16px; line-height: 12px; white-space: nowrap;'>" + regionData.reportingPercent + "%</span>"
    // Logos off: voteshare spans are width:100% + padding (overflowing the container's 8px right padding), so no right padding here.
    // Logos on: voteshare rows are flex rows that stop at the container's 8px right padding, so match it (bar spans logo + voteshare bar).
    regionBoxHTML += "<div style='padding-right: " + (currentMapType.getMapSettingValue("showPartyLogos") ? "-8px" : "-2px") + "; display: block; flex: 1 1 0%; min-width: 0;'>"
    regionBoxHTML += "<div id='reporting-bar' style='height: 12px; border-radius: 3px; background: " + getGradientCSS("#00d300", "#003300", reportingPercentValue) + ";'></div>"
    regionBoxHTML += "</div>"
    regionBoxHTML += "</div>"

    if (lastUpdateTime && lastUpdateDate)
    {
      regionBoxHTML += "<div style='color: #cccccc; font-size: 14px; margin-top: 4px; margin-bottom: 5px'>Last Update: " + lastUpdateTime + " " + lastUpdateDate + "</div>"
    }
  }
  
  const canOpenLink = currentEditingState == EditingState.viewing && currentMapSource.openRegionLink(regionID, currentSliderDate, true)
  
  tooltipsToShow.altForAlternateData.show = regionData.altData || showingAltData
  tooltipsToShow.shiftClickToEditEVs.show = isDiscreteRegion && (currentMapType.getID() == USAPresidentMapType.getID() || currentMapType.getID() == YAPPresidentMapType.getID()) && currentMapSource.isCustom() && currentEditingState == EditingState.viewing && currentViewingState == ViewingState.viewing
  tooltipsToShow.clickToZoom.show = canZoomCurrently && currentViewingState == ViewingState.viewing
  tooltipsToShow.clickToOpenLink.show = openLinksWithLeftClick && canOpenLink && !tooltipsToShow.clickToZoom.show
  tooltipsToShow.rightClickToOpenLink.show = canOpenLink && (tooltipsToShow.clickToZoom.show || !openLinksWithLeftClick)
  tooltipsToShow.clickToEditVoteshare.show = isDiscreteRegion && currentEditingState == EditingState.editing && currentMapSource.getEditingMode() == EditingMode.voteshare
  tooltipsToShow.ctrlClickToSelectRegion.show = tooltipsToShow.clickToEditVoteshare.show
  tooltipsToShow.shiftClickToEditMargin.show = isDiscreteRegion && currentEditingState == EditingState.editing && currentMapSource.getEditingMode() == EditingMode.margin && !regionData.disabled
  tooltipsToShow.altClickToFlip.show = isDiscreteRegion && currentEditingState == EditingState.editing
  tooltipsToShow.altShiftClickToDisable.show = isDiscreteRegion && currentEditingState == EditingState.editing
  

  let isShowingSomeTooltip = false
  let regionBoxButtonsHTML = ""
  if (regionData.reportingPercent != null && Object.values(tooltipsToShow).some(tooltip => tooltip.show))
  {
    regionBoxHTML += "<div style='width: 100%; height: 0px; border-top: 1px solid gray; margin: 6px 0px 8px 0px;'></div>"
  }
  Object.keys(tooltipsToShow).forEach((tooltipID) => {
    const tooltip = tooltipsToShow[tooltipID]
    if (!tooltip.show) { return }
    
    if (isTouchPinned && tooltip.buttonHTML)
    {
      regionBoxButtonsHTML += "<button class='regionbox-button' data-tooltip-id='" + tooltipID + "'>" + tooltip.buttonHTML + "</button>"
    }
    else
    {
      regionBoxHTML += "<div style='color: gray; font-size: 15px; font-style: italic'>"
      regionBoxHTML += tooltip.hintHTML
      regionBoxHTML += "</div>"
  
    }
    isShowingSomeTooltip = true
  })
  if (regionBoxButtonsHTML)
  {
    regionBoxHTML += "<div class='regionbox-buttons'>" + regionBoxButtonsHTML + "</div>"
  }
  if (isShowingSomeTooltip && !regionBoxButtonsHTML)
  {
    regionBoxHTML += "<div style='padding-bottom: 3px;'></div>"
  }

  const dismissButtonHTML = "<button class='regionbox-button regionbox-dismiss-button' onclick='clearTouchSelectedRegion()'>✕</button>"
  const regionNameHTML = isTouchPinned ? "<div class='regionbox-header'><div style='grid-column: 2; white-space: nowrap;'>" + formattedRegionID + "</div>" + dismissButtonHTML + "</div>" : formattedRegionID + "<br>"
  $("#regionbox").html(regionNameHTML + "<span style='color: " + politicalParties[regionData.partyID].getMarginColors().lean + ";'>" + regionBoxHTML + "</span>")
  $("#regionbox [data-tooltip-id]").on('click', function() {
    tooltipsToShow[$(this).data('tooltip-id')].buttonAction()
  })

  updateRegionBoxPosition(currentMouseX, currentMouseY)
  
  if (shiftKeyDown)
  {
    $(".shifttext").css('font-weight', 'bold').css('color', '#D8D8D8')
  }
  if (altKeyDown)
  {
    $(".alttext").css('font-weight', 'bold').css('color', '#D8D8D8')
  }
  if (ctrlKeyDown)
  {
    $(".ctrltext").css('font-weight', 'bold').css('color', '#D8D8D8')
  }
  if (mouseIsDown)
  {
    $(".clicktext").css('font-weight', 'bold').css('color', '#D8D8D8')
  }
}

// Region box is shrunk only while pinned by a tap; hover/click keeps full size
const regionBoxTapScale = 0.66

function getRegionBoxScale()
{
  return touchSelectedRegionID != null ? regionBoxTapScale : 1
}

function applyRegionBoxScale()
{
  $("#regionboxcontainer").css({'transform': 'scale(' + getRegionBoxScale() + ')', 'transform-origin': 'top left'})
}

function updateRegionBoxPosition(mouseX, mouseY)
{
  applyRegionBoxScale()
  let newRegionBoxXPos = mouseX+5
  newRegionBoxXPos = correctOverflow(newRegionBoxXPos, $("#regionboxcontainer").width() * getRegionBoxScale(), $(document).width())
  
  $("#regionboxcontainer").css("left", newRegionBoxXPos)
  updateRegionBoxYPosition(mouseY)
}

function updateRegionBoxYPosition(mouseY)
{
  var newRegionBoxYPos = (mouseY+5) || (currentMouseY+5)
  if (!newRegionBoxYPos) { return }

  newRegionBoxYPos = correctOverflow(newRegionBoxYPos, $("#regionboxcontainer").height() * getRegionBoxScale(), $(document).height())
  $("#regionboxcontainer").css("top", newRegionBoxYPos)
}

function getRoundedMarginValue(fullMarginValue, regionData)
{
  let roundedMarginValue = roundValueToPlace(fullMarginValue, 2)
  return currentMapSource.getAddDecimalPadding(regionData) ? decimalPadding(roundedMarginValue) : roundedMarginValue
}

function getGradientCSS(fillColor, backgroundColor, fillPercentage, backgroundPercentage = 0)
{
  return "linear-gradient(90deg, " + fillColor + " " + fillPercentage + "%, " + backgroundColor + " " + backgroundPercentage + "%)"
}

function applyRegionEVEdit(regionID)
{
  var regionData = getRegionData(regionID).regionData

  var shouldRefreshEV = false

  var newEV = parseInt($("#regionEV-text").val())
  if ($("#regionEV-text").val() == "")
  {
    delete overrideRegionEVs[regionID]
    shouldRefreshEV = true
  }

  var currentEV = currentMapType.getEV(getCurrentDecade(), regionID, regionData)
  if (!isNaN(newEV) && newEV > 0 && newEV != currentEV)
  {
    overrideRegionEVs[regionID] = newEV
    shouldRefreshEV = true

    $("#regionEV-text").val(newEV)
  }
  else if ($("#regionEV-text").val() != currentEV)
  {
    $("#regionEV-text").val(currentEV)
    $("#regionEV-text").select()
  }

  if (shouldRefreshEV)
  {
    updateMapElectoralVoteText()
    displayPartyTotals()
    updateTotalsPieChart()
  }
}

function toggleRegionMarginEditing()
{
  editingRegionMarginValue = !editingRegionMarginValue

  if (editingRegionMarginValue)
  {
    updateRegionBox()
  }
  else
  {
    $("#regionboxcontainer").trigger('hide')
  }
}

function applyRegionMarginValue(regionID)
{
  var regionDataCallback = getRegionData(regionID)
  var regionIDsToFill = regionDataCallback.linkedRegionIDs
  var regionData = regionDataCallback.regionData

  var newMarginString = $("#regionMargin-text").val()
  var newMargin = parseFloat(newMarginString)
  if (newMarginString == "")
  {
    newMargin = 1
  }
  var newMarginIsValid = /^\d+\.?\d*e?[+-]?\d*$/.test(newMarginString) && !isNaN(newMargin) && newMargin >= 0

  let currentMargin = getRoundedMarginValue(regionData.margin, regionData)
  if (newMarginIsValid && newMargin != currentMargin)
  {
    regionData.margin = newMargin

    updateRegionFillColors(regionIDsToFill, regionData, false)
    displayPartyTotals()
    updateTotalsPieChart()
  }
  else if (!newMarginIsValid)
  {
    $("#regionMargin-text").val(currentMargin)
    $("#regionMargin-text").select()
  }
}

function toggleRegionVoteshareEditing(regionID, regionData)
{
  if (editingRegionVotesharePercentages)
  {
    closeRegionVoteshareEditing(voteshareEditRegion)
  }

  let baseRegionID = getBaseRegionID(regionID).baseID
  editingRegionVotesharePercentages = !editingRegionVotesharePercentages || (voteshareEditRegion != baseRegionID && regionData.partyVotesharePercentages)

  if (regionData && (!regionData.partyVotesharePercentages || regionData.partyVotesharePercentages.length == 0))
  {
    regionData.partyVotesharePercentages = [{partyID: IndependentGenericParty.getID(), voteshare: 0.0}]
  }
  regionData && regionData.partyVotesharePercentages.sort((voteshareData1, voteshareData2) => voteshareData2.voteshare-voteshareData1.voteshare)

  if (editingRegionVotesharePercentages)
  {
    if (regionData)
    {
      for (let partyID of dropdownPoliticalPartyIDs)
      {
        if (!regionData.partyVotesharePercentages.some(cand => cand.partyID == partyID))
        {
          regionData.partyVotesharePercentages.push({candidate: getRegionCandidateName(partyID, regionData), partyID: partyID, voteshare: 0.0})
        }
      }
    }

    voteshareEditRegion = baseRegionID
    updateRegionBoxPosition(currentMouseX, currentMouseY)
    updateRegionBox()
  }
  else
  {
    updateRegionBox(regionID)
  }
}

function applyRegionVotesharePercentage(textBoxDiv, regionID)
{
  let regionDataCallback = getRegionData(regionID)
  let regionIDsToFill = regionDataCallback.linkedRegionIDs
  let regionData = regionDataCallback.regionData

  let newVoteshareString = $(textBoxDiv).val()
  let newVoteshare = newVoteshareString != "" ? parseFloat(newVoteshareString) : 0
  let newVoteshareIsValid = /^\d+\.?\d*e?[+-]?\d*$/.test(newVoteshareString) && !isNaN(newVoteshare) && newVoteshare >= 0 && newVoteshare <= 100

  let currentVoteshareData = regionData.partyVotesharePercentages.find(voteshareData => getRegionCandidateName(voteshareData.partyID, regionData, voteshareData) == $(textBoxDiv).data("candidate"))
  if (newVoteshareIsValid && newVoteshare != currentVoteshareData.voteshare)
  {
    currentVoteshareData.voteshare = newVoteshare

    let partyVotesharePercentages = regionData.partyVotesharePercentages.concat()
    partyVotesharePercentages.sort((voteshareData1, voteshareData2) => voteshareData2.voteshare-voteshareData1.voteshare)
    regionData.margin = partyVotesharePercentages.length < 2 ? partyVotesharePercentages[0].voteshare : partyVotesharePercentages[0].voteshare-partyVotesharePercentages[1].voteshare
    regionData.partyID = partyVotesharePercentages.some(voteshareData => voteshareData.voteshare != 0) ? partyVotesharePercentages[0].partyID : TossupParty.getID()

    $(textBoxDiv).parent().parent().css("background", getGradientCSS(politicalParties[currentVoteshareData.partyID].getMarginColors().safe, politicalParties[currentVoteshareData.partyID].getMarginColors().lean, currentVoteshareData.voteshare))

    updateRegionFillColors(regionIDsToFill, regionData, false)
    displayPartyTotals()
    updateTotalsPieChart()
  }
  else if (!newVoteshareIsValid)
  {
    $(textBoxDiv).val(currentVoteshareData.voteshare)
    $(textBoxDiv).select()
  }
}

function cycleSelectedRegionVoteshare(directionToCycle)
{
  let regionData = getRegionData(voteshareEditRegion).regionData
  let voteshareIndex = regionData.partyVotesharePercentages.findIndex(voteshareData => getRegionCandidateName(voteshareData.partyID, regionData, voteshareData) == selectedVoteshareCandidate)

  voteshareIndex += directionToCycle
  if (voteshareIndex < 0)
  {
    voteshareIndex = regionData.partyVotesharePercentages.length-1
  }
  else if (voteshareIndex > regionData.partyVotesharePercentages.length-1)
  {
    voteshareIndex = 0
  }
  
  const selectedVoteshareData = regionData.partyVotesharePercentages[voteshareIndex]
  const selectedVoteshareDataCandidate = getRegionCandidateName(selectedVoteshareData.partyID, regionData, selectedVoteshareData)

  $("#regionVoteshare-" + selectedVoteshareDataCandidate.replaceAll(/[\s\.]/g, "_")).select()
}

function closeRegionVoteshareEditing(regionID)
{
  if (!regionID) { return }
  let previousRegionData = getRegionData(regionID).regionData
  previousRegionData.partyVotesharePercentages = previousRegionData.partyVotesharePercentages.filter(candidateData => candidateData.voteshare > 0.0)
}

function getRegionCandidateName(partyID, regionData, voteshareData, partyIDToCandidateNames)
{
  // national races are always one-to-one with candidate & party (for major candidates)
  // non-national races could have multiple candidates per party
  //   however, margin (editing) requires only one candidate per party
  
  // regionData.candidateName: only for winners + non-national
  // voteshareData.candidate: only for non-national + voteshare
  // regionData.candidateMap: only for margin
  // MapSource.getCandidateNames: only for national (but could be used by non-national)
  // PoliticalParty.getNames: fallback for non-national
  
  return (voteshareData != null ? voteshareData.candidate : (regionData.partyID == partyID ? regionData.candidateName : null))
    ?? regionData.candidateMap?.[partyID]
    ?? partyIDToCandidateNames?.[partyID]
    ?? (compareResultCustomMapSource != null && currentMapSource.isCompare() ? compareResultCustomMapSource : currentMapSource).getCandidateNames(getCurrentDateOrToday())?.[partyID]
    ?? politicalParties[partyID].getNames()[0]
}