"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useAppearance } from "./appearance-store";

// One small client island for every decorative effect. Each effect checks
// the active theme and motion setting, so the cost of a theme you aren't
// using is zero. Nothing here changes content; everything is aria-hidden or
// purely visual.

const TILT_SKINS = new Set(["field", "aurora", "cyber"]);

function useMotionOk(motion: string) {
  return motion === "full";
}

/** 3D tilt + light-follow on [data-tilt] cards, via CSS variables. */
function useTilt(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !matchMedia("(pointer: fine)").matches) return;
    let frame = 0;
    let current: HTMLElement | null = null;

    const reset = (el: HTMLElement) => {
      el.style.removeProperty("--tilt-x");
      el.style.removeProperty("--tilt-y");
    };
    const onMove = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>("[data-tilt]") ?? null;
      if (current && current !== el) reset(current);
      current = el;
      if (!el) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width;
        const py = (e.clientY - r.top) / r.height;
        el.style.setProperty("--tilt-x", `${((0.5 - py) * 6).toFixed(2)}deg`);
        el.style.setProperty("--tilt-y", `${((px - 0.5) * 8).toFixed(2)}deg`);
        el.style.setProperty("--glow-x", `${(px * 100).toFixed(1)}%`);
        el.style.setProperty("--glow-y", `${(py * 100).toFixed(1)}%`);
      });
    };
    const onLeave = () => {
      if (current) reset(current);
      current = null;
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      if (current) reset(current);
    };
  }, [enabled]);
}

const GLYPHS = "!<>-_\\/[]{}—=+*^?#01";

/** Cyber theme: [data-scramble] text decodes from noise when it scrolls into view. */
function useScramble(enabled: boolean, pathname: string) {
  useEffect(() => {
    if (!enabled) return;
    const targets = [...document.querySelectorAll<HTMLElement>("[data-scramble]")];
    const cancels: (() => void)[] = [];

    const run = (el: HTMLElement) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const nodes: { node: Text; text: string }[] = [];
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (node.data.trim()) nodes.push({ node, text: node.data });
      }
      // Screen readers get the real text the whole time.
      el.setAttribute("aria-label", el.textContent ?? "");
      const start = performance.now();
      const duration = 900;
      let raf = 0;
      const tick = () => {
        // Read the clock here: rAF's timestamp can predate `start`, which made
        // progress negative and garbled the text instead of settling it.
        const t = Math.max(0, Math.min(1, (performance.now() - start) / duration));
        for (const { node, text } of nodes) {
          const settled = Math.floor(text.length * t);
          let out = text.slice(0, settled);
          for (let i = settled; i < text.length; i++) {
            out += text[i] === " " ? " " : GLYPHS[(Math.random() * GLYPHS.length) | 0];
          }
          node.data = out;
        }
        if (t < 1) raf = requestAnimationFrame(tick);
        else el.removeAttribute("aria-label");
      };
      raf = requestAnimationFrame(tick);
      cancels.push(() => {
        cancelAnimationFrame(raf);
        for (const { node, text } of nodes) node.data = text;
        el.removeAttribute("aria-label");
      });
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            io.unobserve(e.target);
            run(e.target as HTMLElement);
          }
        }
      },
      { threshold: 0.4 },
    );
    targets.forEach((t) => io.observe(t));
    return () => {
      io.disconnect();
      cancels.forEach((c) => c());
    };
    // pathname: new page, new headlines to decode.
  }, [enabled, pathname]);
}

/** Aurora theme: a perspective-projected 3D starfield that drifts with scroll and pointer. */
function Starfield({ animate }: { animate: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    type Star = { x: number; y: number; z: number };
    let stars: Star[] = [];
    const spawn = (z = Math.random()): Star => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.max(0.02, z) });

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(140, Math.min(480, Math.round((w * h) / 4200)));
      stars = Array.from({ length: count }, () => spawn());
    };
    resize();

    let pointerX = 0;
    let pointerY = 0;
    let camX = 0;
    let camY = 0;
    let lastScroll = window.scrollY;
    let boost = 0;
    let raf = 0;
    let last = performance.now();

    const draw = (dt: number) => {
      const speed = 0.018 + boost;
      boost *= 0.92;
      camX += (pointerX - camX) * 0.04;
      camY += (pointerY - camY) * 0.04;
      ctx.clearRect(0, 0, w, h);
      const focal = Math.min(w, h) * 0.9;
      const cx = w / 2;
      const cy = h / 2;
      for (const s of stars) {
        s.z -= speed * dt;
        if (s.z <= 0.02) Object.assign(s, spawn(1));
        const px = cx + ((s.x - camX * 0.25) / s.z) * focal * 0.5;
        const py = cy + ((s.y - camY * 0.25) / s.z) * focal * 0.5;
        if (px < -10 || px > w + 10 || py < -10 || py > h + 10) {
          Object.assign(s, spawn(1));
          continue;
        }
        const depth = 1 - s.z;
        const r = 0.3 + depth * 1.6;
        ctx.globalAlpha = 0.15 + depth * 0.85;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--star").trim() || "#e8e9ff";

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000) * 3;
      last = now;
      draw(dt);
      raf = requestAnimationFrame(loop);
    };

    const onPointer = (e: PointerEvent) => {
      pointerX = (e.clientX / w) * 2 - 1;
      pointerY = (e.clientY / h) * 2 - 1;
    };
    const onScroll = () => {
      const y = window.scrollY;
      boost = Math.min(0.12, boost + Math.abs(y - lastScroll) * 0.0004);
      lastScroll = y;
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && animate) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };

    window.addEventListener("resize", resize);
    if (animate) {
      window.addEventListener("pointermove", onPointer, { passive: true });
      window.addEventListener("scroll", onScroll, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      raf = requestAnimationFrame(loop);
    } else {
      draw(0); // one still frame
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [animate]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />;
}

export function Effects() {
  const { skin, motion } = useAppearance();
  const pathname = usePathname();
  const motionOk = useMotionOk(motion);
  // Re-check the OS setting too: the stored preference can't see it.
  const osReduced = typeof window !== "undefined" && document.documentElement.dataset.motion === "reduced";
  // The admin has its own calm look: no tilt, decoding or starfield there.
  const inAdmin = /\/admin(\/|$)/.test(pathname ?? "");
  const full = motionOk && !osReduced && !inAdmin;

  useTilt(full && TILT_SKINS.has(skin));
  useScramble(full && skin === "cyber", pathname);

  return skin === "aurora" && !inAdmin ? <Starfield animate={full} /> : null;
}
