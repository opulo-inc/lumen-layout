import { describe, expect, it } from "vitest"
import { classifyPackage } from "../src/bomClassifier.js"

describe("classifyPackage", () => {
  it("classifies standard chip passives with high confidence", () => {
    for (const pkg of ["0201", "0402", "0603", "0805", "1206", "1210", "C0603", "0805_2012Metric"]) {
      expect(classifyPackage(pkg)).toMatchObject({ value: "8", confidence: "high" })
    }
    for (const pkg of ["1812", "2010", "2512"]) {
      expect(classifyPackage(pkg)).toMatchObject({ value: "12", confidence: "high" })
    }
  })

  it("classifies standard discrete and IC packages with high confidence", () => {
    expect(classifyPackage("SOT-23")).toMatchObject({ value: "8", confidence: "high" })
    expect(classifyPackage("SOT-23-5")).toMatchObject({ value: "8", confidence: "high" })
    expect(classifyPackage("SOT-23-3_L2.9-W1.3")).toMatchObject({ value: "8", confidence: "high" })
    expect(classifyPackage("SOD-123")).toMatchObject({ value: "8", confidence: "high" })
    expect(classifyPackage("SOD-123FL")).toMatchObject({ value: "8", confidence: "high" })
    expect(classifyPackage("SOIC-8")).toMatchObject({ value: "12", confidence: "high" })
    expect(classifyPackage("SOIC-8_3.9x4.9x1.27P")).toMatchObject({ value: "12", confidence: "high" })
    expect(classifyPackage("SMA")).toMatchObject({ value: "12", confidence: "high" })
    expect(classifyPackage("SMA(DO-214AC)")).toMatchObject({ value: "12", confidence: "high" })
    expect(classifyPackage("SMC")).toMatchObject({ value: "16", confidence: "high" })
    expect(classifyPackage("DPAK")).toMatchObject({ value: "16", confidence: "high" })
    expect(classifyPackage("TO-252-2")).toMatchObject({ value: "16", confidence: "high" })
    expect(classifyPackage("D2PAK")).toMatchObject({ value: "24", confidence: "high" })
    expect(classifyPackage("TO-263-2")).toMatchObject({ value: "24", confidence: "high" })
    expect(classifyPackage("SOIC-16W")).toMatchObject({ value: "24", confidence: "high" })
  })

  it("classifies manufacturer-disputed and dimension-derived packages with medium confidence", () => {
    expect(classifyPackage("SOT-223")).toMatchObject({ value: "12", confidence: "medium" })
    expect(classifyPackage("TSSOP-14")).toMatchObject({ value: "12", confidence: "medium" })
    expect(classifyPackage("TSSOP-16_4.4x5mm")).toMatchObject({ value: "12", confidence: "medium" })

    // QFN / DFN with dimensions
    expect(classifyPackage("DFN-8(2x2)")).toMatchObject({ value: "8", confidence: "medium" })
    expect(classifyPackage("QFN-24-EP(4x4)")).toMatchObject({ value: "12", confidence: "medium" })
    expect(classifyPackage("QFN-32-EP(5x5)")).toMatchObject({ value: "12", confidence: "medium" })
    expect(classifyPackage("QFN-48_7x7mm")).toMatchObject({ value: "16", confidence: "medium" })
    expect(classifyPackage("QFN-64(9x9)")).toMatchObject({ value: "24", confidence: "medium" })
    expect(classifyPackage("PDFN5x6-8L")).toMatchObject({ value: "16", confidence: "medium" })

    // Crystals
    expect(classifyPackage("SMD3225-4P")).toMatchObject({ value: "8", confidence: "medium" })
    expect(classifyPackage("SMD5032-2P")).toMatchObject({ value: "12", confidence: "medium" })
    expect(classifyPackage("SMD7050-4P")).toMatchObject({ value: "16", confidence: "medium" })
    expect(classifyPackage("OSC-SMD_3225-4P")).toMatchObject({ value: "8", confidence: "medium" })

    // Electrolytic cans
    expect(classifyPackage("SMD,D4xL5.4mm")).toMatchObject({ value: "12", confidence: "medium" })
    expect(classifyPackage("SMD,D6.3xL7.7mm")).toMatchObject({ value: "16", confidence: "medium" })
    expect(classifyPackage("SMD,D8xL10.5mm")).toMatchObject({ value: "24", confidence: "medium" })
    expect(classifyPackage("SMD,D10xL10.5mm")).toMatchObject({ value: "24", confidence: "medium" })
    expect(classifyPackage("SMD,D12.5xL13.5mm")).toMatchObject({ value: "32", confidence: "medium" })
    expect(classifyPackage("SMD,D16xL16.5mm")).toMatchObject({ value: "44", confidence: "medium" })

    // Inductors
    expect(classifyPackage("IND-SMD_L4.0-W4.0")).toMatchObject({ value: "12", confidence: "medium" })
  })

  it("classifies through-hole parts as THT", () => {
    for (const pkg of [
      "DIP-8",
      "PDIP-16",
      "TO-92",
      "TO-220-3",
      "TO-247",
      "DO-41",
      "Axial",
      "Radial,D8xL12mm",
      "Plugin,P=2.54mm",
      "Plugin,D6.3xL11mm",
      "插件,P=2.54mm",
      "插件,D2.4xL6.4mm",
      "弯插,P=2.54mm",
      "DIP,31.8x20.3mm",
      "HC-49S",
    ]) {
      expect(classifyPackage(pkg)).toMatchObject({ value: "THT", confidence: "high" })
    }
  })

  it("defaults large QFP and BGA packages to Tray while keeping smaller QFPs on tape", () => {
    expect(classifyPackage("LQFP-48(7x7)")).toMatchObject({ value: "16", confidence: "medium" })
    expect(classifyPackage("LQFP-64(10x10)")).toMatchObject({ value: "24", confidence: "medium" })
    expect(classifyPackage("LQFP-100(14x14)")).toMatchObject({ value: "Tray", confidence: "medium" })
    expect(classifyPackage("LQFP-144")).toMatchObject({ value: "Tray", confidence: "medium" })
    expect(classifyPackage("TQFP-100")).toMatchObject({ value: "Tray", confidence: "medium" })
    expect(classifyPackage("BGA-256(17x17)")).toMatchObject({ value: "Tray", confidence: "medium" })
    expect(classifyPackage("FBGA-144")).toMatchObject({ value: "Tray", confidence: "medium" })
    expect(classifyPackage("LFBGA-100")).toMatchObject({ value: "Tray", confidence: "medium" })
  })

  it("leaves low-confidence guesses empty with a possibly-N-mm hint", () => {
    const qfn = classifyPackage("QFN-24")
    expect(qfn).toMatchObject({ value: "", confidence: "low", guess: "12" })

    const smd = classifyPackage("SMD,6x6mm")
    expect(smd).toMatchObject({ value: "", confidence: "low", guess: "16" })
  })

  it("marks pitch-only connectors and unrecognised strings as unknown", () => {
    for (const pkg of ["SMD,P=1.25mm", "SMD,P=0.5mm", "SMD,P=2.54mm", "SMD", "", "Custom-Bracket"]) {
      expect(classifyPackage(pkg)).toMatchObject({ value: "", confidence: "unknown", guess: null })
    }
  })

  it("classifies KiCad library-prefixed footprints including passives, ICs, crystals, electrolytics, and THT headers", () => {
    expect(classifyPackage("Capacitor_SMD:C_0402_1005Metric")).toMatchObject({ value: "8", confidence: "high" })
    expect(classifyPackage("Resistor_SMD:R_0603_1608Metric")).toMatchObject({ value: "8", confidence: "high" })
    expect(classifyPackage("Package_TO_SOT_SMD:SOT-23")).toMatchObject({ value: "8", confidence: "high" })
    expect(classifyPackage("Package_TO_SOT_SMD:SOT-223-3_TabPin2")).toMatchObject({ value: "12", confidence: "medium" })
    expect(classifyPackage("Package_TO_SOT_SMD:TO-252-2")).toMatchObject({ value: "16", confidence: "high" })
    expect(classifyPackage("Package_SO:SOIC-8_3.9x4.9mm_P1.27mm")).toMatchObject({ value: "12", confidence: "high" })
    expect(classifyPackage("Package_SO:HTSSOP-28-1EP_4.4x9.7mm_P0.65mm")).toMatchObject({ value: "16", confidence: "medium" })
    expect(classifyPackage("Package_QFP:LQFP-48_7x7mm_P0.5mm")).toMatchObject({ value: "16", confidence: "medium" })
    expect(classifyPackage("Package_QFP:LQFP-100_14x14mm_P0.5mm")).toMatchObject({ value: "Tray", confidence: "medium" })
    expect(classifyPackage("Crystal:Crystal_SMD_3225-4Pin_3.2x2.5mm")).toMatchObject({ value: "8", confidence: "medium" })
    expect(classifyPackage("Capacitor_SMD:CP_Elec_6.3x7.7")).toMatchObject({ value: "16", confidence: "medium" })
    expect(classifyPackage("Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical")).toMatchObject({
      value: "THT",
      confidence: "high",
    })
    expect(classifyPackage("Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical_SMD").value).not.toBe("THT")
  })
})
