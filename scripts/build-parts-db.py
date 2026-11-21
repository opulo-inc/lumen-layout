#!/usr/bin/env python3
"""Build static sharded lookup assets from Bouni's daily JLCPCB SQLite database.

Downloads parts-fts5.db.zip.001..NNN from bouni.github.io/kicad-jlcpcb-tools
(or reads a local SQLite file via --db) and emits:
  <out>/manifest.json
  <out>/packages.json
  <out>/mfr/<prefix>.tsv   (sorted by normalized MFR.Part: MFR<tab>pkgIdx<tab>lcscDigits)
  <out>/lcsc/<bucket>.tsv  (sorted by numeric LCSC id:     lcscDigits<tab>pkgIdx)
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import tempfile
import urllib.request
import zipfile

BASE_URL = "https://bouni.github.io/kicad-jlcpcb-tools"
WS_RE = re.compile(r"\s+")
NON_ALNUM_RE = re.compile(r"[^0-9A-Z]")
LCSC_RE = re.compile(r"^C(\d+)$", re.IGNORECASE)


def normalize_mfr(raw: str | None) -> str:
    if not raw:
        return ""
    return WS_RE.sub("", raw.strip().upper())


def parse_lcsc_digits(raw: str | None) -> int | None:
    if not raw:
        return None
    m = LCSC_RE.match(raw.strip())
    return int(m.group(1)) if m else None


def parse_stock(raw) -> int:
    if raw is None:
        return 0
    try:
        return int(str(raw).strip() or "0")
    except ValueError:
        return 0


def mfr_prefix2(norm_mfr: str) -> str:
    alnum = NON_ALNUM_RE.sub("", norm_mfr)
    return "__" if len(alnum) < 2 else alnum[:2]


def mfr_shard_key(norm_mfr: str, split_prefixes: set[str]) -> str:
    alnum = NON_ALNUM_RE.sub("", norm_mfr)
    if len(alnum) < 2:
        return "__"
    p2 = alnum[:2]
    if p2 in split_prefixes:
        return alnum[:3] if len(alnum) >= 3 else f"{p2}_"
    return p2


def download_url(url: str, dest: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "lumen-layout-parts-builder/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp, open(dest, "wb") as out:
        shutil.copyfileobj(resp, out, length=1024 * 1024)


def download_and_extract_db(work_dir: Path, base_url: str) -> Path:
    count_path = work_dir / "chunk_num_fts5.txt"
    download_url(f"{base_url}/chunk_num_fts5.txt", count_path)
    chunk_count = int(count_path.read_text(encoding="utf-8").strip())
    print(f"Downloading {chunk_count} chunks from {base_url}...")

    combined_zip = work_dir / "parts-fts5.db.zip"
    with open(combined_zip, "wb") as out:
        for i in range(1, chunk_count + 1):
            chunk_name = f"parts-fts5.db.zip.{i:03d}"
            chunk_path = work_dir / chunk_name
            print(f"  [{i}/{chunk_count}] {chunk_name}")
            download_url(f"{base_url}/{chunk_name}", chunk_path)
            with open(chunk_path, "rb") as src:
                shutil.copyfileobj(src, out, length=1024 * 1024)
            chunk_path.unlink()

    print("Extracting SQLite database...")
    with zipfile.ZipFile(combined_zip, "r") as zf:
        db_members = [m for m in zf.namelist() if m.endswith(".db")]
        if not db_members:
            raise RuntimeError("No .db file found inside parts-fts5.db.zip")
        zf.extract(db_members[0], work_dir)
        db_path = work_dir / db_members[0]
    combined_zip.unlink()
    return db_path


def build_shards(
    db_path: Path,
    out_dir: Path,
    *,
    lcsc_shards: int = 512,
    split_threshold: int = 25000,
    in_stock_only: bool = False,
) -> dict:
    if out_dir.exists():
        shutil.rmtree(out_dir)
    mfr_dir = out_dir / "mfr"
    lcsc_dir = out_dir / "lcsc"
    mfr_dir.mkdir(parents=True, exist_ok=True)
    lcsc_dir.mkdir(parents=True, exist_ok=True)

    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    cur = con.cursor()

    # Pass 1: count package frequencies so common packages get short indices,
    # and collect LCSC -> package entries.
    pkg_counts: Counter[str] = Counter()
    lcsc_raw: list[list[tuple[int, str]]] = [[] for _ in range(lcsc_shards)]
    total_rows = 0

    query = 'SELECT "LCSC Part", "MFR.Part", "Package", "Stock" FROM parts'
    print("Pass 1: scanning packages and LCSC index...")
    for lcsc_str, mfr_str, pkg_str, stock_val in cur.execute(query):
        stock = parse_stock(stock_val)
        if in_stock_only and stock <= 0:
            continue
        pkg = (pkg_str or "").strip()
        pkg_counts[pkg] += 1
        total_rows += 1
        lcsc_num = parse_lcsc_digits(lcsc_str)
        if lcsc_num is not None:
            lcsc_raw[lcsc_num % lcsc_shards].append((lcsc_num, pkg))

    # Build packages table (index 0 is most frequent; always keep "" if present)
    packages = [pkg for pkg, _ in pkg_counts.most_common()]
    pkg_to_id = {pkg: idx for idx, pkg in enumerate(packages)}

    print(f"  {total_rows:,} parts, {len(packages):,} unique package strings")
    print(f"Writing {lcsc_shards} LCSC shards...")
    lcsc_files_written = 0
    for bucket_idx, rows in enumerate(lcsc_raw):
        if not rows:
            continue
        rows.sort(key=lambda r: r[0])
        # Deduplicate numeric LCSC id, keeping the last/non-empty entry
        out_lines = []
        prev_id = -1
        for lcsc_num, pkg in rows:
            pkg_id = pkg_to_id[pkg]
            if lcsc_num == prev_id:
                if pkg:
                    out_lines[-1] = f"{lcsc_num}\t{pkg_id}\n"
            else:
                out_lines.append(f"{lcsc_num}\t{pkg_id}\n")
                prev_id = lcsc_num
        (lcsc_dir / f"{bucket_idx:03d}.tsv").write_text("".join(out_lines), encoding="utf-8")
        lcsc_files_written += 1
    lcsc_raw.clear()

    # Pass 2: deduplicate MFR.Part preferring non-empty package, then highest stock.
    print("Pass 2: building deduplicated MFR index...")
    # Map norm_mfr -> (has_pkg, stock, pkg_id, lcsc_num_or_0)
    mfr_best: dict[str, tuple[int, int, int, int]] = {}
    for lcsc_str, mfr_str, pkg_str, stock_val in cur.execute(query):
        stock = parse_stock(stock_val)
        if in_stock_only and stock <= 0:
            continue
        norm = normalize_mfr(mfr_str)
        if not norm:
            continue
        # Strip tabs/newlines defensively so TSV format never breaks
        if "\t" in norm or "\n" in norm or "\r" in norm:
            norm = norm.replace("\t", "").replace("\n", "").replace("\r", "")
            if not norm:
                continue
        pkg = (pkg_str or "").strip()
        pkg_id = pkg_to_id[pkg]
        has_pkg = 1 if pkg else 0
        lcsc_num = parse_lcsc_digits(lcsc_str) or 0
        prev = mfr_best.get(norm)
        if prev is None or (has_pkg, stock) > (prev[0], prev[1]):
            mfr_best[norm] = (has_pkg, stock, pkg_id, lcsc_num)
    con.close()

    # Determine which 2-char prefixes exceed split_threshold
    p2_counts: Counter[str] = Counter()
    for norm in mfr_best:
        p2_counts[mfr_prefix2(norm)] += 1
    split_prefixes = sorted(
        p2 for p2, count in p2_counts.items() if p2 != "__" and count > split_threshold
    )
    split_set = set(split_prefixes)

    print(
        f"  {len(mfr_best):,} unique MFR numbers, "
        f"{len(split_prefixes)} hot 2-char prefixes split into 3-char shards"
    )

    mfr_buckets: dict[str, list[tuple[str, int, int]]] = defaultdict(list)
    for norm, (_, _, pkg_id, lcsc_num) in mfr_best.items():
        shard = mfr_shard_key(norm, split_set)
        mfr_buckets[shard].append((norm, pkg_id, lcsc_num))
    mfr_best.clear()

    max_shard_rows = 0
    for shard, rows in mfr_buckets.items():
        rows.sort(key=lambda r: r[0])
        if len(rows) > max_shard_rows:
            max_shard_rows = len(rows)
        text = "".join(
            f"{norm}\t{pkg_id}\t{lcsc_num if lcsc_num else ''}\n"
            for norm, pkg_id, lcsc_num in rows
        )
        (mfr_dir / f"p_{shard}.tsv").write_text(text, encoding="utf-8")

    (out_dir / "packages.json").write_text(
        json.dumps(packages, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    manifest = {
        "version": 1,
        "builtAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "inStockOnly": in_stock_only,
        "totalParts": total_rows,
        "uniquePackages": len(packages),
        "lcscShards": lcsc_shards,
        "mfrShardCount": len(mfr_buckets),
        "splitPrefixes": split_prefixes,
    }
    (out_dir / "manifest.json").write_text(
        json.dumps(manifest, separators=(",", ":")),
        encoding="utf-8",
    )

    total_bytes = sum(p.stat().st_size for p in out_dir.rglob("*") if p.is_file())
    print(
        f"Done: {len(mfr_buckets)} MFR shards (max {max_shard_rows:,} rows), "
        f"{lcsc_files_written} LCSC shards, {total_bytes / (1024 * 1024):.1f} MB uncompressed."
    )
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, help="Local parts-fts5.db path (skips download)")
    parser.add_argument("--out", type=Path, required=True, help="Output directory for shards")
    parser.add_argument("--base-url", default=BASE_URL, help="Base URL for Bouni DB chunks")
    parser.add_argument("--lcsc-shards", type=int, default=512, help="Number of LCSC shards")
    parser.add_argument(
        "--split-threshold",
        type=int,
        default=25000,
        help="Split 2-char MFR buckets larger than this into 3-char shards",
    )
    parser.add_argument(
        "--in-stock-only",
        action="store_true",
        help="Only include parts with Stock > 0",
    )
    args = parser.parse_args()

    if args.db:
        build_shards(
            args.db,
            args.out,
            lcsc_shards=args.lcsc_shards,
            split_threshold=args.split_threshold,
            in_stock_only=args.in_stock_only,
        )
        return

    with tempfile.TemporaryDirectory(prefix="jlcpcb-db-") as tmp:
        db_path = download_and_extract_db(Path(tmp), args.base_url)
        build_shards(
            db_path,
            args.out,
            lcsc_shards=args.lcsc_shards,
            split_threshold=args.split_threshold,
            in_stock_only=args.in_stock_only,
        )


if __name__ == "__main__":
    main()
