#!/usr/bin/env node
// Imports car wash establishments from the Receita Federal open CNPJ data as UNCLAIMED profiles.
//
// Usage:
//   node prisma/scripts/import-receita.mjs --uf MG --city "BELO HORIZONTE" [--month 2026-11] [--dry-run]
//        [--no-download] [--cache-dir <dir>] [--allow-remote]
//
// Files are downloaded to ~/.cache/reservajato/receita/<YYYY-MM>/ (outside the repo) and read as zip streams
// (no extraction to disk). The company legal name (razao social) is never read or stored.
import { spawnSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, open, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createInflateRaw } from "node:zlib";
import { PrismaClient } from "@prisma/client";

const WEBDAV_BASE = "https://arquivos.receitafederal.gov.br/public.php/webdav";
const WEBDAV_USER = "YggdBLfdninEJX9:"; // public share token, empty password
const MAIN_CNAE = "4520005";
const NAME_KEYWORDS = /lava|lavagem|estetica|estética|wash|polimento|lava-rapido|lava jato/i;
const RESERVED_SLUGS = new Set(["api", "dashboard", "entrar", "cadastro", "l", "admin", "ativar", "remover"]);
const TZ_BY_UF = {
  AC: "America/Rio_Branco",
  AM: "America/Manaus",
  RO: "America/Porto_Velho",
  RR: "America/Boa_Vista",
  MT: "America/Cuiaba",
  MS: "America/Campo_Grande",
};

function parseArgs(argv) {
  const args = { dryRun: false, download: true, allowRemote: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--no-download") args.download = false;
    else if (arg === "--allow-remote") args.allowRemote = true;
    else if (["--uf", "--city", "--month", "--cache-dir"].includes(arg)) args[arg.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = argv[++i];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!args.uf) throw new Error("--uf is required (e.g. --uf MG)");
  args.uf = args.uf.toUpperCase();
  return args;
}

const strip = (value) => value.normalize("NFD").replace(/[̀-ͯ]/g, "");
const normalize = (value) => strip(value).toLowerCase().trim();

function titleCase(value) {
  const small = new Set(["de", "da", "do", "das", "dos", "e", "em", "a", "o"]);
  return value
    .toLowerCase()
    .split(/(\s+)/)
    .map((part, index, parts) => {
      if (!part.trim()) return part;
      const isFirst = parts.slice(0, index).every((p) => !p.trim());
      if (!isFirst && small.has(part)) return part;
      return part.replace(/(^|[-/(])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function slugify(value) {
  return strip(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}

/** Splits one CSV line (';' separated, '"' quoted, '""' escapes). */
function parseLine(line) {
  const fields = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else quoted = false;
      } else current += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ";") {
      fields.push(current);
      current = "";
    } else current += ch;
  }
  fields.push(current);
  return fields;
}

// ---- zip reading (single-entry deflate archives, zip64 aware) ----

async function readZipEntry(path) {
  const handle = await open(path, "r");
  try {
    const { size } = await handle.stat();
    const tailLength = Math.min(size, 70 * 1024);
    const tail = Buffer.alloc(tailLength);
    await handle.read(tail, 0, tailLength, size - tailLength);
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) throw new Error(`Not a zip file: ${path}`);
    let cdOffset = tail.readUInt32LE(eocd + 16);
    if (cdOffset === 0xffffffff) {
      const loc = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x06, 0x07]));
      const z64Offset = Number(tail.readBigUInt64LE(loc + 8));
      const z64 = Buffer.alloc(56);
      await handle.read(z64, 0, 56, z64Offset);
      cdOffset = Number(z64.readBigUInt64LE(48));
    }
    const cd = Buffer.alloc(46 + 1024);
    await handle.read(cd, 0, cd.length, cdOffset);
    if (cd.readUInt32LE(0) !== 0x02014b50) throw new Error(`Bad central directory: ${path}`);
    const method = cd.readUInt16LE(10);
    let compressedSize = cd.readUInt32LE(20);
    let localOffset = cd.readUInt32LE(42);
    const nameLength = cd.readUInt16LE(28);
    const extraLength = cd.readUInt16LE(30);
    const uncompressed = cd.readUInt32LE(24);
    const extra = cd.subarray(46 + nameLength, 46 + nameLength + extraLength);
    if (compressedSize === 0xffffffff || localOffset === 0xffffffff || uncompressed === 0xffffffff) {
      for (let p = 0; p + 4 <= extra.length; ) {
        const id = extra.readUInt16LE(p);
        const len = extra.readUInt16LE(p + 2);
        if (id === 1) {
          let q = p + 4;
          if (uncompressed === 0xffffffff) q += 8;
          if (compressedSize === 0xffffffff) {
            compressedSize = Number(extra.readBigUInt64LE(q));
            q += 8;
          }
          if (localOffset === 0xffffffff) localOffset = Number(extra.readBigUInt64LE(q));
        }
        p += 4 + len;
      }
    }
    const local = Buffer.alloc(30);
    await handle.read(local, 0, 30, localOffset);
    const dataStart = localOffset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
    return { method, dataStart, compressedSize };
  } finally {
    await handle.close();
  }
}

/** Async iterator over the decoded (latin1) lines of the single file inside a zip. */
async function* zipLines(path) {
  const { method, dataStart, compressedSize } = await readZipEntry(path);
  let stream = createReadStream(path, { start: dataStart, end: dataStart + compressedSize - 1 });
  if (method === 8) stream = stream.pipe(createInflateRaw());
  else if (method !== 0) throw new Error(`Unsupported zip method ${method}`);
  stream.setEncoding("latin1");
  yield* createInterface({ input: stream, crlfDelay: Infinity });
}

// ---- download ----

function curl(args) {
  const result = spawnSync("curl", ["-sS", "-f", "-u", WEBDAV_USER, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`curl failed: ${result.stderr}`);
  return result.stdout;
}

function latestRemoteMonth() {
  const xml = curl(["-X", "PROPFIND", "-H", "Depth: 1", `${WEBDAV_BASE}/`]);
  const months = [...xml.matchAll(/webdav\/(\d{4}-\d{2})\//g)].map((m) => m[1]);
  return [...new Set(months)].sort().at(-1);
}

function download(month, dir, names) {
  for (const name of names) {
    console.log(`downloading ${month}/${name}`);
    const result = spawnSync("curl", ["-sS", "-f", "-C", "-", "-u", WEBDAV_USER, "-o", join(dir, name), `${WEBDAV_BASE}/${month}/${name}`], { stdio: "inherit" });
    // curl exits 33 when resuming a file that is already complete.
    if (result.status !== 0 && result.status !== 33) throw new Error(`download failed for ${name}`);
  }
}

// ---- import ----

function toRecord(fields, cityName) {
  const [basic, order, check] = fields;
  const cnpj = `${basic}${order}${check}`.replace(/\D/g, "");
  const neighborhood = titleCase(fields[17] ?? "");
  const fantasy = titleCase((fields[4] ?? "").trim());
  const name = fantasy || (neighborhood ? `Lava-jato ${neighborhood}` : "Lava-jato");
  const street = titleCase(`${fields[13] ?? ""} ${fields[14] ?? ""}`.trim());
  const number = (fields[15] ?? "").trim();
  const addressLine = street ? `${street}${number ? `, ${number.toUpperCase() === "S/N" ? "s/n" : number}` : ""}` : null;
  const phoneDigits = `${fields[21] ?? ""}${fields[22] ?? ""}`.replace(/\D/g, "");
  const email = (fields[27] ?? "").trim().toLowerCase();
  return {
    cnpj,
    name,
    neighborhood: neighborhood || null,
    addressLine,
    city: cityName,
    state: (fields[19] ?? "").trim().toUpperCase(),
    officialPhone: /^\d{10,11}$/.test(phoneDigits) ? phoneDigits : null,
    officialEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.dryRun && !args.allowRemote) {
    const url = process.env.DATABASE_URL ?? "";
    if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url) && url) {
      throw new Error("Refusing to write to a non-local database (pass --allow-remote to override).");
    }
  }
  const month = args.month ?? (args.download ? latestRemoteMonth() : undefined);
  const baseDir = args.cacheDir ?? join(homedir(), ".cache", "reservajato", "receita");
  let dir;
  if (month) dir = join(baseDir, month);
  else {
    const months = (await readdir(baseDir)).filter((n) => /^\d{4}-\d{2}$/.test(n)).sort();
    dir = join(baseDir, months.at(-1));
  }
  await mkdir(dir, { recursive: true });
  const names = ["Municipios.zip", ...Array.from({ length: 10 }, (_, i) => `Estabelecimentos${i}.zip`)];
  if (args.download) download(month, dir, names);
  console.log(`source directory: ${dir}`);

  // Resolve the city code (column 20 uses the Receita municipality code).
  let cityCode = null;
  let cityName = null;
  if (args.city) {
    for await (const line of zipLines(join(dir, "Municipios.zip"))) {
      const [code, description] = parseLine(line);
      if (normalize(description ?? "") === normalize(args.city)) {
        cityCode = code;
        cityName = titleCase(description);
      }
    }
    if (!cityCode) throw new Error(`City not found in Municipios.zip: ${args.city}`);
  }

  const cityNames = new Map();
  if (!args.city) {
    for await (const line of zipLines(join(dir, "Municipios.zip"))) {
      const [code, description] = parseLine(line);
      cityNames.set(code, titleCase(description ?? ""));
    }
  }

  const records = new Map();
  let scanned = 0;
  const breakdown = { activeInScope: 0, mainCnae: 0, secondaryCnaeWithKeyword: 0, noFantasyName: 0 };
  const files = (await readdir(dir)).filter((f) => /^Estabelecimentos\d+\.zip$/.test(f)).sort();
  if (files.length === 0) throw new Error("No Estabelecimentos*.zip files found");
  for (const file of files) {
    console.log(`reading ${file}`);
    for await (const line of zipLines(join(dir, file))) {
      scanned++;
      const fields = parseLine(line);
      if (fields[19] !== args.uf) continue;
      if (cityCode && fields[20] !== cityCode) continue;
      if (fields[5] !== "02") continue;
      const main = (fields[11] ?? "").replace(/\D/g, "") === MAIN_CNAE;
      const secondary = (fields[12] ?? "").split(",").some((code) => code.trim() === MAIN_CNAE);
      const fantasyName = fields[4] ?? "";
      if (!(main || (secondary && NAME_KEYWORDS.test(fantasyName)))) continue;
      breakdown.activeInScope++;
      if (main) breakdown.mainCnae++;
      else breakdown.secondaryCnaeWithKeyword++;
      if (!fantasyName.trim()) breakdown.noFantasyName++;
      const record = toRecord(fields, cityName ?? cityNames.get(fields[20]) ?? "");
      if (record.cnpj.length === 14) records.set(record.cnpj, record);
    }
  }
  console.log(`scanned ${scanned} establishments; ${records.size} match the filters`);
  console.log(`breakdown (active only, before CNPJ dedup): ${JSON.stringify(breakdown)}`);

  if (args.dryRun) {
    console.log("dry run: nothing written. Examples:");
    for (const record of [...records.values()].slice(0, 5)) {
      console.log(JSON.stringify({ ...record, officialPhone: record.officialPhone ? `***${record.officialPhone.slice(-2)}` : null, officialEmail: record.officialEmail ? "***" : null }));
    }
    const withPhone = [...records.values()].filter((r) => r.officialPhone).length;
    const withEmail = [...records.values()].filter((r) => r.officialEmail).length;
    console.log(`with official phone: ${withPhone}; with official email: ${withEmail}`);
    return;
  }

  const db = new PrismaClient();
  try {
    const now = new Date();
    const existing = await db.carWash.findMany({
      where: { source: "receita", sourceId: { in: [...records.keys()] } },
      select: { id: true, sourceId: true, status: true },
    });
    const existingByCnpj = new Map(existing.map((row) => [row.sourceId, row]));
    const takenSlugs = new Set((await db.carWash.findMany({ select: { slug: true } })).map((row) => row.slug));
    const uniqueSlug = (name, neighborhood) => {
      const base = slugify([name, neighborhood].filter(Boolean).join(" ")) || "lava-jato";
      let slug = RESERVED_SLUGS.has(base) ? `${base}-1` : base;
      for (let n = 2; takenSlugs.has(slug); n++) slug = `${base}-${n}`;
      takenSlugs.add(slug);
      return slug;
    };

    const counts = { created: 0, updated: 0, skippedRemoved: 0, removed: 0, flaggedInactive: 0 };
    const toCreate = [];
    for (const record of records.values()) {
      const found = existingByCnpj.get(record.cnpj);
      const contact = { officialPhone: record.officialPhone, officialEmail: record.officialEmail };
      if (!found) {
        toCreate.push({
          slug: uniqueSlug(record.name, record.neighborhood),
          name: record.name,
          ownerWhatsapp: "",
          addressLine: record.addressLine,
          neighborhood: record.neighborhood,
          city: record.city,
          state: record.state,
          timezone: TZ_BY_UF[record.state] ?? "America/Sao_Paulo",
          status: "UNCLAIMED",
          source: "receita",
          sourceId: record.cnpj,
          cnpj: record.cnpj,
          importedAt: now,
          ...contact,
        });
      } else if (found.status === "REMOVED") {
        counts.skippedRemoved++; // removed profiles never come back
      } else if (found.status === "UNCLAIMED") {
        await db.carWash.update({
          where: { id: found.id },
          data: { addressLine: record.addressLine, neighborhood: record.neighborhood, city: record.city, state: record.state, importedAt: now, sourceInactiveAt: null, ...contact },
        });
        counts.updated++;
      } else {
        // ACTIVE / CLAIM_PENDING: the owner may have edited the profile; only refresh private contact data.
        await db.carWash.update({ where: { id: found.id }, data: { importedAt: now, sourceInactiveAt: null, ...contact } });
        counts.updated++;
      }
    }
    for (let i = 0; i < toCreate.length; i += 500) {
      const result = await db.carWash.createMany({ data: toCreate.slice(i, i + 500), skipDuplicates: true });
      counts.created += result.count;
    }

    // CNPJs of the same scope that are no longer active/matching in this month's data.
    const scope = { source: "receita", state: args.uf, ...(cityName ? { city: cityName } : {}) };
    const gone = await db.carWash.findMany({
      where: { ...scope, sourceId: { notIn: [...records.keys()] }, status: { not: "REMOVED" } },
      select: { id: true, status: true },
    });
    for (const row of gone) {
      if (row.status === "UNCLAIMED") {
        await db.carWash.update({ where: { id: row.id }, data: { status: "REMOVED", sourceInactiveAt: now } });
        counts.removed++;
      } else {
        await db.carWash.update({ where: { id: row.id }, data: { sourceInactiveAt: now } });
        counts.flaggedInactive++;
      }
    }
    console.log(JSON.stringify(counts));
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
