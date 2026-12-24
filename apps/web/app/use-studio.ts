import { useState, useRef, useEffect, type SetStateAction } from "react";
import { preparePhoto, savePhoto, compressReference, checkCrop } from "./photo";
import { demoPairs, src } from "./gallery";
import {
  defaultBrief,
  type Analysis,
  type Brief,
  type Profile,
  type PortraitReview,
  type Status,
  type Photo,
} from "../../../packages/shared/contracts";
import { basicPlans, pair, post, checkConsent } from "./studio-model";

export { pair };
type View =
  "home" | "preview" | "report" | "notes" | "grid" | "detail" | "guide";
type Result = { image?: string; error?: string };
type Round = { profile?: Profile; results: Record<string, Result> };
const empty = { configured: false, analysisConfigured: false };
const emptyRound = (): Round => ({ results: {} });
const message = (e: unknown) =>
  e instanceof Error ? e.message : "操作失败，请重试。";

export function useStudio() {
  const [view, setView] = useState<View>("home");
  const [source, setSource] = useState(""),
    [original, setOriginal] = useState(""),
    [framed, setFramed] = useState("");
  const [prefs, updatePrefs] = useState(""),
    [brief, updateBrief] = useState<Brief>(defaultBrief);
  const [reviews, setReviews] = useState<
    { image: string; review: PortraitReview }[]
  >([]);
  const [candidate, setCandidate] = useState(""),
    [reference, setReference] = useState("");
  const [multiple, setMultiple] = useState(false);
  const [demo, setDemo] = useState(false),
    [warnings, warn] = useState<string[]>([]);
  const [error, fail] = useState(""),
    [status, configure] = useState<Status>(empty),
    [busy, setBusy] = useState("");
  const [chosen, choose] = useState(pair(1, 1));
  const [history, setHistory] = useState<Round[]>(() => [emptyRound()]);
  const [round, setRound] = useState(0);
  const { profile, results } = history[round];
  const plans = profile?.plans ?? basicPlans;
  const remainingKeys = plans
    .map((_, i) => pair(i + 1, i + 1))
    .filter((k) => !results[k]);
  const session = useRef(new AbortController()),
    lock = useRef(false);
  const pending = useRef(new Set<string>()),
    [inFlight, setInFlight] = useState(0);
  useEffect(() => {
    session.current = new AbortController();
    return () => session.current.abort();
  }, []);
  function show(next: View) {
    setView(next);
    window.scrollTo(0, 0);
  }
  function cancel() {
    session.current.abort();
    session.current = new AbortController();
    lock.current = false;
    setBusy("");
    fail("");
    pending.current.clear();
    setInFlight(0);
  }
  function clearPlans() {
    cancel();
    setHistory([emptyRound()]);
    setRound(0);
    choose(pair(1, 1));
  }
  function clearPortrait() {
    setReviews([]);
    setCandidate("");
    setReference("");
  }
  function setBrief(next: SetStateAction<Brief>) {
    if (lock.current) return;
    updateBrief(next);
    clearPortrait();
    fail("");
  }
  function setPrefs(next: string) {
    if (!lock.current) {
      updatePrefs(next);
      clearPortrait();
      fail("");
    }
  }
  function reset() {
    clearPlans();
    clearPortrait();
    setSource("");
    setFramed("");
    setOriginal("");
    updatePrefs("");
    updateBrief(defaultBrief);
    setDemo(false);
    warn([]);
    setMultiple(false);
    show("home");
  }
  function sample() {
    reset();
    setDemo(true);
    setOriginal(src(0));
    setHistory([
      {
        results: Object.fromEntries(
          demoPairs
            .slice(1)
            .map((k, i) => [pair(+k[0], +k[1]), { image: src(i + 1) }]),
        ),
      },
    ]);
    show("grid");
  }
  function revise() {
    clearPlans();
    show("preview");
  }
  function applyCrop(image: string) {
    if (!image || lock.current) return;
    clearPlans();
    clearPortrait();
    void run("正在检查构图", async (signal) => {
      const result = await checkCrop(image);
      if (signal.aborted) return;
      setOriginal(image);
      warn(result.warnings);
      setMultiple(result.multiple);
    });
  }
  // Only one paid planning or portrait step per session. Never accept late
  // responses after clearing a photo, changing inputs or starting a new upload.
  async function run(
    label: string,
    task: (signal: AbortSignal) => Promise<void>,
    onError?: () => void,
  ) {
    if (lock.current || pending.current.size) return;
    lock.current = true;
    setBusy(label);
    fail("");
    const { signal } = session.current;
    try {
      await task(signal);
    } catch (e) {
      if (!signal.aborted) {
        fail(message(e));
        onError?.();
      }
    } finally {
      if (!signal.aborted) {
        lock.current = false;
        setBusy("");
      }
    }
  }
  async function upload(file: File) {
    cancel();
    await run("正在检查照片", async (signal) => {
      const photo = await preparePhoto(file);
      if (signal.aborted) return;
      const config = await fetch("/api/status", { signal })
        .then((r) => (r.ok ? r.json() : empty))
        .catch(() => empty);
      if (signal.aborted) return;
      configure(config);
      updateBrief((prev) => ({
        ...prev,
        mode: config.configured ? "smart" : "original",
      }));
      setSource(photo.image);
      setFramed(photo.framed ?? "");
      setOriginal(photo.image);
      warn(photo.warnings);
      setMultiple(photo.multiple);
      clearPortrait();
      setDemo(false);
      setHistory([emptyRound()]);
      setRound(0);
      show("preview");
    });
  }
  const photo: Photo = { image: original, preferences: prefs.trim(), brief };
  function canSend(needsReference = true) {
    if (!original || demo) return false;
    if (multiple) {
      fail("请先手动裁出单人照片，或更换照片。");
      return false;
    }
    const problem = checkConsent(brief);
    if (problem) {
      fail(problem);
      return false;
    }
    if (needsReference && brief.mode !== "original" && !reference) {
      fail("请先生成并确认参考人像，或选择原图试妆。");
      return false;
    }
    return true;
  }
  function releasePortrait(image: string, approved: Profile) {
    setCandidate("");
    setReference(image);
    fail("");
    show("grid");
    for (let i = 1; i <= 4; i++)
      void edit(pair(i, i), { profile: approved, reference: image });
  }
  async function optimize() {
    if (
      !status.configured ||
      brief.mode === "original" ||
      !canSend(false) ||
      lock.current ||
      reviews.length
    )
      return;
    await run("DeepSeek 正在检查原照与设计造型", async (signal) => {
      const makePortrait = async (corrections?: string) => {
        const { image } = await post<{ image: string }>(
          "optimize",
          { ...photo, corrections },
          signal,
        );
        signal.throwIfAborted();
        const result = await compressReference(image);
        signal.throwIfAborted();
        return result;
      };
      if (!status.analysisConfigured) {
        setBusy("正在生成参考人像");
        setCandidate(await makePortrait());
        return;
      }
      const { profile: analysis } = await post<{ profile: Analysis }>(
        "analyze",
        photo,
        signal,
      );
      signal.throwIfAborted();
      if (!analysis.ok) throw Error(analysis.reason);
      setHistory([{ profile: analysis, results: {} }]);
      setRound(0);
      let feedback = "";
      const attempts: { image: string; review: PortraitReview }[] = [];
      for (const attempt of [1, 2]) {
        setBusy("千问正在生成第 " + attempt + " 张底片");
        const image = await makePortrait(
          [analysis.corrections, feedback]
            .filter(Boolean)
            .join("；")
            .slice(0, 600),
        );
        setBusy("DeepSeek 正在质检底片（" + attempt + "/2）");
        const { review } = await post<{ review: PortraitReview }>(
          "review",
          { ...photo, reference: image, attempt },
          signal,
        );
        signal.throwIfAborted();
        attempts.push({ image, review });
        if (review.passed) {
          setReviews(attempts);
          releasePortrait(image, analysis);
          return;
        }
        feedback = review.feedback;
      }
      // Never request a third review. Let the user compare both attempts.
      setReviews(attempts);
      setCandidate(
        attempts[1].review.score > attempts[0].review.score
          ? attempts[1].image
          : attempts[0].image,
      );
    });
  }
  function acceptReference() {
    if (!candidate || lock.current) return;
    if (profile && reviews.length) {
      releasePortrait(candidate, profile);
      return;
    }
    setReference(candidate);
    setCandidate("");
    fail("");
  }
  function rejectReference() {
    const analyzed = profile;
    cancel();
    clearPortrait();
    updateBrief((prev) => ({ ...prev, mode: "original" }));
    if (analyzed && candidate) show("report");
  }
  async function design(more: boolean) {
    if (!status.analysisConfigured || !canSend()) return;
    await run(
      more ? "正在设计新方案" : "正在分析五官与设计造型",
      async (signal) => {
        if (!more) show("report");
        const exclude = more
          ? history
              .flatMap((h) => h.profile?.plans.map((p) => p.name) ?? [])
              .slice(-48)
          : undefined;
        const data = await post<{ profile: Analysis }>(
          "analyze",
          { ...photo, exclude },
          signal,
        );
        if (signal.aborted) return;
        if (!data.profile.ok) throw Error(data.profile.reason);
        const next = { profile: data.profile, results: {} };
        if (more) {
          setHistory([...history, next]);
          setRound(history.length);
          show("grid");
        } else {
          setHistory([next]);
          setRound(0);
        }
      },
      () => {
        if (!more) show("preview");
      },
    );
  }
  function switchRound(index: number) {
    if (lock.current || !history[index] || pending.current.size) return;
    fail("");
    setRound(index);
    show("grid");
  }
  async function edit(
    k: string,
    approved?: { profile: Profile; reference: string },
  ) {
    const activeProfile = approved?.profile ?? profile;
    const activePlans = activeProfile?.plans ?? plans;
    if (
      (lock.current && !approved) ||
      pending.current.has(k) ||
      results[k]?.image ||
      !status.configured ||
      !canSend(!approved)
    )
      return;
    if (pending.current.size >= 4) {
      fail("已有四套造型正在生成，请稍后再试。");
      return;
    }
    const [makeup, hair] = k.split(":").map(Number);
    if (!activePlans[makeup - 1] || !activePlans[hair - 1]) return;
    fail("");
    pending.current.add(k);
    setInFlight(pending.current.size);
    const { signal } = session.current;
    const put = (result: Result) => {
      if (!signal.aborted)
        setHistory((prev) =>
          prev.map((r, i) =>
            i === round ? { ...r, results: { ...r.results, [k]: result } } : r,
          ),
        );
    };
    put({});
    try {
      const { image } = await post<{ image: string }>(
        "edit",
        {
          ...photo,
          makeup,
          hair,
          profile: activeProfile,
          reference: (approved?.reference ?? reference) || undefined,
        },
        signal,
      );
      if (!image) throw Error("未收到图片");
      put({ image });
    } catch (e) {
      put({ error: message(e) });
    } finally {
      if (!signal.aborted) {
        pending.current.delete(k);
        setInFlight(pending.current.size);
      }
    }
  }
  function batch(keys: string[]) {
    if (
      !keys.length ||
      lock.current ||
      pending.current.size ||
      !status.configured ||
      !canSend()
    )
      return;
    show("grid");
    keys.forEach((k) => void edit(k));
  }
  function generate(start = 0) {
    batch(
      plans
        .slice(start, start + 4)
        .map((_, i) => pair(start + i + 1, start + i + 1))
        .filter((k) => !results[k]),
    );
  }
  function nextBatch() {
    batch(remainingKeys.slice(0, 4));
  }
  function pick(k: string) {
    if (lock.current) return;
    if (!results[k]) {
      if (demo || !status.configured || !canSend()) return;
      if (pending.current.size >= 4) {
        fail("已有四套造型正在生成，请稍后再试。");
        return;
      }
      void edit(k);
    }
    choose(k);
    show("detail");
  }
  async function save() {
    const image = results[chosen]?.image;
    if (!image) return;
    const name =
      "LookMuse-" + (round + 1) + "-" + chosen.replace(":", "-") + ".jpg";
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
    source,
    framed,
    applyCrop,
    prefs,
    setPrefs,
    brief,
    setBrief,
    profile,
    plans,
    demo,
    warnings,
    multiple,
    error,
    status,
    chosen,
    results,
    reset,
    sample,
    upload,
    analyze: () => design(false),
    refreshPlans: () => design(true),
    edit,
    generate,
    pick,
    save,
    reference,
    candidate,
    reviews,
    selectCandidate: (index: number) => {
      if (reviews[index]) setCandidate(reviews[index].image);
    },
    optimize,
    acceptReference,
    rejectReference,
    revise,
    busy,
    nextBatch,
    remaining: remainingKeys.length,
    round,
    rounds: history.length,
    switchRound,
    inFlight,
  };
}
export type Studio = ReturnType<typeof useStudio>;
