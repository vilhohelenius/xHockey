// One-off: shrink Morning Hockey's XGBoost JSON models to what inference needs (run from web/).
// node scripts/compactModels.mjs ~/Desktop/Morning_hockey/src/morning_hockey/xg/models
import { readFileSync, writeFileSync } from "node:fs";
const dir = process.argv[2];
for (const name of ["skater", "goalie"]) {
  const m = JSON.parse(readFileSync(`${dir}/model_${name}.json`, "utf8")).learner;
  const base = Number(m.learner_model_param.base_score.replace(/[[\]]/g, ""));
  const trees = m.gradient_booster.model.trees.map((t) => {
    const k = {};
    t.categories_nodes.forEach((node, i) => { k[node] = t.categories.slice(t.categories_segments[i], t.categories_segments[i] + t.categories_sizes[i]); });
    return { l: t.left_children, r: t.right_children, f: t.split_indices, c: t.split_conditions, d: t.default_left, k };
  });
  writeFileSync(`functions/_shared/xg/${name}.json`, JSON.stringify({ base, trees }));
}
