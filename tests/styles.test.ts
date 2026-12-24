import test from "node:test";
import assert from "node:assert/strict";
import { looks } from "../packages/shared/catalog";
import { buildPrompt } from "../apps/api/src/styles";

test("four complete, stable looks produce sixteen unique prompts", () => {
  assert.deepEqual(
    looks.map((l) => l.name),
    ["杏桃裸妆", "玫瑰微醺", "复古红唇", "冷调烟熏"],
  );
  const prompts = new Set();
  looks.forEach((m, i) => {
    assert.ok(
      m.minutes > 0 && m.tip && m.makeupSteps.length && m.hairSteps.length,
    );
    looks.forEach((h, j) => {
      const prompt = buildPrompt({ makeup: i + 1, hair: j + 1 });
      assert.ok(prompt.includes(m.name) && prompt.includes(h.hair));
      assert.match(prompt, /严格保留身份/);
      assert.doesNotMatch(prompt, /undefined/);
      prompts.add(prompt);
    });
  });
  assert.equal(prompts.size, 16);
});
test("style IDs reject unexpected values", () => {
  for (const id of [0, 5, -1, "2", null, undefined, 1.2, NaN]) {
    assert.throws(() => buildPrompt({ makeup: 1, hair: id }), RangeError);
    assert.throws(() => buildPrompt({ makeup: id, hair: 2 }), RangeError);
  }
});
test("preference stays in one bounded line before preservation constraints", () => {
  const p = buildPrompt({
    makeup: 1,
    hair: 3,
    preferences: "自然\n" + "淡".repeat(300),
  });
  assert.match(p, /自然 淡/);
  assert.ok(!p.includes("淡".repeat(301)));
  assert.ok(p.lastIndexOf("严格保留身份") > p.indexOf("自然 淡"));
  assert.throws(
    () => buildPrompt({ makeup: 1, hair: 2, preferences: {} }),
    TypeError,
  );
});

import { buildPortraitPrompt } from "../apps/api/src/styles";
import { defaultBrief } from "../packages/shared/contracts";
import { sequencePlans } from "../apps/api/src/diversity";
test("智能底片分开处理身份、临时表情与眼镜", () => {
  const brief = { ...defaultBrief, mode: "smart" };
  const text = buildPortraitPrompt({ brief });
  for (const term of [
    "抿嘴",
    "撇嘴",
    "额头",
    "油光",
    "双肩",
    "眼睛等高",
    "取下眼镜",
    "耳后",
    "不改变本人唇形",
  ])
    assert.ok(text.includes(term));
  assert.doesNotMatch(text, /保留原场景|保留眼镜/);
  const keep = buildPortraitPrompt({
    brief: { ...brief, limits: ["保留眼镜"] },
  });
  assert.match(keep, /眼镜必须保留/);
  assert.doesNotMatch(keep, /取下眼镜/);
  const styling = buildPrompt({
    brief,
    makeup: 1,
    hair: 2,
    reference: "confirmed",
  });
  assert.match(styling, /保持无眼镜状态/);
  assert.doesNotMatch(styling, /第二张|保留眼镜/);
});
test("首批优先不同轮廓，单项模式只比较允许修改的项目", () => {
  const plans = ["低马尾", "低扎发", "披肩大波浪", "高马尾", "侧编发"].map(
    (hair, i) => ({ hair, makeup: i === 1 ? "玫瑰唇妆" : "暖棕眼线" }),
  );
  const ordered = sequencePlans(plans);
  assert.deepEqual(
    ordered.map((x) => x.hair),
    ["低马尾", "披肩大波浪", "高马尾", "侧编发", "低扎发"],
  );
  assert.deepEqual(sequencePlans(plans, "只换妆容"), plans);
  assert.equal(plans[1].hair, "低扎发");
});
