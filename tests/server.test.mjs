import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../apps/api/src/app";
const image =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY5kAAAAASUVORK5CYII=";
const edit = { image, makeup: 1, hair: 2, preferences: "自然清透" };
const success = (result) =>
  Response.json({
    output: { choices: [{ message: { content: [{ image: result }] } }] },
  });
async function sandbox(
  t,
  call,
  key = "test-value",
  timeoutMs = 2000,
  visionKey = "",
) {
  const app = await createApp({ key, visionKey, call, timeoutMs });
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const base = await app.getUrl();
  const get = (path, init) => fetch(base + path, init);
  const post = (data = edit, headers = {}) =>
    get("/api/edit", {
      method: "POST",
      body: JSON.stringify(data),
      headers: { "Content-Type": "application/json", ...headers },
    });
  return { post, get };
}
test("无密钥不触发计费，API 不提供静态文件", async (t) => {
  const { post, get } = await sandbox(t, () => assert.fail(), "");
  assert.deepEqual(await (await get("/api/status")).json(), {
    configured: false,
    analysisConfigured: false,
  });
  assert.equal((await get("/")).status, 404);
  for (const url of [
    "/server.mjs",
    "/.env",
    "/..%2fserver.mjs",
    "/%2Eenv",
    "/work/code.js",
  ])
    assert.equal((await get(url)).status, 404);
  assert.equal((await post()).status, 503);
});
test("千问同步编辑传入原照片和提示词，返回 data URL", async (t) => {
  let args;
  const { post, get } = await sandbox(t, (...a) => {
    args = a;
    return success(image);
  });
  assert.deepEqual(await (await get("/api/status")).json(), {
    configured: true,
    analysisConfigured: false,
  });
  const response = await post();
  assert.deepEqual(await response.json(), { image });
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(new URL(args[0]).hostname, "cn-beijing.maas.qianwenaiapi.com");
  assert.equal(args[1].headers.Authorization, "Bearer test-value");
  const { model, input, parameters } = JSON.parse(args[1].body);
  assert.equal(model, "qwen-image-3.0");
  assert.equal(input.messages[0].content[0].image, image);
  assert.ok(input.messages[0].content[1].text.length > 50);
  assert.equal(parameters.prompt_extend, true);
  assert.equal(parameters.n, 1);
  assert.equal(parameters.response_format, "b64_json");
});
test("拒绝无效妆发、任意地址、过长偏好及跨站请求", async (t) => {
  let count = 0;
  const { post } = await sandbox(t, () => count++);
  for (const invalid of [
    { image: "https://example.org" },
    { image: "data:image/jpeg;base64,SGk=" },
    { makeup: 0 },
    { hair: 1.1 },
    { preferences: "a".repeat(301) },
  ]) {
    assert.equal((await post({ ...edit, ...invalid })).status, 400);
  }
  assert.equal(
    (await post(edit, { Origin: "https://other.test" })).status,
    403,
  );
  assert.equal(count, 0);
});
test("回源仅限指定 OSS HTTPS 域，不转发密钥或允许重定向", async (t) => {
  let source = "https://127.0.0.1/photo.jpg";
  let seen;
  const { post } = await sandbox(t, (url, options) => {
    if (options.method === "POST") return success(source);
    seen = options;
    return new Response(Buffer.from(image.split(",")[1], "base64"));
  });
  assert.equal((await post()).status, 502);
  assert.equal(seen, undefined);
  source =
    "https://dashscope-result-sz.oss-cn-shenzhen.aliyuncs.com/result.png";
  assert.deepEqual(await (await post()).json(), { image });
  assert.equal(seen.headers, undefined);
  assert.equal(seen.redirect, "error");
});
test("上游错误不回显敏感信息", async (t) => {
  const { post } = await sandbox(
    t,
    () => new Response("test-value", { status: 401 }),
  );
  const r = await post();
  assert.equal(r.status, 503);
  assert.doesNotMatch(await r.text(), /test-value/);
});
test("生成超时后释放并发", async (t) => {
  const { post } = await sandbox(
    t,
    (_, opts) =>
      new Promise((_, reject) =>
        opts.signal.addEventListener("abort", () => reject(new Error())),
      ),
    "test-value",
    50,
  );
  const batch = await Promise.all(
    Array.from({ length: 5 }, async () => (await post()).status),
  );
  assert.deepEqual(batch.sort(), [429, 504, 504, 504, 504]);
  assert.equal((await post()).status, 504);
});

const profile = {
  ok: true,
  face: "轮廓",
  features: "眉眼",
  hair: "发长",
  makeupTips: ["妆甲", "妆乙", "妆丙", "妆丁"],
  hairTips: ["发甲", "发乙", "发丙", "发丁"],
};
const analyze = (get) =>
  get("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image, preferences: "保留发色" }),
  });
const answer = (p) =>
  Response.json({ choices: [{ message: { content: JSON.stringify(p) } }] });
test("DeepSeek 仅使用独立密钥；千问只接收指定组合的建议", async (t) => {
  const received = [];
  const { get, post } = await sandbox(
    t,
    async (url, opts) => {
      received.push([url, opts.headers.Authorization, JSON.parse(opts.body)]);
      return received.length === 1 ? answer(profile) : success(image);
    },
    "qwen-test",
    2000,
    "vision-test",
  );
  const data = await (await analyze(get)).json();
  assert.deepEqual(data.profile, profile);
  const [url, key, body] = received[0];
  assert.equal(url, "https://api.deepseek.com/chat/completions");
  assert.equal(body.model, "deepseek-flash");
  assert.equal(key, "Bearer vision-test");
  assert.equal(body.messages[1].content[0].image_url.url, image);
  assert.equal((await post({ ...edit, profile: data.profile })).status, 200);
  const text = received[1][2].input.messages[0].content[1].text;
  assert.match(text, /妆甲/);
  assert.match(text, /发乙/);
  assert.doesNotMatch(text, /妆乙|发甲/);
  assert.equal(received[1][1], "Bearer qwen-test");
});
test("仅配 DeepSeek 可完成分析，照片不适合则返回重拍原因", async (t) => {
  const { get, post } = await sandbox(
    t,
    () => answer({ ok: false, reason: "请只保留一张脸" }),
    "",
    2000,
    "vision-test",
  );
  assert.equal((await (await analyze(get)).json()).profile.ok, false);
  assert.equal((await post()).status, 503);
});
test("缺少密钥、残缺 JSON、异常权限、篡改分析都不出图", async (t) => {
  const missing = await sandbox(t, () => assert.fail());
  assert.equal((await analyze(missing.get)).status, 503);
  const bad = await sandbox(
    t,
    () => answer({ ...profile, hairTips: [] }),
    "q",
    2000,
    "vision-test",
  );
  assert.equal((await analyze(bad.get)).status, 502);
  assert.equal((await bad.post({ ...edit, profile: {} })).status, 400);
  const denied = await sandbox(
    t,
    () => new Response("private", { status: 401 }),
    "",
    2000,
    "vision-test",
  );
  const response = await analyze(denied.get);
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /private|vision-test/);
});

test("用量事件仅记录元数据，拒绝无效请求且不记为模型调用", async (t) => {
  const events = [];
  const app = await createApp({
    key: "test",
    call: async () => success(image),
    record: async (e) => {
      events.push(e);
    },
  });
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const url = (await app.getUrl()) + "/api/edit";
  const post = (body) =>
    fetch(url, {
      method: "POST",
      headers: {
        origin: "http://127.0.0.1:3000",
        "content-type": "application/json",
      },
      body,
    });
  assert.equal((await post("{")).status, 400);
  assert.equal((await post(JSON.stringify(edit))).status, 200);
  assert.equal(events.length, 1);
  assert.deepEqual(Object.keys(events[0]).sort(), [
    "createdAt",
    "durationMs",
    "id",
    "operation",
    "status",
  ]);
  assert.equal(events[0].operation, "edit");
  assert.equal(events[0].status, 200);
});
