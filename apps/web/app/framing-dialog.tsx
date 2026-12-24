import { useEffect, useRef, useState } from "react";
import { reframePhoto } from "./photo";
import { Icon } from "./gallery";

const controls = [
  { field: "angle", label: "旋转", min: -45, max: 45, step: 0.5 },
  { field: "zoom", label: "放大", min: 1, max: 3, step: 0.05 },
  { field: "offsetX", label: "左右取景", min: -1, max: 1, step: 0.02 },
  { field: "offsetY", label: "上下取景", min: -1, max: 1, step: 0.02 },
] as const;
const initial = { angle: 0, zoom: 1, offsetX: 0, offsetY: 0 };

export function FramingDialog({
  source,
  apply,
}: {
  source: string;
  apply: (image: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [position, setPosition] = useState(initial);
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState(0);
  const [output, setOutput] = useState(source);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || (position === initial && !turns)) return;
    let stale = false;
    const { angle, zoom, offsetX, offsetY } = position;
    const timer = window.setTimeout(async () => {
      try {
        const image = await reframePhoto(
          source,
          90 * turns + angle,
          zoom,
          offsetX,
          offsetY,
        );
        if (!stale) setOutput(image);
      } catch (err) {
        if (!stale)
          setError(
            err instanceof Error
              ? err.message
              : "这次调整未完成，请还原后重试。",
          );
      } finally {
        if (!stale) setPending(false);
      }
    }, 130);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [position, source, open, turns]);

  function reset() {
    setOutput(source);
    setTurns(0);
    setPosition(initial);
    setPending(false);
    setError("");
  }

  return (
    <>
      <button
        className="text-link"
        onClick={() => {
          reset();
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <Icon name="frame" />
        手动调整
      </button>
      <dialog
        aria-label="调整构图"
        className="framing"
        ref={dialog}
        onClose={() => setOpen(false)}
      >
        {open && (
          <>
            <h2>调整构图</h2>
            <small>从原图重新取景，尽量保留头顶和发尾。</small>
            <img src={output} alt="调整后的构图" aria-busy={pending} />
            <button
              className="text-link"
              onClick={() => {
                setPending(true);
                setError("");
                setTurns((current) => current + 1);
              }}
            >
              顺时针旋转 90°
            </button>
            {controls.map(({ field, label, min, max, step }) => (
              <label key={field} className="slider">
                {label}
                <input
                  aria-label={label}
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  disabled={
                    field.startsWith("offset") &&
                    position.zoom === 1 &&
                    !position.angle
                  }
                  value={position[field]}
                  onChange={({ target }) => {
                    setError("");
                    setPending(true);
                    setPosition({ ...position, [field]: Number(target.value) });
                  }}
                />
                <span>
                  {field === "angle"
                    ? position.angle + "°"
                    : Math.round(position[field] * 100) + "%"}
                </span>
              </label>
            ))}
            {error && (
              <p role="alert" className="warn">
                {error}
              </p>
            )}
            <div className="actions">
              <button
                className="primary"
                disabled={!!error || pending}
                onClick={() => {
                  apply(output);
                  dialog.current?.close();
                }}
              >
                应用构图
              </button>
              <button className="secondary" onClick={reset}>
                还原
              </button>
              <button className="plain" onClick={() => dialog.current?.close()}>
                取消
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
