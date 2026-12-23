import { getVersion } from "@tauri-apps/api/app";
import { english } from "./lang";
export async function checkUpdates() {
  let status = english ? "Update check unavailable" : "暂时无法检查更新";
  try {
    const current = await getVersion();
    const result = await fetch(
      "https://api.github.com/repos/IamJasperJ/PetMyPet/releases/latest",
      { signal: AbortSignal.timeout(10000), credentials: "omit" },
    );
    if (result.status === 404)
      status = english ? "No stable release yet" : "尚未发布正式版";
    else if (result.ok) {
      const version = String((await result.json()).tag_name).replace(/^v/, "");
      if (!/^\d+\.\d+\.\d+$/.test(version)) return status;
      status =
        version.localeCompare(current, "en", { numeric: true }) > 0
          ? (english ? "Available: " : "新版本 ") + version
          : english
            ? "Up to date"
            : "已是最新版本";
    }
    localStorage.setItem("checked", String(Date.now()));
  } catch {}
  localStorage.setItem("versionStatus", status);
  return status;
}
