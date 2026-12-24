export const scenes = [
  "AI 推荐",
  "日常",
  "通勤",
  "约会聚会",
  "校园",
  "舞台演出 / 考级",
  "婚礼宴会",
  "拍照写真",
  "面试 / 正式场合",
  "节日派对",
  "尝试改变",
  "其他",
] as const;
export const audiences = [
  "不限",
  "儿童",
  "青少年",
  "大学生",
  "青年",
  "中年",
  "熟龄及老年",
] as const;
export const vibes = [
  "自然清新",
  "温柔甜美",
  "优雅知性",
  "清冷高级",
  "活力元气",
  "干练利落",
  "明艳大气",
  "古典端庄",
  "可爱俏皮",
  "个性中性",
] as const;
export const limits = [
  "不剪短",
  "不染发",
  "不烫发",
  "保留眼镜",
  "保留刘海",
  "不要假睫毛",
  "不要美瞳",
  "不要浓妆",
  "简单易打理",
  "新手友好",
  "保留服装",
] as const;
export const scopes = ["妆发一起换", "只换发型", "只换妆容"] as const;
export const changes = ["自然微调", "适度改变", "大胆尝试"] as const;
export type Brief = {
  scene: (typeof scenes)[number];
  audience: (typeof audiences)[number];
  vibes: (typeof vibes)[number][];
  limits: (typeof limits)[number][];
  scope: (typeof scopes)[number];
  change: (typeof changes)[number];
  mode: "original" | "smart" | "studio";
  guardian: boolean;
};
export const defaultBrief: Brief = {
  scene: scenes[0],
  audience: audiences[0],
  vibes: [],
  limits: [],
  scope: scopes[0],
  change: changes[1],
  mode: "original",
  guardian: false,
};
export type Plan = {
  name: string;
  reason: string;
  makeup: string;
  hair: string;
  makeupSteps: string[];
  hairSteps: string[];
  minutes: number;
  difficulty: "简单" | "进阶" | "专业";
  colors: string[];
};
export type Profile = {
  ok: true;
  face: string;
  features: string;
  hair: string;
  details: {
    label: string;
    value: string;
    confidence: "高" | "中" | "低" | "无法判断";
  }[];
  plans: Plan[];
  corrections?: string;
};
export type Analysis = Profile | { ok: false; reason: string };
export type Photo = {
  image: string;
  preferences: string;
  brief?: Brief;
  exclude?: string[];
  corrections?: string;
};
export type Edit = Photo & {
  makeup: number;
  hair: number;
  profile?: Profile;
  reference?: string;
};
export type Status = { configured: boolean; analysisConfigured: boolean };

export const portraitThreshold = 95;
export type PortraitReview = {
  score: number;
  passed: boolean;
  feedback: string;
  critical: boolean;
};
export type ReviewRequest = Photo & { reference: string; attempt: number };
