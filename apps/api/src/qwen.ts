import { buildPrompt, buildPortraitPrompt } from "./styles";
import { Problem, validImage, MB, mimeOf, readLimited } from "./http";
import type { Edit, Photo } from "../../../packages/shared/contracts";
const endpoint =
  "https://cn-beijing.maas.qianwenaiapi.com/api/v1/services/aigc/multimodal-generation/generation";
function failure(status: number, code: string) {
  if (status === 429 || /Throttl|RateLimit/i.test(code))
    return new Problem(429, "千问请求过于频繁，请稍后单独重试。");
  if (/Inspection|Safety|Sensitive|Moderation/i.test(code))
    return new Problem(422, "照片或描述未通过审核，请更换后重试。");
  if (status === 402 || /Arrearage|Quota|Payment|Balance/i.test(code))
    return new Problem(503, "千问额度不足，请检查服务账户。");
  if ([401, 403].includes(status) || /ApiKey|Unauthorized/i.test(code))
    return new Problem(503, "千问鉴权失败，请检查服务端密钥及模型权限。");
  if (status === 400 || /InvalidParameter/i.test(code))
    return new Problem(422, "千问未接受此请求，请检查照片和模型参数。");
  return new Problem(502, "千问未返回有效图片，请稍后重试。");
}
export async function edit(
  { image, ...options }: Edit,
  key: string,
  call: typeof fetch,
  signal: AbortSignal,
): Promise<string> {
  // Reuse the approved portrait for every look, never a previous styling result.
  const images = [options.reference ?? image];
  return render(images, buildPrompt(options), key, call, signal);
}

export async function optimize(
  photo: Photo,
  key: string,
  call: typeof fetch,
  signal: AbortSignal,
): Promise<string> {
  return render([photo.image], buildPortraitPrompt(photo), key, call, signal);
}

async function render(
  images: string[],
  text: string,
  key: string,
  call: typeof fetch,
  signal: AbortSignal,
): Promise<string> {
  const contentParts = [...images.map((image) => ({ image })), { text }];
  const response = await call(endpoint, {
    method: "POST",
    signal,
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
    body: JSON.stringify({
      model: "qwen-image-3.0",
      input: { messages: [{ role: "user", content: contentParts }] },
      parameters: { n: 1, prompt_extend: false, response_format: "b64_json" },
    }),
  });
  const bad = failure(502, "");
  const raw = await readLimited(response.body, 24 * MB, bad);
  let result;
  try {
    result = JSON.parse(raw.toString());
  } catch {
    throw failure(response.status, "");
  }
  if (!response.ok || result?.code)
    throw failure(response.status, result?.code);
  const content = result?.output?.choices?.[0]?.message?.content;
  const output =
    Array.isArray(content) && content.find((item) => item?.image)?.image;
  if (validImage(output, 16 * MB)) return output;

  // Only the provider's result buckets are permitted. Never forward credentials or follow redirects.
  if (
    typeof output !== "string" ||
    output.length > 8192 ||
    !output.startsWith("https://")
  )
    throw bad;
  const url = new URL(output);
  if (
    url.username ||
    url.password ||
    url.port ||
    !/^dashscope-result(?:-[a-z0-9-]+)?\.oss-[a-z0-9-]+\.aliyuncs\.com$/.test(
      url.hostname,
    )
  )
    throw bad;
  const asset = await call(url, { signal, redirect: "error" });
  if (!asset.ok) throw bad;
  const bytes = await readLimited(asset.body, 16 * MB, bad);
  const mime = mimeOf(bytes);
  if (!mime) throw bad;
  return "data:image/" + mime + ";base64," + bytes.toString("base64");
}
