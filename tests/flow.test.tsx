import { JSDOM } from "jsdom";
import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { useStudio } from "../apps/web/app/use-studio";
import Page from "../apps/web/app/page";
const { window } = new JSDOM("<body></body>");
window.scrollTo = () => {};
window.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
window.HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
window.HTMLCanvasElement.prototype.getContext = () => ({
  fillRect() {},
  translate() {},
  scale() {},
  rotate() {},
  drawImage() {},
  getImageData: () => ({ data: new Uint8Array(512 * 512 * 4).fill(120) }),
});
window.HTMLCanvasElement.prototype.toDataURL = () =>
  "data:image/jpeg;base64,/9j/Ag==";
Object.assign(globalThis, {
  window,
  document: window.document,
  createImageBitmap: async () => ({ width: 512, height: 512 }),
});
const testing = import("@testing-library/react");
afterEach(async () => {
  (await testing).cleanup();
});
const profile = {
  ok: true,
  face: "脸型建议",
  features: "眉眼建议",
  hair: "发型建议",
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
  plans: Array.from({ length: 12 }, (_, i) => ({
    name: "造型" + (i + 1),
    makeup: "妆容" + (i + 1),
    hair: "发型" + (i + 1),
    reason: "符合日常需求",
    makeupSteps: ["淡扫眼尾"],
    hairSteps: ["分区梳开"],
    minutes: 10,
    difficulty: "简单",
    colors: ["暖棕"],
  })),
};
async function setup(t, analysis = null) {
  const { render, fireEvent, waitFor } = await testing;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "/api/status")
      return Response.json({
        configured: true,
        analysisConfigured: !!analysis,
      });
    calls.push({ url, ...JSON.parse(options.body) });
    return Response.json(
      url === "/api/analyze"
        ? { profile: analysis }
        : { image: "data:image/jpeg;base64,/9j/AA==" },
    );
  });
  const ui = render(<Page />);
  const click = (text) => fireEvent.click(ui.getByText(text));
  const upload = async () => {
    fireEvent.change(ui.getByLabelText("选择自拍"), {
      target: {
        files: [
          new Blob([new Uint8Array([255, 216, 255])], { type: "image/jpeg" }),
        ],
      },
    });
    fireEvent.change(await ui.findByRole("textbox"), {
      target: { value: "保留发色" },
    });
  };
  const pick = async () =>
    fireEvent.click(
      await ui.findByAltText(
        analysis
          ? "妆容2 · 发型2"
          : "玫瑰微醺 · " +
              (await import("../packages/shared/catalog")).looks[1].hair,
      ),
    );
  return { ui, click, upload, calls, pick, waitFor };
}
test("示例混搭、原图对比和教程不计费", async (t) => {
  const { click, ui, pick, calls } = await setup(t);
  click("体验示例");
  assert.equal(ui.container.querySelectorAll(".tile").length, 4);
  click("查看更多混搭示例");
  assert.equal(ui.container.querySelectorAll(".tile").length, 11);
  await pick();
  click("侧分复古卷");
  click("看原图");
  assert.equal(ui.getByAltText("原图").getAttribute("src"), "/img/0.jpg");
  click("教我怎么做");
  ui.getByText("玫瑰微醺");
  ui.getByText("侧分复古卷");
  click("回到四套造型");
  assert.equal(calls.length, 0);
});
test("四套并发、复用组合和清空照片", async (t) => {
  const { click, ui, upload, calls, pick } = await setup(t);
  await upload();
  click("生成四套造型");
  await pick();
  assert.deepEqual(
    calls.map((x) => x.makeup),
    [1, 2, 3, 4],
  );
  assert.equal(calls[0].preferences, "保留发色");
  click("侧分复古卷");
  await ui.findByText("教我怎么做");
  click((await import("../packages/shared/catalog")).looks[1].hair);
  click("侧分复古卷");
  assert.equal(calls.length, 5);
  click("清除照片");
  click("确认清除");
  ui.getByText("上传自拍");
  assert.doesNotMatch(ui.container.innerHTML, /base64/);
});
test("确认分析不自动出图，混搭复用分析", async (t) => {
  const { click, ui, upload, calls, pick } = await setup(t, profile);
  await upload();
  click("分析我的妆发");
  await ui.findByText("脸型建议");
  assert.equal(calls.length, 1);
  click("生成四套造型");
  await ui.findByText("查看个人分析");
  click("查看个人分析");
  click("返回造型");
  await pick();
  click("发型12");
  await ui.findByText("教我怎么做");
  assert.equal(calls[5].hair, 12);
  assert.equal(calls.length, 6);
  assert.equal(calls.filter((x) => x.url === "/api/analyze").length, 1);
  assert.equal(calls[5].profile.face, profile.face);
});
test("重拍建议保留偏好，不出图", async (t) => {
  const { click, ui, upload, calls } = await setup(t, {
    ok: false,
    reason: "建议重拍",
  });
  await upload();
  click("分析我的妆发");
  await ui.findByText("建议重拍");
  assert.equal(ui.getByRole("textbox").value, "保留发色");
  assert.equal(calls.length, 1);
});

test("儿童考级需要授权，参考人像确认后仅用于出图", async (t) => {
  const { ui, upload, click, calls } = await setup(t, profile);
  const { fireEvent } = await testing;
  await upload();
  click("儿童");
  click("舞台演出 / 考级");
  click("活力元气");
  click("智能优化");
  assert.equal(ui.getByText("生成参考人像").disabled, true);
  assert.equal(calls.length, 0);
  fireEvent.click(ui.getByRole("checkbox"));
  click("生成参考人像");
  await ui.findByText("确认使用");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/optimize");
  assert.equal(calls[0].brief.guardian, true);
  click("确认使用");
  click("分析我的妆发");
  await ui.findByText("脸型建议");
  assert.equal(calls[1].reference, undefined);
  assert.equal(calls[1].brief.scene, "舞台演出 / 考级");
  assert.deepEqual(calls[1].brief.vibes, ["活力元气"]);
  click("生成四套造型");
  await ui.findByAltText("妆容2 · 发型2");
  assert.equal(calls.length, 6);
  assert.ok(
    calls
      .slice(2)
      .every((x) => x.reference && x.image && x.brief.mode === "smart"),
  );
});

async function session(t, respond) {
  const { act, renderHook } = await testing;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url === "/api/status")
      return Response.json({ analysisConfigured: true, configured: true });
    const data = { url, ...JSON.parse(opts.body) };
    calls.push(data);
    const custom = await respond?.(data, calls.length);
    if (custom) return custom;
    return Response.json(
      url === "/api/analyze"
        ? { profile }
        : { image: "data:image/jpeg;base64,/9j/AA==" },
    );
  });
  const { result } = renderHook(useStudio);
  const invoke = async (fn) => {
    await act(async () => {
      await fn(result.current);
    });
  };
  await invoke((s) =>
    s.upload(
      new Blob([new Uint8Array([255, 216, 255])], { type: "image/jpeg" }),
    ),
  );
  return { calls, result, invoke };
}

test("两位编号、并发去重、下一批跳过已生成、跨轮历史独立、清理", async (t) => {
  const { calls, result, invoke } = await session(t, (data) =>
    data.exclude
      ? Response.json({
          profile: {
            ...profile,
            plans: profile.plans.map((p) => ({ ...p, name: "新" + p.name })),
          },
        })
      : undefined,
  );
  await invoke((s) => s.analyze());
  await invoke((s) => {
    s.pick("2:2");
    s.pick("2:2");
  });
  assert.equal(calls.length, 2);
  await invoke((s) => s.nextBatch());
  assert.deepEqual(
    calls.slice(2).map((x) => x.makeup),
    [1, 3, 4, 5],
  );
  await invoke((s) => s.nextBatch());
  await invoke((s) => s.nextBatch());
  assert.equal(result.current.remaining, 0);
  assert.equal(calls.length, 13);
  await invoke((s) => s.pick("10:12"));
  assert.equal(calls[13].makeup, 10);
  assert.equal(calls[13].hair, 12);
  await invoke((s) => s.refreshPlans());
  assert.equal(calls[14].exclude.length, 12);
  assert.equal(result.current.rounds, 2);
  assert.equal(result.current.plans[0].name, "新造型1");
  assert.equal(result.current.remaining, 12);
  await invoke((s) => s.switchRound(0));
  assert.ok(result.current.results["10:12"].image);
  await invoke((s) => s.pick("10:12"));
  assert.equal(calls.length, 15);
  await invoke((s) => s.reset());
  assert.equal(result.current.rounds, 1);
  assert.equal(result.current.source, "");
  assert.deepEqual(result.current.results, {});
});

test("失败仅重试单套，清除后忽略晚到的请求", async (t) => {
  let finish;
  const { calls, result, invoke } = await session(t, (_, n) => {
    if (n === 2) return Response.json({ error: "额度不足" }, { status: 503 });
    if (n === 4)
      return new Promise((resolve) => {
        finish = resolve;
      });
  });
  await invoke((s) => s.analyze());
  await invoke((s) => s.pick("1:1"));
  assert.equal(result.current.results["1:1"].error, "额度不足");
  await invoke((s) => s.edit("1:1"));
  assert.ok(result.current.results["1:1"].image);
  await invoke((s) => s.pick("2:2"));
  assert.equal(result.current.inFlight, 1);
  await invoke((s) => s.reset());
  await invoke(() => finish(Response.json({ image: "late" })));
  assert.deepEqual(result.current.results, {});
  assert.equal(result.current.inFlight, 0);
  assert.equal(calls.length, 4);
});

test("检测到多人时不发照片，重新取景后再次检查", async (t) => {
  let count = 2;
  Object.assign(globalThis, {
    FaceDetector: class {
      async detect() {
        return Array.from({ length: count }, () => ({
          boundingBox: { width: 220, height: 220, x: 100, y: 100 },
        }));
      }
    },
  });
  t.after(() => Reflect.deleteProperty(globalThis, "FaceDetector"));
  const { invoke, calls, result } = await session(t);
  assert.equal(result.current.multiple, true);
  await invoke((s) => s.analyze());
  assert.equal(calls.length, 0);
  await invoke((s) => s.applyCrop(s.source));
  assert.equal(result.current.multiple, true);
  count = 1;
  await invoke((s) => s.applyCrop(s.source));
  assert.equal(result.current.multiple, false);
  await invoke((s) => s.analyze());
  assert.equal(calls.length, 1);
});

test("React 与 NestJS 全流程：真实 HTTP 请求，模拟两家模型，按操作记录用量", async (t) => {
  const { createApp } = await import("../apps/api/src/app");
  const { render, fireEvent } = await testing;
  const calls = [],
    events = [];
  const app = await createApp({
    key: "test-qwen",
    visionKey: "test-vision",
    record: async (event) => {
      events.push(event.operation);
    },
    call: async (_, opts) => {
      const body = JSON.parse(opts.body);
      calls.push(body);
      if (body.model === "deepseek-flash")
        return Response.json({
          choices: [{ message: { content: JSON.stringify(profile) } }],
        });
      return Response.json({
        output: {
          choices: [
            {
              message: {
                content: [{ image: "data:image/jpeg;base64,/9j/Aw==" }],
              },
            },
          ],
        },
      });
    },
  });
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const base = await app.getUrl();
  const request = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (url, opts) => request(base + url, opts));
  const ui = render(<Page />);
  const click = (text) => fireEvent.click(ui.getByText(text));
  fireEvent.change(ui.getByLabelText("选择自拍"), {
    target: {
      files: [
        new Blob([new Uint8Array([255, 216, 255])], { type: "image/jpeg" }),
      ],
    },
  });
  await ui.findByText("智能优化");
  click("智能优化");
  click("生成参考人像");
  await ui.findByText("确认使用");
  click("确认使用");
  click("分析我的妆发");
  await ui.findByText("脸型建议");
  assert.equal(calls.length, 2);
  fireEvent.click(ui.getAllByText("只生成这套")[10]);
  await ui.findByText("教我怎么做");
  click("发型12");
  await ui.findByText("教我怎么做");
  assert.equal(calls.length, 4);
  const content = calls[3].input.messages[0].content;
  assert.equal(content.length, 3);
  assert.match(content[2].text, /妆容11/);
  assert.match(content[2].text, /发型12/);
  assert.deepEqual(events, ["optimize", "analyze", "edit", "edit"]);
});
