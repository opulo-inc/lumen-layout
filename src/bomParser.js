import JSZip from "jszip"

function decodeXmlEntities(text) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
}

function colRefToIndex(ref) {
  const letters = ref.replace(/\d+$/, "").toUpperCase()
  let idx = 0
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64)
  }
  return idx - 1
}

function parseSharedStrings(xml) {
  const strings = []
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g
  let m
  while ((m = siRe.exec(xml))) {
    const parts = []
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g
    let tm
    while ((tm = tRe.exec(m[1]))) {
      parts.push(decodeXmlEntities(tm[1]))
    }
    strings.push(parts.join(""))
  }
  return strings
}

function parseSheetXml(xml, sharedStrings) {
  const rows = []
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g
  let rm
  while ((rm = rowRe.exec(xml))) {
    const row = []
    const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g
    let cm
    while ((cm = cellRe.exec(rm[1]))) {
      const attrs = cm[1]
      const body = cm[2] || ""
      const refMatch = attrs.match(/\br="([A-Z]+\d+)"/i)
      const typeMatch = attrs.match(/\bt="([^"]+)"/)
      const col = refMatch ? colRefToIndex(refMatch[1]) : row.length
      const type = typeMatch ? typeMatch[1] : ""

      let value = ""
      if (type === "inlineStr") {
        const parts = []
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g
        let tm
        while ((tm = tRe.exec(body))) parts.push(decodeXmlEntities(tm[1]))
        value = parts.join("")
      } else {
        const vMatch = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)
        const raw = vMatch ? decodeXmlEntities(vMatch[1]) : ""
        if (type === "s") {
          value = sharedStrings[Number(raw)] ?? ""
        } else {
          value = raw
        }
      }
      while (row.length < col) row.push("")
      row[col] = value
    }
    if (row.some((cell) => String(cell).trim() !== "")) rows.push(row)
  }
  return rows
}

export async function parseXlsxBuffer(buffer) {
  const zip = await JSZip.loadAsync(buffer)
  const ssFile = zip.file("xl/sharedStrings.xml")
  const sharedStrings = ssFile ? parseSharedStrings(await ssFile.async("text")) : []
  const sheetPaths = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  if (!sheetPaths.length) throw new Error("No worksheet found in XLSX file.")
  const sheetXml = await zip.file(sheetPaths[0]).async("text")
  return parseSheetXml(sheetXml, sharedStrings)
}

/**
 * Parse KiCad Eeschema XML BOM exports (<export><components><comp ...>...</comp></components></export>)
 * into a standard 2D rows table so they go through the same column detection and override UI.
 */
export function parseKicadXml(xml) {
  const comps = []
  const extraFields = []
  const extraSet = new Set()

  const compRe = /<comp\b([^>]*)>([\s\S]*?)<\/comp>/gi
  let cm
  while ((cm = compRe.exec(xml))) {
    const attrs = cm[1]
    const body = cm[2]
    const refMatch = attrs.match(/\bref="([^"]*)"/i)
    const ref = refMatch ? decodeXmlEntities(refMatch[1]) : ""
    const valMatch = body.match(/<value\b[^>]*>([\s\S]*?)<\/value>/i)
    const fpMatch = body.match(/<footprint\b[^>]*>([\s\S]*?)<\/footprint>/i)
    const hasDnpTag = /<dnp\b/i.test(body)

    const fields = {}
    const fieldRe = /<field\b([^>]*)>([\s\S]*?)<\/field>/gi
    let fm
    while ((fm = fieldRe.exec(body))) {
      const nameMatch = fm[1].match(/\bname="([^"]*)"/i)
      if (!nameMatch) continue
      const name = decodeXmlEntities(nameMatch[1]).trim()
      if (!name) continue
      fields[name] = decodeXmlEntities(fm[2]).trim()
      if (!extraSet.has(name)) {
        extraSet.add(name)
        extraFields.push(name)
      }
    }

    const propRe = /<property\b([^>]*)\/?>/gi
    let pm
    while ((pm = propRe.exec(body))) {
      const nameMatch = pm[1].match(/\bname="([^"]*)"/i)
      const valueMatch = pm[1].match(/\bvalue="([^"]*)"/i)
      if (!nameMatch || !valueMatch) continue
      const name = decodeXmlEntities(nameMatch[1]).trim()
      if (!name || name === "Reference" || name === "Value" || name === "Footprint") continue
      if (!(name in fields)) fields[name] = decodeXmlEntities(valueMatch[1]).trim()
      if (!extraSet.has(name)) {
        extraSet.add(name)
        extraFields.push(name)
      }
    }

    comps.push({
      ref,
      value: valMatch ? decodeXmlEntities(valMatch[1]).trim() : "",
      footprint: fpMatch ? decodeXmlEntities(fpMatch[1]).trim() : "",
      dnp: hasDnpTag ? "DNP" : "",
      fields,
    })
  }

  if (!comps.length) throw new Error("No components found in KiCad XML file.")

  const hasDnpField = extraFields.some((f) => /^dnp$/i.test(f))
  const headers = ["Reference", "Value", "Footprint", ...(hasDnpField ? [] : ["DNP"]), ...extraFields]
  const rows = [headers]
  for (const comp of comps) {
    const row = [comp.ref, comp.value, comp.footprint]
    if (!hasDnpField) row.push(comp.dnp)
    for (const name of extraFields) row.push(comp.fields[name] || "")
    rows.push(row)
  }
  return rows
}

/**
 * Parse Excel SpreadsheetML 2003 XML files (often exported as .xls by Altium Designer).
 */
export function parseSpreadsheetMlXml(xml) {
  const wsMatch = xml.match(/<Worksheet\b[^>]*>([\s\S]*?)<\/Worksheet>/i)
  const scope = wsMatch ? wsMatch[1] : xml
  const rows = []
  const rowRe = /<Row\b[^>]*>([\s\S]*?)<\/Row>/gi
  let rm
  while ((rm = rowRe.exec(scope))) {
    const row = []
    const cellRe = /<Cell\b([^>]*)(?:\/>|>([\s\S]*?)<\/Cell>)/gi
    let cm
    while ((cm = cellRe.exec(rm[1]))) {
      const idxMatch = cm[1].match(/\bss:Index="(\d+)"/i)
      if (idxMatch) {
        const target = Number(idxMatch[1]) - 1
        while (row.length < target) row.push("")
      }
      const body = cm[2] || ""
      const dataMatch = body.match(/<Data\b[^>]*>([\s\S]*?)<\/Data>/i)
      const raw = dataMatch ? decodeXmlEntities(dataMatch[1].replace(/<[^>]+>/g, "")) : ""
      row.push(raw)
    }
    if (row.some((c) => c.trim() !== "")) rows.push(row)
  }
  if (!rows.length) throw new Error("No rows found in XML spreadsheet.")
  return rows
}

function countUnquotedDelims(line, delim) {
  let count = 0
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') i += 1
      else inQuotes = !inQuotes
    } else if (!inQuotes && ch === delim) {
      count += 1
    }
  }
  return count
}

function detectDelimiter(text) {
  const sample = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 25)
  const candidates = ["\t", ",", ";"]
  let best = ","
  let bestScore = -1
  for (const delim of candidates) {
    const counts = sample.map((line) => countUnquotedDelims(line, delim))
    const nonZero = counts.filter((c) => c > 0)
    if (!nonZero.length) continue
    // Prefer the delimiter that appears with the most consistent count across lines
    const freq = new Map()
    for (const c of nonZero) freq.set(c, (freq.get(c) || 0) + 1)
    let modeCount = 0
    let modeVal = 0
    for (const [val, f] of freq) {
      if (f > modeCount || (f === modeCount && val > modeVal)) {
        modeCount = f
        modeVal = val
      }
    }
    const consistency = modeCount / sample.length
    const score = consistency * (1 + Math.min(modeVal, 12) * 0.1) + (nonZero.length / sample.length) * 0.25
    if (score > bestScore) {
      bestScore = score
      best = delim
    }
  }
  return best
}

export function parseDelimited(rawText) {
  const text = String(rawText ?? "").replace(/^\uFEFF/, "")
  const delim = detectDelimiter(text)
  const rows = []
  let row = []
  let cell = ""
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
      continue
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true
    } else if (ch === delim) {
      row.push(cell)
      cell = ""
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1
      row.push(cell)
      cell = ""
      if (row.some((v) => v.trim() !== "")) rows.push(row)
      row = []
    } else {
      cell += ch
    }
  }
  row.push(cell)
  if (row.some((v) => v.trim() !== "")) rows.push(row)
  return rows
}

function isZipMagic(bytes) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
}

function isOle2Magic(bytes) {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  )
}

function isPdfMagic(bytes) {
  return bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
}

export async function parseBomBuffer(buffer, filename = "") {
  const bytes = new Uint8Array(buffer)
  const name = filename.toLowerCase()

  if (isZipMagic(bytes) || name.endsWith(".xlsx")) {
    return parseXlsxBuffer(buffer)
  }
  if (isOle2Magic(bytes)) {
    throw new Error("Legacy binary .xls files are not supported — re-export as .xlsx or .csv.")
  }
  if (isPdfMagic(bytes)) {
    throw new Error("PDF files cannot be imported as a BOM — export as CSV, TSV, XLSX, or KiCad XML.")
  }

  // Guard against other binary files (check for NUL bytes in first 4 KB)
  const probeLen = Math.min(bytes.length, 4096)
  for (let i = 0; i < probeLen; i++) {
    if (bytes[i] === 0) {
      throw new Error("This file looks binary — export your BOM as CSV, TSV, XLSX, or KiCad XML.")
    }
  }

  const text = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "")
  const trimmed = text.trimStart()

  if (trimmed.startsWith("<")) {
    if (/<export\b/i.test(trimmed) && /<components\b/i.test(trimmed)) {
      return parseKicadXml(text)
    }
    if (/<Workbook\b/i.test(trimmed) && /<Row\b/i.test(trimmed)) {
      return parseSpreadsheetMlXml(text)
    }
  }

  return parseDelimited(text)
}

export async function parseBomFile(file) {
  const buffer = await file.arrayBuffer()
  return parseBomBuffer(buffer, file.name || "")
}

function normalizeHeader(raw) {
  return String(raw ?? "")
    .trim()
    .replace(/[_.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

const HEADER_PATTERNS = {
  lcsc: [
    /^lcsc(?:\s*part)?(?:\s*(?:#|no|num(?:ber)?|id))?(?:\s*\d+)?$/i,
    /^jlcpcb(?:\s*part)?(?:\s*(?:#|no|num(?:ber)?))?(?:\s*\d+)?$/i,
    /^jlc(?:\s*part)?(?:\s*(?:#|no|num(?:ber)?))?$/i,
    /^supplier\s*part(?:\s*(?:#|no|num(?:ber)?))?(?:\s*1)?$/i,
    /^supplier\s*and\s*ref$/i,
  ],
  mfr: [
    /^m(?:anufacturer|fr|anf|fg)\s*part(?:\s*(?:#|no|num(?:ber)?))?(?:\s*1)?$/i,
    /^m(?:anufacturer|fr|anf|fg)\s*p\s*n(?:\s*1)?$/i,
    /^mpn(?:\s*1)?$/i,
    /^m(?:fr|anf|fg)\s*#(?:\s*1)?$/i,
    /^part\s*(?:number|no|#)(?:\s*1)?$/i,
    /^manufacturer\s*#(?:\s*1)?$/i,
    /^model$/i,
  ],
  designator: [
    /^(?:ref(?:erence)?s?|refdes|designators?|parts?)$/i,
  ],
  footprint: [
    /^(?:pcb\s*)?footprints?$/i,
    /^packages?(?:\s*type)?$/i,
    /^case(?:\s*code)?$/i,
    /^pattern$/i,
  ],
  qty: [
    /^(?:qty|quantity|count|amount)$/i,
  ],
  dnp: [
    /^(?:dnp|do\s*not\s*populate|exclude(?:\s*from\s*bom)?|populate|fitted|not\s*fitted)$/i,
  ],
  comment: [
    /^(?:comment|value|designation|description|desc)$/i,
  ],
}

function matchHeader(headerText, patterns) {
  const clean = normalizeHeader(headerText)
  if (!clean) return false
  return patterns.some((re) => re.test(clean))
}

function scoreHeaderRow(row) {
  const map = { mfr: -1, lcsc: -1, footprint: -1, designator: -1, qty: -1, dnp: -1, comment: -1 }
  let score = 0
  for (let i = 0; i < row.length; i++) {
    const cell = String(row[i] ?? "").trim()
    if (!cell) continue
    if (map.lcsc < 0 && matchHeader(cell, HEADER_PATTERNS.lcsc)) {
      map.lcsc = i
      score += 4
    } else if (map.mfr < 0 && matchHeader(cell, HEADER_PATTERNS.mfr)) {
      map.mfr = i
      score += 4
    } else if (map.footprint < 0 && matchHeader(cell, HEADER_PATTERNS.footprint)) {
      map.footprint = i
      score += 2
    } else if (map.designator < 0 && matchHeader(cell, HEADER_PATTERNS.designator)) {
      map.designator = i
      score += 2
    } else if (map.qty < 0 && matchHeader(cell, HEADER_PATTERNS.qty)) {
      map.qty = i
      score += 1
    } else if (map.dnp < 0 && matchHeader(cell, HEADER_PATTERNS.dnp)) {
      map.dnp = i
      score += 1
    } else if (map.comment < 0 && matchHeader(cell, HEADER_PATTERNS.comment)) {
      map.comment = i
      score += 1
    }
  }
  return { score, map }
}

function looksLikeDataCell(cell) {
  const s = String(cell ?? "").trim()
  if (!s) return false
  if (/^C\d{4,}$/i.test(s)) return true
  if (/^\d+$/.test(s)) return true
  // Alphanumeric MPN pattern (letters + digits, no spaces, >= 5 chars)
  if (s.length >= 5 && !/\s/.test(s) && /[A-Za-z]/.test(s) && /\d/.test(s)) return true
  return false
}

export function buildColumnMetadata(rows, headerRow) {
  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0)
  const dataStart = headerRow >= 0 ? headerRow + 1 : 0
  const headerCells = headerRow >= 0 ? rows[headerRow] || [] : []

  const headers = []
  const samples = []
  for (let c = 0; c < colCount; c++) {
    const rawName = headerRow >= 0 ? String(headerCells[c] ?? "").trim() : ""
    headers.push(rawName || `Column ${c + 1}`)
    let sample = ""
    for (let r = dataStart; r < Math.min(rows.length, dataStart + 15); r++) {
      const val = String(rows[r]?.[c] ?? "").trim()
      if (val) {
        sample = val.length > 22 ? `${val.slice(0, 22)}…` : val
        break
      }
    }
    samples.push(sample)
  }
  return { headers, samples }
}

export function detectBomColumns(rows) {
  let bestRowIndex = 0
  let best = { score: 0, map: { mfr: -1, lcsc: -1, footprint: -1, designator: -1, qty: -1, dnp: -1, comment: -1 } }
  const limit = Math.min(rows.length, 30)
  for (let r = 0; r < limit; r++) {
    const candidate = scoreHeaderRow(rows[r])
    if (candidate.score > best.score) {
      best = candidate
      bestRowIndex = r
    }
  }

  // If no header row matched any known BOM header and row 0 looks like part data,
  // treat the file as headerless so the first part is not swallowed as a column name.
  let headerRow = bestRowIndex
  if (best.score === 0 && rows.length > 0 && rows[0].some(looksLikeDataCell)) {
    headerRow = -1
  }

  // If headerless (or headers unrecognized), check if any column clearly contains LCSC codes
  if (best.map.lcsc < 0 && rows.length > 0) {
    const dataStart = headerRow >= 0 ? headerRow + 1 : 0
    const sampleRows = rows.slice(dataStart, dataStart + 20)
    const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0)
    for (let c = 0; c < colCount; c++) {
      let lcscHits = 0
      let nonEmpty = 0
      for (const r of sampleRows) {
        const val = String(r[c] ?? "").trim()
        if (!val) continue
        nonEmpty += 1
        if (normalizeLcscCode(val)) lcscHits += 1
      }
      if (nonEmpty > 0 && lcscHits / nonEmpty >= 0.5) {
        best.map.lcsc = c
        break
      }
    }
  }

  const { headers, samples } = buildColumnMetadata(rows, headerRow)
  return {
    headerRow,
    headers,
    samples,
    colMap: best.map,
  }
}

function isDnpRow(dnpHeader, rawValue) {
  const val = String(rawValue ?? "").trim().toLowerCase()
  if (!val) return false
  const header = normalizeHeader(dnpHeader).toLowerCase()
  if (header === "populate" || header === "fitted") {
    return val === "no" || val === "false" || val === "0" || val === "dnp" || val === "not fitted"
  }
  return val === "dnp" || val === "yes" || val === "true" || val === "1" || val === "x" || val === "not fitted"
}

export function normalizeLcscCode(raw) {
  const text = String(raw ?? "").trim().toUpperCase()
  const exact = text.match(/^C(\d{4,})$/)
  if (exact) return `C${exact[1]}`
  // Handle KiCad "Supplier and ref" cells like "LCSC: C25804" or "LCSC C25804"
  const prefixed = text.match(/\b(?:LCSC|JLCPCB)[:\s#-]+(C\d{4,})\b/)
  return prefixed ? prefixed[1] : ""
}

export function extractBomLines(rows, { headerRow, headers, colMap }) {
  const dataRows = headerRow >= 0 ? rows.slice(headerRow + 1) : rows
  const dnpHeader = colMap.dnp >= 0 ? headers[colMap.dnp] : ""
  const grouped = new Map()
  const lines = []

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i]
    if (!row || !row.some((c) => String(c ?? "").trim() !== "")) continue

    const rawMfr = colMap.mfr >= 0 ? String(row[colMap.mfr] ?? "").trim() : ""
    let lcsc = colMap.lcsc >= 0 ? normalizeLcscCode(row[colMap.lcsc]) : ""
    let mfr = rawMfr
    if (!lcsc && normalizeLcscCode(rawMfr)) {
      lcsc = normalizeLcscCode(rawMfr)
    }

    const designator = colMap.designator >= 0 ? String(row[colMap.designator] ?? "").trim() : ""
    const footprint = colMap.footprint >= 0 ? String(row[colMap.footprint] ?? "").trim() : ""
    const comment = colMap.comment >= 0 ? String(row[colMap.comment] ?? "").trim() : ""
    const rawQty = colMap.qty >= 0 ? String(row[colMap.qty] ?? "").trim() : ""
    const parsedQty = rawQty === "" ? 1 : Number(rawQty)
    const qty = Number.isFinite(parsedQty) ? parsedQty : 1

    if (colMap.dnp >= 0 && isDnpRow(dnpHeader, row[colMap.dnp])) continue
    if (qty === 0 && rawQty !== "") continue
    if (!mfr && !lcsc && !footprint && !designator && !comment) continue

    const normFp = footprint.toUpperCase().replace(/\s+/g, "")
    const groupKey = lcsc
      ? `lcsc:${lcsc}`
      : mfr
        ? `mfr:${mfr.toUpperCase().replace(/\s+/g, "")}|${normFp}`
        : comment && normFp
          ? `val:${comment.toUpperCase().replace(/\s+/g, "")}|${normFp}`
          : null

    if (groupKey && grouped.has(groupKey)) {
      const existing = grouped.get(groupKey)
      existing.qty += qty
      if (designator) {
        existing.designator = existing.designator ? `${existing.designator}, ${designator}` : designator
      }
      if (!existing.mfr && mfr) existing.mfr = mfr
      if (!existing.lcsc && lcsc) existing.lcsc = lcsc
      if (!existing.footprint && footprint) existing.footprint = footprint
      continue
    }

    const line = {
      id: lines.length,
      mfr,
      lcsc,
      footprint,
      designator,
      qty,
      comment,
    }
    lines.push(line)
    if (groupKey) grouped.set(groupKey, line)
  }

  return lines
}
