let worker: Worker | undefined, rejectJob: ((e: Error) => void) | undefined;
export function cancelZip() {
  worker?.terminate();
  rejectJob?.(Error("操作已取消"));
  worker = undefined;
  rejectJob = undefined;
}
export function offload<T>(
  read: boolean,
  input: unknown,
  backup = false,
): Promise<T> {
  if (worker) throw Error("已有压缩任务进行中");
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./zip.worker.ts", import.meta.url), {
      type: "module",
    });
    worker = w;
    rejectJob = reject;
    const done = () => {
      worker = undefined;
      rejectJob = undefined;
      w.terminate();
    };
    w.onmessage = ({ data }) => {
      done();
      if (data.error) reject(Error(data.error));
      else resolve(data.output);
    };
    w.onerror = (e) => {
      done();
      reject(Error(e.message || "后台压缩任务失败"));
    };
    w.postMessage({ read, input, backup });
  });
}
