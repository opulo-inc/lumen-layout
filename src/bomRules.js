// Declarative tape-width classification rules for JLCPCB package strings.
//
// Tape width is inferred from the package string alone (EIA-481 conventions).
// Keep rules as plain data here so adjustments after datasheet spot-checks are
// single-line edits backed by unit tests.
//
// Confidence levels:
//   - "high"    : standard industry carrier tape width; prefill dropdown
//   - "medium"  : width derived from body dimensions or manufacturers disagree; prefill dropdown
//   - "low"     : rough guess only; leave dropdown empty and show "possibly N mm"
//   - "unknown" : package not recognised; leave dropdown empty

export const BOM_WIDTH_OPTIONS = [
  { value: "", label: "—" },
  { value: "8", label: "8 mm" },
  { value: "12", label: "12 mm" },
  { value: "16", label: "16 mm" },
  { value: "24", label: "24 mm" },
  { value: "32", label: "32 mm" },
  { value: "44", label: "44 mm" },
  { value: "THT", label: "THT - N/A" },
  { value: "Tray", label: "Tray - N/A" },
]

// Breakpoints map a key body dimension (mm) to an EIA-481 tape width (or "Tray").
// Rules pick the first entry whose `maxMm` is >= the measured dimension.
export const DIMENSION_TABLES = {
  // QFN, DFN, LGA, SON, WLCSP body max(W, L) in mm
  qfn: [
    { maxMm: 2.5, value: "8" },
    { maxMm: 5.5, value: "12" },
    { maxMm: 8.5, value: "16" },
    { maxMm: 12.5, value: "24" },
    { maxMm: 18.0, value: "32" },
    { maxMm: 26.0, value: "44" },
    { maxMm: Infinity, value: "Tray" },
  ],
  // SMD crystal / oscillator body max(W, L) in mm
  crystal: [
    { maxMm: 3.5, value: "8" },
    { maxMm: 5.5, value: "12" },
    { maxMm: 8.0, value: "16" },
    { maxMm: 13.0, value: "24" },
    { maxMm: Infinity, value: "32" },
  ],
  // Aluminum electrolytic SMD can diameter (D) in mm
  electrolytic: [
    { maxMm: 5.5, value: "12" },
    { maxMm: 7.0, value: "16" },
    { maxMm: 10.5, value: "24" },
    { maxMm: 13.5, value: "32" },
    { maxMm: 18.5, value: "44" },
    { maxMm: Infinity, value: "Tray" },
  ],
  // SMD inductors / chokes body max(W, L) in mm
  inductor: [
    { maxMm: 3.5, value: "8" },
    { maxMm: 5.5, value: "12" },
    { maxMm: 8.5, value: "16" },
    { maxMm: 13.5, value: "24" },
    { maxMm: 20.0, value: "32" },
    { maxMm: 28.0, value: "44" },
    { maxMm: Infinity, value: "Tray" },
  ],
  // QFP body max(W, L) in mm (leads add ~2 mm on top of body)
  qfp: [
    { maxMm: 7.5, value: "16" },
    { maxMm: 10.5, value: "24" },
    { maxMm: 12.5, value: "32" },
    { maxMm: Infinity, value: "Tray" },
  ],
  // BGA body max(W, L) in mm
  bga: [
    { maxMm: 3.5, value: "8" },
    { maxMm: 5.5, value: "12" },
    { maxMm: 8.5, value: "16" },
    { maxMm: 9.9, value: "24" },
    { maxMm: Infinity, value: "Tray" },
  ],
  // Generic SMD body max(W, L) in mm (used for low-confidence guesses)
  genericSmd: [
    { maxMm: 3.2, value: "8" },
    { maxMm: 5.5, value: "12" },
    { maxMm: 8.5, value: "16" },
    { maxMm: 13.5, value: "24" },
    { maxMm: 20.0, value: "32" },
    { maxMm: 28.0, value: "44" },
  ],
}

// Exact normalized package string matches (case-insensitive, trimmed).
export const EXACT_RULES = {
  // Chip passives (imperial)
  "01005": { value: "8", confidence: "high", id: "chip-01005" },
  "0201": { value: "8", confidence: "high", id: "chip-0201" },
  "0402": { value: "8", confidence: "high", id: "chip-0402" },
  "0505": { value: "8", confidence: "high", id: "chip-0505" },
  "0603": { value: "8", confidence: "high", id: "chip-0603" },
  "0612": { value: "8", confidence: "high", id: "chip-0612" },
  "0805": { value: "8", confidence: "high", id: "chip-0805" },
  "1008": { value: "8", confidence: "high", id: "chip-1008" },
  "1111": { value: "8", confidence: "high", id: "chip-1111" },
  "1206": { value: "8", confidence: "high", id: "chip-1206" },
  "1210": { value: "8", confidence: "high", id: "chip-1210" },
  "1218": { value: "12", confidence: "high", id: "chip-1218" },
  "1806": { value: "12", confidence: "high", id: "chip-1806" },
  "1808": { value: "12", confidence: "high", id: "chip-1808" },
  "1812": { value: "12", confidence: "high", id: "chip-1812" },
  "1825": { value: "12", confidence: "high", id: "chip-1825" },
  "2010": { value: "12", confidence: "high", id: "chip-2010" },
  "2220": { value: "12", confidence: "high", id: "chip-2220" },
  "2225": { value: "12", confidence: "high", id: "chip-2225" },
  "2512": { value: "12", confidence: "high", id: "chip-2512" },
  "2917": { value: "12", confidence: "high", id: "chip-2917" },
  // MELF diodes & resistors
  "MELF-0204": { value: "8", confidence: "high", id: "melf-0204" },
  "DO-213AA": { value: "8", confidence: "high", id: "melf-0204" },
  "MELF-0207": { value: "12", confidence: "high", id: "melf-0207" },
  "DO-213AB": { value: "12", confidence: "high", id: "melf-0207" },
  // Common SMD LED codes
  "2835": { value: "8", confidence: "high", id: "led-2835" },
  "3014": { value: "8", confidence: "high", id: "led-3014" },
  "3030": { value: "8", confidence: "high", id: "led-3030" },
  "3528": { value: "8", confidence: "high", id: "led-3528" },
  "5050": { value: "12", confidence: "high", id: "led-5050" },
  "5730": { value: "12", confidence: "high", id: "led-5730" },
  // Common diodes & transistors
  "SOT-23": { value: "8", confidence: "high", id: "sot-23" },
  "SOT-23-3": { value: "8", confidence: "high", id: "sot-23" },
  "SOT-23-5": { value: "8", confidence: "high", id: "sot-23" },
  "SOT-23-6": { value: "8", confidence: "high", id: "sot-23" },
  "SOT-23-8": { value: "8", confidence: "high", id: "sot-23" },
  "SOT-323": { value: "8", confidence: "high", id: "sot-small" },
  "SOT-353": { value: "8", confidence: "high", id: "sot-small" },
  "SOT-363": { value: "8", confidence: "high", id: "sot-small" },
  "SOT-523": { value: "8", confidence: "high", id: "sot-small" },
  "SOT-553": { value: "8", confidence: "high", id: "sot-small" },
  "SOT-563": { value: "8", confidence: "high", id: "sot-small" },
  "SOT-723": { value: "8", confidence: "high", id: "sot-small" },
  "SOT-143": { value: "8", confidence: "high", id: "sot-small" },
  "SC-59": { value: "8", confidence: "high", id: "sot-small" },
  "SC-70": { value: "8", confidence: "high", id: "sot-small" },
  "SC-74": { value: "8", confidence: "high", id: "sot-small" },
  "SC-88": { value: "8", confidence: "high", id: "sot-small" },
  "SC-89": { value: "8", confidence: "high", id: "sot-small" },
  "SOD-123": { value: "8", confidence: "high", id: "sod-123" },
  "SOD-123F": { value: "8", confidence: "high", id: "sod-123" },
  "SOD-123FL": { value: "8", confidence: "high", id: "sod-123" },
  "SOD-123W": { value: "8", confidence: "high", id: "sod-123" },
  "SOD-323": { value: "8", confidence: "high", id: "sod-small" },
  "SOD-323F": { value: "8", confidence: "high", id: "sod-small" },
  "SOD-523": { value: "8", confidence: "high", id: "sod-small" },
  "SOD-723": { value: "8", confidence: "high", id: "sod-small" },
  "SOD-923": { value: "8", confidence: "high", id: "sod-small" },
  "SMF": { value: "8", confidence: "high", id: "smf" },
  "DO-219AB": { value: "8", confidence: "high", id: "smf" },
  "SOT-89": { value: "12", confidence: "high", id: "sot-89" },
  "SOT-89-3": { value: "12", confidence: "high", id: "sot-89" },
  "SOT-89-5": { value: "12", confidence: "high", id: "sot-89" },
  "SOT-223": { value: "12", confidence: "medium", id: "sot-223" },
  "SOT-223-3": { value: "12", confidence: "medium", id: "sot-223" },
  "SOT-223-4": { value: "12", confidence: "medium", id: "sot-223" },
  "SMA": { value: "12", confidence: "high", id: "sma" },
  "SMAF": { value: "12", confidence: "high", id: "sma" },
  "DO-214AC": { value: "12", confidence: "high", id: "sma" },
  "SMB": { value: "12", confidence: "high", id: "smb" },
  "SMBF": { value: "12", confidence: "high", id: "smb" },
  "DO-214AA": { value: "12", confidence: "high", id: "smb" },
  "SMC": { value: "16", confidence: "high", id: "smc" },
  "DO-214AB": { value: "16", confidence: "high", id: "smc" },
  "DPAK": { value: "16", confidence: "high", id: "dpak" },
  "TO-252": { value: "16", confidence: "high", id: "dpak" },
  "D2PAK": { value: "24", confidence: "high", id: "d2pak" },
  "TO-263": { value: "24", confidence: "high", id: "d2pak" },
  "D3PAK": { value: "32", confidence: "high", id: "d3pak" },
  "TO-268": { value: "32", confidence: "high", id: "d3pak" },
  "SOIC-8": { value: "12", confidence: "high", id: "soic-8" },
  "SOP-8": { value: "12", confidence: "high", id: "soic-8" },
  "SO-8": { value: "12", confidence: "high", id: "soic-8" },
  "MSOP-8": { value: "12", confidence: "high", id: "msop" },
  "MSOP-10": { value: "12", confidence: "high", id: "msop" },
  "VSSOP-8": { value: "12", confidence: "high", id: "msop" },
  "TSSOP-8": { value: "12", confidence: "high", id: "tssop-8" },
  "TSSOP-14": { value: "12", confidence: "medium", id: "tssop-14-16" },
  "TSSOP-16": { value: "12", confidence: "medium", id: "tssop-14-16" },
  "SOIC-14": { value: "16", confidence: "high", id: "soic-14-16" },
  "SOIC-16": { value: "16", confidence: "high", id: "soic-14-16" },
  "SOP-14": { value: "16", confidence: "high", id: "soic-14-16" },
  "SOP-16": { value: "16", confidence: "high", id: "soic-14-16" },
  "HC-49S": { value: "THT", confidence: "high", id: "tht-crystal" },
  "HC-49U": { value: "THT", confidence: "high", id: "tht-crystal" },
  "HC-49SM": { value: "24", confidence: "medium", id: "hc49-smd" },
  "HC-49SMD": { value: "24", confidence: "medium", id: "hc49-smd" },
  "HC-49S-SMD": { value: "24", confidence: "medium", id: "hc49-smd" },
}

// Ordered pattern rules. Evaluated top-to-bottom after EXACT_RULES.
// Note: JLCPCB packages frequently use "_" as a separator (e.g. SOT-23-3_L2.9-W1.3),
// so token boundaries explicitly include "_" alongside spaces, commas, and parens.
export const PATTERN_RULES = [
  // 1. Through-hole (THT) packages — check before generic SMD/dimension rules
  {
    id: "tht-zh",
    type: "fixed",
    match: /(?:插件|弯插|直插|卧插|立插|穿孔)/,
    value: "THT",
    confidence: "high",
  },
  {
    id: "tht-keyword",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(plug-?in|through[\s-]?hole|tht|axial|radial|dip(?:-\d+)?|pdip-\d+|cdip-\d+|sip-\d+|zip-\d+|hdr-th|led-th)(?:$|[\s,:()_/-])/i,
    value: "THT",
    confidence: "high",
  },
  {
    id: "tht-kicad-header",
    type: "fixed",
    match: /^(?!.*\b(?:smd|smt)\b)(?!.*_(?:smd|smt)(?:_|$)).*(?:^|[\s,:(_/-])(pinheader|pinsocket|terminalblock)(?:$|[\s,:()_/-])/i,
    value: "THT",
    confidence: "high",
  },
  {
    id: "tht-to-do",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(to-92[a-z]?|to-126|to-220[a-z0-9-]*|to-247[a-z0-9-]*|to-251[a-z0-9-]*|to-262[a-z0-9-]*|to-3p|to-3|to-5|to-18|to-39|to-46|to-66|do-35|do-41|do-15|do-27|do-201[a-z]*|do-204[a-z]*|hc-49[su](?!m))(?:$|[\s,()_/-])/i,
    value: "THT",
    confidence: "high",
  },

  // 2. Connectors / headers listed only by pitch — explicitly unknown
  {
    id: "connector-pitch-only",
    type: "fixed",
    match: /^(?:(?:conn|hdr|fpc|ffc)[-_])?(?:smd|smt)(?:[,\s_-]+\d+x\d+p)?[,\s_-]*p\s*=\s*\d+(?:\.\d+)?(?:mm)?$/i,
    value: "",
    confidence: "unknown",
  },

  // 3. Electrolytic SMD cans with stated diameter, e.g. "SMD,D6.3xL7.7mm" or KiCad "CP_Elec_6.3x7.7"
  {
    id: "electrolytic-dl",
    type: "dimSingle",
    match: /(?:^|[\s,:(_/-])D(\d+(?:\.\d+)?)\s*[x×]\s*L\d+(?:\.\d+)?\s*(?:mm)?(?:$|[\s,:()_/-])/i,
    table: "electrolytic",
    confidence: "medium",
  },
  {
    id: "electrolytic-case",
    type: "dimSingle",
    match: /(?:^|[\s,:(_/-])(?:cap|elec|al[-_]?cap|cp[-_]?elec)[\w-]*[\s,_(-]+D?(\d+(?:\.\d+)?)\s*[x×]\s*L?\d+(?:\.\d+)?\s*(?:mm)?/i,
    table: "electrolytic",
    confidence: "medium",
  },

  // 4. Crystals & oscillators with 4-digit metric size code, e.g. "SMD3225-4P", "OSC-SMD_3225-4P"
  {
    id: "crystal-code",
    type: "dimPair",
    match: /(?:^|[\s,:(_/-])(?:smd|osc[-_]?smd|xtal[-_]?smd|cryst)[-_]?(\d{2})(\d{2})[-_]\d+p(?:in)?(?:$|[\s,()_/-])/i,
    table: "crystal",
    dimScale: 0.1,
    confidence: "medium",
  },
  {
    id: "crystal-mm",
    type: "dimPair",
    match: /(?:^|[\s,:(_/-])(?:osc|xtal|crystal|resonator).*?(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:mm)?/i,
    table: "crystal",
    dimScale: 1,
    confidence: "medium",
  },

  // 5. High-confidence standard chip passives (e.g. 0402, C0603, 0805_2012Metric, SMD,1206)
  {
    id: "chip-small",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:[rcfl]|cap|res|ind|led)?[-_]?(01005|0201|0402|0603|0805|1206|1210)(?:$|[\s,()_/-])/i,
    value: "8",
    confidence: "high",
  },
  {
    id: "chip-large",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:[rcfl]|cap|res|ind|led)?[-_]?(1806|1812|2010|2220|2512)(?:$|[\s,()_/-])/i,
    value: "12",
    confidence: "high",
  },

  // 6. Molded tantalum case codes (A/B -> 8mm, C/D/E -> 12mm)
  {
    id: "tantalum-ab",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:case[-_ ]?[ab](?:[-_ ]?(?:3216|3528))?|3216-18|3528-21)(?:$|[\s,()_/-])/i,
    value: "8",
    confidence: "high",
  },
  {
    id: "tantalum-cde",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:case[-_ ]?[cde](?:[-_ ]?(?:6032|7343))?|6032-28|7343-31|7343-43)(?:$|[\s,()_/-])/i,
    value: "12",
    confidence: "high",
  },

  // 7. Standard SOT / SOD / SC / DO-214 / DPAK / D2PAK families
  {
    id: "sot-23-family",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:t?sot-?(?:23|25|26|323|343|353|363|523|553|563|723|143)(?:-\d+[a-z]?)?|sc-?(?:59|70|74|88|89)(?:-\d+[a-z]?)?)(?:$|[\s,()_/-])/i,
    value: "8",
    confidence: "high",
  },
  {
    id: "sod-family",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:sod-?(?:123|323|523|723|923)[a-z]*|do-219ab|smf)(?:$|[\s,()_/-])/i,
    value: "8",
    confidence: "high",
  },
  {
    id: "sot-89-family",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])sot-?89(?:-\d+)?(?:$|[\s,()_/-])/i,
    value: "12",
    confidence: "high",
  },
  {
    id: "sot-223-family",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])sot-?223(?:-\d+)?(?:$|[\s,()_/-])/i,
    value: "12",
    confidence: "medium",
  },
  {
    id: "sma-smb-family",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:smaf?|smbf?|do-214a[ac])(?:$|[\s,()_/-])/i,
    value: "12",
    confidence: "high",
  },
  {
    id: "smc-family",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:smcf?|do-214ab)(?:$|[\s,()_/-])/i,
    value: "16",
    confidence: "high",
  },
  {
    id: "dpak-family",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:dpak|d-pak|to-252(?:-\d+[a-z]?)?)(?:$|[\s,()_/-])/i,
    value: "16",
    confidence: "high",
  },
  {
    id: "d2pak-family",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:d2pak|d²pak|ddpak|to-263(?:-\d+[a-z]?)?)(?:$|[\s,()_/-])/i,
    value: "24",
    confidence: "high",
  },
  {
    id: "d3pak-family",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:d3pak|to-268(?:-\d+[a-z]?)?)(?:$|[\s,()_/-])/i,
    value: "32",
    confidence: "high",
  },

  // 8. SOIC / SOP / MSOP / TSSOP / SSOP / QSOP
  {
    id: "soic-wide",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:h?soic|h?sop|so)-?(?:14|16|18|20|24|28|32)[-_]?(?:w|wide|300mil|7\.5(?:mm)?|10\.3(?:mm)?)(?:$|[\s,()_/-])/i,
    value: "24",
    confidence: "high",
  },
  {
    id: "soic-by-pins",
    type: "pinCount",
    match: /(?:^|[\s,:(_/-])(?:h?soic|h?sop|so)-?(\d+)(?:$|[\s,()_/-])/i,
    pins: [
      { maxPins: 8, value: "12", confidence: "high" },
      { maxPins: 16, value: "16", confidence: "high" },
      { maxPins: 32, value: "24", confidence: "high" },
      { maxPins: Infinity, value: "32", confidence: "medium" },
    ],
  },
  {
    id: "msop-vssop-by-pins",
    type: "pinCount",
    match: /(?:^|[\s,:(_/-])(?:h?msop|vssop|vsop|usop)-?(\d+)(?:$|[\s,()_/-])/i,
    pins: [
      { maxPins: 10, value: "12", confidence: "high" },
      { maxPins: 16, value: "12", confidence: "medium" },
      { maxPins: Infinity, value: "16", confidence: "medium" },
    ],
  },
  {
    id: "tssop-ssop-by-pins",
    type: "pinCount",
    match: /(?:^|[\s,:(_/-])(?:h?tssop|h?ssop|qsop|tsop)-?(\d+)(?:$|[\s,()_/-])/i,
    pins: [
      { maxPins: 8, value: "12", confidence: "high" },
      { maxPins: 16, value: "12", confidence: "medium" },
      { maxPins: 28, value: "16", confidence: "medium" },
      { maxPins: 56, value: "24", confidence: "medium" },
      { maxPins: Infinity, value: "32", confidence: "medium" },
    ],
  },

  // 9. QFN / DFN / LGA / SON / WLCSP with explicit body dimensions (medium confidence)
  {
    id: "qfn-dfn-dims",
    type: "dimPair",
    match: /(?:^|[\s,:(_/-])(?:[a-z]{0,2}qfn|[a-z]{0,2}dfn|lga|[a-z]?son|wlcsp|csp|powerpak)(?:$|[\s,()_/-]).*?(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i,
    table: "qfn",
    dimScale: 1,
    confidence: "medium",
  },
  // PowerDFN / PDFN5x6 shorthand (e.g. PDFN5x6-8L, DFN5x6)
  {
    id: "pdfn-dims",
    type: "dimPair",
    match: /(?:^|[\s,:(_/-])(?:pdfn|dfn|qfn)(\d+(?:\.\d+)?)[x×](\d+(?:\.\d+)?)/i,
    table: "qfn",
    dimScale: 1,
    confidence: "medium",
  },

  // 10. QFP (LQFP, TQFP, PQFP, MQFP, VQFP) — check dimensions first, then pin count
  {
    id: "qfp-dims",
    type: "dimPair",
    match: /(?:^|[\s,:(_/-])[ltpmvh]?qfp(?:$|[\s,()_/-]).*?(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i,
    table: "qfp",
    dimScale: 1,
    confidence: "medium",
  },
  {
    id: "qfp-by-pins",
    type: "pinCount",
    match: /(?:^|[\s,:(_/-])[ltpmvh]?qfp-?(\d+)(?:$|[\s,()_/-])/i,
    pins: [
      { maxPins: 48, value: "16", confidence: "medium" },
      { maxPins: 64, value: "24", confidence: "medium" },
      { maxPins: Infinity, value: "Tray", confidence: "medium" },
    ],
  },

  // 11. BGA (FBGA, LFBGA, TFBGA, VFBGA, PBGA, UFBGA, CABGA, CTBGA)
  {
    id: "bga-dims",
    type: "dimPair",
    match: /(?:^|[\s,:(_/-])[a-z]{0,3}bga(?:$|[\s,()_/-]).*?(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i,
    table: "bga",
    dimScale: 1,
    confidence: "medium",
  },
  {
    id: "bga-by-pins",
    type: "pinCount",
    match: /(?:^|[\s,:(_/-])[a-z]{0,3}bga-?(\d+)(?:$|[\s,()_/-])/i,
    pins: [
      { maxPins: 36, value: "12", confidence: "low" },
      { maxPins: 80, value: "16", confidence: "low" },
      { maxPins: Infinity, value: "Tray", confidence: "medium" },
    ],
  },

  // 12. SMD Inductors with stated dimensions, e.g. "IND-SMD_L4.0-W4.0"
  {
    id: "inductor-lw",
    type: "dimPair",
    match: /(?:^|[\s,:(_/-])ind[-_]?smd[^0-9]*L(\d+(?:\.\d+)?)[-_\s]*W(\d+(?:\.\d+)?)/i,
    table: "inductor",
    dimScale: 1,
    confidence: "medium",
  },
  {
    id: "inductor-dims",
    type: "dimPair",
    match: /(?:^|[\s,:(_/-])(?:ind|choke|cdrh|nrs|srn|srr)[^0-9]{0,12}(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:mm)?/i,
    table: "inductor",
    dimScale: 1,
    confidence: "medium",
  },

  // 13. Low-confidence guesses (leave dropdown empty, show "possibly N mm")
  {
    id: "qfn-dfn-pins-only",
    type: "pinCount",
    match: /(?:^|[\s,:(_/-])(?:[a-z]{0,2}qfn|[a-z]{0,2}dfn|lga|[a-z]?son)-?(\d+)(?:$|[\s,()_/-])/i,
    pins: [
      { maxPins: 8, value: "8", confidence: "low" },
      { maxPins: 32, value: "12", confidence: "low" },
      { maxPins: 56, value: "16", confidence: "low" },
      { maxPins: Infinity, value: "24", confidence: "low" },
    ],
  },
  {
    id: "generic-smd-dims",
    type: "dimPair",
    match: /(?:^|[\s,:(_/-])(?:smd|smt)[,\s_-]+(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:mm)?(?:$|[\s,()_/-])/i,
    table: "genericSmd",
    dimScale: 1,
    confidence: "low",
  },
  {
    id: "bare-family-soic",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:soic|sop)(?:$|[\s,()_/-])/i,
    value: "16",
    confidence: "low",
  },
  {
    id: "bare-family-tssop",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:tssop|ssop|qsop)(?:$|[\s,()_/-])/i,
    value: "12",
    confidence: "low",
  },
  {
    id: "bare-family-qfn",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])(?:qfn|dfn|lga|son)(?:$|[\s,()_/-])/i,
    value: "12",
    confidence: "low",
  },
  {
    id: "bare-family-bga",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])[a-z]{0,3}bga(?:$|[\s,()_/-])/i,
    value: "Tray",
    confidence: "medium",
  },
  {
    id: "bare-family-qfp",
    type: "fixed",
    match: /(?:^|[\s,:(_/-])[ltpmvh]?qfp(?:$|[\s,()_/-])/i,
    value: "Tray",
    confidence: "medium",
  },
]
