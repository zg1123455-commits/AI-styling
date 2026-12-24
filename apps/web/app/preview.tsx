import {
  portraitThreshold,
  audiences,
  scenes,
  vibes,
  scopes,
  changes,
  limits,
  type Brief,
} from "../../../packages/shared/contracts";
import type { Studio } from "./use-studio";
import { useEffect } from "react";
import { Portrait, Icon } from "./gallery";
import { FramingDialog } from "./framing-dialog";

function Choices<T extends string>({
  label,
  values,
  selected,
  onSelect,
  max,
  hint,
}: {
  label: string;
  values: readonly T[];
  selected: T | T[];
  onSelect: (value: T) => void;
  max?: number;
  hint?: string;
}) {
  return (
    <fieldset>
      <legend>
        {label}
        {hint && <span>{hint}</span>}
      </legend>
      <div className="choices">
        {values.map((value) => {
          const active = Array.isArray(selected)
            ? selected.includes(value)
            : selected === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              disabled={
                !active &&
                Array.isArray(selected) &&
                !!max &&
                selected.length >= max
              }
              className={active ? "chip current" : "chip"}
              onClick={() => onSelect(value)}
            >
              {value}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function toggle<T>(items: T[], value: T) {
  return items.includes(value)
    ? items.filter((item) => item !== value)
    : [...items, value];
}

const modes = [
  ["original", "原图试妆", "跳过底片生成，保留自拍的表情、眼镜、姿势和背景。"],
  [
    "smart",
    "智能优化",
    "先生成标准底片，放松嘴角、调整坐姿与视角，减弱额头反光，整理碎发。",
  ],
  ["studio", "专业写真", "尝试新构图、造型环境和服装，效果仅供参考。"],
] as const;

function Requirements({ s, minor }: { s: Studio; minor: boolean }) {
  const { brief: b } = s;
  const update = (patch: Partial<Brief>) => s.setBrief({ ...b, ...patch });
  return (
    <>
      <div className="eyebrow">YOUR STYLE BRIEF</div>
      <h2>今天想为谁做造型？</h2>
      <Choices
        label="适用人群"
        values={audiences}
        selected={b.audience}
        onSelect={(audience) => update({ audience, guardian: false })}
      />
      {minor && (
        <label className="permission">
          <input
            type="checkbox"
            checked={b.guardian}
            onChange={(e) => update({ guardian: e.target.checked })}
          />
          我是监护人或已获得监护人授权，同意为孩子设计适龄造型。
        </label>
      )}
      <Choices
        label="准备去哪里？"
        values={scenes}
        selected={b.scene}
        onSelect={(scene) => update({ scene })}
      />
      <Choices
        label="想呈现什么感觉？"
        values={vibes}
        selected={b.vibes}
        max={3}
        hint="可选 3 项"
        onSelect={(v) => update({ vibes: toggle(b.vibes, v) })}
      />
      <label className="preferences">
        <strong>其他需求</strong>
        <span>选填 · {s.prefs.length} / 300</span>
        <textarea
          rows={2}
          maxLength={300}
          placeholder={
            b.scene.includes("舞台")
              ? "例如：中国舞考级，穿浅粉色舞蹈服，需要盘发"
              : "例如：保留发色，不剪短，每天有 10 分钟打理"
          }
          value={s.prefs}
          onChange={(e) => s.setPrefs(e.target.value)}
        />
      </label>
      <details className="refine">
        <summary>
          更多个性化设置{" "}
          <span>
            {b.scope} · {b.change}
            {b.limits.length > 0 && " · " + b.limits.length + " 项偏好"}
          </span>
        </summary>
        <Choices
          label="调整范围"
          values={scopes}
          selected={b.scope}
          onSelect={(scope) => update({ scope })}
        />
        <Choices
          label="改变程度"
          values={changes}
          selected={b.change}
          onSelect={(change) => update({ change })}
        />
        <Choices
          label="请为我保留"
          hint="可多选"
          values={limits}
          selected={b.limits}
          onSelect={(v) => update({ limits: toggle(b.limits, v) })}
        />
      </details>
      {s.status.configured && (!minor || s.status.analysisConfigured) && (
        <fieldset className="mode">
          <legend>人像处理</legend>
          <div className="choices">
            {modes.map(([mode, name]) => (
              <button
                key={mode}
                className={b.mode === mode ? "chip current" : "chip"}
                aria-pressed={b.mode === mode}
                onClick={() => update({ mode })}
              >
                {name}
              </button>
            ))}
          </div>
          <small>{modes.find(([mode]) => mode === b.mode)?.[2]}</small>
          {b.mode !== "original" && (
            <small>
              {b.limits.includes("保留眼镜")
                ? "已选择保留眼镜，将减弱镜片反光。"
                : "默认摘下眼镜。如需保留，请在更多个性化设置中选择「保留眼镜」。"}
            </small>
          )}
        </fieldset>
      )}
    </>
  );
}

function Candidate({ s }: { s: Studio }) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  const choice = s.reviews.findIndex((r) => r.image === s.candidate);
  if (choice >= 0)
    return (
      <section className="split">
        <Portrait
          key={choice}
          original={s.original}
          image={s.candidate}
          alt={"底片 " + (choice + 1)}
        />
        <div>
          <div className="eyebrow">PORTRAIT CHECK · 2 / 2</div>
          <h2>两张底片都未通过质检</h2>
          <p>
            已停止自动重拍。请对照原图检查脸型、眼鼻、嘴角和光线。评分针对成片质量，不评价长相。
          </p>
          <div className="choices">
            {s.reviews.map(({ review }, index) => (
              <button
                key={index}
                className={choice === index ? "chip current" : "chip"}
                aria-pressed={choice === index}
                onClick={() => s.selectCandidate(index)}
              >
                底片 {index + 1} · {review.score} 分
              </button>
            ))}
          </div>
          <p>{s.reviews[choice].review.feedback}</p>
          <small>
            仍要用底片 {choice + 1} 生成四张造型吗？点击后千问将按四张计费。
          </small>
          <div className="actions">
            <button className="primary" onClick={s.acceptReference}>
              使用这张生成四套造型
            </button>
            <button className="secondary" onClick={s.rejectReference}>
              不生成，查看分析
            </button>
          </div>
        </div>
      </section>
    );
  return (
    <section className="split">
      <Portrait original={s.original} image={s.candidate} alt="参考人像" />
      <div>
        <div className="eyebrow">PORTRAIT CHECK</div>
        <h2>这张人像像你吗？</h2>
        <p>
          点「看原图」对照脸型、眼鼻和唇形。检查嘴角是否放松、额头是否还有强反光、肩颈是否自然。
        </p>
        <small>
          确认后，千问只用这张底片生成造型。重新拍摄会再次发送原图并单独计费。
        </small>
        <div className="actions">
          <button
            className="primary"
            disabled={!!s.busy}
            onClick={() => {
              s.acceptReference();
              window.scrollTo(0, 0);
            }}
          >
            确认使用
          </button>
          <button
            className="secondary"
            disabled={!!s.busy}
            onClick={s.optimize}
          >
            {s.busy || "重新拍摄"}
          </button>
          <button className="secondary" onClick={s.rejectReference}>
            使用原图
          </button>
        </div>
      </div>
    </section>
  );
}

export function Preview({ s, upload }: { s: Studio; upload: () => void }) {
  const { analysisConfigured, configured } = s.status;
  const minor = s.brief.audience === "儿童" || s.brief.audience === "青少年";
  const unavailable = minor && !analysisConfigured;
  const needsReference =
    !unavailable && configured && s.brief.mode !== "original" && !s.reference;
  if (s.candidate) return <Candidate s={s} />;
  return (
    <section className="split brief">
      <div className="photo-panel">
        {s.reference ? (
          <Portrait
            image={s.reference}
            original={s.original}
            alt="已确认的参考人像"
          />
        ) : (
          <img className="preview" src={s.original} alt="自拍预览" />
        )}
        {s.reference ? (
          <div className="photo-options">
            <small>
              <Icon name="check" />
              参考人像已确认
            </small>
            <button className="text-link" onClick={s.rejectReference}>
              使用原图
            </button>
          </div>
        ) : (
          <fieldset disabled={!!s.busy}>
            <div className="photo-options">
              {s.framed && (
                <button
                  className="text-link"
                  aria-pressed={s.original === s.framed}
                  onClick={() => s.applyCrop(s.framed)}
                >
                  智能构图
                </button>
              )}
              <FramingDialog source={s.source} apply={s.applyCrop} />
              {s.original !== s.source && (
                <button
                  className="text-link"
                  onClick={() => s.applyCrop(s.source)}
                >
                  还原原图
                </button>
              )}
            </div>
            <small>
              取景调整仅在本机完成。请检查五官、头顶和发尾是否完整。
            </small>
          </fieldset>
        )}
        {s.warnings.length > 0 && (
          <div className="quality">
            <strong>照片检查</strong>
            {s.warnings.map((w) => (
              <p key={w} className="warn">
                {w}
              </p>
            ))}
          </div>
        )}
      </div>
      <div>
        {!s.reference ? (
          <fieldset disabled={!!s.busy}>
            <Requirements s={s} minor={minor} />
          </fieldset>
        ) : (
          <>
            <div className="eyebrow">PORTRAIT READY</div>
            <h2>开始设计造型</h2>
            <p>
              {[
                s.brief.scene,
                s.brief.scope,
                s.brief.change,
                ...s.brief.vibes,
                ...s.brief.limits,
              ].join(" · ")}
            </p>
            {s.prefs && <p>{s.prefs}</p>}
            <button className="text-link" onClick={s.rejectReference}>
              放弃参考人像，修改需求
            </button>
          </>
        )}
        <div className="consent">
          {s.multiple && (
            <p className="warn" role="alert">
              检测到多张脸，请通过「手动调整」仅保留一人，或更换照片。
            </p>
          )}
          <small>
            {unavailable
              ? "未成年人造型需先配置 DeepSeek 分析模型，当前可体验示例。"
              : needsReference
                ? analysisConfigured
                  ? `DeepSeek 先分析原照，再对照原照检查千问底片。达到 ${portraitThreshold} 分且无明显失真，自动生成四张造型。最多两轮质检，仍未通过会询问你。最多计费 1 次分析、2 次底片、2 次质检和 4 张造型。只想先看建议可选原图试妆。`
                  : "千问将收到所选照片，生成一张参考人像，可能计费。未配置 DeepSeek，需自行检查底片。"
                : analysisConfigured
                  ? "确认分析后，所选照片和需求将发送给 DeepSeek，可能计费。你可以先看建议，再决定是否生成效果图。"
                  : configured
                    ? "当前使用基础方案。当前底片和需求将发送给千问，四套造型分别计费。"
                    : "当前仅本地预览。配置 DeepSeek 后可分析，配置千问后可出图。"}
            请使用本人或获授权的照片。
          </small>
          <div className="actions">
            <button
              className="primary"
              disabled={
                !!s.busy ||
                (s.multiple &&
                  !unavailable &&
                  (analysisConfigured || configured)) ||
                (minor && !s.brief.guardian && analysisConfigured)
              }
              onClick={() =>
                unavailable
                  ? s.sample()
                  : needsReference
                    ? s.optimize()
                    : analysisConfigured
                      ? s.analyze()
                      : configured
                        ? s.generate()
                        : s.sample()
              }
            >
              {s.busy ||
                (unavailable
                  ? "体验示例"
                  : needsReference
                    ? analysisConfigured
                      ? "分析并生成四套造型"
                      : "生成参考人像"
                    : analysisConfigured
                      ? s.error
                        ? "重新分析"
                        : "分析我的妆发"
                      : configured
                        ? "生成四套造型"
                        : "体验示例")}
            </button>
            <button className="secondary" disabled={!!s.busy} onClick={upload}>
              换一张
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
