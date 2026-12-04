// English counterpart of buildDigest in mh/favorites.ts (that one writes Finnish).
import { escapeHtml as esc } from "./layout.ts";
import type { DigestScorer, DigestTeam } from "./mh/favorites.ts";

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function englishDigest(teams: DigestTeam[], scorers: DigestScorer[], blanks: string[]): string {
  const out = teams.map((t) => {
    const verb = t.goalsFor > t.goalsAgainst ? "won" : t.finalType === "OT" ? "lost in overtime" : t.finalType === "SO" ? "lost in a shootout" : "lost";
    return `${esc(t.nickname)} ${verb} ${t.goalsFor}–${t.goalsAgainst}`;
  });
  for (const s of scorers.slice(0, 3)) out.push(`${esc(s.lastName)} had ${[s.goals && count(s.goals, "goal"), s.assists && count(s.assists, "assist")].filter(Boolean).join(" and ")}`);
  if (blanks.length) out.push(blanks.length <= 2 ? `${blanks.map(esc).join(" and ")} had no points` : "Your other players had no points");
  return out.length ? `${out.join(". ")}.` : "Your favorites did not play last night.";
}
