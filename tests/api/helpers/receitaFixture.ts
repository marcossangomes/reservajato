/**
 * Fake Receita Federal open CNPJ files for prisma/scripts/import-receita.mjs (US18.1, US18.2, US18.12).
 *
 * Builds tiny single-entry zip archives (stored, no compression) in a temp folder with the same
 * layout the script reads, then runs the script against the reservajato_test database with
 * --no-download, so no network access and no real registry data are needed.
 */
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";

export const FIXTURE_MONTH = "2026-11";
export const BH_CODE = "4123";
export const BH_NAME = "BELO HORIZONTE";
export const CAR_WASH_CNAE = "4520005";

export interface EstablishmentFixture {
  /** 14 digits. */
  cnpj: string;
  fantasyName: string;
  /** "02" = active; anything else (e.g. "08" = closed) must be ignored. */
  registrationStatus?: string;
  mainCnae?: string;
  secondaryCnaes?: string[];
  neighborhood?: string;
  ddd?: string;
  phone?: string;
  email?: string;
}

/** One single-entry zip (method 0 = stored) holding `content` encoded as latin1. */
function storedZip(entryName: string, content: string): Buffer {
  const data = Buffer.from(content, "latin1");
  const name = Buffer.from(entryName, "utf8");
  const crc = crc32(data);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4); // version needed
  local.writeUInt16LE(0, 6); // flags
  local.writeUInt16LE(0, 8); // method: stored
  local.writeUInt32LE(0, 10); // time/date
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4); // version made by
  central.writeUInt16LE(20, 6); // version needed
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10); // method
  central.writeUInt32LE(0, 12);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt16LE(0, 30); // extra
  central.writeUInt16LE(0, 32); // comment
  central.writeUInt16LE(0, 34); // disk
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(0, 42); // local header offset

  const centralOffset = local.length + name.length + data.length;
  const centralSize = central.length + name.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(centralOffset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([local, name, data, central, name, end]);
}

const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;

/** One ';'-separated line with the Receita "Estabelecimentos" column layout (30 columns). */
function establishmentLine(fixture: EstablishmentFixture): string {
  const fields = Array.from({ length: 30 }, () => "");
  fields[0] = fixture.cnpj.slice(0, 8);
  fields[1] = fixture.cnpj.slice(8, 12);
  fields[2] = fixture.cnpj.slice(12, 14);
  fields[3] = "1";
  fields[4] = fixture.fantasyName;
  fields[5] = fixture.registrationStatus ?? "02";
  fields[11] = fixture.mainCnae ?? CAR_WASH_CNAE;
  fields[12] = (fixture.secondaryCnaes ?? []).join(",");
  fields[13] = "RUA";
  fields[14] = "DOS TESTES";
  fields[15] = "100";
  fields[17] = fixture.neighborhood ?? "SAVASSI";
  fields[18] = "30140000";
  fields[19] = "MG";
  fields[20] = BH_CODE;
  fields[21] = fixture.ddd ?? "";
  fields[22] = fixture.phone ?? "";
  fields[27] = fixture.email ?? "";
  return fields.map(quote).join(";");
}

/** Writes Municipios.zip and Estabelecimentos0.zip for one month; returns the cache dir to pass to the script. */
export async function writeReceitaFixture(establishments: EstablishmentFixture[], cacheDir?: string): Promise<string> {
  const baseDir = cacheDir ?? (await mkdtemp(join(tmpdir(), "receita-fixture-")));
  const monthDir = join(baseDir, FIXTURE_MONTH);
  await mkdir(monthDir, { recursive: true });
  await writeFile(join(monthDir, "Municipios.zip"), storedZip("F.K03200$Z.D41108.MUNICCSV", `${quote(BH_CODE)};${quote(BH_NAME)}\n`));
  const lines = establishments.map(establishmentLine).join("\n") + "\n";
  await writeFile(join(monthDir, "Estabelecimentos0.zip"), storedZip("K3241.K03200Y0.D41108.ESTABELE", lines));
  return baseDir;
}

export interface ImportRun {
  status: number | null;
  stdout: string;
  stderr: string;
  counts: { created: number; updated: number; skippedRemoved: number; removed: number; flaggedInactive: number } | null;
}

/** Runs the real import script (offline) against DATABASE_URL, which the caller guarantees is reservajato_test. */
export function runReceitaImport(cacheDir: string): ImportRun {
  const result = spawnSync(
    process.execPath,
    [
      "prisma/scripts/import-receita.mjs",
      "--uf",
      "MG",
      "--city",
      BH_NAME,
      "--month",
      FIXTURE_MONTH,
      "--no-download",
      "--cache-dir",
      cacheDir,
    ],
    { encoding: "utf8", env: { ...process.env }, timeout: 60_000 },
  );
  const countsLine = result.stdout
    .split("\n")
    .reverse()
    .find((line) => line.startsWith("{") && line.includes("skippedRemoved"));
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    counts: countsLine ? JSON.parse(countsLine) : null,
  };
}
