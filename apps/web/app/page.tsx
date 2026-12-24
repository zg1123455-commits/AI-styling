"use client";
import { useRef } from "react";
import { looks } from "../../../packages/shared/catalog";
import { useStudio, base, type Studio } from "./use-studio";
import { Landing, Portrait, Icon, ids, title } from "./gallery";

function Preview({
  studio: s,
  upload,
}: {
  studio: Studio;
  upload: () => void;
}) {
  const { analysisConfigured, configured } = s.status;
  return (
    <section className="split">
      <img className="preview" src={s.original} alt="自拍预览" />
      <div>
        <div className="eyebrow">YOUR SELFIE</div>
        <h2>准备好试妆了吗？</h2>
        <p>建议使用光线均匀的单人正面照，露出五官、头顶和发尾。</p>
        {s.warnings.map((w) => (
          <p key={w} className="warn">
            {w}
          </p>
        ))}
        <label>
          造型偏好（选填）
          <textarea
            maxLength={160}
            placeholder="例如：保留发色，不剪短，适合通勤"
            value={s.prefs}
            onChange={(e) => s.setPrefs(e.target.value)}
          />
        </label>
        <small>
          {analysisConfigured
            ? "确认分析后，照片和偏好将发送给 DeepSeek。分析完成后，可自行决定是否交给千问生成。"
            : configured
              ? "确认生成后，照片和偏好会直接发送给千问，四套造型分别计费。"
              : "当前仅本地预览。配置 DeepSeek 后可分析，配置千问后可出图。"}
          请使用本人或获授权的照片。
        </small>
        <div className="actions">
          <button
            className="primary"
            onClick={
              analysisConfigured
                ? s.analyze
                : configured
                  ? s.generate
                  : s.sample
            }
          >
            {analysisConfigured
              ? s.error
                ? "重新分析"
                : "分析我的妆发"
              : configured
                ? "生成四套造型"
                : "体验示例"}
          </button>
          <button className="secondary" onClick={upload}>
            换一张
          </button>
        </div>
      </div>
    </section>
  );
}
function Report({ s }: { s: Studio }) {
  const p = s.profile;
  return (
    <section className="split">
      <img className="preview" src={s.original} alt="自拍" />
      {!p ? (
        <div role="status">
          <h2>正在分析你的自拍…</h2>
          <p>观察面部轮廓、眉眼和发型，准备四套建议。</p>
        </div>
      ) : (
        <div>
          <div className="eyebrow">STYLE NOTES</div>
          <h2>你的妆发建议</h2>
          <small>基于单张照片，光线和镜头会影响判断。</small>
          <h3>轮廓与比例</h3>
          <p>{p.face}</p>
          <h3>眉眼与唇形</h3>
          <p>{p.features}</p>
          <h3>发长与分缝</h3>
          <p>{p.hair}</p>
          {looks.map((l, i) => (
            <details key={l.name} open={i === 0}>
              <summary>
                {l.name} · {l.hair}
              </summary>
              <p>{p.makeupTips[i]}</p>
              <p>{p.hairTips[i]}</p>
            </details>
          ))}
          {s.view === "report" && (
            <small>
              {s.status.configured
                ? "确认生成后，原图、个人偏好和对应分析建议会发送至千问。首批四次请求，按服务商规则计费。"
                : "已完成分析。出图需配置千问密钥并重启。"}
            </small>
          )}
          <div className="actions">
            {s.view === "notes" ? (
              <button className="primary" onClick={() => s.show("grid")}>
                返回造型
              </button>
            ) : (
              s.status.configured && (
                <button className="primary" onClick={s.generate}>
                  生成四套造型
                </button>
              )
            )}
          </div>
        </div>
      )}
    </section>
  );
}
function Pending({ s, id }: { s: Studio; id: string }) {
  const error = s.results[id]?.error;
  return (
    <div className="tile pending">
      {error ? (
        <>
          <small>{error}</small>
          <button className="secondary" onClick={() => s.edit(id)}>
            重试此套
          </button>
        </>
      ) : (
        <>
          <b>✦</b>生成中…
        </>
      )}
    </div>
  );
}
function Grid({
  s,
  home,
  upload,
}: {
  s: Studio;
  home: () => void;
  upload: () => void;
}) {
  const extra = Object.keys(s.results).filter((k) => !base.includes(k));
  function tile(k: string) {
    const image = s.results[k]?.image;
    return (
      <article key={k}>
        {image ? (
          <button className="tile" onClick={() => s.pick(k)}>
            <img src={image} alt={title(k)} />
            <span>0{k[0]}</span>
          </button>
        ) : (
          <Pending s={s} id={k} />
        )}
        <h3>{looks[+k[0] - 1].name}</h3>
        <small>{looks[+k[1] - 1].hair}</small>
      </article>
    );
  }
  return (
    <>
      <div className="gridhead">
        <div>
          <div className="eyebrow">YOUR LOOKBOOK</div>
          <h2>你的四套造型</h2>
        </div>
        {s.demo && (
          <button
            className="secondary"
            onClick={() => {
              home();
              upload();
            }}
          >
            上传自己的照片
          </button>
        )}
      </div>
      {s.profile && (
        <button className="plain" onClick={() => s.show("notes")}>
          查看个人分析
        </button>
      )}
      <p>点开造型对比原图，单独更换妆容或发型。</p>
      <div className="cards">{base.map(tile)}</div>
      {!s.demo && extra.length > 0 && (
        <>
          <h3>我的混搭</h3>
          <div className="cards">{extra.map(tile)}</div>
        </>
      )}
    </>
  );
}
function Detail({ s }: { s: Studio }) {
  const k = s.chosen,
    m = +k[0] - 1,
    h = +k[1] - 1,
    face = looks[m],
    hair = looks[h],
    image = s.results[k]?.image,
    guide = s.view === "guide";
  function choices(makeup: boolean) {
    return (
      <div className="choices">
        {ids.map((i) => {
          const next = makeup ? i + k[1] : k[0] + i;
          return (
            <button
              key={next}
              className={next === k ? "chip current" : "chip"}
              disabled={s.demo && !s.results[next]}
              onClick={() => s.pick(next)}
            >
              {makeup ? looks[i - 1].name : looks[i - 1].hair}
            </button>
          );
        })}
      </div>
    );
  }
  function steps(label: string, list: string[], tip?: string) {
    return (
      <>
        <h3>{label}</h3>
        <ol>
          {tip && <li>{tip}</li>}
          {list.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
      </>
    );
  }
  return (
    <section className="split">
      {image ? (
        <Portrait key={k} original={s.original} image={image} alt={title(k)} />
      ) : (
        <Pending s={s} id={k} />
      )}
      <div>
        <div className="eyebrow">{guide ? "STEP BY STEP" : "STYLE STUDIO"}</div>
        <h2>{face.name}</h2>
        <p>{hair.hair}</p>
        {guide ? (
          <>
            {steps("妆容重点", face.makeupSteps, s.profile?.makeupTips[m])}
            {steps("头发打理", hair.hairSteps, s.profile?.hairTips[h])}
            <button className="primary" onClick={() => s.show("grid")}>
              回到四套造型
            </button>
          </>
        ) : (
          <>
            <p>{face.tip}</p>
            <h3>只换妆容</h3>
            {choices(true)}
            <h3>只换发型</h3>
            {choices(false)}
            <small>
              {s.demo
                ? "示例仅展示预制搭配，灰色选项暂不可用。"
                : "选择新搭配会再次发送原图并可能计费，已生成的组合可直接切换。"}
            </small>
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
          </>
        )}
      </div>
    </section>
  );
}
export default function Page() {
  const s = useStudio(),
    file = useRef<HTMLInputElement>(null),
    clear = useRef<HTMLDialogElement>(null),
    help = useRef<HTMLDialogElement>(null);
  const upload = () => file.current?.click();
  const home = () =>
    s.original && !s.demo ? clear.current?.showModal() : s.reset();
  function back() {
    switch (s.view) {
      case "guide":
        return s.show("detail");
      case "notes":
      case "detail":
        return s.show("grid");
      case "report":
        return s.profile ? s.show("preview") : home();
      default:
        return home();
    }
  }
  return (
    <>
      <header>
        <button className="brand plain" onClick={home}>
          LookMuse<span>✦</span>
        </button>
        <button
          className="plain help"
          onClick={() => help.current?.showModal()}
        >
          使用说明 <b>?</b>
        </button>
      </header>
      <main>
        {s.view !== "home" && (
          <div className="bar">
            <button className="plain" onClick={back}>
              <Icon name="back" />
              返回
            </button>
            {s.demo ? (
              <span>示例体验</span>
            ) : (
              <button className="secondary" onClick={home}>
                清除照片
              </button>
            )}
          </div>
        )}
        {s.error && (
          <p role="alert" className="warn">
            {s.error}
          </p>
        )}
        {s.view === "home" ? (
          <Landing upload={upload} demo={s.sample} />
        ) : s.view === "preview" ? (
          <Preview studio={s} upload={upload} />
        ) : s.view === "notes" || s.view === "report" ? (
          <Report s={s} />
        ) : s.view === "grid" ? (
          <Grid s={s} home={home} upload={upload} />
        ) : (
          <Detail s={s} />
        )}
      </main>
      <input
        hidden
        type="file"
        aria-label="选择自拍"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        ref={file}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void s.upload(f);
        }}
      />
      <dialog ref={clear}>
        <h2>清除本次照片？</h2>
        <p>
          原图和结果会从本次页面移除，请先保存喜欢的造型。已发送的请求可能仍会计费。
        </p>
        <div className="actions">
          <button
            className="primary"
            onClick={() => {
              clear.current?.close();
              s.reset();
            }}
          >
            确认清除
          </button>
          <button className="secondary" onClick={() => clear.current?.close()}>
            取消
          </button>
        </div>
      </dialog>
      <dialog ref={help}>
        <h2>如何体验</h2>
        <p>
          选择「体验示例」即可浏览四套预制造型。点开任意一套，切换妆容、发型或查看教程。
        </p>
        <p>
          DeepSeek
          负责分析，千问负责出图。本站不保存照片，第三方按各自服务规则处理。四套造型分别发送四次请求，新组合单独生成。图片仅供参考，教程按风格提供。
        </p>
        <p>刷新或清除页面会丢失结果，请先保存。</p>
        <div className="actions">
          <button className="primary" onClick={() => help.current?.close()}>
            知道了
          </button>
        </div>
      </dialog>
    </>
  );
}
