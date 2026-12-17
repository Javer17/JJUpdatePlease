const { initializeApp } = require("firebase-admin/app")
const { getFirestore } = require("firebase-admin/firestore")
const { onRequest } = require("firebase-functions/v2/https")
const JSZip = require("jszip")
const sharp = require("sharp")

initializeApp()

const db = getFirestore()
const appURL = "https://javer17.github.io/JJUpdatePlease/"
const functionBaseURL = "https://us-central1-javer-election-map.cloudfunctions.net"
const mapIDPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const maxPreviewChunkCount = 64
const maxPreviewSVGLength = 10000000

async function getPreviewSVG(mapID)
{
  const contentRef = db.doc(`maps/${mapID}/content/data`)
  const contentSnapshot = await contentRef.get()
  const previewChunkCount = contentSnapshot.data()?.previewChunkCount
  if (!Number.isSafeInteger(previewChunkCount) || previewChunkCount < 1 || previewChunkCount > maxPreviewChunkCount) { return null }

  const chunkSnapshots = await Promise.all(Array.from({ length: previewChunkCount }, (_, index) =>
    db.doc(`maps/${mapID}/content/preview-${index}`).get()))
  const compressedPreview = chunkSnapshots.map(snapshot => snapshot.data()?.previewChunk)
  if (compressedPreview.some(chunk => typeof chunk !== "string")) { return null }

  const archive = await JSZip.loadAsync(compressedPreview.join(""), { base64: true })
  const previewFile = archive.file("data")
  if (!previewFile) { return null }

  const previewSVG = await previewFile.async("string")
  if (previewSVG.length > maxPreviewSVGLength) { return null }

  return previewSVG
}

function respondNotFound(response)
{
  response.status(404).type("text/plain").send("Map preview not found")
}

exports.shareMap = onRequest(async (request, response) => {
  if (request.method !== "GET")
  {
    response.set("Allow", "GET").status(405).type("text/plain").send("Method not allowed")
    return
  }

  const mapID = request.query.id
  if (typeof mapID !== "string" || !mapIDPattern.test(mapID))
  {
    respondNotFound(response)
    return
  }

  const previewSVG = await getPreviewSVG(mapID)
  if (!previewSVG)
  {
    respondNotFound(response)
    return
  }

  const mapURL = new URL(appURL)
  mapURL.searchParams.set("id", mapID)
  const shareURL = new URL(`${functionBaseURL}/shareMap`)
  shareURL.searchParams.set("id", mapID)
  const imageURL = new URL(`${functionBaseURL}/shareMapImage`)
  imageURL.searchParams.set("id", mapID)

  response.set("Cache-Control", "public, max-age=300")
  response.type("html").send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta property="og:type" content="website">
    <meta property="og:title" content="JAVER Election Map">
    <meta property="og:image" content="${imageURL.toString()}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:url" content="${shareURL.toString()}">
    <link rel="canonical" href="${mapURL.toString()}">
    <title>JAVER Election Map</title>
  </head>
  <body>
    <p>Opening map… <a href="${mapURL.toString()}">Continue to the map</a></p>
    <script>window.location.replace(${JSON.stringify(mapURL.toString())})</script>
  </body>
</html>`)
})

exports.shareMapImage = onRequest(async (request, response) => {
  if (request.method !== "GET")
  {
    response.set("Allow", "GET").status(405).type("text/plain").send("Method not allowed")
    return
  }

  const mapID = request.query.id
  if (typeof mapID !== "string" || !mapIDPattern.test(mapID))
  {
    respondNotFound(response)
    return
  }

  const previewSVG = await getPreviewSVG(mapID)
  if (!previewSVG)
  {
    respondNotFound(response)
    return
  }

  try
  {
    const png = await sharp(Buffer.from(previewSVG)).png().toBuffer()
    response.set({
      "Cache-Control": "public, max-age=300",
      "Content-Type": "image/png",
      "X-Content-Type-Options": "nosniff"
    }).send(png)
  }
  catch (error)
  {
    console.error("Failed to render map preview", mapID, error)
    response.status(500).type("text/plain").send("Map preview could not be rendered")
  }
})
