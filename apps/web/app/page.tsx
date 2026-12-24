"use client";
import { useRef } from "react";
import { useStudio } from "./use-studio";
import { Landing, Icon } from "./gallery";
import { Preview } from "./preview";
import { Report, Detail, Grid } from "./lookbook";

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
        return s.revise();
      case "preview":
        return s.candidate ? s.rejectReference() : home();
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
        {s.view === "home" && s.busy && <p role="status">{s.busy}</p>}
        {s.error && (
          <p role="alert" className="warn">
            {s.error}
          </p>
        )}
        {s.view === "home" ? (
          <Landing upload={upload} demo={s.sample} />
        ) : s.view === "preview" ? (
          <Preview s={s} upload={upload} />
        ) : s.view === "notes" || s.view === "report" ? (
          <Report s={s} />
        ) : s.view === "grid" ? (
          <Grid s={s} upload={upload} />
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
          上传自拍，选场景、风格和想保留的细节。用原图即可直接分析，智能优化与专业写真会在分析后生成底片，最多质检两次，通过后自动生成四套，未通过由你决定。
        </p>
        <p>
          DeepSeek
          分析五官并设计多套方案。你可以先读建议，再单独或分批生成效果图。千问每张图分别计费，尝试新混搭也会发起请求。
        </p>
        <p>
          本站不保存照片，第三方按各自服务规则处理。建议与效果图仅供参考，请在刷新或清除前保存喜欢的图片。
        </p>
        <div className="actions">
          <button className="primary" onClick={() => help.current?.close()}>
            知道了
          </button>
        </div>
      </dialog>
    </>
  );
}
