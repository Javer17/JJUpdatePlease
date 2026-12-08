/* // StateLegCode
const USAStateLegislatureMapType = new MapType(
  "USA-State-Legislature",
  "State Legislature",
  "SL",
  "assets/usa-state-house.png",
  "svg-sources/usa-states-and-territories-map.svg",
  // Steps to get svg
  // -proj wgs84
  // -simplify 35% keep-shapes
  // -clean
  // -each 'var d = NAME.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""); if (/^\d+$/.test(d)) d = String(Number(d)); OCDID = "ocd-division/country:us/state:" + STUSPS.toLowerCase() + "/sldl:" + d'
  // -o format=svg id-field=OCDID
  // +proj=robin +lon_0=-90
  0,
  function(decade, regionID, regionData)
  {
    return regionData?.partyVotesharePercentages ? 1 : 0
  },
  false,
  2,
  2,
  false,
  true,
  false,
  false,
  {"AL":"Alabama","AK":"Alaska","AS":"American Samoa","AZ":"Arizona","AR":"Arkansas","CA":"California","CO":"Colorado","CT":"Connecticut","DE":"Delaware","DC":"District of Columbia","FL":"Florida","GA":"Georgia","GU":"Guam","HI":"Hawaii","ID":"Idaho","IL":"Illinois","IN":"Indiana","IA":"Iowa","KS":"Kansas","KY":"Kentucky","LA":"Louisiana","ME":"Maine","MD":"Maryland","MA":"Massachusetts","MI":"Michigan","MN":"Minnesota","MS":"Mississippi","MO":"Missouri","MT":"Montana","NE":"Nebraska","NV":"Nevada","NH":"New Hampshire","NJ":"New Jersey","NM":"New Mexico","NY":"New York","NC":"North Carolina","ND":"North Dakota","OH":"Ohio","OK":"Oklahoma","OR":"Oregon","PA":"Pennsylvania","PR":"Puerto Rico","RI":"Rhode Island","SC":"South Carolina","SD":"South Dakota","TN":"Tennessee","TX":"Texas","UT":"Utah","VT":"Vermont","VI":"U.S. Virgin Islands","VA":"Virginia","WA":"Washington","WV":"West Virginia","WI":"Wisconsin","WY":"Wyoming","MP":"Northern Mariana Islands"},
  [],
  [
    {id: "mapCurrentSeats", emoji: "🗺️", title: "Map Held Seats", type: MapSettingType.optionCycle, options:
      [
        {id: "hide", title: "Hidden", value: false},
        {id: "show", title: "Shown", value: true},
        {id: "full", title: "Full", value: "full"}
      ],
      shouldShowActive: (value) => {
        return value != false
      },
    defaultValue: "hide", reloadType: MapSettingReloadType.display},
    {id: "zoomSeatTotals", emoji: "🧮", title: "Seat Totals", type: MapSettingType.optionCycle, options:
    [
      {id: "all", title: "All Seats", value: false},
      {id: "selected", title: "Selected State", value: true}
    ],
    shouldShowActive: (value) => {
      return value
    },
    defaultValue: "selected", reloadType: MapSettingReloadType.display},
    {id: "showNonStates", emoji: "👀", title: "Show Non-States", type: MapSettingType.optionCycle, options:
      [
        {id: "hide", title: "Hidden", value: false},
        {id: "show", title: "Shown", value: true}
      ],
      shouldShowActive: (value) => {
        return value
      },
    defaultValue: "hide", reloadType: MapSettingReloadType.display}
  ],
  () => {
    const regionNameToID = {"Alabama":"AL","Alaska":"AK","American Samoa":"AS","Arizona":"AZ","Arkansas":"AR","California":"CA","Colorado":"CO","Connecticut":"CT","Delaware":"DE","DC":"DC","District of Columbia":"DC","Florida":"FL","Georgia":"GA","Guam":"GU","Hawaii":"HI","Idaho":"ID","Illinois":"IL","Indiana":"IN","Iowa":"IA","Kansas":"KS","Kentucky":"KY","Louisiana":"LA","Maine":"ME","Maryland":"MD","Massachusetts":"MA","Michigan":"MI","Minnesota":"MN","Mississippi":"MS","Missouri":"MO","Montana":"MT","Nebraska":"NE","Nevada":"NV","New Hampshire":"NH","New Jersey":"NJ","New Mexico":"NM","New York":"NY","North Carolina":"NC","North Dakota":"ND","Northern Mariana Islands":"MP","Mariana Islands":"MP","Ohio":"OH","Oklahoma":"OK","Oregon":"OR","Pennsylvania":"PA","Puerto Rico":"PR","Rhode Island":"RI","South Carolina":"SC","South Dakota":"SD","Tennessee":"TN","Texas":"TX","U.S. Virgin Islands":"VI","US Virgin Islands":"VI","Virgin Islands":"VI","Utah":"UT","Vermont":"VT","Virginia":"VA","Washington":"WA","West Virginia":"WV","Wisconsin":"WI","Wyoming":"WY"}

    const partyNamesToIDs = {}
    const idsToPartyNames = {}
    const stateIDToName = {}
    const unmappedPartyNames = new Set()
    for (const [regionName, stateID] of Object.entries(regionNameToID))
    {
      if (regionName.length > 2 && stateIDToName[stateID] == null)
      {
        stateIDToName[stateID] = regionName
      }
    }

    const populatePartyNameMaps = () => {
      for (const party of Object.values(politicalParties))
      {
        const partyID = party.getID()
        if (partyID == TossupParty.getID()) { continue }

        const partyNames = party.getNames()
        for (const partyName of partyNames)
        {
          if (!partyName) { continue }

          const normalizedPartyName = partyName.toLowerCase()
          if (partyNamesToIDs[normalizedPartyName] == null)
          {
            partyNamesToIDs[normalizedPartyName] = partyID
          }
        }
        idsToPartyNames[partyID] = partyNames[0]
      }

      partyNamesToIDs.other = UnknownParty.getID()
      partyNamesToIDs.Other = UnknownParty.getID()
      idsToPartyNames[UnknownParty.getID()] = UnknownParty.getNames()[0]
    }

    const legislatureDistrictMapVersions = [
      {startYear: 1968, path: "svg-sources/us-state-house-2024.svg"},
      {startYear: 1972, path: "svg-sources/us-state-house-2024.svg"},
      {startYear: 1982, path: "svg-sources/us-state-house-2024.svg"},
      {startYear: 1992, path: "svg-sources/us-state-house-2024.svg"},
      {startYear: 2002, path: "svg-sources/us-state-house-2024.svg"},
      {startYear: 2012, path: "svg-sources/us-state-house-2024.svg"},
      {startYear: 2022, path: "svg-sources/us-state-house-2024.svg"}
    ]

    const getLegislatureSVGByDate = (dateTime) => {
      if (currentViewingState != ViewingState.zooming)
      {
        return null
      }

      const mapYear = new Date(Number(dateTime)).getUTCFullYear()
      if (!Number.isFinite(mapYear) || !currentMapZoomRegion)
      {
        throw new Error("Cannot select a state-legislature SVG without a valid map date and zoomed state")
      }

      let mapVersion = legislatureDistrictMapVersions[0]
      for (const version of legislatureDistrictMapVersions)
      {
        if (mapYear >= version.startYear)
        {
          mapVersion = version
        }
      }
      return [mapVersion.path, currentMapZoomRegion]
    }

    const parseLegislatureDate = (dateValue) => {
      const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(dateValue))
      if (!match) return new Date(NaN)

      const day = Number(match[1])
      const month = Number(match[2])
      const year = Number(match[3])
      const parsedDate = new Date(Date.UTC(year, month - 1, day))
      if (parsedDate.getUTCDate() != day || parsedDate.getUTCMonth() + 1 != month || parsedDate.getUTCFullYear() != year)
      {
        return new Date(NaN)
      }

      return parsedDate
    }

    const organizeDetailedElectionData = (rawMapData, mapDates, columnMap) => {
      populatePartyNameMaps()
      const mapData = {}
      const latestDistrictDataByState = {}
      const expectedDistrictCountByState = {}
      let comparisonYear = null
      let previousYearPartyIDs = {}
      let lastSnapshotPartyIDs = {}

      const sortedMapDates = [...mapDates].sort((date1, date2) => Number(date1) - Number(date2))
      for (const mapDate of sortedMapDates)
      {
        const mapYear = new Date(Number(mapDate)).getUTCFullYear()
        if (comparisonYear != null && mapYear != comparisonYear)
        {
          previousYearPartyIDs = lastSnapshotPartyIDs
        }
        comparisonYear = mapYear

        const districtCandidates = {}
        for (const row of rawMapData[mapDate] || [])
        {
          const regionID = row[columnMap.ocdid]
          const districtMatch = /^ocd-division\/country:us\/state:([a-z]{2})\/sldl:(.+)$/i.exec(regionID || "")
          if (!districtMatch)
          {
            throw new Error(`Invalid OCDID in past-state-legislature-detailed.csv: ${regionID}`)
          }

          const stateID = districtMatch[1].toUpperCase()
          const regionStateID = regionNameToID[row[columnMap.region]] || String(row[columnMap.region]).toUpperCase()
          if (stateID != regionStateID)
          {
            throw new Error(`State does not match OCDID in past-state-legislature-detailed.csv: ${regionID}`)
          }

          const partyName = String(row[columnMap.ballotParty] || row[columnMap.party] || "").trim()
          let partyID = partyNamesToIDs[partyName] ?? partyNamesToIDs[partyName.toLowerCase()]
          if (!partyID)
          {
            const normalizedPartyName = partyName.toLowerCase()
            if (!unmappedPartyNames.has(normalizedPartyName))
            {
              console.warn(`Unknown party name in past-state-legislature-detailed.csv; counting candidate as Unknown: ${partyName}`)
              unmappedPartyNames.add(normalizedPartyName)
            }
            partyID = UnknownParty.getID()
          }

          const rawVoteshare = String(row[columnMap.voteshare] ?? "").trim()
          const candidateVotes = String(row[columnMap.candidateVotes] ?? "").trim()
          const parsedCandidateVotes = candidateVotes ? Number(candidateVotes) : NaN
          const totalVotes = Number(row[columnMap.totalVotes])
          let voteshare = Number(rawVoteshare)
          if (!rawVoteshare || !Number.isFinite(voteshare))
          {
            if (candidateVotes && Number.isFinite(parsedCandidateVotes) && Number.isFinite(totalVotes) && totalVotes > 0)
            {
              voteshare = parsedCandidateVotes / totalVotes * 100
            }
            else if (candidateVotes && Number.isFinite(parsedCandidateVotes) && parsedCandidateVotes == 0)
            {
              voteshare = 0
            }
            else
            {
              throw new Error(`Invalid vote share in past-state-legislature-detailed.csv for ${regionID}: ${row[columnMap.voteshare]}`)
            }
          }
          if (!Number.isFinite(voteshare) || voteshare < 0)
          {
            throw new Error(`Invalid vote share in past-state-legislature-detailed.csv for ${regionID}: ${row[columnMap.voteshare]}`)
          }

          districtCandidates[regionID] = districtCandidates[regionID] || {
            state: stateID,
            district: districtMatch[2],
            candidates: []
          }
          const candidateData = {
            candidate: row[columnMap.candidateName],
            partyID,
            voteshare
          }
          const voteCount = Number.isFinite(parsedCandidateVotes)
            ? parsedCandidateVotes
            : Number.isFinite(totalVotes) && totalVotes > 0
              ? voteshare / 100 * totalVotes
              : null
          if (voteCount != null)
          {
            candidateData.votes = voteCount
          }
          districtCandidates[regionID].candidates.push(candidateData)
        }

        const dateData = {}
        for (const [regionID, districtData] of Object.entries(districtCandidates))
        {
          const candidates = districtData.candidates.sort((candidate1, candidate2) => candidate2.voteshare - candidate1.voteshare)
          const leadingCandidate = candidates[0]
          const secondCandidate = candidates[1]
          const hasVotes = leadingCandidate && leadingCandidate.voteshare > 0
          const isTied = hasVotes && secondCandidate && leadingCandidate.voteshare == secondCandidate.voteshare
          const partyID = hasVotes ? (isTied ? TiedParty.getID() : leadingCandidate.partyID) : TossupParty.getID()
          const candidateMap = {}
          for (const candidate of candidates)
          {
            candidateMap[candidate.partyID] = candidate.candidate
          }

          dateData[regionID] = {
            region: regionID,
            ocdid: regionID,
            state: districtData.state,
            district: districtData.district,
            margin: leadingCandidate ? leadingCandidate.voteshare - (secondCandidate?.voteshare ?? 0) : 0,
            partyID,
            candidateName: hasVotes ? leadingCandidate.candidate : null,
            candidateMap,
            partyVotesharePercentages: candidates,
            totalVotes: candidates.reduce((total, candidate) => total + (candidate.votes ?? 0), 0),
            isHold: false,
            disabled: false
          }
        }

        const statesWithElections = new Set(Object.values(dateData).map(regionData => regionData.state))
        const statesWithSpecialElections = new Set()
        for (const stateID of statesWithElections)
        {
          if (stateID == "NE") { continue }

          const currentDistricts = Object.entries(dateData)
            .filter(([, regionData]) => regionData.state == stateID)
          const previousDistricts = latestDistrictDataByState[stateID] || {}
          const expectedDistrictCount = expectedDistrictCountByState[stateID] || 0
          const isSpecialElection = expectedDistrictCount > 0 && currentDistricts.length < expectedDistrictCount * 0.5
          const stateSnapshot = isSpecialElection
            ? Object.fromEntries(Object.entries(previousDistricts).map(([regionID, regionData]) => [
              regionID,
              {...regionData, isHold: true, disabled: true}
            ]))
            : {}

          for (const [regionID, regionData] of currentDistricts)
          {
            regionData.isSpecial = isSpecialElection
            regionData.flip = previousDistricts[regionID] != null
              && previousDistricts[regionID].partyID != regionData.partyID
            stateSnapshot[regionID] = regionData
          }

          latestDistrictDataByState[stateID] = stateSnapshot
          if (isSpecialElection)
          {
            statesWithSpecialElections.add(stateID)
          }
          else
          {
            expectedDistrictCountByState[stateID] = currentDistricts.length
          }
        }

        const snapshotData = {...dateData}
        for (const [stateID, districts] of Object.entries(latestDistrictDataByState))
        {
          if (statesWithElections.has(stateID) && !statesWithSpecialElections.has(stateID)) { continue }
          for (const [regionID, regionData] of Object.entries(districts))
          {
            snapshotData[regionID] = statesWithSpecialElections.has(stateID)
              ? regionData
              : {...regionData, isHold: true, disabled: true}
          }
        }
        mapData[mapDate] = snapshotData

        const stateSummary = stateLegislatureViewingData(snapshotData)
        const snapshotPartyIDs = {}
        const statePluralityFlips = {}
        for (const [stateID, stateData] of Object.entries(stateSummary))
        {
          if (stateData.seatCountTotal <= 0) { continue }

          const currentPartyID = stateData.partyID
          const previousPartyID = previousYearPartyIDs[stateID]
          const statePluralityFlip = currentPartyID != TiedParty.getID()
            && previousPartyID != null
            && previousPartyID != TiedParty.getID()
            && currentPartyID != previousPartyID
          snapshotPartyIDs[stateID] = currentPartyID
          statePluralityFlips[stateID] = statePluralityFlip
        }
        for (const regionData of Object.values(snapshotData))
        {
          if (Object.prototype.hasOwnProperty.call(statePluralityFlips, regionData.state))
          {
            regionData.statePluralityFlip = statePluralityFlips[regionData.state]
          }
        }
        lastSnapshotPartyIDs = snapshotPartyIDs
      }

      return {mapData}
    }

    const stateLegislatureViewingData = (mapDateData) => {
      const partySeatsByState = {}
      const statesWithElections = new Set()
      const statesWithFlips = new Set()
      const stateIDs = [...new Set(Object.values(regionNameToID))]
      for (const regionData of Object.values(mapDateData || {}))
      {
        if (!regionData.state || !regionData.partyID || regionData.state == "NE") continue
        const stateSeats = partySeatsByState[regionData.state] || (partySeatsByState[regionData.state] = {})
        stateSeats[regionData.partyID] = (stateSeats[regionData.partyID] || 0) + 1
        if (!regionData.isHold && !regionData.isSpecial)
        {
          statesWithElections.add(regionData.state)
        }
        if (regionData.statePluralityFlip)
        {
          statesWithFlips.add(regionData.state)
        }
      }

      const stateMapData = {}
      for (const stateID of stateIDs)
      {
        if (stateID == "NE")
        {
          stateMapData[stateID] = {
            region: stateID,
            partyID: TossupParty.getID(),
            margin: 0,
            partyVotesharePercentages: [],
            seatCountTotal: 0,
            seatCountLeadingSeats: 0,
            isSeatCountData: true,
            hideMarginText: true,
            disabled: true
          }
          continue
        }

        const partySeats = partySeatsByState[stateID]
        if (!partySeats)
        {
          stateMapData[stateID] = {
            region: stateID,
            partyID: TossupParty.getID(),
            margin: 0,
            partyVotesharePercentages: [],
            seatCountTotal: 0,
            seatCountLeadingSeats: 0,
            isSeatCountData: true,
            hideMarginText: true,
            disabled: true,
            isHold: true
          }
          continue
        }

        const seatCounts = Object.entries(partySeats)
          .map(([partyID, seatCount]) => ({
            partyID,
            candidate: idsToPartyNames[partyID],
            voteshare: seatCount,
            displayValue: seatCount,
            displaySuffix: ""
          }))
          .sort((party1, party2) => party2.voteshare - party1.voteshare)
        const totalSeats = seatCounts.reduce((total, party) => total + party.voteshare, 0)
        for (const party of seatCounts)
        {
          party.barPercentage = totalSeats > 0 ? party.voteshare / totalSeats * 100 : 0
        }

        const leadingParty = seatCounts[0]
        const secondPartySeatCount = seatCounts[1]?.voteshare ?? 0
        const isTied = leadingParty && leadingParty.voteshare == secondPartySeatCount
        stateMapData[stateID] = {
          region: stateID,
          state: stateID,
          partyID: leadingParty
            ? (isTied ? TiedParty.getID() : leadingParty.partyID)
            : TossupParty.getID(),
          margin: leadingParty ? leadingParty.voteshare - secondPartySeatCount : 0,
          candidateMap: Object.fromEntries(seatCounts.map(party => [party.partyID, party.candidate])),
          partyVotesharePercentages: seatCounts,
          seatCountTotal: totalSeats,
          seatCountLeadingSeats: leadingParty?.voteshare ?? 0,
          isSeatCountData: true,
          hideMarginText: true,
          flip: statesWithFlips.has(stateID),
          disabled: !statesWithElections.has(stateID),
          isHold: !statesWithElections.has(stateID)
        }
      }

      return stateMapData
    }

    const stateLegislatureZoomingData = (mapDateData, stateID, shouldCheck) => {
      if (String(stateID).toUpperCase() == "NE")
      {
        return shouldCheck ? false : {}
      }

      const districtEntries = Object.entries(mapDateData || {})
        .filter(([, regionData]) => regionData.state == String(stateID).toUpperCase())
        .sort(([, district1], [, district2]) => Number(district1.district) - Number(district2.district))
      if (shouldCheck)
      {
        return districtEntries.length > 0
      }

      return Object.fromEntries(districtEntries)
    }

    const capitalizeWords = (value) => String(value).replace(/\b[a-z]/g, letter => letter.toUpperCase())
    const getFormattedDistrictName = (regionID, regionData) => {
      const districtMatch = /^ocd-division\/country:us\/state:([a-z]{2})\/sldl:(.+)$/i.exec(regionID || "")
      const stateID = regionData?.state ?? districtMatch?.[1]?.toUpperCase() ?? regionID
      const stateName = capitalizeWords(stateIDToName[stateID] ?? stateID)
      const district = regionData?.district ?? districtMatch?.[2]
      if (district == null)
      {
        return stateName
      }

      return `${stateName}-${capitalizeWords(String(district).replaceAll("_", " "))}`
    }

    const organizeCompareData = (rawMapData, mapDates, columnMap) => {
      const mapData = {}
      for (const mapDate of mapDates)
      {
        const dateData = {}
        for (const row of rawMapData[mapDate] || [])
        {
          const regionID = regionNameToID[row[columnMap.region]] || row[columnMap.region]
          const partyID = row[columnMap.partyID]
          const regionData = dateData[regionID] || {
            region: regionID,
            partyID: row[columnMap.regionPartyID],
            margin: Number(row[columnMap.margin]),
            seatCountTotal: Number(row[columnMap.seatCountTotal]),
            seatCountLeadingSeats: Number(row[columnMap.seatCountLeadingSeats]),
            isSeatCountData: row[columnMap.isSeatCountData] == "true",
            hideMarginText: row[columnMap.hideMarginText] == "true",
            disabled: row[columnMap.disabled] == "true",
            isHold: row[columnMap.isHold] == "true",
            flip: row[columnMap.flip] == "true",
            partyVotesharePercentages: []
          }
          if (partyID != TiedParty.getID())
          {
            regionData.partyVotesharePercentages.push({
              candidate: row[columnMap.candidateName],
              partyID,
              voteshare: Number(row[columnMap.voteshare]),
              displayValue: Number(row[columnMap.voteshare]),
              order: Number(row[columnMap.order])
            })
          }
          dateData[regionID] = regionData
        }
        for (const regionData of Object.values(dateData))
        {
          regionData.partyVotesharePercentages.sort((party1, party2) => party1.order - party2.order)
          regionData.partyVotesharePercentages.forEach(party => {
            party.barPercentage = regionData.seatCountTotal > 0
              ? party.voteshare / regionData.seatCountTotal * 100
              : 0
          })
        }
        mapData[mapDate] = dateData
      }
      return {mapData}
    }

    const convertCompareDataRowToCSV = (columnKey, mapDateString, regionID, _, candidateName, partyID, regionData) => {
      const partyData = regionData.partyVotesharePercentages?.find(party => party.partyID == partyID)
      const values = {
        date: mapDateString,
        region: regionID,
        candidateName,
        partyID,
        voteshare: partyData?.voteshare ?? 0,
        order: partyData?.order ?? 0,
        regionPartyID: regionData.partyID,
        margin: regionData.margin,
        seatCountTotal: regionData.seatCountTotal,
        seatCountLeadingSeats: regionData.seatCountLeadingSeats,
        isSeatCountData: regionData.isSeatCountData,
        hideMarginText: regionData.hideMarginText,
        disabled: regionData.disabled,
        isHold: regionData.isHold,
        flip: regionData.flip
      }
      return values[columnKey] ?? ""
    }

    const organizeSeatCountData = (rawMapData, mapDates, columnMap) => {
      populatePartyNameMaps()
      const currentSeatCounts = {}
      const mapData = {}
      const stateIDs = [...new Set(Object.values(regionNameToID))]
      let comparisonYear = null
      let previousYearPartyIDs = {}
      let lastSnapshotPartyIDs = {}

      for (const mapDate of mapDates)
      {
        const mapYear = new Date(Number(mapDate)).getUTCFullYear()
        if (comparisonYear != null && mapYear != comparisonYear)
        {
          previousYearPartyIDs = lastSnapshotPartyIDs
        }
        comparisonYear = mapYear

        const seatCountUpdates = {}
        for (const row of rawMapData[mapDate] || [])
        {
          const regionValue = row[columnMap.region]
          const regionID = regionNameToID[regionValue] || regionValue
          const partyName = String(row[columnMap.ballotParty] || row[columnMap.party]).trim()
          let partyID = partyNamesToIDs[partyName] ?? partyNamesToIDs[partyName.toLowerCase()]
          const seatCount = Number(row[columnMap.seatCount])

          if (!stateIDs.includes(regionID))
          {
            throw new Error(`Unknown state or state code in past-state-legislature.csv: ${regionValue}`)
          }
          if (!partyID)
          {
            const normalizedPartyName = partyName.toLowerCase()
            if (!unmappedPartyNames.has(normalizedPartyName))
            {
              console.warn(`Unknown party name in past-state-legislature.csv; counting seats as Unknown: ${partyName}`)
              unmappedPartyNames.add(normalizedPartyName)
            }
            partyID = UnknownParty.getID()
          }
          if (!Number.isInteger(seatCount) || seatCount < 0)
          {
            throw new Error(`Invalid seat count in past-state-legislature.csv for ${regionID}: ${row[columnMap.seatCount]}`)
          }

          seatCountUpdates[regionID] = seatCountUpdates[regionID] || {}
          seatCountUpdates[regionID][partyID] = (seatCountUpdates[regionID][partyID] || 0) + seatCount
        }

        for (const regionID in seatCountUpdates)
        {
          currentSeatCounts[regionID] = seatCountUpdates[regionID]
        }

        const dateData = {}
        const snapshotPartyIDs = {}
        for (const regionID of stateIDs)
        {
          const stateSeatCounts = currentSeatCounts[regionID]
          if (!stateSeatCounts)
          {
            dateData[regionID] = {
              region: regionID,
              margin: 0,
              partyID: TossupParty.getID(),
              seatCountTotal: 0,
              isSeatCountData: true,
              hideMarginText: true,
              disabled: true,
              isHold: true
            }
            continue
          }

          const isHold = !seatCountUpdates[regionID]
          const seatCounts = Object.entries(stateSeatCounts)
            .map(([partyID, seatCount]) => ({
              partyID,
              candidate: idsToPartyNames[partyID],
              voteshare: seatCount,
              displayValue: seatCount
            }))
            .sort((party1, party2) => party2.voteshare - party1.voteshare)

          const totalSeats = seatCounts.reduce((total, party) => total + party.voteshare, 0)
          for (const party of seatCounts)
          {
            party.barPercentage = totalSeats > 0 ? party.voteshare / totalSeats * 100 : 0
          }

          const largestParty = seatCounts[0]
          const secondLargestSeatCount = seatCounts[1]?.voteshare ?? 0
          const isTied = largestParty && largestParty.voteshare == secondLargestSeatCount
          const currentPartyID = largestParty ? (isTied ? TiedParty.getID() : largestParty.partyID) : TossupParty.getID()
          const previousPartyID = previousYearPartyIDs[regionID]
          const flip = currentPartyID != TiedParty.getID()
            && previousPartyID != null
            && previousPartyID != TiedParty.getID()
            && currentPartyID != previousPartyID
          snapshotPartyIDs[regionID] = currentPartyID

          dateData[regionID] = {
            region: regionID,
            margin: largestParty ? largestParty.voteshare - secondLargestSeatCount : 0,
            partyID: currentPartyID,
            partyVotesharePercentages: seatCounts,
            seatCountTotal: totalSeats,
            seatCountLeadingSeats: largestParty?.voteshare ?? 0,
            isSeatCountData: true,
            hideMarginText: true,
            disabled: isHold,
            isHold,
            flip
          }
        }
        mapData[mapDate] = dateData
        lastSnapshotPartyIDs = snapshotPartyIDs
      }

      return {mapData}
    }

    const seatCountMapSource = new MapSource(
      "Past-State-Legislature",
      "Past Seat Counts",
      "./csv-sources/past-state-legislature.csv",
      null,
      null,
      {
        date: "date",
        region: "region",
        party: "party",
        ballotParty: "ballotparty",
        seatCount: "seatcount",
        ballotPartyID: "ballotparty",
        isHidden: "hidden",
      },
      null,
      partyNamesToIDs,
      idsToPartyNames,
      regionNameToID,
      null,
      null,
      false,
      false,
      organizeSeatCountData,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      false,
      null,
      true,
      null,
      null,
      false,
      false,
      false,
      null,
      null,
      ""
    )
    seatCountMapSource.dateParser = (dateValue) => {
      return parseLegislatureDate(dateValue)
    }
    const detailedElectionMapSource = new MapSource(
      "Past-State-Legislature-Elections",
      "Past Elections",
      "./csv-sources/past-state-legislature-detailed.csv",
      null,
      null,
      {
        date: "date",
        region: "region",
        district: "district",
        ocdid: "ocdid",
        candidateName: "candidate",
        party: "party",
        ballotParty: "ballotparty",
        voteshare: "voteshare",
        candidateVotes: "candidatevotes",
        totalVotes: "totalvotes"
      },
      null,
      null,
      null,
      regionNameToID,
      null,
      null,
      false,
      false,
      organizeDetailedElectionData,
      stateLegislatureViewingData,
      stateLegislatureZoomingData,
      null,
      null,
      getFormattedDistrictName,
      null,
      null,
      null,
      false,
      null,
      true,
      null,
      getLegislatureSVGByDate,
      false,
      true,
      false,
      null,
      null,
      null
    )
    detailedElectionMapSource.dateParser = parseLegislatureDate
    const compareMapSource = new MapSource(
      "Custom-State-Legislature",
      "Custom",
      null,
      null,
      null,
      {
        date: "date",
        region: "region",
        candidateName: "candidate",
        partyID: "party",
        voteshare: "voteshare",
        order: "order",
        regionPartyID: "regionparty",
        margin: "margin",
        seatCountTotal: "seattotal",
        seatCountLeadingSeats: "leadingseats",
        isSeatCountData: "isseatcountdata",
        hideMarginText: "hidemargintext",
        disabled: "disabled",
        isHold: "ishold",
        flip: "flip"
      },
      null,
      partyNamesToIDs,
      idsToPartyNames,
      regionNameToID,
      null,
      null,
      false,
      false,
      organizeCompareData,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      convertCompareDataRowToCSV,
      true,
      false,
      true,
      0,
      null,
      null,
      null,
      null,
      null,
      null,
      ""
    )
    compareMapSource.setTextMapData("date\n")

    return {
      mapSources: {
        [detailedElectionMapSource.getID()]: detailedElectionMapSource,
        [seatCountMapSource.getID()]: seatCountMapSource,
        [compareMapSource.getID()]: compareMapSource
      },
      mapSourceIDs: {[allYearsCycle]: [detailedElectionMapSource.getID(), seatCountMapSource.getID()]},
      mapCycles: [allYearsCycle],
      defaultCompareSourceIDs: {
        1: [seatCountMapSource.getID(), seatCountMapSource.getID()]
      },
      customSourceID: compareMapSource.getID()
    }
  }
)
*/
