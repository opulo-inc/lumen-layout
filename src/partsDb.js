import { classifyPackage } from "./bomClassifier.js"

export function normalizeMfr(raw) {
  return String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "")
}

export function normalizeLcscDigits(raw) {
  const m = String(raw ?? "").trim().toUpperCase().match(/^C(\d+)$/)
  return m ? m[1] : ""
}

const PASSIVE_DES_RE = /^(?:R|RN|RP|RV|RT|C|CP|L|FB|F|Z)\d+/i
const CAP_OR_IND_DES_RE = /^(?:C|CP|L|FB)\d+/i

export function isPassiveDesignator(designator) {
  const first = String(designator ?? "").trim().split(/[\s,;]+/)[0] || ""
  return PASSIVE_DES_RE.test(first)
}

/**
 * Detect electrical values (100n, 100uF, 0.1uF/16V, 10k, 4k7, 4.7uH, 600R@100MHz)
 * that appear in BOM "Value"/"Comment" fields and are not manufacturer part numbers.
 */
export function isPassiveValue(raw, designator = "") {
  const text = String(raw ?? "").trim()
  if (!text) return false

  // Take the leading token before trailing specs like "100nF 16V X7R", "10k 1%", "100uF/16V", "600R@100MHz"
  const token = text.split(/[\s/@,;()]+/)[0]
  if (!token) return false

  const passiveDes = isPassiveDesignator(designator)
  const capOrIndDes = CAP_OR_IND_DES_RE.test(String(designator ?? "").trim().split(/[\s,;]+/)[0] || "")

  // 1. Explicit two-letter passive units: 100nF, 0.1uF, 22pF, 4.7uH, 100nH, 10mH, 10kOhm, 100Ω
  if (/^\d+(?:\.\d+)?(?:pF|nF|uF|µF|μF|mF|nH|uH|µH|μH|mH|kOhm|MOhm|Ohm|Ω|kΩ|MΩ|mΩ)$/i.test(token)) {
    return true
  }
  // 2. IEC shorthand with explicit trailing unit: 4u7F, 2n2F, 4u7H
  if (/^\d{1,3}[pnuµμm]\d{1,2}[FH]$/i.test(token)) {
    return true
  }
  // 3. Single-letter resistance / capacitance shorthand: 10k, 4.7k, 100R, 0R, 1M, 100n, 10u, 22p
  if (/^\d+(?:\.\d+)?(?:[kK]|[rR]|[mM]|[uUµμ]|[pP]|[nN])$/.test(token)) {
    return true
  }
  // 4. IEC shorthand without trailing unit: 4k7, 4R7, 2M2, 4u7, 3p3 (and 2n2 when lowercase 'n' or C/L ref)
  if (/^\d{1,3}[kKrRmMuUµμpP]\d{1,2}$/.test(token)) {
    return true
  }
  if (/^\d{1,3}n\d{1,2}$/.test(token) || (capOrIndDes && /^\d{1,3}N\d{1,2}$/.test(token))) {
    return true
  }
  // 5. Bare number like "470" or "0" when the designator is a passive (R1, C4, L2)
  if (passiveDes && /^\d+(?:\.\d+)?$/.test(token)) {
    return true
  }
  return false
}

export function mfrShardKey(normMfr, splitPrefixes) {
  const alnum = normMfr.replace(/[^0-9A-Z]/g, "")
  if (alnum.length < 2) return "__"
  const p2 = alnum.slice(0, 2)
  if (splitPrefixes && splitPrefixes.has(p2)) {
    return alnum.length >= 3 ? alnum.slice(0, 3) : `${p2}_`
  }
  return p2
}

export function lcscShardKey(lcscDigits, shardCount) {
  const num = Number(lcscDigits)
  if (!Number.isFinite(num) || !shardCount) return "000"
  return String(num % shardCount).padStart(3, "0")
}

function commonPrefixLength(a, b) {
  const len = Math.min(a.length, b.length)
  let i = 0
  while (i < len && a.charCodeAt(i) === b.charCodeAt(i)) i += 1
  return i
}

export function parseMfrShard(text) {
  const rows = []
  const lines = text.split("\n")
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const parts = line.split("\t")
    rows.push([parts[0], Number(parts[1]), parts[2] || ""])
  }
  return rows
}

export function parseLcscShard(text) {
  const rows = []
  const lines = text.split("\n")
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const parts = line.split("\t")
    rows.push([Number(parts[0]), Number(parts[1])])
  }
  return rows
}

export function lookupLcscInShard(rows, lcscDigits) {
  const target = Number(lcscDigits)
  if (!Number.isFinite(target) || !rows.length) return null
  let lo = 0
  let hi = rows.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    const key = rows[mid][0]
    if (key === target) {
      return { match: "exact", matchedBy: "lcsc", matchedKey: `C${lcscDigits}`, pkgIdx: rows[mid][1] }
    }
    if (key < target) lo = mid + 1
    else hi = mid - 1
  }
  return null
}

// Common tape-and-reel, RoHS, and packaging suffixes that do not change the package body.
const REEL_SUFFIX_RE =
  /^(?:[-/_]?(?:T|TR|T1|T2|T3|T5|T7|R|R1|R2|R7|RL|CT|DR|DKR|TR13|7|13|E3|E4|G|G4|PBF|NOPB|LF|ND|REEL|TAPE|CUT|X|V|P))$/i

function classifyFuzzyCandidate(query, candidate, lcp) {
  const qLen = query.length
  const cLen = candidate.length
  const isContainment = lcp === qLen || lcp === cLen
  const remainder = isContainment
    ? qLen > cLen
      ? query.slice(lcp)
      : candidate.slice(lcp)
    : ""

  // Tier 2: clean reel / packaging suffix (e.g. TMC2226-SA <-> TMC2226-SA-T, STM32F103C8T6 <-> ...TR)
  if (isContainment && lcp >= 5 && REEL_SUFFIX_RE.test(remainder)) {
    return { accepted: true, tier: 2 }
  }
  // Tier 1: separator boundary extension (e.g. ATMEGA328P <-> ATMEGA328P-AU)
  if (isContainment && lcp >= 6 && /^[-/_]/.test(remainder)) {
    return { accepted: true, tier: 1 }
  }
  // Tier 0: long shared prefix (>= 6 chars and >= 75% of the longer string)
  const maxLen = Math.max(qLen, cLen)
  if (lcp >= 6 && lcp / maxLen >= 0.75) {
    return { accepted: true, tier: 0 }
  }
  return { accepted: false, tier: -1 }
}

export function lookupMfrInShard(rows, normQuery, { packages = null, footprintWidth = "" } = {}) {
  if (!normQuery || !rows.length) return null
  let lo = 0
  let hi = rows.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    const key = rows[mid][0]
    if (key === normQuery) {
      return {
        match: "exact",
        matchedBy: "mfr",
        matchedKey: key,
        pkgIdx: rows[mid][1],
        lcsc: rows[mid][2] ? `C${rows[mid][2]}` : "",
        ambiguous: false,
      }
    }
    if (key < normQuery) lo = mid + 1
    else hi = mid - 1
  }

  // Exact match failed. In a sorted array, the global longest common prefix
  // with `normQuery` must appear at `lo - 1` or `lo`.
  let bestLcp = 0
  if (lo - 1 >= 0) bestLcp = Math.max(bestLcp, commonPrefixLength(normQuery, rows[lo - 1][0]))
  if (lo < rows.length) bestLcp = Math.max(bestLcp, commonPrefixLength(normQuery, rows[lo][0]))
  if (bestLcp < 5) return null

  const candidates = []
  for (const dir of [-1, 1]) {
    let idx = dir === -1 ? lo - 1 : lo
    let steps = 0
    while (idx >= 0 && idx < rows.length && steps < 24) {
      const row = rows[idx]
      const lcp = commonPrefixLength(normQuery, row[0])
      if (lcp < bestLcp) break
      const check = classifyFuzzyCandidate(normQuery, row[0], lcp)
      if (check.accepted) {
        const pkg = packages ? packages[row[1]] || "" : ""
        const cls = packages ? classifyPackage(pkg) : null
        const width = cls ? cls.value : ""
        const fpBonus = footprintWidth && width === footprintWidth ? 1 : 0
        candidates.push({
          row,
          tier: check.tier,
          fpBonus,
          lenDiff: Math.abs(row[0].length - normQuery.length),
          width,
        })
      }
      idx += dir
      steps += 1
    }
  }

  if (!candidates.length) return null

  // Pick the highest-priority tier (footprint agreement first, then reel suffix, then boundary/prefix)
  const bestFpBonus = Math.max(...candidates.map((c) => c.fpBonus))
  let pool = candidates.filter((c) => c.fpBonus === bestFpBonus)
  const bestTier = Math.max(...pool.map((c) => c.tier))
  pool = pool.filter((c) => c.tier === bestTier)

  // Check if equally good siblings disagree on classified tape width (e.g. -AU TQFP vs -MU QFN)
  const distinctWidths = new Set(pool.map((c) => c.width).filter(Boolean))
  const ambiguous = distinctWidths.size > 1 && bestFpBonus === 0

  pool.sort((a, b) => a.lenDiff - b.lenDiff)
  const winner = pool[0]

  return {
    match: "fuzzy",
    matchedBy: "mfr",
    matchedKey: winner.row[0],
    pkgIdx: winner.row[1],
    lcsc: winner.row[2] ? `C${winner.row[2]}` : "",
    ambiguous,
  }
}

async function fetchPool(items, concurrency, fn) {
  let cursor = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++]
      await fn(item)
    }
  })
  await Promise.all(workers)
}

export function createPartsLookup({ baseUrl = "./parts-db", fetcher = fetch } = {}) {
  const cleanBase = baseUrl.replace(/\/$/, "")
  let metaPromise = null
  const mfrCache = new Map()
  const lcscCache = new Map()

  async function loadMeta() {
    if (!metaPromise) {
      metaPromise = (async () => {
        const [manifestRes, packagesRes] = await Promise.all([
          fetcher(`${cleanBase}/manifest.json`),
          fetcher(`${cleanBase}/packages.json`),
        ])
        if (!manifestRes.ok || !packagesRes.ok) {
          throw new Error("Parts database is not available on this host yet.")
        }
        const manifest = await manifestRes.json()
        const packages = await packagesRes.json()
        return {
          manifest,
          packages,
          splitPrefixes: new Set(manifest.splitPrefixes || []),
        }
      })().catch((err) => {
        metaPromise = null
        throw err
      })
    }
    return metaPromise
  }

  async function loadMfrShard(key) {
    if (mfrCache.has(key)) return mfrCache.get(key)
    const res = await fetcher(`${cleanBase}/mfr/p_${key}.tsv`)
    const parsed = res.ok ? parseMfrShard(await res.text()) : []
    mfrCache.set(key, parsed)
    return parsed
  }

  async function loadLcscShard(key) {
    if (lcscCache.has(key)) return lcscCache.get(key)
    const res = await fetcher(`${cleanBase}/lcsc/${key}.tsv`)
    const parsed = res.ok ? parseLcscShard(await res.text()) : []
    lcscCache.set(key, parsed)
    return parsed
  }

  async function lookupLines(lines) {
    // 1. Classify BOM footprints first — ground-truth PCB footprints need no DB lookup
    const entries = lines.map((line) => {
      const fpClass = line.footprint ? classifyPackage(line.footprint) : null
      const fpResolved = Boolean(fpClass && fpClass.value)
      const digits = normalizeLcscDigits(line.lcsc)
      const mfr = normalizeMfr(line.mfr)
      const passive = !digits && isPassiveValue(line.mfr, line.designator)
      const needsDb = !fpResolved && !passive && Boolean(digits || mfr)
      return { line, fpClass, fpResolved, digits, mfr, passive, needsDb }
    })

    let manifest = null
    let packages = null
    let splitPrefixes = null
    if (entries.some((e) => e.needsDb)) {
      const meta = await loadMeta()
      manifest = meta.manifest
      packages = meta.packages
      splitPrefixes = meta.splitPrefixes

      const lcscKeys = new Set()
      const mfrKeys = new Set()
      for (const e of entries) {
        if (!e.needsDb) continue
        if (e.digits) lcscKeys.add(lcscShardKey(e.digits, manifest.lcscShards))
        if (e.mfr) mfrKeys.add(mfrShardKey(e.mfr, splitPrefixes))
      }

      await fetchPool([...lcscKeys], 8, (k) => loadLcscShard(k))
      await fetchPool([...mfrKeys], 8, (k) => loadMfrShard(k))
    }

    return entries.map(({ line, fpClass, fpResolved, digits, mfr, passive }) => {
      // 1. Ground-truth BOM footprint resolved with high/medium confidence
      if (fpResolved) {
        return {
          ...line,
          match: "footprint",
          matchedBy: "footprint",
          matchedKey: "",
          ambiguous: false,
          package: line.footprint,
          classification: fpClass,
          width: fpClass.value,
        }
      }

      // 2. Passive values without LCSC (and without a resolved footprint) skip DB lookup
      if (passive) {
        if (line.footprint) {
          return {
            ...line,
            match: "footprint",
            matchedBy: "footprint",
            matchedKey: "",
            ambiguous: false,
            package: line.footprint,
            classification: fpClass,
            width: "",
          }
        }
        return {
          ...line,
          match: "passive",
          matchedBy: null,
          matchedKey: "",
          ambiguous: false,
          package: "",
          classification: { value: "", confidence: "unknown", guess: null, ruleId: null },
          width: "",
        }
      }

      // 3. Rows with neither LCSC nor MFR
      if (!digits && !mfr) {
        if (line.footprint) {
          return {
            ...line,
            match: "footprint",
            matchedBy: "footprint",
            matchedKey: "",
            ambiguous: false,
            package: line.footprint,
            classification: fpClass,
            width: "",
          }
        }
        return {
          ...line,
          match: "none",
          matchedBy: null,
          matchedKey: "",
          ambiguous: false,
          package: "",
          classification: { value: "", confidence: "unknown", guess: null, ruleId: null },
          width: "",
        }
      }

      // 4. Fall back to LCSC -> MFR database lookup
      const footprintHint = fpClass?.guess || ""
      let hit = null
      if (digits) {
        const shard = lcscCache.get(lcscShardKey(digits, manifest.lcscShards)) || []
        const candidate = lookupLcscInShard(shard, digits)
        if (candidate && packages[candidate.pkgIdx]) hit = candidate
      }

      if (!hit && mfr) {
        const shard = mfrCache.get(mfrShardKey(mfr, splitPrefixes)) || []
        hit = lookupMfrInShard(shard, mfr, { packages, footprintWidth: footprintHint })
      }

      // If LCSC matched a record with an empty package and MFR didn't beat it, keep the LCSC hit
      if (!hit && digits) {
        const shard = lcscCache.get(lcscShardKey(digits, manifest.lcscShards)) || []
        hit = lookupLcscInShard(shard, digits)
      }

      if (!hit) {
        return {
          ...line,
          match: "none",
          matchedBy: null,
          matchedKey: "",
          ambiguous: false,
          package: "",
          footprintGuess: footprintHint || null,
          classification: { value: "", confidence: "unknown", guess: null, ruleId: null },
          width: "",
        }
      }

      const pkg = packages[hit.pkgIdx] || ""
      const baseCls = classifyPackage(pkg)
      // If a fuzzy match had sibling packages with conflicting widths, leave empty with a hint
      if (hit.ambiguous) {
        const guess =
          baseCls.value && baseCls.value !== "THT" && baseCls.value !== "Tray"
            ? baseCls.value
            : baseCls.guess
        return {
          ...line,
          match: "fuzzy",
          matchedBy: hit.matchedBy,
          matchedKey: hit.matchedKey,
          ambiguous: true,
          lcsc: line.lcsc || hit.lcsc || "",
          package: pkg,
          classification: {
            value: "",
            confidence: guess ? "low" : "unknown",
            guess,
            ruleId: baseCls.ruleId,
          },
          width: "",
        }
      }

      return {
        ...line,
        match: hit.match,
        matchedBy: hit.matchedBy,
        matchedKey: hit.matchedKey,
        ambiguous: false,
        lcsc: line.lcsc || hit.lcsc || "",
        package: pkg,
        classification: baseCls,
        width: baseCls.value,
      }
    })
  }

  return { loadMeta, lookupLines }
}
