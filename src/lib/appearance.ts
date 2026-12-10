// Themes ("skins") and the visitor's appearance preferences.
// Shared by the pre-paint script, the theme panel and the effects host.

export const SKINS = [
  {
    id: "minimal",
    name: "Minimal",
    description: "Quiet, typographic, one accent colour.",
    darkOnly: false,
    swatch: ["#fcfbf8", "#1f2228", "#3d63dd"],
  },
  {
    id: "field",
    name: "Field Notes",
    description: "Lab-notebook paper, ink and a signal orange. Tilting cards.",
    darkOnly: false,
    swatch: ["#f3f0e8", "#1d2926", "#e46242"],
  },
  {
    id: "cyber",
    name: "Cyber",
    description: "Terminal green on black, scanlines and decoding headlines.",
    darkOnly: true,
    swatch: ["#07110c", "#b6f5cf", "#2bff88"],
  },
  {
    id: "aurora",
    name: "Aurora",
    description: "Glass panels over a 3D starfield and drifting light.",
    darkOnly: true,
    swatch: ["#0a0c1f", "#e8e9ff", "#9b7bff"],
  },
] as const;

export type SkinId = (typeof SKINS)[number]["id"];
export type Mode = "system" | "light" | "dark";
export type Motion = "full" | "reduced";

export type Appearance = {
  skin: SkinId;
  mode: Mode;
  motion: Motion;
  /** OKLCH hue override; null keeps the theme's own accent. */
  accentHue: number | null;
};

export const ACCENT_PRESETS = [
  { name: "Blue", hue: 255 },
  { name: "Violet", hue: 295 },
  { name: "Rose", hue: 10 },
  { name: "Ember", hue: 45 },
  { name: "Moss", hue: 150 },
  { name: "Teal", hue: 195 },
];

export const STORAGE_KEY = "appearance";
export const CHANGE_EVENT = "appearancechange";

const SKIN_IDS = SKINS.map((s) => s.id) as readonly string[];
const DARK_ONLY = SKINS.filter((s) => s.darkOnly).map((s) => s.id) as readonly string[];

export type SiteAppearance = { defaultSkin: SkinId; allowVisitorSwitch: boolean };

/**
 * Merges stored preferences over the site's defaults, dropping anything invalid.
 * `urlSkin` is a ?theme= link: it wins for this visit but is not saved.
 */
export function resolveAppearance(stored: unknown, site: SiteAppearance, urlSkin?: string | null): Appearance {
  const s = (stored && typeof stored === "object" ? stored : {}) as Partial<Appearance>;
  const pick = (v: unknown) => (site.allowVisitorSwitch && typeof v === "string" && SKIN_IDS.includes(v) ? v : null);
  const skin = pick(urlSkin) ?? pick(s.skin) ?? site.defaultSkin;
  const mode = s.mode === "light" || s.mode === "dark" || s.mode === "system" ? s.mode : "system";
  const motion = s.motion === "reduced" || s.motion === "full" ? s.motion : "full";
  const accentHue = typeof s.accentHue === "number" && s.accentHue >= 0 && s.accentHue <= 360 ? s.accentHue : null;
  return { skin: skin as SkinId, mode, motion, accentHue };
}

export function isDarkOnly(skin: string) {
  return DARK_ONLY.includes(skin);
}

/**
 * Inline <head> script: applies the appearance before first paint so there is
 * no flash of the wrong theme. Mirrors applyAppearance() below; kept as a
 * plain string because it must run before any bundle loads.
 */
export function buildAppearanceScript(site: SiteAppearance): string {
  return `(function(){try{
var site=${JSON.stringify(site)},ids=${JSON.stringify(SKIN_IDS)},dark=${JSON.stringify(DARK_ONLY)};
var s={};try{s=JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)})||"{}")||{};}catch(e){}
var q=new URLSearchParams(location.search).get("theme");
var skin=site.allowVisitorSwitch&&ids.indexOf(q)>=0?q:site.allowVisitorSwitch&&ids.indexOf(s.skin)>=0?s.skin:site.defaultSkin;
var mode=s.mode==="light"||s.mode==="dark"?s.mode:"system";
var osReduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
var motion=s.motion==="reduced"||osReduce?"reduced":"full";
var isDark=dark.indexOf(skin)>=0||mode==="dark"||(mode==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);
var d=document.documentElement;d.dataset.skin=skin;d.dataset.theme=isDark?"dark":"light";d.dataset.mode=mode;d.dataset.motion=motion;
if(typeof s.accentHue==="number")d.style.setProperty("--user-accent-h",String(s.accentHue));
}catch(e){}})();`;
}

/** Client-side equivalent of the inline script, used when preferences change. */
export function applyAppearance(a: Appearance) {
  const d = document.documentElement;
  const osReduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isDark =
    isDarkOnly(a.skin) || a.mode === "dark" || (a.mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  d.dataset.skin = a.skin;
  d.dataset.theme = isDark ? "dark" : "light";
  d.dataset.mode = a.mode;
  d.dataset.motion = a.motion === "reduced" || osReduce ? "reduced" : "full";
  if (a.accentHue === null) d.style.removeProperty("--user-accent-h");
  else d.style.setProperty("--user-accent-h", String(a.accentHue));
}
