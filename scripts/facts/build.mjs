#!/usr/bin/env node
/**
 * Builds fact packs' facts from their sources (docs/quiz/fact-quizzes.md, docs/data/fact-sources.md).
 *
 *   npm run facts:build -- capitals-of-europe        # one pack
 *   npm run facts:build -- --all                     # every pack
 *   npm run facts:build -- peaks-of-albania --dry    # report only, write nothing
 *
 * Reads OxygenBackend/QuizAPI/FactPacks/<slug>.json, hands it to the adapter its `source` names
 * (`wikidata` when absent — every pack before 2026-12-09), and writes `builtAt` and `facts` back
 * into the same file. Everything else in the file is written by hand and left as it is.
 *
 * WHY OFFLINE (ADR 0040). The sources are too slow, too throttled or too changeable to call while
 * a quiz is being made, and a fact nobody has looked at must not reach a quiz. The output is
 * committed and reviewed as a diff: a refresh that changes a champion or drops a name shows up in
 * the pull request, not in a quiz.
 *
 * ADAPTERS live in ./sources/<name>.mjs and export `build(pack, log)`, returning the facts in the
 * shape FactPack.cs reads. Each drops what it can't vouch for and says so in its report — a fact
 * is dropped, never guessed. A new source is a new adapter plus a row in docs/data/fact-sources.md
 * saying what its licence allows.
 *
 * No dependencies — Node 18+ has fetch — so it runs on any machine with the repo.
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as openfootball from "./sources/openfootball.mjs";
import * as wikidata from "./sources/wikidata.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PACKS = path.join(ROOT, "OxygenBackend/QuizAPI/FactPacks");
const ADAPTERS = { wikidata, openfootball };

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const all = args.includes("--all");
const slugs = all
  ? (await readdir(PACKS)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort()
  : args.filter((a) => !a.startsWith("--"));

if (slugs.length === 0) {
  console.error("Name a pack (its file name without .json), or pass --all.");
  process.exit(1);
}

// One pack at a time: Wikidata allows a client 60 s of query time a minute, and the packs'
// queries together would exceed it if they ran at once.
for (const slug of slugs) await build(slug);

async function build(slug) {
  const file = path.join(PACKS, `${slug}.json`);
  const pack = JSON.parse(await readFile(file, "utf8"));
  const source = pack.source ?? "wikidata";
  const adapter = ADAPTERS[source];
  console.log(`\n${slug} (${source})`);
  if (!adapter) throw new Error(`No adapter for source "${source}" — known: ${Object.keys(ADAPTERS).join(", ")}.`);

  const facts = await adapter.build(pack, (line) => console.log(`  ${line}`));

  for (const language of languagesOf(pack)) {
    const usable = facts.filter((f) => f.labels[language]).length;
    console.log(`  ${language}: ${usable} of ${facts.length} have names in this language`);
  }

  if (dry) return;
  pack.builtAt = new Date().toISOString().slice(0, 10);
  pack.facts = facts;
  await writeFile(file, JSON.stringify(pack, null, 2) + "\n", "utf8");
  console.log(`  wrote ${path.relative(ROOT, file)}`);
}

/** The languages a pack speaks: the ones it has templates for. */
function languagesOf(pack) {
  return Object.keys(pack.templates ?? {});
}
