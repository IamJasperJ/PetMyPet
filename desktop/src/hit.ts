// Reuse the image's transformed bounds, never capture the desktop.
let sample: CanvasRenderingContext2D | null = null;
export function alphaHit(x: number, y: number) {
  if (document.querySelector(".popup, .starplay")) return true;
  if (x < 0 || x >= window.innerWidth || y < 0 || y >= window.innerHeight)
    return true;
  const bubble = document.querySelector(".bubble")?.getBoundingClientRect();
  if (
    bubble &&
    x >= bubble.left &&
    x <= bubble.right &&
    y >= bubble.top &&
    y <= bubble.bottom
  )
    return true;
  const hit = document.querySelector(".hit");
  if (!hit) return true;
  const area = hit.getBoundingClientRect();
  if (x < area.left || x > area.right || y < area.top || y > area.bottom)
    return false;
  if (hit.querySelector("iframe")) return true;
  const svg = hit.querySelector("svg");
  if (svg) {
    for (const shape of svg.querySelectorAll<SVGGeometryElement>(
      "path,ellipse,rect",
    )) {
      const matrix = shape.getScreenCTM();
      if (matrix) {
        const point = new DOMPoint(x, y).matrixTransform(matrix.inverse());
        if (shape.isPointInFill(point) || shape.isPointInStroke(point))
          return true;
      }
    }
  }
  const images = hit.querySelectorAll("img");
  if (!images.length) return !svg;
  if (!sample) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    sample = c.getContext("2d", { willReadFrequently: true });
  }
  if (!sample) return true;
  for (const img of images) {
    if (!img.complete || !img.naturalWidth) return true;
    const b = img.getBoundingClientRect();
    const scale = Math.min(
      b.width / img.naturalWidth,
      b.height / img.naturalHeight,
    );
    const u = (x - b.left - b.width / 2) / scale + img.naturalWidth / 2;
    const v = (y - b.top - b.height / 2) / scale + img.naturalHeight / 2;
    if (u < 0 || u >= img.naturalWidth || v < 0 || v >= img.naturalHeight)
      continue;
    sample.clearRect(0, 0, 1, 1);
    sample.drawImage(img, Math.floor(u), Math.floor(v), 1, 1, 0, 0, 1, 1);
    if (sample.getImageData(0, 0, 1, 1).data[3] > 16) return true;
  }
  return false;
}
