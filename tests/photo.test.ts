import { test } from "node:test";
import assert from "node:assert/strict";
import {
  preparePhoto,
  savePhoto,
  reframePhoto,
  compressReference,
} from "../apps/web/app/photo";

test("bad file, unsupported format, excessive bytes, unsafe download", async () => {
  await assert.rejects(preparePhoto(null), /照片/);
  await assert.rejects(preparePhoto(new Blob(["<svg>"])), /JPG/);
  await assert.rejects(
    preparePhoto({ size: 21 * 1024 * 1024, slice() {} }),
    /20 MB/,
  );
  await assert.rejects(savePhoto("data:text/html;base64,AAAA"), /保存/);
});

test("browser decoder, exposure, resize, JPEG export and bitmap cleanup", async (t) => {
  let width = 3024,
    height = 4032,
    value = 120,
    closed = 0,
    drawn;
  const jpeg = new Blob([new Uint8Array([255, 216, 255])]);
  globalThis.createImageBitmap = async (blob, options) => {
    assert.equal(options.imageOrientation, "from-image");
    assert.equal(blob.type, "image/jpeg");
    return {
      width,
      height,
      close() {
        closed++;
      },
    };
  };
  globalThis.document = {
    createElement: () => ({
      getContext() {
        return {
          fillRect() {},
          drawImage(src, x, y, w, h) {
            drawn = [w, h];
          },
          getImageData(x, y, w, h) {
            return { data: new Uint8Array(w * h * 4).fill(value) };
          },
        };
      },
      toDataURL(type) {
        return "data:" + type + ";base64,AQ==";
      },
    }),
  };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.createImageBitmap;
  });
  const flat = await preparePhoto(jpeg);
  assert.equal(flat.image, "data:image/jpeg;base64,AQ==");
  assert.match(flat.warnings.join(), /细节偏少/);
  assert.match(flat.warnings.join(), /无法自动检测/);
  assert.equal(flat.framed, undefined);
  assert.deepEqual(drawn, [1152, 1536]);
  const image = "data:image/jpeg;base64,/9j/";
  assert.equal(await compressReference(image), flat.image);
  assert.deepEqual(drawn, [1152, 1536]);
  await assert.rejects(
    compressReference("https://example.org/test.jpg"),
    /无法读取/,
  );
  await assert.rejects(
    reframePhoto("data:image/png;base64,AQ==", 0, 1, 0, 0),
    /JPG/,
  );
  width = 400;
  height = 500;
  value = 10;
  const dim = await preparePhoto(jpeg);
  assert.match(dim.warnings.join(), /分辨率偏低/);
  assert.match(dim.warnings.join(), /画面偏暗/);
  assert.deepEqual(drawn, [400, 500]);
  value = 250;
  assert.match((await preparePhoto(jpeg)).warnings.join(), /偏亮/);
  width = 240;
  await assert.rejects(reframePhoto(image, 0, 3, 0, 0), /裁切后的照片太小/);
  width = 30;
  await assert.rejects(preparePhoto(jpeg), /过小/);
  assert.equal(closed, 6);
});

test("share and correct download extension", async (t) => {
  let shared, clicked;
  const nav = globalThis.navigator;
  nav.canShare = () => true;
  nav.share = async ({ files }) => {
    shared = files[0].name;
  };
  globalThis.document = {
    body: { appendChild() {} },
    createElement: () => ({
      click() {
        clicked = this.download;
      },
      remove() {},
    }),
  };
  t.after(() => {
    delete nav.share;
    delete nav.canShare;
    delete globalThis.document;
  });
  await savePhoto("data:image/png;base64,AQ==", "Look.jpg");
  assert.equal(shared, "Look.png");
  nav.canShare = () => false;
  await savePhoto("data:image/jpeg;base64,AQ==", "Look.png");
  assert.equal(clicked, "Look.jpg");
});
