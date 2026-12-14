// Self-hosts the Whiteboard's fonts: copies them from the Excalidraw package
// into public/admin/excalidraw/ (git-ignored), so drawing never needs a
// third-party CDN. Runs before `next dev` and `next build`.
// Only missing or changed files are written: rewriting all of them on every
// build makes a running `next dev` see thousands of changes and reload.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const from = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
const to = "public/admin/excalidraw/fonts";
if (!existsSync(from)) {
  console.error(`copy-excalidraw-assets: ${from} is missing; run npm install.`);
  process.exit(1);
}

let copied = 0;
let removed = 0;
const sync = (src, dst) => {
  mkdirSync(dst, { recursive: true });
  const want = new Set(readdirSync(src));
  for (const name of readdirSync(dst)) {
    if (!want.has(name)) {
      rmSync(path.join(dst, name), { recursive: true, force: true });
      removed++;
    }
  }
  for (const name of want) {
    const s = path.join(src, name);
    const d = path.join(dst, name);
    const st = statSync(s);
    if (st.isDirectory()) sync(s, d);
    else if (!existsSync(d) || statSync(d).size !== st.size) {
      copyFileSync(s, d);
      copied++;
    }
  }
};
sync(from, to);
console.log(`copy-excalidraw-assets: fonts up to date in ${to} (${copied} copied, ${removed} removed)`);
