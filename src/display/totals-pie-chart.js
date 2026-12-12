var totalsPieChart
var totalsPieChartZeroState = false
var regionMarginStrings = []
var regionPartyStrings = []

const PieChartDirection = {
  clockwise: 0,
  counterclockwise: 1
}

var partyOrdering = []

const totalsPieChartCutoutPercent = 55
const minTotalsPieChartSliceLabelPercent = 0.04
const minTotalsPieChartSliceLabelBrightness = 1.0

function getDeclaredTotalsPieChartOrdering()
{
  const {parties: declaredParties, partyOrderingMarkers, tossupPartyWasDeclared} = currentMapCountry.getPoliticalPartyData()
  let direction = PieChartDirection.clockwise
  const ordering = []
  let tossupAdded = false
  const tossupPartyID = TossupParty.getID()
  const shouldPlaceTossupBeforeVolta = !tossupPartyWasDeclared

  for (const partyID of Object.keys(declaredParties))
  {
    if (partyID === partyOrderingMarkers.Volta)
    {
      if (shouldPlaceTossupBeforeVolta)
      {
        ordering.push({partyID: tossupPartyID, direction})
        tossupAdded = true
      }

      direction = PieChartDirection.counterclockwise
    }

    const party = declaredParties[partyID]
    if (partyID == TossupParty.getID()
      || partyID == IndependentGenericParty.getID()
      || partyID == NullParty.getID())
    {
      continue
    }

    if ((party.getPartyLogo() || "").startsWith("Color")) { continue }
    ordering.push({partyID, direction})
  }

  ordering.push({partyID: IndependentGenericParty.getID(), direction: PieChartDirection.clockwise})
  if (!tossupAdded)
  {
    ordering.push({partyID: tossupPartyID, direction: PieChartDirection.clockwise})
  }

  return ordering
}

function setupTotalsPieChart()
{
  partyOrdering = getDeclaredTotalsPieChartOrdering()

  for (let customPartyOn=1; customPartyOn <= maxPartiesToDisplay; customPartyOn++)
  {
    insertPartyIntoTotalsPieChartOrdering(customPartyIDPrefix + customPartyOn)
  }

  let data = setupTotalsPieChartDatasets()

let options = {
    responsive: true,
    aspectRatio: 1,
    cutoutPercentage: totalsPieChartCutoutPercent,
    rotation: 180,
    elements: {
      arc: {
        borderWidth: 1.5,
        borderColor: "#ddd"
      }
    },
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        displayColors: false,
        enabled: false,
        filter: function(tooltipItem) {
          return tooltipItem.raw !== 0
        },
        external: function(context) {
          const tooltipModel = context.tooltip
          
          if (tooltipModel.opacity === 0)
          {
            $("#charttooltipcontainer").trigger('hide')
            return
          }
      
          $("#charttooltipcontainer").trigger('show')
      
          let charttooltipHTML = "<div style='padding-bottom: 2px'>"
          charttooltipHTML += "<span style='font-size: 15px'>"
          charttooltipHTML += tooltipModel.title.map(title => "<div>" + title + "</div>").join("")
          charttooltipHTML += tooltipModel.body.map((bodyInfo, i) => "<div style='color: " + tooltipModel.labelTextColors[i] + "'>" + bodyInfo.lines.map(bodyLine => "<div>" + bodyLine + "</div>").join("") + "</div>").join("")
          charttooltipHTML += "</div>"
      
          $("#charttooltip").html(charttooltipHTML)
      
          let {left: xPos, top: yPos} = context.chart.canvas.getBoundingClientRect()
          xPos += tooltipModel.caretX
          yPos += tooltipModel.caretY
      
          xPos = correctOverflow(xPos, $("#charttooltipcontainer").width(), $(document).width())
          yPos = correctOverflow(yPos, $("#charttooltipcontainer").height(), $(document).height())
      
          $("#charttooltipcontainer").css('left', xPos)
          $("#charttooltipcontainer").css('top', yPos)
        },
        callbacks: {
          title: function(tooltipItems) {
            const tooltipItem = tooltipItems[0]
            
            var label = tooltipItem.dataset.labels[tooltipItem.dataIndex] || ''
            label += ': '
      
            switch (tooltipItem.datasetIndex)
            {
              case 0:
              case 1:
              label += totalsPieChartZeroState ? 0 : tooltipItem.dataset.data[tooltipItem.dataIndex]
              break
      
              case 2:
              label += getRoundedMarginValue(tooltipItem.dataset.data[tooltipItem.dataIndex]) + currentMapSource.getVoteshareSuffix()
              break
            }
      
            return label
          },
          label: function(tooltipItem) {
            switch (tooltipItem.datasetIndex)
            {
              case 0:
              var labelArray = regionMarginStrings[tooltipItem.dataIndex].concat()
              return labelArray
      
              case 1:
              var regionPartyStringArray = regionPartyStrings[tooltipItem.dataIndex]
              if (regionPartyStringArray) { return regionPartyStringArray.concat() }
              return null
      
              case 2:
              return null
            }
          },
          labelTextColor: function(tooltipItem) {
            var backgroundColors = tooltipItem.chart.config.data.datasets[tooltipItem.datasetIndex].backgroundColor
            var indexToUse = tooltipItem.dataIndex
            if (tooltipItem.datasetIndex == 1 && typeof backgroundColors[indexToUse] !== 'string')
            {
              if (partyOrdering[Math.floor(indexToUse/2)].direction == PieChartDirection.clockwise)
              {
                indexToUse -= 1
              }
              else
              {
                indexToUse += 1
              }
            }
      
            var color = backgroundColors[indexToUse]
            return adjustBrightness(color, minTotalsPieChartSliceLabelBrightness)
          }
        }
      },
      datalabels: {
        color: function(context) {
          var value = context.dataset.data[context.dataIndex]
          var evSum = 0
          for (var dataNum in context.dataset.data)
          {
            evSum += context.dataset.data[dataNum]
          }
          return (value == 0 || value < Math.floor(minTotalsPieChartSliceLabelPercent*evSum)) ? "rgb(0, 0, 0, 0)" : "#fff"
        },
        font: function(context) {
          var numberOfShownDatasets = context.chart.config.data.datasets.reduce((shownCount, dataset) => shownCount + (dataset.hidden ? 0 : 1), 0)
          var fontFactor = 2/numberOfShownDatasets
          fontFactor = fontFactor > 1 ? 1 : fontFactor

          switch (context.datasetIndex)
          {
            case 0:
            case 1:
            return {
              family: "Bree5erif-Mono",
              size: Math.round(fontFactor*24*$("#totalsPieChart").width()/450),
              weight: "bold"
            }

            case 2:
            return {
              family: "Bree5erif-Mono",
              size: Math.round(fontFactor*20*$("#totalsPieChart").width()/450),
              weight: "bold"
            }
          }
        },
        formatter: function(value, context) {
          switch (context.datasetIndex)
          {
            case 0:
            case 1:
            return totalsPieChartZeroState ? 0 : value

            case 2:
            return Math.round(value) + currentMapSource.getVoteshareSuffix()
          }
        }
      }
    }
  }

  var ctx = document.getElementById('totalsPieChart').getContext('2d')
  totalsPieChart = new Chart(ctx, {
    type: 'doughnut',
    data: data,
    options: options,
    plugins: [ChartDataLabels]
  })
}

function setupTotalsPieChartDatasets(partyOrderingArg)
{
  let fullPartyOrdering = partyOrderingArg || partyOrdering

  let marginSectionData = []
  let marginSectionBackgroundColors = []
  let marginSectionLabels = []

  let partySectionData = []
  let partySectionBackgroundColors = []
  let partySectionLabels = []

  let popularVoteSectionData = []
  let popularVoteSectionBackgroundColors = []
  let popularVoteSectionLabels = []

  for (let partyNum in fullPartyOrdering)
  {
    let partyID = fullPartyOrdering[partyNum].partyID
    if (partyID != TossupParty.getID())
    {
      if (politicalParties[partyID] != null)
      {
        let marginNames = Object.keys(cloneObject(politicalParties[partyID].getMarginNames()))
        if (fullPartyOrdering[partyNum].direction == PieChartDirection.counterclockwise)
        {
          marginNames.reverse()
        }

        for (let marginKeyNum in marginNames)
        {
          let marginKey = marginNames[marginKeyNum]

          marginSectionData.push(0)
          marginSectionBackgroundColors.push(politicalParties[partyID].getMarginColors()[marginKey])
          marginSectionLabels.push(politicalParties[partyID].getMarginNames()[marginKey] + " " + politicalParties[partyID].getShortName())
        }

        partySectionData.push(0)
        partySectionData.push(0)
        partySectionLabels.push(politicalParties[partyID].getNames()[0])
        partySectionLabels.push(politicalParties[partyID].getNames()[0])

        let colorPattern = createHashCanvasPattern(politicalParties[partyID].getMarginColors().safe)
        if (fullPartyOrdering[partyNum].direction == PieChartDirection.clockwise)
        {
          partySectionBackgroundColors.push(politicalParties[partyID].getMarginColors().safe)
          partySectionBackgroundColors.push(colorPattern)
        }
        else if (fullPartyOrdering[partyNum].direction == PieChartDirection.counterclockwise)
        {
          partySectionBackgroundColors.push(colorPattern)
          partySectionBackgroundColors.push(politicalParties[partyID].getMarginColors().safe)
        }

        popularVoteSectionData.push(0)
        popularVoteSectionBackgroundColors.push(politicalParties[partyID].getMarginColors().safe)
        popularVoteSectionLabels.push(politicalParties[partyID].getNames()[0])
      }
      else
      {
        for (let marginKey in defaultMarginNames)
        {
          marginSectionData.push(0)
          marginSectionBackgroundColors.push("#000")
          marginSectionLabels.push(defaultMarginNames[marginKey])
        }

        partySectionData.push(0)
        partySectionData.push(0)
        partySectionBackgroundColors.push("#000")
        partySectionBackgroundColors.push("#000")
        partySectionLabels.push("null")
        partySectionLabels.push("null")

        popularVoteSectionData.push(0)
        popularVoteSectionBackgroundColors.push("#000")
        popularVoteSectionLabels.push("null")
      }
    }
    else
    {
      marginSectionData.push(currentMapType.getTotalEV())
      marginSectionBackgroundColors.push(TossupParty.getMarginColors().safe)
      marginSectionLabels.push(TossupParty.getNames()[0])

      partySectionData.push(currentMapType.getTotalEV())
      partySectionData.push(currentMapType.getTotalEV())
      partySectionBackgroundColors.push(TossupParty.getMarginColors().safe)
      partySectionBackgroundColors.push(TossupParty.getMarginColors().safe)
      partySectionLabels.push(TossupParty.getNames()[0])
      partySectionLabels.push(TossupParty.getNames()[0])

      popularVoteSectionData.push(currentMapType.getTotalEV())
      popularVoteSectionBackgroundColors.push(TossupParty.getMarginColors().safe)
      popularVoteSectionLabels.push(TossupParty.getNames()[0])
    }
  }

  let data = {
    datasets: [
      {
        data: marginSectionData,
        backgroundColor: marginSectionBackgroundColors,
        labels: marginSectionLabels
      },
      {
        data: partySectionData,
        backgroundColor: partySectionBackgroundColors,
        labels: partySectionLabels
      },
      {
        data: popularVoteSectionData,
        backgroundColor: popularVoteSectionBackgroundColors,
        labels: popularVoteSectionLabels
      }
    ]
  }

  return data
}

var hashCanvasPatternCache = {}

function createHashCanvasPattern(baseColor)
{
  if (baseColor in hashCanvasPatternCache)
  {
    return hashCanvasPatternCache[baseColor]
  }

  let patternCanvas = document.createElement('canvas')
  let patternContext = patternCanvas.getContext('2d')

  const WIDTH = flipPatternWidth*2
  const HEIGHT = flipPatternWidth*2
  const DIVISIONS = 4

  patternCanvas.width = WIDTH
  patternCanvas.height = HEIGHT

  patternContext.fillStyle = baseColor
  patternContext.fillRect(0, 0, WIDTH, HEIGHT)

  patternContext.fillStyle = multiplyBrightness(baseColor, flipPatternBrightnessFactor)

  // Top line
  patternContext.beginPath()
  patternContext.moveTo(0, HEIGHT * (1 / DIVISIONS))
  patternContext.lineTo(WIDTH * (1 / DIVISIONS), 0)
  patternContext.lineTo(0, 0)
  patternContext.lineTo(0, HEIGHT * (1 / DIVISIONS))
  patternContext.fill()

  // Middle line
  patternContext.beginPath()
  patternContext.moveTo(WIDTH, HEIGHT * (1 / DIVISIONS))
  patternContext.lineTo(WIDTH * (1 / DIVISIONS), HEIGHT)
  patternContext.lineTo(0, HEIGHT)
  patternContext.lineTo(0, HEIGHT * ((DIVISIONS - 1) / DIVISIONS))
  patternContext.lineTo(WIDTH * ((DIVISIONS - 1) / DIVISIONS), 0)
  patternContext.lineTo(WIDTH, 0)
  patternContext.lineTo(WIDTH, HEIGHT * (1 / DIVISIONS))
  patternContext.fill()

  // Bottom line
  patternContext.beginPath()
  patternContext.moveTo(WIDTH, HEIGHT * ((DIVISIONS - 1) / DIVISIONS))
  patternContext.lineTo(WIDTH * ((DIVISIONS - 1) / DIVISIONS), HEIGHT)
  patternContext.lineTo(WIDTH, HEIGHT)
  patternContext.lineTo(WIDTH, HEIGHT * ((DIVISIONS - 1) / DIVISIONS))
  patternContext.fill()

  let colorPattern = document.getElementById('totalsPieChart').getContext('2d').createPattern(patternCanvas, 'repeat')
  hashCanvasPatternCache[baseColor] = colorPattern

  return colorPattern
}

function updateTotalsPieChart()
{
  let shouldGetOriginalMapData = currentMapSource.getShouldUseOriginalMapDataForTotalsPieChart()
  let regionDataArray = shouldGetOriginalMapData && currentSliderDate ? currentMapSource.getMapData()[currentSliderDate.getTime()] : displayRegionDataArray

  const showZeroVoteTossups = [
    "CNN-2024-Presidential-Results",
    "CNN-2022-Senate-Results", "CNN-2024-Senate-Results", "CNN-2026-Senate-Results",
    "CNN-2022-House-Results", "CNN-2024-House-Results", "CNN-2026-House-Results",
    "CNN-2022-Governor-Results", "CNN-2024-Governor-Results", "CNN-2026-Governor-Results"
  ].includes(currentMapSource.getID()) || currentMapSource.isCustom()
  let marginTotalsData = {}
  let regionMarginStringsData = {}

  for (let partyNum in partyOrdering)
  {
    let partyID = partyOrdering[partyNum].partyID

    marginTotalsData[partyID] = {}
    regionMarginStringsData[partyID] = {}

    if (partyID != TossupParty.getID())
    {
      let marginNames = defaultMarginNames
      if (politicalParties[partyID] != null)
      {
        marginNames = politicalParties[partyID].getMarginNames()
      }
      for (let marginKey in marginNames)
      {
        marginTotalsData[partyID][marginKey] = 0
        regionMarginStringsData[partyID][marginKey] = []
      }
    }
    else
    {
      marginTotalsData[partyID].safe = 0
      regionMarginStringsData[partyID].safe = []
    }
  }

  let fullPartyOrdering = cloneObject(partyOrdering)

  for (let regionID in regionDataArray)
  {
    /* // StateLegCode
    if (shouldHideNonStateRegion(regionID)) { continue }
    */
    if (regionID == nationalPopularVoteID || regionID.endsWith(subregionSeparator + statePopularVoteDistrictID)) { continue }
    let regionData = regionDataArray[regionID]
    let isUncalledCNNRace = isCNNRaceUncalled(regionData)
    let isTossup = isUncalledCNNRace || regionData.partyID == null || regionData.partyID == TossupParty.getID() || regionData.margin == 0
    if (regionData.disabled && (!regionData.isHold || (regionData.partyID == TossupParty.getID() && !regionData.electionDate && !regionData.candidateName))) { continue }
    let candidateVoteshareData = regionData.partyVotesharePercentages
    if (Array.isArray(candidateVoteshareData) && candidateVoteshareData.reduce((total, candidate) => total + candidate.voteshare, 0) == 0 && !(showZeroVoteTossups && isTossup)) { continue }

    let regionParty = isUncalledCNNRace ? TossupParty.getID() : regionData.partyID
    if (regionParty != null && !fullPartyOrdering.some((orderingData) => orderingData.partyID == regionParty))
    {
      insertPartyIntoTotalsPieChartOrdering(regionParty, fullPartyOrdering)

      marginTotalsData[regionParty] = {}
      regionMarginStringsData[regionParty] = {}

      for (let marginKey in politicalParties[regionParty].getMarginNames())
      {
        marginTotalsData[regionParty][marginKey] = 0
        regionMarginStringsData[regionParty][marginKey] = []
      }
    }

    let regionMargin = regionData.margin

    let regionDataForTotals = regionData.isHold && regionData.disabled ? {...regionData, disabled: false} : regionData
    let regionEV = currentMapType.getEV(getCurrentDecade(), regionID, regionDataForTotals) ?? regionData.voteWorth
    let formattedRegionMargin = getRoundedMarginValue(regionMargin, regionData)
    let regionString = (currentMapSource.getFormattedRegionName ? currentMapSource.getFormattedRegionName(regionID, regionData) : regionID) + " " + currentMapSource.getVotesharePrefix() + formattedRegionMargin + (currentMapSource.getCustomVoteshareSuffix() ?? "")

    /* // StateLegCode
    let isTiedSeatCount = regionData.isSeatCountData && regionParty == TiedParty.getID()
    if (regionParty == null || regionParty == TossupParty.getID() || (regionMargin == 0 && !isTiedSeatCount))
    */
    if (regionParty == null || regionParty == TossupParty.getID() || regionMargin == 0)
    {
      marginTotalsData[TossupParty.getID()].safe += regionEV
      regionMarginStringsData[TossupParty.getID()].safe.push(regionString)
    }
    else
    {
      let marginKey = getMarginIndexForValue(regionMargin, regionData)

      marginTotalsData[regionParty][marginKey] += regionEV
      regionMarginStringsData[regionParty][marginKey].push(regionString)
    }
  }

  for (partyNum in regionMarginStringsData)
  {
    for (let marginKey in regionMarginStringsData[partyNum])
    {
      regionMarginStringsData[partyNum][marginKey].sort((marginString1, marginString2) => {
        return parseFloat(marginString1.split("+")[1]) > parseFloat(marginString2.split("+")[1]) ? 1 : -1
      })
    }
  }

  regionMarginStrings = []
  let marginTotalsArray = []
  let safeMarginTotalsArray = []
  for (partyNum in fullPartyOrdering)
  {
    let partyID = fullPartyOrdering[partyNum].partyID
    if (partyID != TossupParty.getID())
    {
      let marginNames = Object.keys(defaultMarginNames)
      if (politicalParties[partyID] != null)
      {
        marginNames = Object.keys(cloneObject(politicalParties[partyID].getMarginNames()))
      }
      
      if (fullPartyOrdering[partyNum].direction == PieChartDirection.counterclockwise)
      {
        marginNames.reverse()
      }

      for (let marginKeyNum in marginNames)
      {
        let marginKey = marginNames[marginKeyNum]

        regionMarginStrings.push(regionMarginStringsData[partyID][marginKey])

        if (marginKey == "current" && currentMapType.getMapSettingValue("pieCurrentSeats") === false)
        {
          marginTotalsArray.push(0)
        }
        else
        {
          marginTotalsArray.push(marginTotalsData[partyID][marginKey])
        }

        if (marginKey == "safe")
        {
          safeMarginTotalsArray.push(marginTotalsData[partyID][marginKey])
        }
      }
    }
    else
    {
      regionMarginStrings.push(regionMarginStringsData[partyID].safe)
      marginTotalsArray.push(marginTotalsData[partyID].safe || 0)
      safeMarginTotalsArray.push(marginTotalsData[partyID].safe)
    }
  }

  let shouldShowFlips = currentMapType.getMapSettingValue("flipStates")
  let partyTotalsCallback = getPartyTotals(shouldShowFlips, showZeroVoteTossups)

  let partyTotals

  let partyNonFlipTotals
  let partyFlipTotals
  let partyFlipData

  if (shouldShowFlips)
  {
    partyNonFlipTotals = partyTotalsCallback.nonFlipTotals
    partyFlipTotals = partyTotalsCallback.flipTotals
    partyFlipData = partyTotalsCallback.flipData
  }
  else
  {
    partyTotals = partyTotalsCallback
  }

  let sortedPartyTotalsArray = []
  regionPartyStrings = []
  for (let partyNum in fullPartyOrdering)
  {
    let currentPartyID = fullPartyOrdering[partyNum].partyID
    let currentDirection = fullPartyOrdering[partyNum].direction

    if (!shouldShowFlips)
    {
      if (currentDirection == PieChartDirection.clockwise)
      {
        sortedPartyTotalsArray.push(partyTotals[currentPartyID] || 0)
        sortedPartyTotalsArray.push(0)

        regionPartyStrings.push(null)
        regionPartyStrings.push(null)
      }
      else if (currentDirection == PieChartDirection.counterclockwise)
      {
        sortedPartyTotalsArray.push(0)
        sortedPartyTotalsArray.push(partyTotals[currentPartyID] || 0)

        regionPartyStrings.push(null)
        regionPartyStrings.push(null)
      }

      delete partyTotals[currentPartyID]
    }
    else
    {
      let partyStrings = []
      partyFlipData[currentPartyID] && partyFlipData[currentPartyID].forEach(regionData => {
        let formattedRegionMargin = Math.round(regionData.margin*10)/10
        formattedRegionMargin = currentMapSource.getAddDecimalPadding(regionData) ? decimalPadding(formattedRegionMargin) : formattedRegionMargin
        partyStrings.push((currentMapSource.getFormattedRegionName ? currentMapSource.getFormattedRegionName(regionData.region) : regionData.region) + " " + currentMapSource.getVotesharePrefix() + formattedRegionMargin + (currentMapSource.getCustomVoteshareSuffix() ?? "") + "\n")
      })

      if (currentDirection == PieChartDirection.clockwise)
      {
        sortedPartyTotalsArray.push(partyNonFlipTotals[currentPartyID] || 0)
        sortedPartyTotalsArray.push(partyFlipTotals[currentPartyID] || 0)

        regionPartyStrings.push(null)
        regionPartyStrings.push(partyStrings)
      }
      else if (currentDirection == PieChartDirection.counterclockwise)
      {
        sortedPartyTotalsArray.push(partyFlipTotals[currentPartyID] || 0)
        sortedPartyTotalsArray.push(partyNonFlipTotals[currentPartyID] || 0)

        regionPartyStrings.push(partyStrings)
        regionPartyStrings.push(null)
      }

      delete partyFlipTotals[currentPartyID]
      delete partyNonFlipTotals[currentPartyID]
    }
  }
  let genericPartyOrderingIndex = fullPartyOrdering.findIndex((orderingData) => orderingData.partyID == IndependentGenericParty.getID())
  for (let partyTotalNum in partyTotals)
  {
    sortedPartyTotalsArray[genericPartyOrderingIndex] += partyTotals[partyTotalNum]
  }
  let popularVoteData = getPopularVotePartyVoteshareData(regionDataArray, shouldGetOriginalMapData)
  const pieStyle = currentMapType.getMapSettings().pieStyle
  let showingPopularVote = popularVoteData && (pieStyle == "popularVote" || pieStyle == "all" || (currentMapSource.getShouldForcePopularVoteDisplay() === true || currentMapSource.getShouldForcePopularVoteDisplay() === currentViewingState))
  if (showingPopularVote)
  {
    let sortedPopularVoteArray = []
    let summedPercentage = 0
    for (partyNum in fullPartyOrdering)
    {
      sortedPopularVoteArray.push((popularVoteData.find(voteshareData => voteshareData.partyID == fullPartyOrdering[partyNum].partyID) || {}).voteshare || 0)
      summedPercentage += sortedPopularVoteArray[partyNum]
    }
    let remainingPopularVote = 100-summedPercentage
    if (remainingPopularVote > 0 && !(showingCompareMap && currentMapSource.isCompare()))
    {
      sortedPopularVoteArray[genericPartyOrderingIndex] += remainingPopularVote
    }

    totalsPieChart.data.datasets[2].hidden = false
    totalsPieChart.data.datasets[2].data = sortedPopularVoteArray
  }
  else
  {
    totalsPieChart.data.datasets[2].hidden = true
    totalsPieChart.data.datasets[2].data = []
  }

  let nonFlipSortedPartyTotalsArray = []
  for (let partyNum in fullPartyOrdering)
  {
    let currentPartyID = fullPartyOrdering[partyNum].partyID
    let currentDirection = fullPartyOrdering[partyNum].direction
    let dataIndex = partyNum*2 + (currentDirection == PieChartDirection.clockwise ? 0 : 1)
    nonFlipSortedPartyTotalsArray.push(sortedPartyTotalsArray[dataIndex] || 0)
  }

  if (safeMarginTotalsArray.toString() == nonFlipSortedPartyTotalsArray.toString() || (showingPopularVote && currentMapType.getMapSettings().pieStyle != "all") || currentViewingState == ViewingState.splitVote)
  {
    totalsPieChart.data.datasets[0].hidden = true
    totalsPieChart.data.datasets[0].data = []
  }
  else
  {
    totalsPieChart.data.datasets[0].hidden = false
    totalsPieChart.data.datasets[0].data = marginTotalsArray
  }

  totalsPieChartZeroState = totalsPieChart.data.datasets.every(dataset =>
    dataset.hidden || !dataset.data.some(value => value > 0))
  if (totalsPieChartZeroState)
  {
    const tossupIndex = fullPartyOrdering.findIndex(orderingData => orderingData.partyID == TossupParty.getID())
    if (tossupIndex >= 0)
    {
      sortedPartyTotalsArray[tossupIndex*2] = 1
    }
  }
  totalsPieChart.data.datasets[1].data = sortedPartyTotalsArray

  let preloadedData = setupTotalsPieChartDatasets(fullPartyOrdering)
  totalsPieChart.data.datasets[2].backgroundColor = preloadedData.datasets[2].backgroundColor
  totalsPieChart.data.datasets[2].labels = preloadedData.datasets[2].labels
  totalsPieChart.data.datasets[1].backgroundColor = preloadedData.datasets[1].backgroundColor
  totalsPieChart.data.datasets[1].labels = preloadedData.datasets[1].labels
  totalsPieChart.data.datasets[0].backgroundColor = preloadedData.datasets[0].backgroundColor
  totalsPieChart.data.datasets[0].labels = preloadedData.datasets[0].labels

  totalsPieChart.update()
  $("#charttooltipcontainer").trigger('hide')

  partyOrdering = fullPartyOrdering // To avoid transitions of colors between dataslices on every date load
}

function insertPartyIntoTotalsPieChartOrdering(partyID, orderingObject)
{
  orderingObject = orderingObject || partyOrdering

  if (orderingObject.some(partyOrderData => partyOrderData.partyID == partyID)) { return }

  let genericOrderingIndex = orderingObject.findIndex(partyOrderData => partyOrderData.partyID == IndependentGenericParty.getID())
  orderingObject.splice(genericOrderingIndex, 0, {partyID: partyID, direction: PieChartDirection.clockwise})
}