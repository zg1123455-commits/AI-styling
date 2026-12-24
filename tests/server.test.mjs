import test from "node:test";
import assert from "node:assert/strict";
import { defaultBrief } from "../packages/shared/contracts";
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
  assert.equal(parameters.prompt_extend, false);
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
  details: [
    "额头",
    "颧骨与下颌",
    "眉毛",
    "眼睛",
    "睫毛",
    "鼻子",
    "嘴唇",
    "肤色与光线",
  ].map((label) => ({ label, value: "光线不足", confidence: "无法判断" })),
  plans: [..."甲乙丙丁戊己庚辛壬癸子丑"].map((id) => ({
    name: "造型" + id,
    reason: "适配轮廓",
    makeup: "妆" + id,
    hair: "发" + id,
    makeupSteps: ["轻扫"],
    hairSteps: ["梳顺"],
    minutes: 10,
    difficulty: "简单",
    colors: ["杏色"],
  })),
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
    () => answer({ ...profile, plans: [] }),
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

const request = (get, path, body) =>
  get("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

test("场景与限制进入分析，换批排除同名项，保持 8 至 12 个不同方案", async (t) => {
  let body;
  const { get } = await sandbox(
    t,
    (_, opts) => {
      body = JSON.parse(opts.body);
      return answer(profile);
    },
    "",
    2000,
    "vision-test",
  );
  const brief = {
    ...defaultBrief,
    scene: "舞台演出 / 考级",
    vibes: ["自然清新"],
    limits: ["保留眼镜"],
    audience: "儿童",
    guardian: true,
  };
  const photo = {
    image,
    brief,
    preferences: "舞蹈比赛",
    exclude: ["造型甲", "造型乙"],
  };
  const response = await request(get, "analyze", photo);
  const data = await response.json();
  assert.equal(data.profile.plans.length, 10);
  assert.equal(data.profile.plans[0].name, "造型丙");
  const rules = body.messages[0].content;
  for (const expected of [
    "舞台演出 / 考级",
    "自然清新",
    "保留眼镜",
    "未成年人",
    "睫毛",
    "无法判断",
  ])
    assert.ok(rules.includes(expected));
  const text = body.messages[1].content[1].text;
  assert.ok(text.includes("舞蹈比赛") && text.includes("造型甲"));
  const exhausted = await request(get, "analyze", {
    ...photo,
    exclude: profile.plans.map((p) => p.name),
  });
  assert.equal(exhausted.status, 502);
});

test("动态混搭支持两位编号，只将确认后的底片交给千问，单项锁定不会发送另一项", async (t) => {
  const received = [];
  const { post } = await sandbox(t, (_, opts) => {
    received.push(JSON.parse(opts.body).input.messages[0].content);
    return success(image);
  });
  const reference = "data:image/jpeg;base64,/9j/AA==";
  const brief = { ...defaultBrief, mode: "smart", scene: "通勤" };
  const params = { ...edit, brief, profile, makeup: 12, hair: 10, reference };
  assert.equal((await post(params)).status, 200);
  assert.equal(received[0].length, 2);
  const [first, { text }] = received[0];
  assert.deepEqual(first, { image: reference });
  assert.match(text, /妆丑/);
  assert.match(text, /发癸/);
  assert.match(text, /通勤/);
  assert.doesNotMatch(text, /发丑|妆癸|光线不足/);
  for (const [scope, keep, omit] of [
    ["只换发型", "发癸", "妆丑"],
    ["只换妆容", "妆丑", "发癸"],
  ]) {
    assert.equal(
      (await post({ ...params, brief: { ...brief, scope } })).status,
      200,
    );
    const prompt = received.at(-1)[1].text;
    assert.ok(prompt.includes(keep) && !prompt.includes(omit));
  }
});

test("优化需显式选择，智能模式与写真模式分别保护人物特征和服装", async (t) => {
  const prompts = [];
  const { get } = await sandbox(t, (_, opts) => {
    const content = JSON.parse(opts.body).input.messages[0].content;
    assert.equal(content.length, 2);
    assert.equal(content[0].image, image);
    prompts.push(content[1].text);
    return success(image);
  });
  assert.equal(
    (await request(get, "optimize", { image, brief: defaultBrief })).status,
    400,
  );
  for (const mode of ["smart", "studio"]) {
    const brief = { ...defaultBrief, mode, limits: ["保留服装"] };
    const r = await request(get, "optimize", {
      image,
      brief,
      preferences: "不应发送",
    });
    assert.deepEqual(await r.json(), { image });
  }
  assert.equal(prompts.length, 2);
  assert.match(prompts[0], /智能优化/);
  assert.match(prompts[1], /专业写真/);
  for (const prompt of prompts) {
    assert.match(prompt, /严格保留身份/);
    assert.match(prompt, /必须保留原有服装/);
    assert.doesNotMatch(prompt, /不应发送/);
  }
});

test("无效授权、伪造选项、越界编号、分析结构或参考图在模型调用前拒绝", async (t) => {
  let calls = 0;
  const { post, get } = await sandbox(
    t,
    () => {
      calls++;
      return success(image);
    },
    "key",
    2000,
    "vision",
  );
  for (const invalid of [
    { audience: "儿童" },
    { audience: "青少年", guardian: "true" },
    { scene: "未知" },
    { scope: "自定义" },
    { limits: ["不染发", "不染发"] },
    { vibes: ["干练利落", "自然清新", "温柔甜美", "活力元气"] },
  ]) {
    const photo = { image, brief: { ...defaultBrief, ...invalid } };
    assert.equal((await request(get, "analyze", photo)).status, 400);
    assert.equal((await post({ ...edit, ...photo })).status, 400);
  }
  for (const corrupted of [
    { profile, makeup: 13 },
    { brief: { ...defaultBrief, mode: "smart" } },
    { brief: { ...defaultBrief, mode: "studio" } },
    { brief: { ...defaultBrief, audience: "儿童", guardian: true } },
    { brief: { ...defaultBrief, audience: "青少年", guardian: true } },
    {
      profile: {
        ...profile,
        plans: [profile.plans[1], ...profile.plans.slice(1)],
      },
    },
    { profile: { ...profile, plans: profile.plans.slice(0, 7) } },
    { profile: { ...profile, details: profile.details.slice(1) } },
    {
      profile: {
        ...profile,
        plans: profile.plans.map((p) => ({ ...p, minutes: 1000 })),
      },
    },
    {
      profile: {
        ...profile,
        plans: profile.plans.map((p) => ({ ...p, name: "重复" })),
      },
    },
    {
      reference: "https://example.org/file.png",
      brief: { ...defaultBrief, mode: "smart" },
    },
    { reference: image, brief: defaultBrief },
  ])
    assert.equal((await post({ ...edit, ...corrupted })).status, 400);
  assert.equal(
    (await request(get, "analyze", { image, exclude: Array(49).fill("a") }))
      .status,
    400,
  );
  assert.equal(calls, 0);
});

test("95 分边界与四处结构复核，第三轮不调用供应商", async (t) => {
  const checks = { eyes: "一致", nose: "一致", lips: "一致", contour: "一致" };
  let result;
  let calls = 0;
  const { get } = await sandbox(
    t,
    () => {
      calls++;
      return answer(result);
    },
    "",
    2000,
    "test",
  );
  const check = async (attempt = 1) =>
    request(get, "review", {
      image,
      reference: image,
      brief: { ...defaultBrief, mode: "smart" },
      attempt,
    });
  for (const [change, passed] of [
    [{ score: 94 }, false],
    [{ score: 95 }, true],
    [{ score: 100, critical: true }, false],
    [{ score: 99, checks: { ...checks, eyes: "变化" } }, false],
    [{ score: 98, checks: { ...checks, nose: "无法判断" } }, false],
    [{ score: 97, checks: undefined }, false],
  ]) {
    result = { checks, critical: false, feedback: "成片质检", ...change };
    const data = await (await check()).json();
    assert.equal(data.review.passed, passed);
  }
  assert.equal((await check(3)).status, 400);
  assert.equal(calls, 6);
});
