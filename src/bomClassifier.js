import { DIMENSION_TABLES, EXACT_RULES, PATTERN_RULES } from "./bomRules.js"

function lookupDimension(tableName, mm) {
  const table = DIMENSION_TABLES[tableName]
  if (!table || !Number.isFinite(mm) || mm <= 0) return null
  for (const entry of table) {
    if (mm <= entry.maxMm) return entry.value
  }
  return null
}

function makeResult(value, confidence, ruleId) {
  if (confidence === "high" || confidence === "medium") {
    return { value, confidence, guess: null, ruleId }
  }
  if (confidence === "low" && value && value !== "THT" && value !== "Tray") {
    return { value: "", confidence: "low", guess: value, ruleId }
  }
  return { value: "", confidence: "unknown", guess: null, ruleId }
}

/**
 * Classify a JLCPCB package string into a carrier tape width (or THT/Tray).
 *
 * Returns:
 *   - value: prefilled dropdown value ("8"|"12"|"16"|"24"|"32"|"44"|"THT"|"Tray"|"")
 *   - confidence: "high" | "medium" | "low" | "unknown"
 *   - guess: numeric width string ("8".."44") when confidence is "low", else null
 *   - ruleId: id of the matching rule, or null
 */
export function classifyPackage(rawPkg) {
  const full = String(rawPkg ?? "").trim()
  if (!full) return { value: "", confidence: "unknown", guess: null, ruleId: null }

  // KiCad footprints often include a library prefix like "Package_TO_SOT_SMD:SOT-23"
  // or "Resistor_THT:R_Axial_...". Keep the full string for THT checks, and also
  // test the stripped footprint name against exact rules.
  const colonIdx = full.indexOf(":")
  const stripped = colonIdx >= 0 ? full.slice(colonIdx + 1).trim() : full

  const exact = EXACT_RULES[full.toUpperCase()] || EXACT_RULES[stripped.toUpperCase()]
  if (exact) {
    // Do not let a THT library prefix like "Capacitor_THT:..." be overruled by a short exact code
    if (!/(?:^|[\s,:(_/-])tht(?:$|[\s,:()_/-])/i.test(full)) {
      return makeResult(exact.value, exact.confidence, exact.id)
    }
  }

  for (const rule of PATTERN_RULES) {
    const match = full.match(rule.match)
    if (!match) continue

    if (rule.type === "fixed") {
      return makeResult(rule.value, rule.confidence, rule.id)
    }

    if (rule.type === "dimSingle") {
      const mm = Number(match[1])
      const value = lookupDimension(rule.table, mm)
      if (value) return makeResult(value, rule.confidence, rule.id)
    }

    if (rule.type === "dimPair") {
      const scale = rule.dimScale ?? 1
      const d1 = Number(match[1]) * scale
      const d2 = Number(match[2]) * scale
      const maxDim = Math.max(d1, d2)
      const value = lookupDimension(rule.table, maxDim)
      if (value) return makeResult(value, rule.confidence, rule.id)
    }

    if (rule.type === "pinCount") {
      const pins = Number(match[1])
      if (!Number.isFinite(pins) || pins <= 0) continue
      for (const tier of rule.pins) {
        if (pins <= tier.maxPins) {
          return makeResult(tier.value, tier.confidence, rule.id)
        }
      }
    }
  }

  return { value: "", confidence: "unknown", guess: null, ruleId: null }
}
