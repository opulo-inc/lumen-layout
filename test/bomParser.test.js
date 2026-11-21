import { describe, expect, it } from "vitest"
import JSZip from "jszip"
import {
  detectBomColumns,
  extractBomLines,
  parseBomBuffer,
  parseDelimited,
  parseKicadXml,
  parseSpreadsheetMlXml,
  parseXlsxBuffer,
} from "../src/bomParser.js"

function toBuffer(str) {
  return new TextEncoder().encode(str).buffer
}

describe("bomParser", () => {
  it("parses CSV with quoted fields, commas, and BOM prefix", () => {
    const csv =
      '\uFEFF"Designator","Manufacturer Part","LCSC Part","Quantity"\r\n' +
      '"R1, R2","RC0603FR-0710KL","C25804","2"\r\n' +
      '"U1","STM32F103C8T6","C8734","1"\r\n'
    const rows = parseDelimited(csv)
    expect(rows).toHaveLength(3)
    expect(rows[1]).toEqual(["R1, R2", "RC0603FR-0710KL", "C25804", "2"])

    const detected = detectBomColumns(rows)
    expect(detected.colMap.mfr).toBe(1)
    expect(detected.colMap.lcsc).toBe(2)
    expect(detected.colMap.designator).toBe(0)
    expect(detected.colMap.qty).toBe(3)

    const lines = extractBomLines(rows, detected)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toMatchObject({ mfr: "RC0603FR-0710KL", lcsc: "C25804", qty: 2 })
  })

  it("ignores commas inside quoted descriptions when detecting TSV or semicolon delimiters", () => {
    const tsv = [
      'Designator\tDescription\tMPN\tQty',
      'C1\t"Cap, Ceramic, 100nF, 16V, X7R, 10%, 0402"\tCL05B104KO5NNNC\t4',
      'R1\t"Res, Thick Film, 10k, 1%, 0603, 0.1W"\tRC0603FR-0710KL\t2',
    ].join("\n")
    const rows = parseDelimited(tsv)
    expect(rows[0]).toEqual(["Designator", "Description", "MPN", "Qty"])
    expect(rows[1][2]).toBe("CL05B104KO5NNNC")

    const semi = [
      'Designator;Description;MPN;Qty',
      'C1;"Cap, 100nF, 16V, 0402, X7R";CL05B104KO5NNNC;4',
      'R1;"Res, 10k, 1%, 0603, 0.1W";RC0603FR-0710KL;2',
    ].join("\n")
    const semiRows = parseDelimited(semi)
    expect(semiRows[0]).toEqual(["Designator", "Description", "MPN", "Qty"])
    expect(semiRows[1][2]).toBe("CL05B104KO5NNNC")
  })

  it("handles Altium CSV with >10 preamble rows, numbered MPN/Supplier columns, and Fitted flag", () => {
    const preamble = Array.from({ length: 12 }, (_, i) => `Meta ${i + 1},Value ${i + 1}`)
    const csv = [
      ...preamble,
      "Line #,Comment,Description,Designator,Footprint,Quantity,Manufacturer 1,Manufacturer Part Number 1,Supplier Part Number 1,Fitted",
      "1,10k,Res 0603,R1,0603,1,Yageo,RC0603FR-0710KL,C25804,Fitted",
      "2,100nF,Cap 0402,C1,0402,1,Samsung,CL05B104KO5NNNC,,Not Fitted",
    ].join("\n")

    const rows = parseDelimited(csv)
    const detected = detectBomColumns(rows)
    expect(detected.headerRow).toBe(12)
    expect(detected.colMap.mfr).toBe(7)
    expect(detected.colMap.lcsc).toBe(8)
    expect(detected.colMap.dnp).toBe(9)

    const lines = extractBomLines(rows, detected)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ mfr: "RC0603FR-0710KL", lcsc: "C25804" })
  })

  it("handles KiCad CSV with underscore headers and Supplier and ref LCSC codes", () => {
    const csv = [
      "Reference,Value,Footprint,Qty,Manufacturer_Part_Number,Supplier and ref,Exclude_from_BOM",
      "R1,10k,R_0603,2,RC0603FR-0710KL,LCSC: C25804,",
      "R2,10k,R_0603,1,RC0603FR-0710KL,,1",
    ].join("\n")

    const rows = parseDelimited(csv)
    const detected = detectBomColumns(rows)
    expect(detected.colMap.mfr).toBe(4)
    expect(detected.colMap.lcsc).toBe(5)
    expect(detected.colMap.dnp).toBe(6)

    const lines = extractBomLines(rows, detected)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ mfr: "RC0603FR-0710KL", lcsc: "C25804", qty: 2 })
  })

  it("parses KiCad XML BOM exports including fields, properties, and <dnp/>", async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<export version="E">
  <components>
    <comp ref="R1">
      <value>10k</value>
      <footprint>Resistor_SMD:R_0603_1608Metric</footprint>
      <fields>
        <field name="MPN">RC0603FR-0710KL</field>
        <field name="LCSC">C25804</field>
      </fields>
    </comp>
    <comp ref="R2">
      <value>10k</value>
      <footprint>Resistor_SMD:R_0603_1608Metric</footprint>
      <property name="MPN" value="RC0603FR-0710KL"/>
      <property name="LCSC" value="C25804"/>
    </comp>
    <comp ref="R3">
      <value>0R</value>
      <dnp/>
      <fields><field name="MPN">RC0603JR-070RL</field></fields>
    </comp>
  </components>
</export>`

    const rows = await parseBomBuffer(toBuffer(xml), "board.xml")
    const detected = detectBomColumns(rows)
    const lines = extractBomLines(rows, detected)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({
      mfr: "RC0603FR-0710KL",
      lcsc: "C25804",
      designator: "R1, R2",
      qty: 2,
    })
  })

  it("parses Altium SpreadsheetML XML .xls files", async () => {
    const xml = `<?xml version="1.0"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="BOM">
    <Table>
      <Row>
        <Cell><Data ss:Type="String">Designator</Data></Cell>
        <Cell ss:Index="3"><Data ss:Type="String">Manufacturer Part Number 1</Data></Cell>
      </Row>
      <Row>
        <Cell><Data ss:Type="String">U1</Data></Cell>
        <Cell ss:Index="3"><Data ss:Type="String">STM32F103C8T6</Data></Cell>
      </Row>
    </Table>
  </Worksheet>
</Workbook>`

    const rows = await parseBomBuffer(toBuffer(xml), "altium-bom.xls")
    expect(rows[0][0]).toBe("Designator")
    expect(rows[0][2]).toBe("Manufacturer Part Number 1")
    const detected = detectBomColumns(rows)
    const lines = extractBomLines(rows, detected)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ mfr: "STM32F103C8T6", designator: "U1" })
  })

  it("handles headerless part lists without swallowing row 0 and auto-detects LCSC columns", () => {
    const csv = "R1,RC0603FR-0710KL,C25804\nU1,STM32F103C8T6,C8734\n"
    const rows = parseDelimited(csv)
    const detected = detectBomColumns(rows)
    expect(detected.headerRow).toBe(-1)
    expect(detected.colMap.lcsc).toBe(2)
    expect(detected.samples).toEqual(["R1", "RC0603FR-0710KL", "C25804"])

    const lines = extractBomLines(rows, detected)
    expect(lines).toHaveLength(2)
    expect(lines[0].lcsc).toBe("C25804")
  })

  it("exposes column names and sample values for custom/unknown headers", () => {
    const csv = "Item,VendorCode,Pieces\n1,NE555DR,3\n2,AMS1117-3.3,1\n"
    const rows = parseDelimited(csv)
    const detected = detectBomColumns(rows)
    expect(detected.headerRow).toBe(0)
    expect(detected.colMap.mfr).toBe(-1)
    expect(detected.colMap.lcsc).toBe(-1)
    expect(detected.headers).toEqual(["Item", "VendorCode", "Pieces"])
    expect(detected.samples).toEqual(["1", "NE555DR", "3"])

    // User picks VendorCode (col 1) as part number column
    detected.colMap.mfr = 1
    const lines = extractBomLines(rows, detected)
    expect(lines).toHaveLength(2)
    expect(lines[0].mfr).toBe("NE555DR")
  })

  it("rejects legacy binary .xls and PDF files with clear error messages", async () => {
    const ole2 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).buffer
    await expect(parseBomBuffer(ole2, "old.xls")).rejects.toThrow(/Legacy binary \.xls/i)

    const pdf = toBuffer("%PDF-1.7\n...")
    await expect(parseBomBuffer(pdf, "bom.pdf")).rejects.toThrow(/PDF files/i)
  })

  it("parses XLSX workbooks using sharedStrings and inline cells", async () => {
    const zip = new JSZip()
    zip.file(
      "xl/sharedStrings.xml",
      '<?xml version="1.0"?><sst><si><t>MPN</t></si><si><t>LCSC Part</t></si><si><t>NE555DR</t></si><si><t>C46749</t></si></sst>',
    )
    zip.file(
      "xl/worksheets/sheet1.xml",
      '<?xml version="1.0"?><worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row>' +
        '<row r="3"><c r="A3" t="inlineStr"><is><t>AMS1117-3.3</t></is></c></row>' +
        "</sheetData></worksheet>",
    )
    const buf = await zip.generateAsync({ type: "arraybuffer" })
    const rows = await parseXlsxBuffer(buf)
    expect(rows).toEqual([
      ["MPN", "LCSC Part"],
      ["NE555DR", "C46749"],
      ["AMS1117-3.3"],
    ])
  })
})
