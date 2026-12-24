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

function exposure(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  // Sample the center, reducing the effect of a bright or dark backdrop.
  const w = Math.ceil(width / 2),
    h = Math.ceil(height / 2);
  const pixels = ctx.getImageData(
    Math.floor(width / 4),
    Math.floor(height / 4),
    w,
    h,
  ).data;
  let light = 0;
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 4096)));
  let count = 0;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      light +=
        0.213 * pixels[i] + 0.715 * pixels[i + 1] + 0.072 * pixels[i + 2];
      count++;
    }
  }
  return light / count;
}

export async function preparePhoto(file: Blob) {
  const type = await format(file);
  const src = await decode(
    file.type === type ? file : file.slice(0, file.size, type),
    type,
  );
  let canvas;
  try {
    const w = "naturalWidth" in src ? src.naturalWidth : src.width,
      h = "naturalHeight" in src ? src.naturalHeight : src.height;
    if (!w || !h) throw Error("没有读取到照片尺寸，请重新选择。");
    if (w * h > 64e6) throw Error("照片分辨率过高，请缩小至 6400 万像素以内。");
    if (Math.min(w, h) < 128 || Math.max(w, h) / Math.min(w, h) > 4)
      throw Error("照片过小或过窄，请使用完整的正面自拍。");
    const warnings = [];
    if (Math.min(w, h) < 512)
      warnings.push("照片分辨率偏低，建议换用更清晰的原图。");
    const scale = Math.min(1, EDGE / Math.max(w, h));
    canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw Error("设备暂时无法处理照片，请关闭其他页面后重试。");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const value = exposure(ctx, canvas.width, canvas.height);
    if (value < 45) warnings.push("画面偏暗，建议面向窗户补光后重拍。");
    if (value > 225) warnings.push("画面偏亮，建议避开直射光后重拍。");
    let image = canvas.toDataURL("image/jpeg", 0.89);
    if (image.length > 3_000_000) image = canvas.toDataURL("image/jpeg", 0.77);
    if (!image.startsWith("data:image/jpeg;base64,"))
      throw Error("照片转换失败，请换一张较小的照片。");
    return { image, warnings };
  } catch (err) {
    if (err instanceof Error && /[\u4e00-\u9fff]/.test(err.message)) throw err;
    throw Error("照片处理失败，请换一张较小的照片。", { cause: err });
  } finally {
    if ("close" in src) src.close();
    if (canvas) canvas.width = canvas.height = 0;
  }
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
