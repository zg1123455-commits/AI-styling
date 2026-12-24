import {
  audiences,
  changes,
  limits,
  scenes,
  scopes,
  vibes,
  type Brief,
  type Edit,
  type Photo,
  type Profile,
} from "../../../packages/shared/contracts";
import { Problem, validImage, MB } from "./http";
import { validateProfile } from "./vision";

function choice<T extends string>(value: unknown, values: readonly T[]): T {
  const selected = values.find((x) => x === value);
  if (selected === undefined)
    throw new Problem(400, "造型选项无效，请重新选择。");
  return selected;
}

function choices<T extends string>(
  value: unknown,
  values: readonly T[],
  max = values.length,
): T[] {
  if (
    !Array.isArray(value) ||
    value.length > max ||
    new Set(value).size !== value.length
  )
    throw new Problem(400, "造型选项重复或超出数量限制。");
  return value.map((x) => choice(x, values));
}

function parseBrief(value: unknown): Brief | undefined {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Problem(400, "请重新选择造型需求。");
  const data = value as Record<string, unknown>;
  const audience = choice(data.audience, audiences);
  if ((audience === "儿童" || audience === "青少年") && data.guardian !== true)
    throw new Problem(400, "未成年人照片需要监护人授权。");
  if (typeof data.guardian !== "boolean")
    throw new Problem(400, "授权选项无效。");
  return {
    scene: choice(data.scene, scenes),
    audience,
    vibes: choices(data.vibes, vibes, 3),
    limits: choices(data.limits, limits),
    scope: choice(data.scope, scopes),
    change: choice(data.change, changes),
    mode: choice(data.mode, ["original", "smart", "studio"] as const),
    guardian: data.guardian,
  };
}

function exclusions(value: unknown): string[] | undefined {
  if (value === undefined) return;
  if (
    !Array.isArray(value) ||
    value.length > 48 ||
    value.some(
      (x) =>
        typeof x !== "string" ||
        !x.trim() ||
        x.length > 40 ||
        /\p{Cc}/u.test(x),
    )
  )
    throw new Problem(400, "已浏览方案列表无效。");
  return [...new Set<string>(value)];
}

function validPhoto(value: unknown): value is string {
  return typeof value === "string" && validImage(value, 5 * MB);
}

export function parseInput(
  parsed: Record<string, unknown>,
  analyzing: boolean,
): Photo | Edit {
  const { image, makeup, hair, preferences = "", reference } = parsed ?? {};
  if (typeof preferences !== "string" || preferences.length > 300)
    throw new Problem(400, "偏好描述请控制在 300 字内。");
  const brief = parseBrief(parsed?.brief);
  if (!validPhoto(image))
    throw new Problem(400, "请上传 5 MB 以内的 JPEG、PNG 或 WebP 照片。");
  const photo = { image, preferences, brief };
  if (analyzing) return { ...photo, exclude: exclusions(parsed.exclude) };
  const needsReference = brief && brief.mode !== "original";
  if (needsReference && reference === undefined)
    throw new Problem(400, "请先确认优化人像或切换至原图模式。");
  if (reference !== undefined && (!needsReference || !validPhoto(reference)))
    throw new Problem(400, "请重新确认人像参考图。");
  let profile: Profile | undefined;
  if (parsed.profile != null) {
    try {
      const result = validateProfile(parsed.profile);
      if (!result.ok) throw Error();
      profile = result;
    } catch {
      throw new Problem(400, "分析数据无效，请重新分析。");
    }
  }
  if (!profile && (brief?.audience === "儿童" || brief?.audience === "青少年"))
    throw new Problem(400, "请先完成未成年人适龄造型分析。");
  const max = profile?.plans.length ?? 4;
  const validId = (x: unknown): x is number =>
    typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= max;
  if (!validId(makeup) || !validId(hair))
    throw new Problem(400, "请重新选择妆容和发型。");
  return { ...photo, makeup, hair, profile, reference };
}
