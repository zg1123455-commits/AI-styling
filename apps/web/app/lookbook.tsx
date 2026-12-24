import { useRef, useState } from "react";
import { pair, type Studio } from "./use-studio";
import { Icon, Portrait } from "./gallery";

function parts(s: Studio, k: string) {
  const [m, h] = k.split(":").map(Number);
  const face = s.plans[m - 1],
    hair = s.plans[h - 1];
  return { m, h, face, hair, title: face.makeup + " · " + hair.hair };
}
function Pending({ s, id }: { s: Studio; id: string }) {
  const error = s.results[id]?.error;
  return (
    <div className="tile pending" role="status">
      {error ? (
        <>
          <small>{error}</small>
          <button
            className="secondary"
            disabled={s.inFlight >= 4 || !!s.busy}
            onClick={() => s.edit(id)}
          >
            重试此套
          </button>
          <small>将再次调用千问，可能计费</small>
        </>
      ) : (
        <>
          <b>✦</b>生成中…
        </>
      )}
    </div>
  );
}

function Plans({ s }: { s: Studio }) {
  return (
    <section className="plans">
      <div className="section-label">
        <h3>全部设计方案</h3>
        <small>{s.plans.length} 套 · 展开查看建议</small>
      </div>
      {s.status.configured && (
        <small>只生成一套会向千问提交照片与对应建议，按单张计费。</small>
      )}
      {s.plans.map((plan, i) => {
        const id = pair(i + 1, i + 1),
          result = s.results[id];
        return (
          <details key={id}>
            <summary>
              <i>{String(i + 1).padStart(2, "0")}</i>
              <span>
                {plan.name}
                <small>
                  {plan.makeup} · {plan.hair}
                </small>
              </span>
              <span className="plan-status">
                {result?.image
                  ? "已生成"
                  : result?.error
                    ? "未完成"
                    : result
                      ? "生成中"
                      : plan.difficulty}
              </span>
            </summary>
            <div className="plan-body">
              <p>{plan.reason}</p>
              <small>
                约 {plan.minutes} 分钟 · {plan.difficulty}
              </small>
              <small>推荐色系 · {plan.colors.join(" / ")}</small>
              {s.status.configured && (
                <button
                  className="secondary"
                  disabled={!!s.busy || (!result && s.inFlight >= 4)}
                  onClick={() => s.pick(id)}
                >
                  {result ? "查看效果" : "只生成这套"}
                  <Icon name="arrow" />
                </button>
              )}
            </div>
          </details>
        );
      })}
    </section>
  );
}

function RequestNotice({ s }: { s: Studio }) {
  return (
    <small>
      {s.status.configured
        ? "生成效果图时，当前底片、需求和对应建议会发送给千问，每张分别计费。"
        : "已完成分析。生成效果图需配置千问密钥并重启。"}
    </small>
  );
}

export function Report({ s }: { s: Studio }) {
  const p = s.profile;
  return (
    <section className="split report">
      <div className="photo-panel">
        {s.reference ? (
          <Portrait
            image={s.reference}
            original={s.original}
            alt="已确认的造型底片"
          />
        ) : (
          <img className="preview" src={s.original} alt="自拍" />
        )}
        <small>
          {s.brief.scene} · {s.brief.scope} · {s.brief.change}
        </small>
      </div>
      {!p ? (
        <div role="status">
          <div className="eyebrow">STYLE NOTES</div>
          <h2>正在分析你的自拍…</h2>
          <p>结合五官、发型与场景，设计适合你的妆发方案。</p>
        </div>
      ) : (
        <div>
          <div className="eyebrow">STYLE NOTES</div>
          <h2>你的妆发建议</h2>
          <small>分析基于所选原照，光线和角度可能影响判断。</small>
          <h3>轮廓与比例</h3>
          <p>{p.face}</p>
          <h3>五官特点</h3>
          <p>{p.features}</p>
          <h3>发长与分缝</h3>
          <p>{p.hair}</p>
          <details className="observations">
            <summary>查看五官细节与可信度</summary>
            <dl>
              {p.details.map(({ label, value, confidence }, index) => (
                <div key={index}>
                  <dt>
                    {label}
                    <small>
                      {confidence === "无法判断"
                        ? confidence
                        : "可信度" + confidence}
                    </small>
                  </dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </details>
          {s.view === "notes" ? (
            <div className="actions">
              <button className="primary" onClick={() => s.show("grid")}>
                返回造型
              </button>
            </div>
          ) : (
            <div className="decision">
              <h3>为你设计了 {p.plans.length} 套造型</h3>
              <RequestNotice s={s} />
              <div className="actions">
                {s.status.configured && (
                  <button
                    className="primary"
                    onClick={() => s.generate()}
                    disabled={!!s.busy || !!s.inFlight}
                  >
                    生成四套造型
                  </button>
                )}
                <button className="secondary" onClick={() => s.show("grid")}>
                  更多方案
                </button>
              </div>
            </div>
          )}
          <Plans s={s} />
        </div>
      )}
    </section>
  );
}

function Tile({ s, id }: { s: Studio; id: string }) {
  const image = s.results[id]?.image;
  const { face, hair, title, m, h } = parts(s, id);
  return (
    <article>
      {image ? (
        <button className="tile" onClick={() => s.pick(id)} disabled={!!s.busy}>
          <img src={image} alt={title} loading="lazy" decoding="async" />
          <span>{m === h ? String(m).padStart(2, "0") : m + " + " + h}</span>
        </button>
      ) : (
        <Pending s={s} id={id} />
      )}
      <h3>{m === h ? face.name : face.makeup}</h3>
      <small>{hair.hair}</small>
    </article>
  );
}

export function Grid({ s, upload }: { s: Studio; upload: () => void }) {
  const planList = useRef<HTMLDivElement>(null);
  const changeBrief = useRef<HTMLDialogElement>(null);
  const keys = s.plans.map((_, i) => pair(i + 1, i + 1));
  const current = keys.filter((id) => s.results[id]);
  const [moreSamples, setMoreSamples] = useState(false);
  const mixes =
    s.demo && !moreSamples
      ? []
      : Object.keys(s.results).filter((id) => !keys.includes(id));
  const generating = !!s.busy || !!s.inFlight;
  return (
    <>
      <div className="gridhead">
        <div>
          <div className="eyebrow">YOUR LOOKBOOK</div>
          <h2>{s.demo ? "示例造型" : "你的造型簿"}</h2>
        </div>
        {s.demo ? (
          <button
            className="secondary"
            onClick={() => {
              s.reset();
              upload();
            }}
          >
            上传自己的照片
          </button>
        ) : (
          <div className="toolbar">
            {s.profile && (
              <button
                className="text-link"
                disabled={!!s.busy}
                onClick={() => s.show("notes")}
              >
                查看个人分析
              </button>
            )}
            <button
              className="text-link"
              disabled={generating}
              onClick={() => changeBrief.current?.showModal()}
            >
              调整需求
            </button>
          </div>
        )}
      </div>
      {s.reviews.length > 0 && (
        <details>
          <summary>
            底片质检 ·{" "}
            {s.reviews.map((x) => x.review.score + " 分").join(" / ")} ·{" "}
            {s.reviews.some((x) => x.review.passed) ? "通过" : "手动选用"}
          </summary>
          {s.reviews.map(({ review }, i) => (
            <p key={i}>
              第 {i + 1} 轮 · {review.feedback}
            </p>
          ))}
        </details>
      )}
      {s.rounds > 1 && (
        <div className="choices rounds" aria-label="本次设计记录">
          {Array.from({ length: s.rounds }, (_, i) => (
            <button
              key={i}
              className={i === s.round ? "chip current" : "chip"}
              aria-pressed={i === s.round}
              disabled={generating}
              onClick={() => s.switchRound(i)}
            >
              第 {i + 1} 组
            </button>
          ))}
        </div>
      )}
      {current.length > 0 && (
        <>
          <p>点开造型对比原图，试试新的搭配。</p>
          <div className="cards">
            {current.map((id) => (
              <Tile s={s} id={id} key={id} />
            ))}
          </div>
        </>
      )}
      {s.demo && (
        <div className="actions">
          <button
            className="secondary"
            aria-expanded={moreSamples}
            onClick={() => setMoreSamples((prev) => !prev)}
          >
            {moreSamples ? "收起混搭示例" : "查看更多混搭示例"}
          </button>
        </div>
      )}
      {mixes.length > 0 && (
        <>
          <h3>{s.demo ? "混搭示例" : "我的混搭"}</h3>
          <div className="cards">
            {mixes.map((id) => (
              <Tile s={s} key={id} id={id} />
            ))}
          </div>
        </>
      )}
      {s.profile && (
        <div className="plan-explorer" key={s.round}>
          <div className="decision">
            <div>
              <h3>
                {s.remaining === 0
                  ? "还有想尝试的风格吗？"
                  : "还有 " + s.remaining + " 套方案可选"}
              </h3>
              <RequestNotice s={s} />
              {s.status.configured && s.remaining > 0 && (
                <small>
                  下一批将生成 {Math.min(4, s.remaining)} 张新效果图。
                </small>
              )}
              <small>
                重新设计会再次向 DeepSeek
                提交分析请求，可能计费。已有结果可按组回看。
              </small>
            </div>
            <div className="actions">
              {s.status.configured && s.remaining > 0 && (
                <button
                  className="primary"
                  disabled={generating}
                  onClick={() => s.nextBatch()}
                >
                  <Icon name="swap" />
                  {current.length ? "换一批" : "生成四套造型"}
                </button>
              )}
              <button
                className="secondary"
                disabled={generating}
                onClick={s.refreshPlans}
              >
                重新设计
              </button>
              {current.length > 0 && (
                <button
                  className="text-link"
                  onClick={() =>
                    planList.current?.scrollIntoView?.({ block: "start" })
                  }
                >
                  更多方案
                </button>
              )}
            </div>
            {s.busy && <p role="status">{s.busy}</p>}
          </div>
          <div ref={planList}>
            <Plans s={s} />
          </div>
        </div>
      )}
      <dialog ref={changeBrief}>
        <h2>重新调整需求？</h2>
        <p>
          重新设置后，本次所有分组的分析和效果图都会被清除。请先保存喜欢的照片。
        </p>
        <div className="actions">
          <button
            className="primary"
            onClick={() => {
              changeBrief.current?.close();
              s.revise();
            }}
          >
            确认调整
          </button>
          <button
            className="secondary"
            onClick={() => changeBrief.current?.close()}
          >
            取消
          </button>
        </div>
      </dialog>
    </>
  );
}

export function Detail({ s }: { s: Studio }) {
  const k = s.chosen,
    { m, h, face, hair, title } = parts(s, k);
  const image = s.results[k]?.image,
    guide = s.view === "guide";
  function choices(makeup: boolean) {
    return (
      <div className="choices">
        {s.plans.map((plan, i) => {
          const next =
            !s.demo && s.brief.scope !== "妆发一起换"
              ? pair(i + 1, i + 1)
              : makeup
                ? pair(i + 1, h)
                : pair(m, i + 1);
          const cached = !!s.results[next];
          return (
            <button
              className={next === k ? "chip current" : "chip"}
              key={next}
              aria-pressed={next === k}
              disabled={!cached && (s.demo || s.inFlight >= 4)}
              onClick={() => s.pick(next)}
            >
              {!s.demo && <i>{String(i + 1).padStart(2, "0")}</i>}
              <span>{makeup ? plan.makeup : plan.hair}</span>
              {!s.demo && s.results[next]?.image && <Icon name="check" />}
            </button>
          );
        })}
      </div>
    );
  }
  function steps(label: string, list: string[]) {
    return (
      <>
        <h3>{label}</h3>
        <ol>
          {list.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </>
    );
  }
  const changeFace = s.demo || s.brief.scope !== "只换发型";
  const changeHair = s.demo || s.brief.scope !== "只换妆容";
  return (
    <section className="split detail">
      {image ? (
        <Portrait key={k} image={image} alt={title} original={s.original} />
      ) : (
        <Pending s={s} id={k} />
      )}
      <div>
        <div className="eyebrow">{guide ? "STEP BY STEP" : "STYLE STUDIO"}</div>
        <h2>{m === h ? face.name : face.makeup}</h2>
        <p>{hair.hair}</p>
        {guide ? (
          <>
            {changeFace && steps("妆容重点", face.makeupSteps)}
            {changeHair && steps("头发打理", hair.hairSteps)}
            <button className="primary" onClick={() => s.show("grid")}>
              {s.demo ? "回到四套造型" : "回到造型簿"}
            </button>
          </>
        ) : (
          <>
            {m === h ? (
              <>
                <p>{face.reason}</p>
                <small>
                  约 {face.minutes} 分钟 · {face.difficulty}
                  {face.colors.length > 0 && " · " + face.colors.join(" / ")}
                </small>
              </>
            ) : (
              <p>
                妆容来自「{face.name}」，发型来自「{hair.name}」。
              </p>
            )}
            {image && (
              <div className="actions">
                <button className="primary" onClick={() => s.show("guide")}>
                  教我怎么做
                </button>
                <button className="secondary" onClick={s.save}>
                  保存图片
                </button>
              </div>
            )}
            <small>
              {s.demo
                ? "示例仅展示预制搭配，灰色选项暂不可用。"
                : "点击新组合立即向千问发送照片与建议并按张计费。带勾的组合可直接查看。"}
            </small>
            {changeFace && (
              <>
                <h3>只换妆容</h3>
                {choices(true)}
              </>
            )}
            {changeHair && (
              <>
                <h3>只换发型</h3>
                {choices(false)}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
