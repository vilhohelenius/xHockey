// Glossary: every column of the stat tables with its help text, read straight from stats.ts.
import { escapeHtml, render } from "./layout.ts";
import { GOALIE_TABS, LINE_TABS, SKATER_TABS, TEAM_TABS, type Tab } from "./xh/stats.ts";

const GROUPS: [string, Record<string, Tab>][] = [["Players", SKATER_TABS], ["Goalies", GOALIE_TABS], ["Teams", TEAM_TABS], ["Lines", LINE_TABS]];

const section = ([title, tabs]: [string, Record<string, Tab>]) => {
  const seen = new Set<string>();
  const rows = Object.values(tabs).flatMap((tab) => [...tab.columns("for"), ...(tab.sided ? tab.columns("against") : [])])
    .filter((c) => c.label && !seen.has(c.label) && seen.add(c.label))
    .map((c) => `<tr><th scope="row">${escapeHtml(c.label)}</th><td>${escapeHtml(c.help)}</td></tr>`).join("");
  return `<section class="panel"><h2>${title}</h2><table class="glossary"><tbody>${rows}</tbody></table></section>`;
};

export const glossaryPage: PagesFunction = ({ request }) =>
  render(request, { path: "/glossary", title: "Glossary", content: `<h1>Glossary</h1>${GROUPS.map(section).join("")}` });
