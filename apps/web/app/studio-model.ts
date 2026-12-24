import type {
  Brief,
  ReviewRequest,
  Plan,
  Photo,
  Edit,
} from "../../../packages/shared/contracts";
import { looks } from "../../../packages/shared/catalog";

export const pair = (makeup: number, hair: number) => makeup + ":" + hair;
export const basicPlans: Plan[] = looks.map((l) => ({
  name: l.name,
  makeup: l.name,
  hair: l.hair,
  minutes: l.minutes,
  reason: l.tip,
  makeupSteps: l.makeupSteps,
  hairSteps: l.hairSteps,
  colors: [],
  difficulty: l.minutes > 15 ? "进阶" : "简单",
}));

export function checkConsent(brief: Brief) {
  if (
    (brief.audience === "儿童" || brief.audience === "青少年") &&
    !brief.guardian
  )
    return "为未成年人设计前，请先确认已获监护人授权。";
  if (brief.vibes.length > 3) return "风格最多选择三项。";
  return "";
}

export async function post<T>(
  path: "analyze" | "edit" | "optimize" | "review",
  body: Photo | Edit | ReviewRequest,
  signal: AbortSignal,
): Promise<T> {
  const res = await fetch("/api/" + path, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data)
    throw Error(data?.error || "服务暂时不可用，请稍后重试。");
  return data;
}
