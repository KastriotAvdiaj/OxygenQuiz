/**
 * openfootball adapter for scripts/facts/build.mjs — tournament finals as record facts.
 *
 * openfootball (github.com/openfootball) publishes match data as JSON, dedicated to the public
 * domain (CC0 1.0): "Use it as you please with no restrictions whatsoever." Its own README shows
 * fetching the raw files from raw.githubusercontent.com, which is what this does.
 *
 * WHY THIS AND NOT WIKIDATA FOR FINALS (measured 2026-12-09, docs/data/fact-sources.md):
 * Wikidata's World Cup final items record scores without saying a match went to extra time or
 * penalties (2022 reads 3–3), call West Germany "Germany", and have no item at all for the 2026
 * final. openfootball has every final 1930–2026 with `ft`/`et`/`p` scores and the names of the
 * time. Both agree on every winner.
 *
 * THE PACK SAYS (`dataset`):
 *   raw      URL template with {ref} and {season}: one file per season
 *   ref      branch or commit; a commit makes a rebuild byte-identical (upstream auto-updates)
 *   seasons  which files to read
 *   round    the match to take from each, e.g. "Final"
 * and, by language, `phrases` (the subject's name, how extra time and penalties are said) and
 * `names` (a team's name in that language — English is the data's own).
 *
 * GATES — a final is dropped, never guessed:
 *   - no match in the season with that round (1950 had a final group, not a final);
 *   - more than one (a replayed final would need a decision the data can't make);
 *   - a score that doesn't decide a winner.
 * A team with no name in a language leaves that language out of the record, like a missing
 * Wikidata label: the statement can't be written there, so the record isn't used there.
 */

export async function build(pack, log) {
  const dataset = pack.dataset ?? {};
  if (!dataset.raw || !Array.isArray(dataset.seasons) || !dataset.round)
    throw new Error("An openfootball pack needs dataset.raw, dataset.seasons and dataset.round.");

  const languages = Object.keys(pack.templates ?? {});
  const facts = [];
  const missingNames = new Map();

  for (const season of dataset.seasons) {
    const url = dataset.raw.replace("{ref}", dataset.ref ?? "master").replace("{season}", season);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`openfootball answered ${response.status} for ${url}`);
    const data = await response.json();

    const matches = (data.matches ?? []).filter((m) => m.round === dataset.round);
    if (matches.length !== 1) { log(`${season}: ${matches.length} matches in round "${dataset.round}" — skipped`); continue; }
    const match = matches[0];

    const result = decide(match.score);
    if (!result) { log(`${season}: score ${JSON.stringify(match.score)} decides no winner — skipped`); continue; }

    const [winner, runnerUp] = result.firstWon ? [match.team1, match.team2] : [match.team2, match.team1];
    const fields = { season: String(season), winner, runnerUp, score: result.english, venue: match.ground ?? "", date: match.date ?? "" };

    const labels = {};
    for (const language of languages) {
      const phrases = pack.phrases?.[language] ?? {};
      // English is the data's own language, so a team needs a name there only to read better
      // ("the Netherlands"); any other language needs one, or the final isn't said in it.
      const name = (team) => pack.names?.[language]?.[team] ?? (language === "English" ? team : undefined);
      const winnerName = name(winner);
      const runnerUpName = name(runnerUp);
      for (const [team, found] of [[winner, winnerName], [runnerUp, runnerUpName]])
        if (!found) missingNames.set(`${language}: ${team}`, true);
      if (!winnerName || !runnerUpName || !match.ground) continue;

      labels[language] = {
        subject: fill(phrases.subject ?? "{season} final", { season }),
        fields: {
          season: String(season),
          winner: winnerName,
          runnerUp: runnerUpName,
          score: sayScore(result, phrases),
          venue: match.ground,
        },
      };
    }

    // No popularity signal for a final: sitelinks stays 0, and the app's order falls back to the
    // subject — chronological — so a sample's thirds are eras: early, middle, recent.
    facts.push({ subject: `${pack.slug}-${season}`, sitelinks: 0, fields, labels });
  }

  for (const key of missingNames.keys()) log(`no name for ${key} — add it to "names"`);
  log(`seasons ${dataset.seasons.length} → kept ${facts.length}`);
  return facts;
}

/**
 * Who won, and the score from the winner's side. openfootball writes a plain result as a bare
 * array ([2, 3], 1954) and anything else as { ft, et, p } (2022: ft 2–2, et 3–3, p 4–2). A shootout
 * decides over extra time, extra time over full time.
 */
export function decide(score) {
  const s = Array.isArray(score) ? { ft: score } : score ?? {};
  const deciding = s.p ?? s.et ?? s.ft;
  if (!Array.isArray(deciding) || deciding.length !== 2 || deciding[0] === deciding[1]) return null;
  const firstWon = deciding[0] > deciding[1];
  const side = (pair) => (pair ? (firstWon ? pair : [pair[1], pair[0]]) : null);
  const played = side(s.et ?? s.ft);
  const penalties = side(s.p);
  const result = { firstWon, played: dash(played), extraTime: Boolean(s.et), penalties: penalties ? dash(penalties) : null };
  result.english = sayScore(result, {});
  return result;
}

/**
 * "4–2 on penalties after a 3–3 draw", "1–0 after extra time", "2–1" — from the winner's side, in the
 * pack's words for the language. Penalties say the draw they broke, so "beat France 3–3" is never
 * written.
 */
function sayScore(result, phrases) {
  if (result.penalties)
    return fill(phrases.onPenalties ?? "{penalties} on penalties after a {score} draw", { score: result.played, penalties: result.penalties });
  if (result.extraTime) return fill(phrases.afterExtraTime ?? "{score} after extra time", { score: result.played });
  return result.played;
}

const dash = ([a, b]) => `${a}–${b}`;

function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? `{${key}}`));
}
