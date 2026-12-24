export const MB = 1024 * 1024;
export class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export function mimeOf(bytes: Buffer) {
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "jpeg";
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "png";
  if (
    bytes.subarray(0, 4).toString() === "RIFF" &&
    bytes.subarray(8, 12).toString() === "WEBP"
  )
    return "webp";
}
export function validImage(str: unknown, max: number): boolean {
  if (typeof str !== "string") return false;
  const prefix = /^data:image\/(jpeg|png|webp);base64,/.exec(str);
  if (!prefix) return false;
  const data = str.slice(prefix[0].length);
  if (
    data.length % 4 ||
    data.length > Math.ceil(max / 3) * 4 ||
    /[^a-zA-Z0-9+/=]/.test(data)
  )
    return false;
  const bytes = Buffer.from(data, "base64");
  return (
    bytes.length <= max &&
    bytes.toString("base64") === data &&
    mimeOf(bytes) === prefix[1]
  );
}
export async function readLimited(
  stream: ReadableStream<Uint8Array> | null,
  max: number,
  oversized: Problem,
) {
  if (!stream) throw oversized;
  const chunks = [];
  let length = 0;
  for await (const chunk of stream as unknown as AsyncIterable<Uint8Array>) {
    length += chunk.length;
    if (length > max) throw oversized;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
