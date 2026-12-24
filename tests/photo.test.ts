import { test } from "node:test";
import assert from "node:assert/strict";
import { preparePhoto, savePhoto } from "../apps/web/app/photo";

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
  assert.deepEqual(await preparePhoto(jpeg), {
    image: "data:image/jpeg;base64,AQ==",
    warnings: [],
  });
  assert.deepEqual(drawn, [1152, 1536]);
  width = 400;
  height = 500;
  value = 10;
  assert.equal((await preparePhoto(jpeg)).warnings.length, 2);
  assert.deepEqual(drawn, [400, 500]);
  value = 250;
  assert.match((await preparePhoto(jpeg)).warnings.join(), /偏亮/);
  width = 30;
  await assert.rejects(preparePhoto(jpeg), /过小/);
  assert.equal(closed, 4);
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
