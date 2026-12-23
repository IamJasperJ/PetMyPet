import { invoke } from "@tauri-apps/api/core";
import { Rig } from "./Rig";
import { useEffect, useState, useRef } from "react";
import { bytes, objectURL } from "./assets";
import {
  sample,
  frame,
  counts,
  defaults,
  states,
  type Config,
  type Clip,
  type Mood,
  type Pose,
} from "./core";
// Use the same elapsed time for animated skins, sprites and editor playback.
function useSkin(id: string, time: number) {
  const [frames, setFrames] = useState<{ url: string; end: number }[]>([]);
  useEffect(() => {
    let alive = true;
    const urls: { url: string; end: number }[] = [];
    setFrames([]);
    if (id !== "miso" && !id.startsWith("builtin/"))
      void (async () => {
        const b = await bytes(id);
        if (!b.length) return;
        const animated =
          b[0] === 71 ||
          (b[0] === 82 && (b[20] & 2) !== 0 && b[15] === 88) ||
          (b[0] === 137 &&
            new TextDecoder().decode(b.subarray(0, 4096)).includes("acTL"));
        if (animated) {
          const raw = new Uint8Array(await invoke<ArrayBuffer>("decode", b));
          let offset = 0,
            end = 0;
          const view = new DataView(raw.buffer);
          while (offset < raw.length) {
            end += view.getUint32(offset, true) / 1000;
            const size = view.getUint32(offset + 4, true);
            offset += 8;
            urls.push({
              url: objectURL(raw.slice(offset, offset + size), "image/png"),
              end,
            });
            offset += size;
          }
        } else urls.push({ url: objectURL(b), end: 1 });
        if (alive) setFrames(urls);
        else urls.forEach((f) => URL.revokeObjectURL(f.url));
      })().catch(console.warn);
    return () => {
      alive = false;
      urls.forEach((f) => URL.revokeObjectURL(f.url));
    };
  }, [id]);
  const t = time % (frames.at(-1)?.end ?? 1);
  return {
    url: frames.find((f) => f.end > t)?.url,
    animated: frames.length > 1,
  };
}
export function useImage(id?: string) {
  const [url, set] = useState("");
  useEffect(() => {
    let alive = true,
      local = "";
    set("");
    if (id && id !== "miso" && !id.startsWith("builtin/"))
      bytes(id)
        .then((b) => {
          if (alive) {
            local = objectURL(b);
            set(local);
          }
        })
        .catch(console.warn);
    return () => {
      alive = false;
      if (local) URL.revokeObjectURL(local);
    };
  }, [id]);
  return url;
}
function Miso({
  row,
  t,
  sleep,
  gaze,
}: {
  row: number;
  t: number;
  sleep: boolean;
  gaze: number;
}) {
  const w = Math.sin(t * 7);
  return (
    <svg
      viewBox="0 0 192 208"
      width="192"
      height="208"
      fill="#ffa851"
      stroke="#482b2c"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d={`M128 175 Q${183 + w * 10} 184 166 133`}
        fill="none"
        strokeWidth="22"
      />
      <path
        d={`M128 175 Q${183 + w * 10} 184 166 133`}
        stroke="#ffa851"
        fill="none"
        strokeWidth="14"
      />
      <ellipse cx="96" cy="142" rx="47" ry="45" />
      <ellipse cx="96" cy="155" rx="32" ry="31" fill="#fff2d8" stroke="none" />
      {[0, 1].map((i) => (
        <ellipse
          key={i}
          cx={67 + i * 58}
          cy={181 + ([1, 2].includes(row) ? w * 6 * (i ? -1 : 1) : 0)}
          rx="17"
          ry="9"
          fill="#fff2d8"
        />
      ))}
      <g
        transform={`translate(0 ${sleep ? 16 : Math.sin(t * 3) * 2}) rotate(${row === 8 ? 10 : row === 5 ? -10 : 0} 96 85)`}
      >
        <path d="M27 77 L29 27 Q30 12 44 21 L72 40 Q96 33 120 40 L149 21 Q164 12 164 29 L166 77 Q181 139 96 139 Q11 139 27 77Z" />
        <path
          d="M39 58L40 33L61 46M131 46L153 33L154 58"
          fill="#ff8b85"
          stroke="none"
        />
        <ellipse
          cx="96"
          cy="109"
          rx="51"
          ry="25"
          fill="#fff2d8"
          stroke="none"
        />
        <path d="M82 44v8m14-10v14m14-12v8" stroke="#de752e" strokeWidth="6" />
        {sleep || row === 4 || t % 4 > 3.82 ? (
          <path d="M59 87q7 6 14 0m46 0q7 6 14 0" fill="none" />
        ) : (
          <path
            transform={"translate(" + gaze + " 0)"}
            d="M66 80v9m60-9v9"
            strokeWidth="10"
          />
        )}
        <path d="M91 96h10l-5 5z" fill="#482b2c" />
        <path d="M84 104q6 7 12-2q6 9 12 2" fill="none" strokeWidth="3" />
        <path d="M44 99h11m82 0h11" stroke="#ff8781" strokeWidth="7" />
      </g>
      {row === 6 && (
        <>
          <rect x="49" y="137" rx="6" width="94" height="45" fill="#586589" />
          <text x="81" y="165" stroke="none" fill="white" fontSize="22">
            ›_
          </text>
        </>
      )}
      <ellipse
        cx="52"
        cy={147 + (row === 6 ? w * 4 : 0)}
        rx="12"
        ry="14"
        fill="#fff2d8"
      />
      <ellipse
        cx="140"
        cy={row === 3 ? 104 + w * 10 : 147 - w * 3}
        rx="12"
        ry="14"
        fill="#fff2d8"
      />
    </svg>
  );
}
export type Scene = {
  mood: Mood;
  start: number;
  clip?: Clip;
  row?: number;
  caption?: string;
  effect?: string;
};
export function Avatar({
  cfg,
  scene,
  width,
  pose,
  gaze = 0,
}: {
  cfg: Config;
  scene: Scene;
  width: number;
  pose?: Pose;
  gaze?: number;
}) {
  const [time, setTime] = useState(0),
    { url: src, animated } = useSkin(cfg.selected, time);
  const [sheet, setSheet] = useState(false);
  const row =
    scene.row ??
    cfg.mapping[scene.mood] ??
    defaults[states.indexOf(scene.mood)];
  const still =
    src &&
    !sheet &&
    !animated &&
    !scene.clip &&
    !scene.effect &&
    ![1, 2, 4, 5].includes(row) &&
    scene.mood !== "rest";
  const simple = scene.clip?.poses.every(
    (p) => p.asset && !p.sticker && p.curve === "直接",
  );
  const interval = scene.clip
    ? simple
      ? Math.min(
          250,
          Math.max(
            16,
            (Math.min(...scene.clip.poses.map((p) => p.duration)) * 1000) /
              cfg.speed,
          ),
        )
      : 16
    : scene.effect
      ? 32
      : animated
        ? 32
        : scene.mood === "rest"
          ? 250
          : sheet
            ? Math.max(30, 1000 / 7 / cfg.speed)
            : scene.mood === "idle"
              ? 125
              : 50;
  const clock = useRef({
    start: scene.start,
    elapsed: 0,
    last: performance.now(),
  });
  useEffect(() => {
    let timer: number;
    const c = clock.current;
    if (c.start !== scene.start) {
      c.start = scene.start;
      c.elapsed = 0;
      setTime(0);
    }
    c.last = performance.now();
    const schedule = () => {
      clearInterval(timer);
      if (document.hidden || cfg.paused || still) return;
      c.last = performance.now();
      const tick = () => {
        const now = performance.now();
        c.elapsed += (Math.max(0, now - c.last) * cfg.speed) / 1000;
        c.last = now;
        setTime(c.elapsed);
      };
      tick();
      timer = window.setInterval(tick, interval);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [scene.start, cfg.paused, cfg.speed, interval, still]);
  const p =
    pose ??
    (scene.clip
      ? sample(scene.clip, time, scene.start)
      : frame(
          scene.row ??
            cfg.mapping[scene.mood] ??
            defaults[states.indexOf(scene.mood)],
        ));
  // Keep decoded frame URLs alive across loop boundaries.
  const [urls, cache] = useState<Record<string, string>>({});
  useEffect(() => {
    const data: Record<string, string> = {};
    let alive = true;
    const names = new Set(
      (pose ? undefined : scene.clip)?.poses
        .map((p) => p.asset)
        .filter(Boolean),
    );
    Promise.all(
      Array.from(names, async (id) => {
        const b = await bytes(id!);
        if (alive) data[id!] = objectURL(b, "image/png");
      }),
    )
      .then(() => {
        if (alive) cache(data);
      })
      .catch(console.warn);
    return () => {
      alive = false;
      Object.values(data).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [scene.clip, !!pose]);
  const fallback = useImage(p.asset && !urls[p.asset] ? p.asset : undefined);
  const img = p.asset ? urls[p.asset] || fallback : "",
    i = Math.floor(time * 7) % counts[p.row],
    sleep = scene.mood === "rest";
  const extra =
    scene.effect === "摇摆舞"
      ? Math.sin(time * 8) * 18
      : scene.effect === "空中转圈"
        ? time * 340
        : 0;
  const transform = `translate(${p.x + (p.row === 5 ? Math.sin(time * 18) * 3 : 0)}px,${p.y - (p.row === 4 ? Math.abs(Math.sin(time * 7)) * 17 : 0)}px) rotate(${p.angle + extra}deg) scale(${p.zoom * (p.mirror ? -1 : 1)},${p.zoom})`;
  const image = src ? (
    <div className="sprite">
      <img
        draggable={false}
        src={src}
        onLoad={(e) =>
          setSheet(
            e.currentTarget.naturalWidth === 1536 &&
              e.currentTarget.naturalHeight === 1872,
          )
        }
        style={
          sheet
            ? {
                width: 1536,
                height: 1872,
                maxWidth: "none",
                transform: `translate(${-192 * i}px,${-208 * p.row}px)`,
              }
            : { width: 192, height: 208, objectFit: "contain" }
        }
      />
    </div>
  ) : (
    <Miso gaze={gaze} t={time} row={p.row} sleep={sleep} />
  );
  const base =
    width > 76 && /^(codex|local|model|builtin)\//.test(cfg.selected) ? (
      <Rig
        key={cfg.selected}
        id={cfg.selected}
        row={p.row}
        paused={cfg.paused || document.hidden}
      >
        {image}
      </Rig>
    ) : (
      image
    );
  return (
    <div style={{ width, height: (width * 208) / 192, position: "relative" }}>
      <div
        className="stage"
        style={{
          transform: `scale(${width / 192})`,
          animationPlayState: cfg.paused ? "paused" : "running",
        }}
      >
        {p.sticker && img && base}
        <div className="layer" style={{ transform, opacity: p.alpha ?? 1 }}>
          {img ? (
            <img
              width="192"
              height="208"
              src={img}
              draggable={false}
              style={{ objectFit: "contain" }}
            />
          ) : (
            base
          )}
        </div>
        {sleep ? (
          <b className="zzz">Zzz</b>
        ) : (
          !src &&
          [5, 7, 8].includes(p.row) && (
            <b className="zzz">
              {p.row === 7 ? "!" : p.row === 8 ? "?" : "💧"}
            </b>
          )
        )}
        {["爱心泡泡", "星星雨"].includes(scene.effect ?? "") &&
          [0, 1, 2, 3, 4, 5].map((n) => (
            <span
              key={n}
              className="spark"
              style={{
                color: scene.effect === "星星雨" ? "#ffac29" : "#fd6186",
                left: n % 2 ? 150 + n * 3 : n * 6,
                top: 170 - ((time * 85 + n * 53) % 160),
              }}
            >
              {scene.effect === "星星雨" ? "✦" : "♥"}
            </span>
          ))}
      </div>
    </div>
  );
}
