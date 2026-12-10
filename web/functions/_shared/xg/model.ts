// XGBoost (binary:logistic) inference for Morning Hockey's xG models, compacted by scripts/compactModels.mjs.
// A categorical split sends the categories listed for the node right, everything else (and NaN follows default_left) left.
import goalieModel from "./goalie.json" with { type: "json" };
import skaterModel from "./skater.json" with { type: "json" };

export type Model = { base: number; trees: { l: number[]; r: number[]; f: number[]; c: number[]; d: number[]; k: Record<string, number[]> }[] };

export function predict(model: Model, x: number[]): number {
  let margin = Math.log(model.base / (1 - model.base));
  for (const t of model.trees) {
    let n = 0;
    while (t.l[n] !== -1) {
      const v = x[t.f[n]];
      const cats = t.k[n];
      if (Number.isNaN(v)) n = t.d[n] ? t.l[n] : t.r[n];
      else if (cats) n = cats.includes(v) ? t.r[n] : t.l[n];
      else n = Math.fround(v) < Math.fround(t.c[n]) ? t.l[n] : t.r[n];
    }
    margin += t.c[n];
  }
  return 1 / (1 + Math.exp(-margin));
}

export const skater = skaterModel as Model;
export const goalie = goalieModel as Model;
