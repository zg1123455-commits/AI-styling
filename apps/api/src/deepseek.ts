import { visionRequest, validateProfile } from "./vision";
import { Problem, readLimited } from "./http";
import type { Photo } from "../../../packages/shared/contracts";
export async function analyze(
  photo: Photo,
  key: string,
  call: typeof fetch,
  signal: AbortSignal,
) {
  const res = await call("https://api.deepseek.com/chat/completions", {
    method: "POST",
    signal,
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
    body: JSON.stringify(visionRequest(photo)),
  });
  if (!res.ok) {
    await res.body?.cancel();
    if ([401, 403].includes(res.status))
      throw new Problem(503, "DeepSeek 鉴权失败，请检查服务端密钥及模型权限。");
    if (res.status === 402) throw new Problem(503, "DeepSeek 可用额度不足。");
    if (res.status === 429)
      throw new Problem(429, "DeepSeek 请求过于频繁，请稍后重试。");
    throw new Problem(502, "DeepSeek 未完成分析，请检查图片和模型服务。");
  }
  const bad = new Problem(502, "DeepSeek 分析结果不完整，请重试。");
  const raw = await readLimited(res.body, 512 * 1024, bad);
  try {
    const data = JSON.parse(raw.toString());
    return validateProfile(JSON.parse(data.choices[0].message.content), {
      exclude: photo.exclude,
    });
  } catch {
    throw bad;
  }
}
