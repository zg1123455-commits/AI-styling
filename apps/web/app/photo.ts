import { inspect, manualFrame, type Frame } from "./photo-framing";
// Local only. Redrawing the decoded image flattens orientation and drops EXIF/GPS.
const LIMIT = 20 * 1024 * 1024;
const EDGE = 1536;

async function format(file: Blob) {
  if (!file?.size || typeof file.slice !== "function")
    throw Error("请选择一张有效的照片。");
  if (file.size > LIMIT) throw Error("照片超过 20 MB，请选择较小的照片。");
  const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const tag = String.fromCharCode(...bytes);
  if (tag.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (tag.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (tag.startsWith("RIFF") && tag.slice(8, 12) === "WEBP")
    return "image/webp";
  if (
    tag.slice(4, 8) === "ftyp" &&
    /heic|heix|hevc|hevx|mif1|msf1/.test(tag.slice(8))
  ) {
    return "image/heic";
  }
  throw Error("请选择 JPG、PNG、WebP 或设备支持的 HEIC 照片。");
}

async function decode(blob: Blob, type: string) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(blob, { imageOrientation: "from-image" });
    } catch {
      /* Some mobile browsers can decode HEIC only with an img element. */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    return img;
  } catch {
    throw Error(
      type === "image/heic"
        ? "当前设备无法读取这张 HEIC 照片，请转为 JPG 后再试。"
        : "照片无法解码，请换一张完整的照片。",
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Source = HTMLImageElement | ImageBitmap;

async function withImage<T>(
  file: Blob,
  process: (source: Source, width: number, height: number) => Promise<T>,
) {
  const type = await format(file);
  const src = await decode(
    file.type === type ? file : file.slice(0, file.size, type),
    type,
  );
  try {
    const w = "naturalWidth" in src ? src.naturalWidth : src.width,
      h = "naturalHeight" in src ? src.naturalHeight : src.height;
    if (!w || !h) throw Error("没有读取到照片尺寸，请重新选择。");
    if (w * h > 64e6) throw Error("照片分辨率过高，请缩小至 6400 万像素以内。");
    if (Math.min(w, h) < 128 || Math.max(w, h) / Math.min(w, h) > 4)
      throw Error("照片过小或过窄，请使用完整的正面自拍。");
    return await process(src, w, h);
  } catch (err) {
    if (err instanceof Error && /[\u4e00-\u9fff]/.test(err.message)) throw err;
    throw Error("照片处理失败，请换一张较小的照片。", { cause: err });
  } finally {
    if ("close" in src) src.close();
  }
}

function localBlob(dataUrl: string) {
  const match = /^data:(image\/(?:jpeg|webp|png));base64,/.exec(dataUrl);
  if (!match || dataUrl.length > Math.ceil(LIMIT / 3) * 4 + 64)
    throw Error("无法读取这张照片。");
  try {
    const raw = atob(dataUrl.slice(match[0].length));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Blob([bytes], { type: match[1] });
  } catch (cause) {
    throw Error("照片编码无效。", { cause });
  }
}

function jpeg(canvas: HTMLCanvasElement) {
  for (const quality of [0.89, 0.77, 0.62]) {
    const image = canvas.toDataURL("image/jpeg", quality);
    if (!image.startsWith("data:image/jpeg;base64,")) break;
    if (image.length <= 3000000) return image;
  }
  throw Error("照片转换失败，请换一张较小的照片。");
}

function draw(src: Source, w: number, h: number, frame?: Frame) {
  const canvas = document.createElement("canvas");
  const cw = frame?.width ?? w,
    ch = frame?.height ?? h;
  if (Math.round(Math.min(cw, ch)) < 128)
    throw Error("裁切后的照片太小，请降低放大倍数或换用更清晰的照片。");
  const scale = Math.min(1, EDGE / Math.max(cw, ch));
  canvas.width = Math.round(cw * scale);
  canvas.height = Math.round(ch * scale);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw Error("设备暂时无法处理照片，请关闭其他页面后重试。");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  if (frame) {
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(canvas.width / cw, canvas.height / ch);
    ctx.rotate(frame.angle);
    ctx.drawImage(src, -frame.x, -frame.y, w, h);
  } else ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

function render(src: Source, w: number, h: number, frame?: Frame) {
  const { canvas } = draw(src, w, h, frame);
  try {
    return jpeg(canvas);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function reframePhoto(
  image: string,
  angle: number,
  zoom: number,
  offsetX: number,
  offsetY: number,
): Promise<string> {
  return withImage(localBlob(image), async (src, w, h) =>
    render(src, w, h, manualFrame(w, h, angle, zoom, offsetX, offsetY)),
  );
}

export async function checkCrop(image: string) {
  return withImage(localBlob(image), async (src, w, h) => {
    const { canvas, ctx } = draw(src, w, h);
    const quality = { multiple: false, warnings: [] as string[] };
    try {
      await inspect(canvas, ctx, quality.warnings, quality);
      return quality;
    } finally {
      canvas.width = canvas.height = 0;
    }
  });
}

export async function compressReference(dataUrl: string): Promise<string> {
  return withImage(localBlob(dataUrl), async (src, w, h) => render(src, w, h));
}

export async function preparePhoto(file: Blob): Promise<{
  image: string;
  warnings: string[];
  multiple: boolean;
  framed?: string;
}> {
  return withImage(file, async (src, w, h) => {
    const warnings: string[] = [];
    if (Math.min(w, h) < 512)
      warnings.push("照片分辨率偏低，建议换用更清晰的原图。");
    const { canvas, ctx } = draw(src, w, h);
    try {
      const quality = { multiple: false };
      const frame = await inspect(canvas, ctx, warnings, quality);
      const image = jpeg(canvas);
      if (!frame) return { image, warnings, ...quality };
      // Apply the preview transform directly to the full-resolution source.
      const sx = w / canvas.width,
        sy = h / canvas.height;
      if (Math.min(frame.width * sx, frame.height * sy) < 128)
        return { image, warnings, ...quality };
      const framed = render(src, w, h, {
        angle: frame.angle,
        x: frame.x * sx,
        y: frame.y * sy,
        width: frame.width * sx,
        height: frame.height * sy,
      });
      return { image, warnings, framed, ...quality };
    } finally {
      canvas.width = canvas.height = 0;
    }
  });
}

export async function savePhoto(dataURL: string, filename = "LookMuse.jpg") {
  const match = /^data:image\/(jpeg|png|webp);base64,/i.exec(dataURL);
  if (!match) throw Error("没有可保存的照片。");
  const ext = match[1].toLowerCase().replace("jpeg", "jpg");
  const name =
    filename.replace(/[\\/]/g, "-").replace(/\.(jpe?g|png|webp)$/i, "") +
    "." +
    ext;
  if (
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    typeof File === "function"
  ) {
    try {
      const bytes = Uint8Array.from(atob(dataURL.slice(match[0].length)), (c) =>
        c.charCodeAt(0),
      );
      const file = new File([bytes], name, {
        type: "image/" + match[1].toLowerCase(),
      });
      const payload = { files: [file] };
      if (navigator.canShare(payload)) {
        await navigator.share(payload);
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
    }
  }
  const link = document.createElement("a");
  link.download = name;
  link.href = dataURL;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
  }
}
