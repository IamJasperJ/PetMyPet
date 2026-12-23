import { templates, template } from "./templates";
import { useState, useRef, useEffect } from "react";
import {
  Brush,
  Play,
  Copy,
  Trash2,
  Undo,
  Redo,
  Plus,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { Avatar, useImage } from "./Avatar";
import {
  clip,
  frame,
  states,
  titles,
  rows,
  duration,
  validate,
  type Config,
  type Clip,
  type Pose,
} from "./core";
import { play } from "./bridge";
import { split, png, store } from "./assets";
export function Slider({
  name,
  value,
  min,
  max,
  step = 1,
  change,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  change: (v: number) => void;
}) {
  return (
    <label className="slider">
      {name}
      <input
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => change(+e.target.value)}
      />
      <output>{+value.toFixed(2)}</output>
    </label>
  );
}
function Sketch({
  asset,
  prev,
  finish,
  cancel,
}: {
  asset?: string;
  prev?: string;
  finish: (name: string, append: boolean) => void;
  cancel: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    url = useImage(asset),
    ghost = useImage(prev);
  const [size, width] = useState(9),
    [ink, color] = useState("#ff7158"),
    [erase, eraser] = useState(false);
  const undo = useRef<ImageData[]>([]);
  const [reference, showReference] = useState(true);
  useEffect(() => {
    if (url) {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(384 / img.width, 416 / img.height);
        const w = img.width * scale,
          h = img.height * scale;
        ref.current
          ?.getContext("2d")
          ?.drawImage(img, (384 - w) / 2, (416 - h) / 2, w, h);
      };
      img.src = url;
    }
  }, [url]);
  const save = async (append: boolean) =>
    finish(await store(await png(ref.current!)), append);
  return (
    <div className="shade">
      <section className="card sketch">
        <div className="line">
          <h2 className="grow">逐帧画板</h2>
          <label>
            <input
              type="checkbox"
              checked={reference}
              disabled={!ghost}
              onChange={(e) => showReference(e.target.checked)}
            />
            上一帧参考
          </label>
        </div>
        <div className="line">
          {[
            "#191919",
            "#ffffff",
            "#f46192",
            "#ff9f36",
            "#ffdf49",
            "#20b797",
            "#3687fc",
            "#9261dc",
          ].map((c) => (
            <button
              key={c}
              title={c}
              style={{ background: c, padding: 8 }}
              onClick={() => {
                color(c);
                eraser(false);
              }}
            />
          ))}
          <input
            type="color"
            value={ink}
            onChange={(e) => color(e.target.value)}
          />
          <input
            type="range"
            min="1"
            max="50"
            value={size}
            onChange={(e) => width(+e.target.value)}
          />
          <button
            className={erase ? "active" : ""}
            onClick={() => eraser(!erase)}
          >
            橡皮
          </button>
          <button
            onClick={() => {
              const data = undo.current.pop();
              if (data) ref.current!.getContext("2d")!.putImageData(data, 0, 0);
            }}
          >
            撤销
          </button>
          <button
            onClick={() => {
              const context = ref.current!.getContext("2d")!;
              undo.current.push(context.getImageData(0, 0, 384, 416));
              context.clearRect(0, 0, 384, 416);
            }}
          >
            清空
          </button>
        </div>
        <div className="board">
          {reference && ghost && <img src={ghost} />}
          <canvas
            width={384}
            height={416}
            ref={ref}
            onPointerDown={(e) => {
              const c = e.currentTarget;
              e.currentTarget.setPointerCapture(e.pointerId);
              const ctx = c.getContext("2d")!;
              undo.current = undo.current.slice(-19);
              undo.current.push(ctx.getImageData(0, 0, 384, 416));
              ctx.lineCap = ctx.lineJoin = "round";
              ctx.lineWidth = size;
              ctx.strokeStyle = ink;
              ctx.globalCompositeOperation = erase
                ? "destination-out"
                : "source-over";
              ctx.beginPath();
              ctx.moveTo(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
              ctx.lineTo(e.nativeEvent.offsetX + 0.01, e.nativeEvent.offsetY);
              ctx.stroke();
            }}
            onPointerMove={(e) => {
              if (e.buttons === 1) {
                const ctx = e.currentTarget.getContext("2d")!;
                ctx.lineTo(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
                ctx.stroke();
              }
            }}
          />
        </div>
        <div className="line">
          <button onClick={cancel}>取消</button>
          <button onClick={() => save(false)}>替换当前帧</button>
          <button className="primary" onClick={() => save(true)}>
            插入下一帧
          </button>
        </div>
      </section>
    </div>
  );
}
function Thumb({ pose, index }: { pose: Pose; index: number }) {
  const img = useImage(pose.asset);
  return (
    <>
      {img ? <img src={img} /> : <strong>{rows[pose.row]}</strong>}
      <small>
        {index + 1} · {+pose.duration.toFixed(2)}s
      </small>
    </>
  );
}
export function Studio({
  cfg,
  draft,
  setDraft,
  update,
  run,
  exportZip,
  importZip,
}: {
  cfg: Config;
  draft: Clip;
  setDraft: (c: Clip) => void;
  update: (c: Partial<Config>) => void;
  run: (f: () => Promise<void>) => void;
  exportZip: (c: Clip) => void;
  importZip: () => void;
}) {
  const [index, select] = useState(0),
    [draw, pad] = useState(false),
    [cols, setCols] = useState(1),
    [lines, setLines] = useState(1);
  const [history, record] = useState<Clip[]>([]),
    [future, forward] = useState<Clip[]>([]);
  const [playing, preview] = useState(false),
    [start, begin] = useState(Date.now);
  const i = Math.min(index, draft.poses.length - 1),
    p = draft.poses[i];
  const drag = useRef<{ x: number; y: number } | null>(null);
  const change = (fields: Partial<Clip>, idx = i) => {
    const next = { ...draft, ...fields };
    if (next.poses.length > 300) {
      alert("最多 300 帧");
      return;
    }
    record([...history.slice(-29), draft]);
    forward([]);
    setDraft(next);
    select(idx);
    preview(false);
  };
  const pose = (fields: Partial<Pose>) =>
    change({
      poses: draft.poses.map((v, j) => (i === j ? { ...v, ...fields } : v)),
    });
  const insert = (list: Pose[]) =>
    change(
      {
        poses: [
          ...draft.poses.slice(0, i + 1),
          ...list,
          ...draft.poses.slice(i + 1),
        ],
      },
      i + 1,
    );
  const move = (by: number) => {
    const a = draft.poses.slice();
    a.splice(i, 1);
    a.splice(i + by, 0, p);
    change({ poses: a }, i + by);
  };
  const show = () => {
    preview(true);
    begin(Date.now());
    void play({ clip: draft });
  };
  const submit = () =>
    run(async () => {
      validate(draft);
      update({ clips: [draft, ...cfg.clips.filter((c) => c.id !== draft.id)] });
      show();
    });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && !draw) {
        e.preventDefault();
        if (draft.name) submit();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const imageInput = (append: boolean, replace = false, directory = false) => (
    <label className="button">
      {directory
        ? "帧目录"
        : replace
          ? "替换帧"
          : append
            ? "插入素材"
            : "导入新动作"}
      <input
        hidden
        type="file"
        {...(directory ? { webkitdirectory: "" } : {})}
        accept="image/*"
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files || []).filter((f) =>
            /\.(png|jpe?g|gif|apng|webp)$/i.test(f.name),
          );
          e.target.value = "";
          if (files.length)
            run(async () => {
              const poses = await split(files, cols, lines);
              if (replace)
                change({
                  poses: [
                    ...draft.poses.slice(0, i),
                    ...poses,
                    ...draft.poses.slice(i + 1),
                  ],
                });
              else if (append) insert(poses);
              else change(clip(files[0].name.split(".")[0], poses), 0);
            });
        }}
      />
    </label>
  );
  return (
    <>
      <div className="line">
        <select
          value=""
          onChange={(e) => {
            const id = e.target.value;
            if (id.startsWith("template:")) {
              run(async () => {
                const c = await template(+id.split(":")[1]);
                change(c, 0);
                await play({ clip: c });
              });
              return;
            }
            change(
              cfg.clips.find((c) => c.id === id) ?? clip("新动作", [frame()]),
              0,
            );
          }}
        >
          <option disabled value="">
            动作库
          </option>
          <option value="new">＋ 新建</option>
          <optgroup label="趣味模板">
            {templates.map((name, i) => (
              <option key={name} value={"template:" + i}>
                {name}
              </option>
            ))}
          </optgroup>
          {cfg.clips.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          className="grow"
          value={draft.name}
          onChange={(e) => change({ name: e.target.value })}
        />
        <select
          value={draft.mode}
          onChange={(e) => change({ mode: e.target.value })}
        >
          {["一次", "循环", "随机"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button onClick={show}>
          <Play />
          预览
        </button>
        <button className="primary" disabled={!draft.name} onClick={submit}>
          保存动作
        </button>
      </div>
      <div className="line tools">
        {imageInput(false)}
        {imageInput(true)}
        {imageInput(false, true)}
        {imageInput(false, false, true)}
        <label>
          图集{" "}
          <input
            type="number"
            value={cols}
            min="1"
            max="32"
            onChange={(e) =>
              setCols(Math.min(32, Math.max(1, +e.target.value)))
            }
          />{" "}
          列{" "}
          <input
            type="number"
            value={lines}
            min="1"
            max="32"
            onChange={(e) =>
              setLines(Math.min(32, Math.max(1, +e.target.value)))
            }
          />{" "}
          行
        </label>
        <button onClick={() => pad(true)}>
          <Brush />
          画一帧
        </button>
      </div>
      <section className="card line">
        <div
          className="preview"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX - p.x, y: e.clientY - p.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d && e.buttons === 1)
              pose({
                x: Math.min(96, Math.max(-96, e.clientX - d.x)),
                y: Math.min(96, Math.max(-96, e.clientY - d.y)),
              });
          }}
          onPointerUp={() => (drag.current = null)}
        >
          <Avatar
            cfg={cfg}
            width={184}
            pose={playing ? undefined : p}
            scene={{ start, mood: "idle", clip: draft }}
          />
        </div>
        <div className="grow">
          <div className="line">
            <select
              value={p.row}
              onChange={(e) => pose({ row: +e.target.value })}
            >
              {rows.map((v, j) => (
                <option key={v} value={j}>
                  {v}
                </option>
              ))}
            </select>
            <select
              value={p.curve ?? "平滑"}
              onChange={(e) => pose({ curve: e.target.value })}
            >
              {["直接", "平滑", "弹跳", "匀速"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={!!p.mirror}
                onChange={(e) => pose({ mirror: e.target.checked })}
              />
              镜像
            </label>
            <label>
              <input
                type="checkbox"
                disabled={!p.asset}
                checked={!!p.sticker}
                onChange={(e) => pose({ sticker: e.target.checked })}
              />
              贴纸
            </label>
          </div>
          <div className="pair">
            {(
              [
                ["时长", "duration", 0.02, 6, 0.01],
                ["透明度", "alpha", 0, 1, 0.01],
                ["水平", "x", -96, 96, 1],
                ["垂直", "y", -96, 96, 1],
                ["旋转", "angle", -180, 180, 1],
                ["缩放", "zoom", 0.1, 1.5, 0.01],
              ] as const
            ).map(([name, k, min, max, step]) => (
              <Slider
                key={k}
                name={name}
                min={min}
                max={max}
                step={step}
                value={p[k] ?? 1}
                change={(v) => pose({ [k]: v })}
              />
            ))}
          </div>
        </div>
      </section>
      <div className="line">
        <b className="grow">
          第 {i + 1} / {draft.poses.length} 帧 · {duration(draft).toFixed(2)} 秒
        </b>
        <button
          disabled={!history.length}
          onClick={() => {
            forward([...future, draft]);
            setDraft(history.at(-1)!);
            record(history.slice(0, -1));
            preview(false);
          }}
        >
          <Undo />
        </button>
        <button
          disabled={!future.length}
          onClick={() => {
            record([...history, draft]);
            setDraft(future.at(-1)!);
            forward(future.slice(0, -1));
            preview(false);
          }}
        >
          <Redo />
        </button>
        <button disabled={!i} onClick={() => move(-1)}>
          <ArrowLeft />
        </button>
        <button disabled={i === draft.poses.length - 1} onClick={() => move(1)}>
          <ArrowRight />
        </button>
        <button title="复制帧" onClick={() => insert([p])}>
          <Copy />
        </button>
        <button onClick={() => insert([frame()])}>
          <Plus />
        </button>
        <button
          disabled={draft.poses.length === 1}
          onClick={() =>
            change(
              { poses: draft.poses.filter((_, j) => j !== i) },
              Math.max(0, i - 1),
            )
          }
        >
          <Trash2 />
        </button>
      </div>
      <div className="strip">
        {draft.poses.map((item, j) => (
          <button
            key={j}
            className={i === j ? "active" : ""}
            onClick={() => {
              select(j);
              preview(false);
            }}
          >
            <Thumb pose={item} index={j} />
          </button>
        ))}
      </div>
      <div className="line">
        <button
          onClick={() => change({ poses: draft.poses.slice().reverse() })}
        >
          倒放
        </button>
        <button
          onClick={() =>
            change({
              poses: draft.poses.concat(draft.poses.slice(1, -1).reverse()),
              mode: "循环",
            })
          }
        >
          往返
        </button>
        <button
          onClick={() =>
            change({
              poses: draft.poses.map((v) => ({ ...v, duration: p.duration })),
            })
          }
        >
          统一时长
        </button>
        <button
          onClick={() =>
            change({
              poses: draft.poses.map((v) => ({ ...v, sticker: !p.sticker })),
            })
          }
        >
          切换全组贴纸
        </button>
        <button onClick={() => pose({ asset: undefined })}>去掉图层</button>
      </div>
      <h3>触发条件</h3>
      <div className="line">
        {states.map((s, j) => (
          <button
            key={s}
            className={draft.triggers.includes(s) ? "active" : ""}
            onClick={() =>
              change({
                triggers: draft.triggers.includes(s)
                  ? draft.triggers.filter((x) => x !== s)
                  : [...draft.triggers, s],
              })
            }
          >
            {titles[j]}
          </button>
        ))}
        <button
          className={draft.triggers.length ? "" : "active"}
          onClick={() => change({ triggers: [] })}
        >
          仅手动
        </button>
      </div>
      <div className="line">
        {["Codex", "Claude Code", "VS Code", "Cursor", "Git", "双击"].map(
          (s) => (
            <button
              key={s}
              className={draft.sources.includes(s) ? "active" : ""}
              onClick={() =>
                change({
                  sources: draft.sources.includes(s)
                    ? draft.sources.filter((x) => x !== s)
                    : [...draft.sources, s],
                })
              }
            >
              {s}
            </button>
          ),
        )}
        <small>留空匹配全部</small>
      </div>
      <div className="line">
        <input
          className="grow"
          placeholder="气泡文字"
          value={draft.text}
          onChange={(e) => change({ text: e.target.value })}
        />
        <label className="button">
          音效
          <input
            hidden
            type="file"
            accept=".wav,.mp3,.aiff,.aif"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f)
                run(async () =>
                  change({
                    sound: await store(
                      new Uint8Array(await f.arrayBuffer()),
                      f.name.split(".").at(-1)?.toLowerCase(),
                    ),
                  }),
                );
            }}
          />
        </label>
        {draft.sound && (
          <button onClick={() => change({ sound: "" })}>移除音效</button>
        )}
      </div>
      <div className="line">
        <button onClick={importZip}>导入 ZIP</button>
        <button onClick={() => exportZip(draft)}>导出动作</button>
        <button
          onClick={() =>
            change({ id: crypto.randomUUID(), name: draft.name + " 副本" })
          }
        >
          另存副本
        </button>
        <button
          onClick={() =>
            update({ clips: cfg.clips.filter((c) => c.id !== draft.id) })
          }
        >
          从库中移除
        </button>
      </div>
      {draw && (
        <Sketch
          asset={p.asset}
          prev={draft.poses[i - 1]?.asset}
          cancel={() => pad(false)}
          finish={(asset, add) => {
            const drawing = {
              ...p,
              asset,
              row: p.asset ? p.row : 0,
              curve: "直接",
            };
            if (add) insert([drawing]);
            else pose(drawing);
            pad(false);
          }}
        />
      )}
    </>
  );
}
