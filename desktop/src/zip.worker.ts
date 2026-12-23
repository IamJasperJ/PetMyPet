import { unpack } from "./assets.ts";
import { zipSync } from "fflate";
self.onmessage = ({ data }) => {
  try {
    const output = data.read
      ? unpack(data.input, data.backup)
      : zipSync(data.input, { level: 1 });
    self.postMessage({ output });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
