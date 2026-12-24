import { validateProfile } from "./vision";
import { Problem, validImage, MB } from "./http";
import type { Photo, Edit } from "../../../packages/shared/contracts";
export function parseInput(
  parsed: Record<string, unknown>,
  analyzing: boolean,
): Photo | Edit {
  const { image, makeup, hair, preferences = "" } = parsed ?? {};

  if (typeof preferences !== "string" || preferences.length > 300)
    throw new Problem(400, "偏好描述请控制在 300 字内。");
  if (typeof image !== "string" || !validImage(image, 5 * MB))
    throw new Problem(400, "请上传 5 MB 以内的 JPEG、PNG 或 WebP 照片。");
  if (analyzing) return { image, preferences };
  const validId = (x: unknown): x is number =>
    typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= 4;
  if (!validId(makeup) || !validId(hair))
    throw new Problem(400, "请重新选择妆容和发型。");
  let profile;
  if (parsed.profile != null) {
    try {
      profile = validateProfile(parsed.profile);
      if (!profile.ok) throw Error();
    } catch {
      throw new Problem(400, "分析数据无效，请重新分析。");
    }
  }
  return { image, makeup, hair, preferences, profile };
}
