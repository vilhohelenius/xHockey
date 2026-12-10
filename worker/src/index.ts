// GitHub's own `schedule` is best-effort (hours late or skipped); Cloudflare cron is minute-accurate, so this Worker fires the
// workflows through the REST workflow_dispatch API. Keys must match `crons` in wrangler.toml exactly.
const WORKFLOW_BY_CRON: Record<string, string> = {
  "*/10 * * * *": "sync-fast-tier.yml",
  "0 */2 * * *": "sync-slow-tier.yml",
  "0 */6 * * *": "sync-digest.yml",
  "3 6 * * *": "classic-update.yml", // 06:03 UTC = 08:03/09:03 Helsinki, after the night's games are final
};

interface Env {
  GITHUB_TOKEN: string;
  GITHUB_REPO: string; // "owner/repo"
  SITE: string;
}

export default {
  async scheduled(event: ScheduledEvent, env: Env): Promise<void> {
    // Rendering the front page saves the Player of the Day card, also when nobody visits (until the Worker saves it itself).
    if (event.cron === "0 */2 * * *" && new Date(event.scheduledTime).getUTCHours() === 12) {
      const page = await fetch(`${env.SITE}/?spoiler=off`).catch((): null => null);
      console.log(`front page: ${page?.status ?? "failed"}`);
    }

    const workflow = WORKFLOW_BY_CRON[event.cron];
    if (!workflow) {
      console.error(`No workflow mapped for cron "${event.cron}"`);
      return;
    }

    const headers = {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "xhockey-cron",
      "Content-Type": "application/json",
    };
    const workflowUrl = `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/${workflow}`;

    // Cloudflare has been seen firing the same cron twice ~6 s apart; skip if dispatched in the last minute.
    const since = new Date(Date.now() - 60_000).toISOString();
    const recent = await fetch(`${workflowUrl}/runs?event=workflow_dispatch&per_page=1&created=>${since}`, { headers }).catch((): null => null);
    if (recent?.ok && ((await recent.json<{ total_count?: number }>()).total_count ?? 0) > 0) {
      console.log(`Skipping duplicate trigger for ${workflow}`);
      return;
    }

    const response = await fetch(`${workflowUrl}/dispatches`, { method: "POST", headers, body: JSON.stringify({ ref: "main" }) });
    // Thrown so a failed dispatch shows in the Worker's logs.
    if (!response.ok) throw new Error(`Dispatching ${workflow} failed: ${response.status} ${await response.text()}`);
  },
};
