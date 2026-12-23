import { clip, frame } from "./core";
import { store, png } from "./assets";
export const templates = ["爱心泡泡", "星星雨", "摇摆舞", "空中转圈"];
export async function template(index: number) {
  const result = clip(templates[index], []);
  if (index === 2)
    result.poses = [
      frame(3, { x: -24, angle: -16, duration: 0.32 }),
      frame(4, { y: -9, duration: 0.22 }),
      frame(3, { x: 24, angle: 16, mirror: true, duration: 0.32 }),
      frame(0, { duration: 0.22 }),
    ];
  else if (index === 3)
    result.poses = [
      frame(0, { y: 5, zoom: 0.85, curve: "直接", duration: 0.2 }),
      frame(4, {
        y: -18,
        angle: 180,
        zoom: 0.7,
        curve: "匀速",
        duration: 0.35,
      }),
      frame(4, {
        y: -18,
        angle: -180,
        zoom: 0.7,
        curve: "直接",
        duration: 0.02,
      }),
      frame(0, { curve: "匀速", duration: 0.35 }),
      frame(3, { duration: 0.6 }),
    ];
  else {
    const pattern =
      index === 0
        ? [
            "01100110",
            "12211221",
            "12322221",
            "12222221",
            "01222210",
            "00122100",
            "00011000",
          ]
        : [
            "0001000",
            "0012100",
            "0013100",
            "1123211",
            "0012100",
            "0012100",
            "0001000",
          ];
    const colors =
      index === 0
        ? ["", "#ff2d55", "#ff85a1", "#fff"]
        : ["", "#fe9223", "#ffd234", "#fff"];
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 416;
    const ctx = canvas.getContext("2d")!;
    for (let n = 0; n < 16; n++) {
      ctx.clearRect(0, 0, 384, 416);
      for (let k = 0; k < (index === 0 ? 3 : 6); k++) {
        const t = ((n + k * 5) % 16) / 16,
          size = (k % 3) + 3;
        const x = Math.round(
          (k % 2 === 0 ? 42 : 298) + Math.sin(t * 6.28 + k) * 24,
        );
        const y = Math.round(index === 0 ? 248 - t * 250 : t * 360);
        ctx.globalAlpha = Math.min(1, (1 - t) * 4);
        pattern.forEach((line, r) =>
          [...line].forEach((digit, c) => {
            if (digit !== "0") {
              ctx.fillStyle = colors[+digit];
              ctx.fillRect(x + c * size, y + r * size, size, size);
            }
          }),
        );
      }
      result.poses.push(
        frame(index === 0 ? 3 : 4, {
          duration: 0.1,
          asset: await store(await png(canvas)),
          sticker: true,
          curve: "直接",
        }),
      );
    }
  }
  return result;
}
