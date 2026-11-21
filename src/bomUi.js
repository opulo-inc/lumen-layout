import { BOM_WIDTH_OPTIONS } from "./bomRules.js"
import {
  buildColumnMetadata,
  detectBomColumns,
  extractBomLines,
  parseBomFile,
} from "./bomParser.js"
import { createPartsLookup } from "./partsDb.js"

const FEEDER_WIDTHS = ["8", "12", "16", "24", "32"]

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export function tallyBomLines(lines) {
  const feeder = { 8: 0, 12: 0, 16: 0, 24: 0, 32: 0 }
  let w44 = 0
  let tht = 0
  let tray = 0
  let unassigned = 0

  for (const line of lines) {
    const w = line.width || ""
    if (FEEDER_WIDTHS.includes(w)) feeder[Number(w)] += 1
    else if (w === "44") w44 += 1
    else if (w === "THT") tht += 1
    else if (w === "Tray") tray += 1
    else unassigned += 1
  }

  return { feeder, w44, tht, tray, unassigned }
}

function buildOptionsHtml(selected) {
  return BOM_WIDTH_OPTIONS.map((opt) => {
    const sel = opt.value === selected ? " selected" : ""
    return `<option value="${escapeHtml(opt.value)}"${sel}>${escapeHtml(opt.label)}</option>`
  }).join("")
}

function buildRowMeta(line) {
  if (line.match === "passive") {
    return `<span class="bom-tag warn">Passive value — no MPN or footprint</span>`
  }
  if (line.match === "none") {
    const bits = [`<span class="bom-tag warn">Part number not found</span>`]
    if (line.footprintGuess) {
      bits.push(`<span class="bom-hint">footprint: possibly ${escapeHtml(line.footprintGuess)} mm</span>`)
    }
    return bits.join(" ")
  }

  const parts = []
  if (line.match === "footprint") {
    parts.push(`<span class="bom-tag fp">BOM footprint</span>`)
  } else if (line.match === "fuzzy") {
    parts.push(`<span class="bom-tag fuzzy" title="Longest prefix match">Fuzzy: ${escapeHtml(line.matchedKey)}</span>`)
    if (line.ambiguous) {
      parts.push(`<span class="bom-tag warn">multiple packages</span>`)
    }
  }
  if (line.package) {
    parts.push(`<span class="bom-pkg">${escapeHtml(line.package)}</span>`)
  }
  if (line.classification.confidence === "low" && line.classification.guess) {
    parts.push(`<span class="bom-hint">possibly ${escapeHtml(line.classification.guess)} mm</span>`)
  } else if (line.classification.confidence === "unknown") {
    parts.push(`<span class="bom-tag warn">Package not recognised</span>`)
  }
  return parts.join(" ")
}

function buildColumnOptions(headers, samples, selectedIdx) {
  const none = `<option value="-1"${selectedIdx < 0 ? " selected" : ""}>(none)</option>`
  const opts = headers.map((h, i) => {
    const sel = i === selectedIdx ? " selected" : ""
    const preview = samples[i] ? ` — ${samples[i]}` : ""
    return `<option value="${i}"${sel}>${escapeHtml(h + preview)}</option>`
  })
  return none + opts.join("")
}

export function initBomUi({ onTotalsChange, partsDb = createPartsLookup() }) {
  const fileInput = document.getElementById("bom-file")
  const statusEl = document.getElementById("bom-status")
  const notesEl = document.getElementById("bom-notes")
  const colMapEl = document.getElementById("bom-colmap")
  const mfrColSelect = document.getElementById("bom-col-mfr")
  const lcscColSelect = document.getElementById("bom-col-lcsc")
  const fpColSelect = document.getElementById("bom-col-fp")
  const hasHeaderInput = document.getElementById("bom-has-header")
  const panelEl = document.getElementById("bom-panel")
  const summaryEl = document.getElementById("bom-summary")
  const listEl = document.getElementById("bom-list")

  let rawRows = null
  let detected = null
  let autoHeaderRow = 0
  let lines = []
  let dbUnavailable = false

  function populateColumnPickers() {
    if (!detected) return
    mfrColSelect.innerHTML = buildColumnOptions(detected.headers, detected.samples, detected.colMap.mfr)
    lcscColSelect.innerHTML = buildColumnOptions(detected.headers, detected.samples, detected.colMap.lcsc)
    fpColSelect.innerHTML = buildColumnOptions(detected.headers, detected.samples, detected.colMap.footprint)
    hasHeaderInput.checked = detected.headerRow >= 0
  }

  function updateSummaryAndCounts({ resetPriority = false } = {}) {
    const tally = tallyBomLines(lines)
    const assignedFeeders = FEEDER_WIDTHS.reduce((sum, w) => sum + tally.feeder[Number(w)], 0)
    const naCount = tally.tht + tally.tray
    const fuzzyCount = lines.filter((l) => l.match === "fuzzy").length

    const statusBits = [`${lines.length} unique ${lines.length === 1 ? "part" : "parts"}`]
    if (assignedFeeders > 0) statusBits.push(`${assignedFeeders} on 8–32 mm tape`)
    if (fuzzyCount > 0) statusBits.push(`${fuzzyCount} fuzzy`)
    if (tally.unassigned > 0) statusBits.push(`${tally.unassigned} need width`)
    if (naCount > 0) statusBits.push(`${naCount} N/A`)
    if (dbUnavailable) statusBits.push("parts DB offline — assign widths manually")
    statusEl.textContent = statusBits.join(" · ")

    const noteBits = []
    if (tally.w44 > 0) {
      noteBits.push(`44 mm: ${tally.w44} (outside LumenPnP 8–32 mm feeders)`)
    }
    if (tally.tht > 0) noteBits.push(`THT: ${tally.tht}`)
    if (tally.tray > 0) noteBits.push(`Tray: ${tally.tray}`)
    if (tally.unassigned > 0) noteBits.push(`Unassigned: ${tally.unassigned}`)
    notesEl.textContent = noteBits.join(" · ")
    notesEl.hidden = noteBits.length === 0

    summaryEl.textContent = `BOM lines (${lines.length})`
    onTotalsChange(tally.feeder, { resetPriority })
  }

  function renderRows() {
    listEl.innerHTML = lines
      .map((line, index) => {
        const title = line.mfr || line.lcsc || line.comment || line.designator || `Line ${index + 1}`
        const subParts = []
        if (line.mfr && line.lcsc) subParts.push(line.lcsc)
        if (line.designator && line.designator !== title) {
          const refs = line.designator.length > 26 ? `${line.designator.slice(0, 26)}…` : line.designator
          subParts.push(refs)
        }
        const subHtml = subParts.length
          ? `<span class="bom-sub">${escapeHtml(subParts.join(" · "))}</span>`
          : ""
        const needsClass = line.width ? "" : " needs-width"
        return `
          <div class="bom-row${needsClass}" data-idx="${index}">
            <div class="bom-info">
              <div class="bom-title">
                <span class="bom-part" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
                ${subHtml}
              </div>
              <div class="bom-meta">${buildRowMeta(line)}</div>
            </div>
            <select class="bom-width" data-idx="${index}" aria-label="Tape width for ${escapeHtml(title)}">
              ${buildOptionsHtml(line.width)}
            </select>
          </div>
        `
      })
      .join("")
  }

  async function runLookup({ resetPriority }) {
    if (!rawRows || !detected) return

    const missingAllCols =
      detected.colMap.mfr < 0 && detected.colMap.lcsc < 0 && detected.colMap.footprint < 0
    if (missingAllCols) {
      lines = []
      panelEl.hidden = true
      notesEl.hidden = true
      colMapEl.hidden = false
      statusEl.textContent = "Select which column has your part number or LCSC number above."
      return
    }

    const extracted = extractBomLines(rawRows, detected)
    if (!extracted.length) {
      lines = []
      panelEl.hidden = true
      notesEl.hidden = true
      colMapEl.hidden = false
      statusEl.textContent = "No part lines found with those columns — try picking a different column above."
      return
    }

    statusEl.textContent = `Looking up ${extracted.length} parts…`
    dbUnavailable = false
    try {
      lines = await partsDb.lookupLines(extracted)
    } catch (err) {
      dbUnavailable = true
      lines = extracted.map((line) => ({
        ...line,
        match: "none",
        matchedBy: null,
        matchedKey: "",
        package: "",
        classification: { value: "", confidence: "unknown", guess: null, ruleId: null },
        width: "",
      }))
    }

    panelEl.hidden = false
    panelEl.open = true
    renderRows()
    updateSummaryAndCounts({ resetPriority })
  }

  async function handleFile(file) {
    statusEl.textContent = "Reading BOM…"
    notesEl.hidden = true
    panelEl.hidden = true
    try {
      rawRows = await parseBomFile(file)
      if (!rawRows.length) {
        rawRows = null
        detected = null
        lines = []
        listEl.innerHTML = ""
        colMapEl.hidden = true
        statusEl.textContent = "That file looks empty."
        return
      }
      detected = detectBomColumns(rawRows)
      autoHeaderRow = detected.headerRow >= 0 ? detected.headerRow : 0
      populateColumnPickers()

      colMapEl.hidden = false
      await runLookup({ resetPriority: true })
    } catch (error) {
      rawRows = null
      detected = null
      lines = []
      colMapEl.hidden = true
      statusEl.textContent = error.message || "Could not read that BOM file."
    }
  }

  fileInput.addEventListener("change", (event) => {
    const file = event.target.files?.[0]
    if (file) handleFile(file)
  })

  const onColumnChange = () => {
    if (!detected) return
    detected.colMap.mfr = Number(mfrColSelect.value)
    detected.colMap.lcsc = Number(lcscColSelect.value)
    detected.colMap.footprint = Number(fpColSelect.value)
    runLookup({ resetPriority: true })
  }
  mfrColSelect.addEventListener("change", onColumnChange)
  lcscColSelect.addEventListener("change", onColumnChange)
  fpColSelect.addEventListener("change", onColumnChange)

  hasHeaderInput.addEventListener("change", () => {
    if (!rawRows || !detected) return
    detected.headerRow = hasHeaderInput.checked ? autoHeaderRow : -1
    const meta = buildColumnMetadata(rawRows, detected.headerRow)
    detected.headers = meta.headers
    detected.samples = meta.samples
    populateColumnPickers()
    runLookup({ resetPriority: true })
  })

  listEl.addEventListener("change", (event) => {
    const select = event.target.closest("select.bom-width")
    if (!select) return
    const idx = Number(select.dataset.idx)
    if (!lines[idx]) return
    lines[idx].width = select.value
    const row = select.closest(".bom-row")
    if (row) row.classList.toggle("needs-width", !select.value)
    updateSummaryAndCounts({ resetPriority: false })
  })
}
