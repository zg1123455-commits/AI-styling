import type { Brief, Plan } from "../../../packages/shared/contracts";

// Only reorder whole plans at analysis time. Never renumber an accepted
// profile during editing, where IDs are already associated with images.
const silhouettes = [
  /编发|编辫|麻花|鱼骨|辫子/,
  /半扎|半束|半披/,
  /高马尾|高扎|高束/,
  /低马尾|低扎|低束/,
  /盘发|发髻|丸子|盘起|盘头|盘髻/,
  /短发|波波头|耳上|齐耳/,
  /卷发|大卷|波浪|水波|纹理卷|卷度|弧度|微卷/,
  /披发|披肩|直发|垂顺|长直|披散/,
];
const palettes = [
  /杏|蜜桃|珊瑚|橘|橙/,
  /玫瑰|粉|豆沙|藕/,
  /莓|酒红|正红|砖红|复古红/,
  /棕|咖|茶|大地|摩卡/,
  /灰|烟熏|黑|银/,
  /紫|梅子|芋/,
  /裸|透明|原生/,
];
const emphasis = [
  /眼线|猫眼|眼尾|上挑/,
  /红唇|唇妆|唇峰|唇部/,
  /腮红|晒红|颊彩/,
  /眉形|眉峰|毛流眉/,
  /睫毛|卧蚕/,
];
const finish = [/雾面|哑光|丝绒|柔雾/, /水光|镜面|玻璃|水润/, /珠光|闪片|金属/];

function cues(plan: Plan, scope: Brief["scope"]) {
  const hair = scope !== "只换妆容",
    face = scope !== "只换发型";
  return [
    hair ? silhouettes.findIndex((r) => r.test(plan.hair)) : -1,
    face ? palettes.findIndex((r) => r.test(plan.makeup)) : -1,
    face ? emphasis.findIndex((r) => r.test(plan.makeup)) : -1,
    face ? finish.findIndex((r) => r.test(plan.makeup)) : -1,
  ];
}
export function sequencePlans(
  plans: Plan[],
  scope: Brief["scope"] = "妆发一起换",
) {
  const pool = plans.map((plan) => ({ plan, features: cues(plan, scope) }));
  const ordered: Plan[] = [];
  const weights = [8, 4, 2, 1];
  while (pool.length) {
    const seen = weights.map(() => new Set<number>());
    for (let slot = 0; slot < 4 && pool.length; slot++) {
      // Keep the top recommendation. Prefer different visible features within
      // each batch; keep model ranking when evidence is missing or tied.
      const score = (features: number[]) =>
        features.reduce(
          (sum, f, i) =>
            sum + (f >= 0 && seen[i].size && !seen[i].has(f) ? weights[i] : 0),
          0,
        );
      let best = 0;
      for (let i = 1; i < pool.length; i++)
        if (score(pool[i].features) > score(pool[best].features)) best = i;
      const [item] = pool.splice(best, 1);
      item.features.forEach((value, i) => {
        if (value >= 0) seen[i].add(value);
      });
      ordered.push(item.plan);
    }
  }
  return ordered;
}
