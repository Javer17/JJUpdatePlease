let currentEditingMode = EditingMode.margin

const mapShareFunctionURL = "https://us-central1-javer-election-map.cloudfunctions.net/shareMap"

function selectEditMode(newEditingMode)
{
  currentEditingMode = newEditingMode
  updateSelectedEditMode()
  toggleEditing()
}

function updateSelectedEditMode()
{
  switch (currentEditingMode)
  {
    case EditingMode.margin:
    $("#editMarginButton").addClass('active')
    $("#editVoteshareButton").removeClass('active')
    break

    case EditingMode.voteshare:
    $("#editVoteshareButton").addClass('active')
    $("#editMarginButton").removeClass('active')
    break
  }
}


async function copyMapShareLink(id)
{
  const url = new URL(mapShareFunctionURL)
  url.searchParams.set('id', id)

  await navigator.clipboard.writeText(url.toString())
}

function getMapSharePreviewSVG()
{
  const currentSVG = document.getElementById("svgdata")
  if (!currentSVG) { throw new Error("Cannot create a share preview without a loaded map") }

  const previewSVG = currentSVG.cloneNode(true)
  const viewBox = previewSVG.getAttribute("viewBox")
  if (!viewBox) { throw new Error("Cannot create a share preview without an SVG viewBox") }

  previewSVG.querySelectorAll("text, tspan, textPath, title, desc, foreignObject, script").forEach(element => element.remove())
  for (const element of [previewSVG, ...previewSVG.querySelectorAll("*")])
  {
    for (const attribute of [...element.attributes])
    {
      if (/^on/i.test(attribute.name) || ((attribute.name == "href" || attribute.name.endsWith(":href")) && !attribute.value.startsWith("#")))
      {
        element.removeAttribute(attribute.name)
      }
    }
  }

  previewSVG.setAttribute("width", "1200")
  previewSVG.setAttribute("height", "630")
  previewSVG.setAttribute("preserveAspectRatio", "xMidYMid meet")
  previewSVG.setAttribute("xmlns", "http://www.w3.org/2000/svg")

  const viewBoxValues = viewBox.split(/\s+/).map(Number)
  if (viewBoxValues.length != 4 || viewBoxValues.some(value => !Number.isFinite(value)))
  {
    throw new Error("Cannot create a share preview from an invalid SVG viewBox")
  }

  const background = document.createElementNS("http://www.w3.org/2000/svg", "rect")
  background.setAttribute("x", String(viewBoxValues[0]))
  background.setAttribute("y", String(viewBoxValues[1]))
  background.setAttribute("width", String(viewBoxValues[2]))
  background.setAttribute("height", String(viewBoxValues[3]))
  background.setAttribute("fill", "#000000")
  previewSVG.insertBefore(background, previewSVG.firstChild)

  return new XMLSerializer().serializeToString(previewSVG)
}

async function shareCurrentUserMap(buttonDiv)
{
  if (!currentUser)
  {
    await signInAnonymously()
  }

  let previewSVG
  try
  {
    previewSVG = getMapSharePreviewSVG()
  }
  catch (e)
  {
    console.error(e)
    return
  }

  const id = await saveCurrentUserMap(previewSVG)
  if (!id) { return }
  
  try
  {
    await copyMapShareLink(id)
  }
  catch (e)
  {
    console.log(e)
    return
  }
  
  $(buttonDiv).html('<span style="margin-right: 8px;">✅</span>Copied')
  const resetTimeout = setTimeout(() => {
    $(buttonDiv).html('<span style="margin-right: 8px;">🔗</span>Share map')
  }, 3000)
  
  clearTimeout($(buttonDiv).data('resetTimeout'))
  $(buttonDiv).data('resetTimeout', resetTimeout)
}