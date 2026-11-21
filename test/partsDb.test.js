import { describe, expect, it } from "vitest"
import {
  createPartsLookup,
  isPassiveValue,
  lcscShardKey,
  lookupMfrInShard,
  mfrShardKey,
  parseMfrShard,
} from "../src/partsDb.js"

function mockFetcher(files) {
  let fetches = 0
  const fetcher = async (url) => {
    fetches += 1
    const rel = url.replace(/^\.\/parts-db\//, "")
    if (!(rel in files)) {
      return { ok: false, status: 404, text: async () => "", json: async () => ({}) }
    }
    const body = files[rel]
    return {
      ok: true,
      status: 200,
      text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
      json: async () => (typeof body === "string" ? JSON.parse(body) : body),
    }
  }
  fetcher.count = () => fetches
  return fetcher
}

describe("isPassiveValue", () => {
  it("recognises resistor, capacitor, and inductor values", () => {
    for (const [val, ref] of [
      ["100n", "C1"],
      ["100nF", "C2"],
      ["0.1uF", "C3"],
      ["100uF/16V", "C4"],
      ["4u7", "C5"],
      ["22pF", "C6"],
      ["2n2", "C7"],
      ["10k", "R1"],
      ["4.7k", "R2"],
      ["4k7", "R3"],
      ["100R", "R4"],
      ["0R", "R5"],
      ["1M", "R6"],
      ["470", "R7"],
      ["4.7uH", "L1"],
      ["10uH", "L2"],
      ["600R@100MHz", "FB1"],
    ]) {
      expect(isPassiveValue(val, ref), `${val} (${ref})`).toBe(true)
    }
  })

  it("does not misclassify real IC, diode, transistor, or passive MPNs", () => {
    for (const [val, ref] of [
      ["TMC2226-SA", "U1"],
      ["1N4148", "D1"],
      ["2N7002", "Q1"],
      ["2N2222", "Q2"],
      ["100N02", "Q3"],
      ["74HC595", "U2"],
      ["LM358DR", "U3"],
      ["RC0603FR-0710KL", "R1"],
      ["CL05B104KO5NNNC", "C1"],
      ["SRN6045-100M", "L1"],
    ]) {
      expect(isPassiveValue(val, ref), `${val} (${ref})`).toBe(false)
    }
  })
})

describe("partsDb", () => {
  it("computes shard keys consistently including split 3-char prefixes", () => {
    const split = new Set(["RC", "ST"])
    expect(mfrShardKey("RC0603FR-0710KL", split)).toBe("RC0")
    expect(mfrShardKey("STM32F103C8T6", split)).toBe("STM")
    expect(mfrShardKey("NE555DR", split)).toBe("NE")
    expect(mfrShardKey("A", split)).toBe("__")
    expect(lcscShardKey("8734", 512)).toBe(String(8734 % 512).padStart(3, "0"))
  })

  it("finds reel-suffix fuzzy matches while rejecting short/misleading prefix hits", () => {
    const rows = parseMfrShard(
      [
        "100N02\t3\t1234",
        "LM358DR\t1\t7950",
        "LM358DT\t1\t7951",
        "STM32F103C8T6\t2\t8734",
        "STM32F103CBT6\t2\t8735",
        "TMC2226-SA-T\t4\t5555",
        "XYZ100\t0\t9999",
      ].join("\n"),
    )

    expect(lookupMfrInShard(rows, "STM32F103C8T6")).toMatchObject({
      match: "exact",
      matchedKey: "STM32F103C8T6",
      pkgIdx: 2,
    })

    // Reel suffixes (-T, TR) match cleanly
    expect(lookupMfrInShard(rows, "TMC2226-SA")).toMatchObject({
      match: "fuzzy",
      matchedKey: "TMC2226-SA-T",
      pkgIdx: 4,
      ambiguous: false,
    })
    expect(lookupMfrInShard(rows, "STM32F103C8T6TR")).toMatchObject({
      match: "fuzzy",
      matchedKey: "STM32F103C8T6",
      pkgIdx: 2,
      ambiguous: false,
    })

    // Long shared prefix >= 75% still matches
    expect(lookupMfrInShard(rows, "LM358DR2G")).toMatchObject({
      match: "fuzzy",
      matchedKey: "LM358DR",
    })

    // Short misleading prefix matches (100N -> 100N02, XYZ999 -> XYZ100) are rejected
    expect(lookupMfrInShard(rows, "100N")).toBeNull()
    expect(lookupMfrInShard(rows, "XYZ999")).toBeNull()
  })

  it("flags ambiguous sibling packages on fuzzy match and breaks ties with BOM footprint", () => {
    const packages = ["TQFP-32(7x7)", "QFN-32(5x5)"]
    const rows = parseMfrShard(["ATMEGA328P-AU\t0\t1001", "ATMEGA328P-MU\t1\t1002"].join("\n"))

    // Without footprint, -AU (16mm) and -MU (12mm) disagree -> ambiguous
    const noFp = lookupMfrInShard(rows, "ATMEGA328P", { packages })
    expect(noFp).toMatchObject({ match: "fuzzy", ambiguous: true })

    // With BOM footprint matching QFN-32 (12mm), tie breaks cleanly to -MU
    const withFp = lookupMfrInShard(rows, "ATMEGA328P", { packages, footprintWidth: "12" })
    expect(withFp).toMatchObject({
      match: "fuzzy",
      matchedKey: "ATMEGA328P-MU",
      ambiguous: false,
    })
  })

  it("resolves ground-truth BOM footprints without fetching parts DB, falling back for custom footprints", async () => {
    const fetcher = mockFetcher({})
    const db = createPartsLookup({ baseUrl: "./parts-db", fetcher })
    const results = await db.lookupLines([
      { id: 0, mfr: "TMC2226-SA", lcsc: "", footprint: "Package_SO:HTSSOP-28-1EP_4.4x9.7mm_P0.65mm", designator: "U1" },
      { id: 1, mfr: "LED_Green", lcsc: "", footprint: "LED_SMD:LED_0603_1608Metric", designator: "D1" },
      { id: 2, mfr: "Conn_01x04", lcsc: "", footprint: "Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical", designator: "J1" },
    ])

    expect(results[0]).toMatchObject({ match: "footprint", width: "16" })
    expect(results[1]).toMatchObject({ match: "footprint", width: "8" })
    expect(results[2]).toMatchObject({ match: "footprint", width: "THT" })
    expect(fetcher.count()).toBe(0)
  })

  it("falls back to LCSC/MFR DB when BOM footprint is absent or unrecognized", async () => {
    const lcscBucket = lcscShardKey("25804", 16)
    const fetcher = mockFetcher({
      "manifest.json": { version: 1, lcscShards: 16, splitPrefixes: ["ST"] },
      "packages.json": ["0603", "LQFP-48(7x7)", "QFN-24", "SMD,P=1.25mm", "HTSSOP-28", "TQFP-32(7x7)", "QFN-32(5x5)"],
      [`lcsc/${lcscBucket}.tsv`]: "25804\t0\n",
      "mfr/p_STM.tsv": "STM32F103C8T6\t1\t8734\n",
      "mfr/p_QF.tsv": "QFNPART100\t2\t11111\n",
      "mfr/p_CO.tsv": "CONN125-4P\t3\t22222\n",
      "mfr/p_TM.tsv": "TMC2226-SA-T\t4\t55555\n",
      "mfr/p_10.tsv": "100N02\t4\t66666\n",
      "mfr/p_AT.tsv": "ATMEGA328P-AU\t5\t70001\nATMEGA328P-MU\t6\t70002\n",
    })

    const db = createPartsLookup({ baseUrl: "./parts-db", fetcher })
    const results = await db.lookupLines([
      { id: 0, mfr: "RC0603FR-0710KL", lcsc: "C25804", footprint: "", designator: "R1" },
      { id: 1, mfr: "STM32F103C8T6TR", lcsc: "", footprint: "Opulo:CustomMcu", designator: "U1" },
      { id: 2, mfr: "QFNPART100", lcsc: "", footprint: "", designator: "U2" },
      { id: 3, mfr: "CONN125-4P", lcsc: "", footprint: "", designator: "J1" },
      { id: 4, mfr: "DOESNOTEXIST-999", lcsc: "", footprint: "", designator: "U3" },
      { id: 5, mfr: "100n", lcsc: "", footprint: "Capacitor_SMD:C_0402_1005Metric", designator: "C1" },
      { id: 6, mfr: "100uF", lcsc: "", footprint: "Capacitor_SMD:CP_Elec_6.3x7.7", designator: "C2" },
      { id: 7, mfr: "10k", lcsc: "", footprint: "", designator: "R2" },
      { id: 8, mfr: "TMC2226-SA", lcsc: "", footprint: "", designator: "U4" },
      { id: 9, mfr: "ATMEGA328P", lcsc: "", footprint: "", designator: "U5" },
      { id: 10, mfr: "ATMEGA328P", lcsc: "", footprint: "Package_DFN_QFN:QFN-32-1EP_5x5mm", designator: "U6" },
    ])

    expect(results[0]).toMatchObject({ match: "exact", matchedBy: "lcsc", package: "0603", width: "8" })
    // Unrecognized custom footprint falls back cleanly to MFR DB
    expect(results[1]).toMatchObject({ match: "fuzzy", matchedKey: "STM32F103C8T6", width: "16" })
    expect(results[2]).toMatchObject({ match: "exact", width: "", classification: { confidence: "low", guess: "12" } })
    expect(results[3]).toMatchObject({ match: "exact", width: "", classification: { confidence: "unknown" } })
    expect(results[4]).toMatchObject({ match: "none", width: "" })

    // Passive values skip DB (never match 100N02!) and classify BOM footprint when present
    expect(results[5]).toMatchObject({ match: "footprint", width: "8" })
    expect(results[6]).toMatchObject({ match: "footprint", width: "16" })
    expect(results[7]).toMatchObject({ match: "passive", width: "" })

    // TMC2226-SA -> TMC2226-SA-T fuzzy match works cleanly when footprint is absent
    expect(results[8]).toMatchObject({ match: "fuzzy", matchedKey: "TMC2226-SA-T", width: "16", ambiguous: false })

    // Ambiguous sibling fuzzy match without footprint -> empty with hint; with recognized footprint -> direct footprint match
    expect(results[9]).toMatchObject({ match: "fuzzy", ambiguous: true, width: "" })
    expect(results[10]).toMatchObject({
      match: "footprint",
      width: "12",
    })

    // Re-running lookup uses cached shards without re-fetching
    const fetchesBefore = fetcher.count()
    await db.lookupLines([{ id: 0, mfr: "STM32F103C8T6", lcsc: "", footprint: "", designator: "U1" }])
    expect(fetcher.count()).toBe(fetchesBefore)
  })
})
