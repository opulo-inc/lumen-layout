import { describe, expect, it } from "vitest"
import { tallyBomLines } from "../src/bomUi.js"

describe("tallyBomLines", () => {
  it("counts 8-32mm feeders separately from 44mm, THT, Tray, and unassigned", () => {
    const tally = tallyBomLines([
      { width: "8" },
      { width: "8" },
      { width: "12" },
      { width: "16" },
      { width: "24" },
      { width: "32" },
      { width: "44" },
      { width: "THT" },
      { width: "THT" },
      { width: "Tray" },
      { width: "" },
    ])
    expect(tally).toEqual({
      feeder: { 8: 2, 12: 1, 16: 1, 24: 1, 32: 1 },
      w44: 1,
      tht: 2,
      tray: 1,
      unassigned: 1,
    })
  })
})
