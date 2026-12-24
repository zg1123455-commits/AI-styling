import { JSDOM } from "jsdom";
import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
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
  drawImage() {},
  getImageData: () => ({ data: new Uint8Array(512 * 512 * 4).fill(120) }),
});
window.HTMLCanvasElement.prototype.toDataURL = () =>
  "data:image/jpeg;base64,BB==";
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
  makeupTips: ["a", "b", "c", "d"],
  hairTips: ["e", "f", "g", "h"],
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
        : { image: "data:image/jpeg;base64,AA==" },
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
        "玫瑰微醺 · " +
          (await import("../packages/shared/catalog")).looks[1].hair,
      ),
    );
  return { ui, click, upload, calls, pick, waitFor };
}
test("示例混搭、原图对比和教程不计费", async (t) => {
  const { click, ui, pick, calls } = await setup(t);
  click("体验示例");
  assert.equal(ui.container.querySelectorAll(".tile").length, 4);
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
  click("侧分复古卷");
  await ui.findByText("教我怎么做");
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
