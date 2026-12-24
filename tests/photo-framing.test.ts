import test from "node:test";
import assert from "node:assert/strict";
import { manualFrame, inspect } from "../apps/web/app/photo-framing";
import { preparePhoto, reframePhoto } from "../apps/web/app/photo";

test("旋转和极端位移下，取景框的四个顶点始终落在原图内", () => {
  for (const [width, height] of [
    [128, 512],
    [512, 128],
    [601, 803],
    [501, 501],
  ]) {
    for (let deg = -180; deg <= 180; deg += 5) {
      for (const zoom of [1, 1.7, 3]) {
        for (const pan of [-1, 0, 1]) {
          const f = manualFrame(width, height, deg, zoom, pan, -pan);
          for (const dx of [-f.width / 2, f.width / 2])
            for (const dy of [-f.height / 2, f.height / 2]) {
              const x = f.x + dx * Math.cos(f.angle) + dy * Math.sin(f.angle);
              const y = f.y - dx * Math.sin(f.angle) + dy * Math.cos(f.angle);
              assert.ok(
                x >= -1e-7 &&
                  x <= width + 1e-7 &&
                  y >= -1e-7 &&
                  y <= height + 1e-7,
              );
            }
        }
      }
    }
  }
  assert.throws(() => manualFrame(800, 600, NaN, 1, 0, 0), /参数/);
  assert.deepEqual(manualFrame(800, 600, 0, 2, -1, 1), {
    width: 400,
    height: 300,
    x: 200,
    y: 450,
    angle: 0,
  });
});

const face = {
  boundingBox: { x: 340, y: 285, width: 100, height: 120 },
  landmarks: [
    { type: "eye", locations: [{ x: 410, y: 344 }] },
    { type: "eye", locations: [{ x: 370, y: 336 }] },
  ],
};
function getImageData(_x: number, _y: number, w: number, h: number) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    const value = ((Math.floor(i / 4) % w) % 5) * 40 + 45;
    data.fill(value, i, i + 4);
  }
  return { data };
}
test("本地单人检测、眼部校正、小脸警告及全分辨率裁切", async (t) => {
  const rotations: number[] = [],
    sizes: number[][] = [];
  const image = "data:image/jpeg;base64,/9j/";
  Object.assign(globalThis, {
    FaceDetector: class {
      async detect() {
        return [face];
      }
    },
    createImageBitmap: async () => ({ width: 3072, height: 3072, close() {} }),
    document: {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          getImageData,
          fillRect() {},
          drawImage() {},
          scale() {},
          translate() {},
          rotate(angle: number) {
            rotations.push(angle);
          },
        }),
        toDataURL() {
          sizes.push([this.width, this.height]);
          return image;
        },
      }),
    },
  });
  t.after(() => {
    for (const k of ["FaceDetector", "createImageBitmap", "document"])
      Reflect.deleteProperty(globalThis, k);
  });
  const photo = await preparePhoto(new Blob([new Uint8Array([255, 216, 255])]));
  assert.equal(photo.image, image);
  assert.equal(photo.framed, image);
  assert.match(photo.warnings.join(), /占比较小/);
  assert.match(photo.warnings.join(), /倾斜/);
  assert.deepEqual(sizes[0], [1536, 1536]);
  assert.ok(
    sizes[1][0] > 350 && Math.abs(sizes[1][0] / sizes[1][1] - 0.8) < 0.005,
  );
  assert.equal(rotations[0], -Math.atan2(8, 40));
  await reframePhoto(image, -15, 3, 0, 0);
  assert.equal(rotations[1], -Math.PI / 12);
});

test("多人和未检测到人脸时不自动选人，检测器故障时仍可按主体构图", async (t) => {
  const canvas = { width: 800, height: 600 } as HTMLCanvasElement;
  const ctx = { getImageData } as unknown as CanvasRenderingContext2D;
  t.after(() => {
    Reflect.deleteProperty(globalThis, "FaceDetector");
  });
  let subjects = [face, face];
  Object.assign(globalThis, {
    FaceDetector: class {
      async detect() {
        return subjects;
      }
    },
  });
  const warnings: string[] = [];
  assert.equal(await inspect(canvas, ctx, warnings), undefined);
  assert.match(warnings.join(), /多张/);
  subjects = [];
  assert.equal(await inspect(canvas, ctx, warnings), undefined);
  assert.match(warnings.join(), /未检测/);
  Object.assign(globalThis, {
    FaceDetector: class {
      async detect() {
        throw Error("unavailable");
      }
    },
  });
  const frame = await inspect(canvas, ctx, warnings);
  assert.match(warnings.join(), /无法自动检测/);
  assert.equal(frame?.angle, 0);
  assert.equal(frame?.width, 480);
  assert.equal(frame?.height, 600);
});
