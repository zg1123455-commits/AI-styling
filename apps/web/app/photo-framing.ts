// All coordinates refer to the orientation-corrected preview bitmap.
type Point = { x: number; y: number };
type Box = Point & { width: number; height: number };
type Face = {
  boundingBox: Box;
  landmarks?: { type: string; locations: Point[] }[];
};
type FaceDetectorConstructor = new (options: {
  maxDetectedFaces: number;
  fastMode: boolean;
}) => { detect: (source: HTMLCanvasElement) => Promise<Face[]> };

export type Frame = Box & { angle: number }; // x,y are the frame center
const clamp = (x: number, low: number, high: number) =>
  Math.max(low, Math.min(x, high));

function extents(width: number, height: number, angle: number) {
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  return { width: width * c + height * s, height: width * s + height * c };
}

// Constrain the rotated crop's entire footprint to decoded pixels. Even a
// maximum pan must not introduce white wedges or invented content.
function fit(width: number, height: number, frame: Frame) {
  const bounds = extents(frame.width, frame.height, frame.angle);
  const scale = Math.min(1, width / bounds.width, height / bounds.height);
  const dx = (bounds.width * scale) / 2;
  const dy = (bounds.height * scale) / 2;
  return {
    angle: frame.angle,
    width: frame.width * scale,
    height: frame.height * scale,
    x: clamp(frame.x, dx, width - dx),
    y: clamp(frame.y, dy, height - dy),
  };
}

export function manualFrame(
  width: number,
  height: number,
  angle: number,
  zoom: number,
  offsetX: number,
  offsetY: number,
): Frame {
  if (![angle, zoom, offsetX, offsetY].every(Number.isFinite))
    throw Error("照片调整参数无效。");
  const radians = ((angle % 360) * Math.PI) / 180;
  const portraitTurn = Math.abs(Math.sin(radians)) > Math.SQRT1_2;
  const fitted = fit(width, height, {
    x: width / 2,
    y: height / 2,
    width: portraitTurn ? height : width,
    height: portraitTurn ? width : height,
    angle: radians,
  });
  const factor = clamp(zoom, 1, 3);
  const bounds = extents(fitted.width, fitted.height, radians);
  return {
    angle: radians,
    width: fitted.width / factor,
    height: fitted.height / factor,
    x:
      width / 2 + (clamp(offsetX, -1, 1) * (width - bounds.width / factor)) / 2,
    y:
      height / 2 +
      (clamp(offsetY, -1, 1) * (height - bounds.height / factor)) / 2,
  };
}

async function detectFaces(
  canvas: HTMLCanvasElement,
): Promise<Face[] | undefined> {
  const Detector = (
    globalThis as typeof globalThis & { FaceDetector?: FaceDetectorConstructor }
  ).FaceDetector;
  if (!Detector) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const detector = new Detector({ maxDetectedFaces: 8, fastMode: false });
    const faces = await Promise.race([
      detector.detect(canvas),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), 1500);
      }),
    ]);
    return faces?.filter(
      ({ boundingBox: b }) =>
        b &&
        [b.x, b.y, b.width, b.height].every(Number.isFinite) &&
        b.width > 0 &&
        b.height > 0 &&
        b.x < canvas.width &&
        b.y < canvas.height &&
        b.x + b.width > 0 &&
        b.y + b.height > 0,
    );
  } catch {
    return;
  } finally {
    clearTimeout(timer);
  }
}

function eyeAngle(face: Face) {
  const eyes = (face.landmarks ?? [])
    .filter((l) => l.type === "eye" && l.locations?.length)
    .map(({ locations }) => ({
      x: locations.reduce((sum, p) => sum + p.x, 0) / locations.length,
      y: locations.reduce((sum, p) => sum + p.y, 0) / locations.length,
    }))
    .sort((a, b) => a.x - b.x);
  if (eyes.length !== 2) return 0;
  const dx = eyes[1].x - eyes[0].x,
    dy = eyes[1].y - eyes[0].y;
  if (!Number.isFinite(dy) || !(dx >= face.boundingBox.width * 0.15)) return 0;
  return Math.atan2(dy, dx);
}

function faceFrame(
  width: number,
  height: number,
  face: Face,
  warnings: string[],
) {
  const b = face.boundingBox;
  if (Math.min(b.width, b.height) < 120 || b.height / height < 0.22)
    warnings.push("脸部占比较小，裁切无法补回缺失细节，建议使用清晰近照。");
  const roll = eyeAngle(face);
  const degrees = (Math.abs(roll) * 180) / Math.PI;
  if (degrees > 22) warnings.push("头部倾斜较大，请手动旋转或换一张正面照。");
  const angle = degrees > 3 && degrees <= 22 ? -roll : 0;
  const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const rotated = extents(b.width, b.height, angle);
  const target = Math.max(rotated.width / 0.56, (rotated.height / 0.57) * 0.8);
  const frame = fit(width, height, {
    x: center.x,
    y: center.y + b.height * 0.1,
    width: target,
    height: target / 0.8,
    angle,
  });
  const dx = center.x - frame.x,
    dy = center.y - frame.y;
  const x = Math.abs(dx * Math.cos(angle) - dy * Math.sin(angle));
  const y = Math.abs(dx * Math.sin(angle) + dy * Math.cos(angle));
  if (
    x + rotated.width * 0.53 > frame.width / 2 ||
    y + rotated.height * 0.58 > frame.height / 2
  ) {
    warnings.push("面部靠近边缘，建议保留完整头顶和下巴。");
    return;
  }
  if (angle) warnings.push("双眼连线有倾斜，可预览自动校正效果。");
  return frame;
}

// Sample at most ~20k points. Edges can suggest a focal area but cannot
// establish whether a person is present or identify any facial features.
function sample(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  box?: Box,
) {
  const x0 = clamp(Math.floor(box?.x ?? 0), 0, width - 1);
  const y0 = clamp(Math.floor(box?.y ?? 0), 0, height - 1);
  const w = clamp(Math.ceil(box?.width ?? width), 1, width - x0);
  const h = clamp(Math.ceil(box?.height ?? height), 1, height - y0);
  const pixels = ctx.getImageData(x0, y0, w, h).data;
  const step = Math.max(1, Math.ceil(Math.sqrt((w * h) / 20000)));
  const light = (i: number) =>
    0.213 * pixels[i] + 0.715 * pixels[i + 1] + 0.072 * pixels[i + 2];
  let total = 0,
    count = 0,
    edges = 0,
    energy = 0,
    cx = 0,
    cy = 0,
    mass = 0;
  for (let y = 1; y < h - 1; y += step)
    // Stagger the phase by row so repeated textures cannot alias with the grid.
    for (let x = 1 + (Math.floor(y / step) % step); x < w - 1; x += step) {
      const i = (y * w + x) * 4;
      const value = light(i),
        left = light(i - 4),
        right = light(i + 4),
        above = light(i - w * 4),
        below = light(i + w * 4);
      const gradient = Math.abs(left - right) + Math.abs(above - below);
      const weight = Math.min(gradient, 90);
      cx += x * weight;
      cy += y * weight;
      mass += weight;
      if (!box && (x < w / 4 || x > w * 0.75 || y < h / 4 || y > h * 0.75))
        continue;
      total += value;
      count++;
      if (gradient > 12) edges++;
      energy += Math.abs(4 * value - left - right - above - below);
    }
  return {
    brightness: total / Math.max(count, 1),
    soft: count > 100 && (edges / count < 0.005 || energy / count < 1.1),
    focus: mass > 0 ? { x: cx / mass, y: cy / mass } : undefined,
  };
}

export async function inspect(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  warnings: string[],
  quality?: { multiple: boolean },
): Promise<Frame | undefined> {
  const { width, height } = canvas;
  const faces = await detectFaces(canvas);
  if (quality) quality.multiple = !!faces && faces.length > 1;
  const face = faces?.length === 1 ? faces[0] : undefined;
  const { brightness, soft, focus } = sample(
    ctx,
    width,
    height,
    face?.boundingBox,
  );
  if (brightness < 45) warnings.push("画面偏暗，建议面向窗户补光后重拍。");
  else if (brightness > 225) warnings.push("画面偏亮，建议避开直射光后重拍。");
  else if (soft) warnings.push("画面细节偏少，若五官模糊请重新对焦拍摄。");
  if (face) return faceFrame(width, height, face, warnings);
  if (faces) {
    warnings.push(
      faces.length > 1
        ? "检测到多张人脸，请先手动裁出单人照片。"
        : "未检测到清晰人脸，请检查五官是否被遮挡。",
    );
    return;
  }
  warnings.push("此设备无法自动检测人脸，请确认只有一人且五官清晰。");
  if (!focus || soft) return;
  const cropWidth = Math.min(width, height * 0.8);
  if (cropWidth > width * 0.96 && cropWidth / 0.8 > height * 0.96) return;
  return fit(width, height, {
    ...focus,
    width: cropWidth,
    height: cropWidth / 0.8,
    angle: 0,
  });
}
