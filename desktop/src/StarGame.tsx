import { useState } from "react";
import { t } from "./lang";

function shuffle() {
  const spots = [
    [20, 42],
    [80, 74],
    [25, 80],
    [76, 40],
    [50, 60],
  ];
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  return spots;
}

export function StarGame({
  exit,
  hit,
  win,
}: {
  exit: () => void;
  hit: () => void;
  win: () => void;
}) {
  const [spots] = useState(shuffle);
  const [score, setScore] = useState(0);
  const [left, top] = spots[score];
  return (
    <div
      className="starplay"
      onKeyDown={(e) => {
        if (e.key === "Escape") exit();
      }}
    >
      <button onClick={exit}>
        <span aria-live="polite">
          {score} / {spots.length}
        </span>{" "}
        {t("结束")} ×
      </button>
      <button
        key={score}
        autoFocus
        className="star"
        aria-label={t("接住星星")}
        style={{ left: left + "%", top: top + "%" }}
        onClick={() => {
          if (score + 1 === spots.length) return win();
          setScore(score + 1);
          hit();
        }}
      >
        ★
      </button>
    </div>
  );
}
