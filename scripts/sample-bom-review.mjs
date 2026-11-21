#!/usr/bin/env node
/**
 * Generate a stratified ~100-part CSV checklist for pre-launch datasheet verification.
 *
 * Usage:
 *   node scripts/sample-bom-review.mjs --dir ./parts-db --out ./bom-review-100.csv
 */

import fs from "node:fs"
import path from "node:path"
import { classifyPackage } from "../src/bomClassifier.js"

function parseArgs(argv) {
  const args = { dir: "./parts-db", out: "./bom-review-100.csv", count: 100, seed: 42 }
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i]
    const v = argv[i + 1]
    if (k === "--dir" && v) { args.dir = v; i++ }
    else if (k === "--out" && v) { args.out = v; i++ }
    else if (k === "--count" && v) { args.count = Number(v); i++ }
    else if (k === "--seed" && v) { args.seed = Number(v); i++ }
  }
  return args
}

// Deterministic PRNG (mulberry32) so the review sheet is reproducible
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function csvCell(val) {
  const s = String(val ?? "")
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function bucketFor(cls) {
  if (cls.value === "THT") return "tht"
  if (cls.value === "Tray") return "tray"
  return cls.confidence
}

const args = parseArgs(process.argv)
const rand = mulberry32(args.seed)

const packages = JSON.parse(fs.readFileSync(path.join(args.dir, "packages.json"), "utf8"))
const mfrDir = path.join(args.dir, "mfr")
const shardFiles = fs.readdirSync(mfrDir).filter((f) => f.endsWith(".tsv"))
shuffle(shardFiles, rand)

// Collect one representative example per distinct package string (up to ~5k packages)
// so the hand-check covers diverse package families rather than 40 identical 0603 parts.
const byPkg = new Map()
for (const file of shardFiles) {
  const lines = fs.readFileSync(path.join(mfrDir, file), "utf8").split("\n")
  for (const line of lines) {
    if (!line) continue
    const [mfr, pkgIdxStr, lcscDigits] = line.split("\t")
    const pkgIdx = Number(pkgIdxStr)
    const pkg = packages[pkgIdx] || ""
    if (!pkg || byPkg.has(pkg)) continue
    byPkg.set(pkg, { mfr, lcsc: lcscDigits ? `C${lcscDigits}` : "", pkg })
  }
  if (byPkg.size >= 5000) break
}

const pools = { high: [], medium: [], low: [], tray: [], tht: [], unknown: [] }
for (const rec of byPkg.values()) {
  const cls = classifyPackage(rec.pkg)
  const bucket = bucketFor(cls)
  if (pools[bucket]) pools[bucket].push({ ...rec, cls, bucket })
}

const quotas = {
  high: Math.round(args.count * 0.25),
  medium: Math.round(args.count * 0.35),
  low: Math.round(args.count * 0.15),
  tray: Math.round(args.count * 0.10),
  tht: Math.round(args.count * 0.05),
  unknown: Math.round(args.count * 0.10),
}

const picked = []
for (const [bucket, quota] of Object.entries(quotas)) {
  const pool = shuffle(pools[bucket], rand)
  picked.push(...pool.slice(0, quota))
}

const header = [
  "Bucket",
  "LCSC",
  "MFR.Part",
  "Package",
  "Predicted",
  "Confidence",
  "Guess",
  "RuleID",
  "DatasheetWidth",
  "Match?",
]

const csvLines = [header.join(",")]
for (const item of picked) {
  csvLines.push(
    [
      item.bucket,
      item.lcsc,
      item.mfr,
      item.pkg,
      item.cls.value,
      item.cls.confidence,
      item.cls.guess || "",
      item.cls.ruleId || "",
      "",
      "",
    ]
      .map(csvCell)
      .join(","),
  )
}

fs.writeFileSync(args.out, `${csvLines.join("\n")}\n`, "utf8")
console.log(`Wrote ${picked.length} sampled parts to ${args.out}`)
for (const [bucket, pool] of Object.entries(pools)) {
  const n = picked.filter((p) => p.bucket === bucket).length
  console.log(`  ${bucket.padEnd(8)} picked ${String(n).padStart(3)} (from ${pool.length} distinct packages)`)
}
