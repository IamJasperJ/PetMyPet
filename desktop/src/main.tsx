import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Settings } from "./Settings";
import { Pet } from "./Pet";
import "./style.css";
createRoot(document.getElementById("root")!).render(
  getCurrentWindow().label === "pet" ? <Pet /> : <Settings />,
);
