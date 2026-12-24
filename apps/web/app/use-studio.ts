import { useState, useRef, useEffect } from "react";
import { preparePhoto, savePhoto } from "./photo";
import { demoPairs, src, ids } from "./gallery";
import type {
  Analysis,
  Profile,
  Status,
  Photo,
  Edit,
} from "../../../packages/shared/contracts";
type View =
  "home" | "preview" | "report" | "notes" | "grid" | "detail" | "guide";
type Result = { image?: string; error?: string };
export const base = ids.map((i) => String(i) + i);
async function post<T>(
  path: string,
  body: Photo | Edit,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "请求失败，请稍后再试");
  return data;
}
const empty = { configured: false, analysisConfigured: false };
export function useStudio() {
  const [view, setView] = useState<View>("home"),
    [original, setPhoto] = useState(""),
    [prefs, setPrefs] = useState(""),
    [profile, setProfile] = useState<Profile>(),
    [demo, setDemo] = useState(false),
    [warnings, warn] = useState<string[]>([]),
    [error, fail] = useState(""),
    [status, configure] = useState<Status>(empty),
    [chosen, choose] = useState("22");
  const [results, update] = useState<Record<string, Result>>({});
  const session = useRef(new AbortController()),
    started = useRef(new Set<string>());
  useEffect(() => {
    session.current = new AbortController();
    return () => session.current.abort();
  }, []);
  function show(next: View) {
    setView(next);
    window.scrollTo(0, 0);
  }
  function reset() {
    session.current.abort();
    session.current = new AbortController();
    started.current.clear();
    setPhoto("");
    setPrefs("");
    setProfile(undefined);
    fail("");
    warn([]);
    setDemo(false);
    choose("22");
    update({});
    show("home");
  }
  function sample() {
    reset();
    setDemo(true);
    setPhoto(src(0));
    update(Object.fromEntries(demoPairs.map((k, i) => [k, { image: src(i) }])));
    show("grid");
  }
  async function upload(file: File) {
    session.current.abort();
    session.current = new AbortController();
    const { signal } = session.current;
    try {
      const photo = await preparePhoto(file);
      const config = await fetch("/api/status", { signal })
        .then((r) => r.json())
        .catch(() => empty);
      if (signal.aborted) return;
      configure(config);
      setPhoto(photo.image);
      warn(photo.warnings);
      setPrefs("");
      setProfile(undefined);
      fail("");
      show("preview");
    } catch (e) {
      if (!signal.aborted)
        fail(e instanceof Error ? e.message : "无法读取照片");
    }
  }
  const photo = { image: original, preferences: prefs.trim() };
  async function analyze() {
    const { signal } = session.current;
    fail("");
    setProfile(undefined);
    show("report");
    try {
      const { profile } = await post<{ profile: Analysis }>(
        "analyze",
        photo,
        signal,
      );
      if (signal.aborted) return;
      if (!profile.ok) throw Error(profile.reason);
      setProfile(profile);
    } catch (e) {
      if (!signal.aborted) {
        fail(e instanceof Error ? e.message : "分析失败");
        show("preview");
      }
    }
  }
  async function edit(k: string) {
    if (demo || started.current.has(k)) return;
    started.current.add(k);
    const { signal } = session.current;
    const put = (result: Result) => {
      if (!signal.aborted) update((prev) => ({ ...prev, [k]: result }));
    };
    put({});
    try {
      const { image } = await post<{ image: string }>(
        "edit",
        { ...photo, makeup: +k[0], hair: +k[1], profile },
        signal,
      );
      if (!image) throw Error("未收到图片");
      put({ image });
    } catch (e) {
      if (!signal.aborted) {
        started.current.delete(k);
        put({ error: e instanceof Error ? e.message : "生成失败" });
      }
    }
  }
  function generate() {
    show("grid");
    base.forEach(edit);
  }
  function pick(k: string) {
    choose(k);
    if (!results[k]) void edit(k);
    show("detail");
  }
  async function save() {
    const image = results[chosen]?.image;
    if (!image) return;
    const name = "LookMuse-" + chosen + ".jpg";
    if (demo) {
      const a = document.createElement("a");
      a.href = image;
      a.download = name;
      a.click();
      return;
    }
    try {
      await savePhoto(image, name);
    } catch {
      fail("请长按图片保存");
    }
  }
  return {
    view,
    show,
    original,
    prefs,
    setPrefs,
    profile,
    demo,
    warnings,
    error,
    status,
    chosen,
    results,
    reset,
    sample,
    upload,
    analyze,
    edit,
    generate,
    pick,
    save,
  };
}
export type Studio = ReturnType<typeof useStudio>;
