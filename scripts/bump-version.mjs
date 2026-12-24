#!/usr/bin/env node
// Troca a versão do projeto em todos os arquivos de uma vez.
//
//   node scripts/bump-version.mjs              # próxima minor: 0.1.1 -> 0.2.0
//   node scripts/bump-version.mjs patch        # 0.1.1 -> 0.1.2
//   node scripts/bump-version.mjs major        # 0.1.1 -> 1.0.0
//   node scripts/bump-version.mjs 0.5.0        # versão exata
//   node scripts/bump-version.mjs --if-released  # só troca se a versão atual já tem tag vX.Y.Z
//   node scripts/bump-version.mjs --dry-run    # mostra o que mudaria, sem gravar
//
// Fonte de verdade: package.json da raiz. Também atualiza desktop/, frontend/, backend/ e o CHANGELOG.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const ifReleased = args.includes("--if-released");
const kind = args.find((a) => !a.startsWith("--")) ?? "minor";

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const current = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
const m = SEMVER.exec(current);
if (!m) fail(`versão atual "${current}" não é X.Y.Z`);
const [major, minor, patch] = m.slice(1).map(Number);

if (ifReleased && !tagExists(`v${current}`)) {
  console.log(`versão ${current} ainda não lançada (sem tag v${current}): mantida`);
  process.exit(0);
}

let next;
if (kind === "minor") next = `${major}.${minor + 1}.0`;
else if (kind === "patch") next = `${major}.${minor}.${patch + 1}`;
else if (kind === "major") next = `${major + 1}.0.0`;
else if (SEMVER.test(kind)) next = kind;
else fail(`argumento "${kind}" inválido: use minor, patch, major ou X.Y.Z`);
if (tagExists(`v${next}`)) fail(`a tag v${next} já existe`);

/** [arquivo, função que recebe o texto e devolve o novo texto] */
const edits = [
  ...["package.json", "desktop/package.json", "frontend/package.json"].map((f) => [
    f,
    (s) => s.replace(/("version"\s*:\s*")[^"]+(")/, `$1${next}$2`),
  ]),
  ["backend/app/version.py", (s) => s.replace(/^(VERSION\s*=\s*")[^"]+(")/m, `$1${next}$2`)],
  ["backend/pyproject.toml", (s) => s.replace(/^(version\s*=\s*")[^"]+(")/m, `$1${next}$2`)],
  ["backend/uv.lock", (s) => s.replace(/(name = "ai-for-alexa"\nversion = ")[^"]+(")/, `$1${next}$2`)],
  ["Makefile", (s) => s.replace(/(make release V=)\d+\.\d+\.\d+/, `$1${next}`)],
  [
    "CHANGELOG.md",
    (s) =>
      s.includes(`## [${next}]`)
        ? s
        : s.replace(/^## \[/m, `## [${next}]\n\n### Alterado\n- \n\n## [`),
  ],
];

for (const [file, change] of edits) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) {
    console.warn(`! ${file} não existe, pulado`);
    continue;
  }
  const before = fs.readFileSync(full, "utf8");
  const after = change(before);
  if (after === before) {
    console.warn(`! ${file}: nada para trocar`);
    continue;
  }
  if (!dryRun) fs.writeFileSync(full, after);
  console.log(`${dryRun ? "·" : "✓"} ${file}`);
}
console.log(`${dryRun ? "(simulação) " : ""}${current} -> ${next}`);
if (!dryRun) console.log(`Descreva as mudanças em CHANGELOG.md › [${next}] antes de lançar (make release V=${next}).`);

function tagExists(tag) {
  try {
    return execFileSync("git", ["tag", "-l", tag], { cwd: root, encoding: "utf8" }).trim() === tag;
  } catch {
    return false; // sem git: não dá para saber, trata como não lançada
  }
}

function fail(message) {
  console.error(`erro: ${message}`);
  process.exit(1);
}
