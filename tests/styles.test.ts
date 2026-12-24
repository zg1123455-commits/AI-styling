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
