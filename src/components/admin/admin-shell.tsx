"use client";

import { BarChart3, ChartPie, BellRing, Sparkles, Brain, Briefcase, CalendarCheck, CalendarDays, ChevronRight, Pin, PinOff, Compass, Contact, Download, ExternalLink, FileText, Flame, Gift, HardDrive, HeartPulse, Hourglass, Images, Inbox, LayoutDashboard, LineChart, Library, LogOut, Mail, Menu, MessageCircleHeart, Monitor, Moon, Network, NotebookPen, Package, PanelLeftClose, PanelLeftOpen, PanelsTopLeft, PenTool, Plus, Search, Shield, ShieldCheck, SquareCheckBig, Sun, Telescope, Timer, Wallet, Waves, WifiOff, Wind, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { adminClient, signOutOnPurpose } from "@/lib/admin/client";
import { listItems, type ListRow } from "@/lib/admin/content";
import { SCREEN_PATH } from "@/lib/admin/flow";
import { DOCS } from "@/lib/admin/doc-specs";
import { basePath } from "@/lib/site-url";
import { cx, IconButton, Kbd, PageHead, useRecordOpen } from "./admin-ui";
import { setAdminMode, useAdminMode, type AdminMode } from "./mode";
import { describeDraft, parseCapture, type CaptureContext } from "@/lib/os/capture";
import { loadCaptureContext } from "@/lib/os/capture-save";
import { isoDay } from "@/lib/os/quick-add";
import { CaptureBox, useSaveCapture } from "./os/capture";
import { explainOsError } from "@/lib/os/db";
import { useToast } from "./toast";
import { ScreenBoundary } from "./screen-error";

// ── Navigation model (also feeds the command palette) ────────────────────────
type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  match: (p: string) => boolean;
  badge?: "unread";
};
const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Plan",
    items: [
      {
        href: "/admin/",
        label: "Today",
        icon: Sun,
        match: (p) => p === "/admin/",
      },
      {
        href: "/admin/tasks/",
        label: "Tasks",
        icon: SquareCheckBig,
        match: (p) => p.startsWith("/admin/tasks/"),
      },
      {
        href: "/admin/calendar/",
        label: "Calendar",
        icon: CalendarDays,
        match: (p) => p.startsWith("/admin/calendar/"),
      },
      {
        href: "/admin/focus/",
        label: "Focus",
        icon: Timer,
        match: (p) => p.startsWith("/admin/focus/"),
      },
      {
        href: "/admin/habits/",
        label: "Habits",
        icon: Flame,
        match: (p) => p.startsWith("/admin/habits/"),
      },
      {
        href: "/admin/review/",
        label: "Weekly review",
        icon: CalendarCheck,
        match: (p) => p.startsWith("/admin/review/"),
      },
    ],
  },
  {
    group: "Site",
    items: [
      {
        href: "/admin/site/",
        label: "Site overview",
        icon: LayoutDashboard,
        match: (p) => p.startsWith("/admin/site/"),
      },
      {
        href: "/admin/pages/",
        label: "Pages",
        icon: PanelsTopLeft,
        match: (p) => p.startsWith("/admin/pages/"),
      },
      {
        href: "/admin/posts/",
        label: "Posts",
        icon: FileText,
        match: (p) => p.startsWith("/admin/posts/"),
      },
      {
        href: "/admin/work/",
        label: "Work",
        icon: Briefcase,
        match: (p) => p.startsWith("/admin/work/"),
      },
      {
        href: "/admin/messages/",
        label: "Messages",
        icon: Inbox,
        match: (p) => p.startsWith("/admin/messages/"),
        badge: "unread",
      },
      {
        href: "/admin/analytics/",
        label: "Analytics",
        icon: BarChart3,
        match: (p) => p.startsWith("/admin/analytics/"),
      },
    ],
  },
  {
    group: "Life",
    items: [
      {
        href: "/admin/notes/",
        label: "Notes",
        icon: NotebookPen,
        match: (p) => p.startsWith("/admin/notes/"),
      },
      {
        href: "/admin/money/",
        label: "Money",
        icon: Wallet,
        match: (p) => p.startsWith("/admin/money/"),
      },
      {
        href: "/admin/people/",
        label: "People",
        icon: Contact,
        match: (p) => p.startsWith("/admin/people/"),
      },
      {
        href: "/admin/inventory/",
        label: "Inventory",
        icon: Package,
        match: (p) => p.startsWith("/admin/inventory/"),
      },
      {
        href: "/admin/drive/",
        label: "Drive",
        icon: HardDrive,
        match: (p) => p.startsWith("/admin/drive/"),
      },
    ],
  },
  {
    group: "Mind",
    items: [
      {
        href: "/admin/mind/",
        label: "Check-in & tools",
        icon: HeartPulse,
        match: (p) => p.startsWith("/admin/mind/") && !["worry", "ground", "kind", "good", "treats", "values", "wheel", "memories", "letters", "boundaries", "urges", "insights"].some((x) => p.startsWith(`/admin/mind/${x}/`)),
      },
      {
        href: "/admin/mind/worry/",
        label: "Worry time",
        icon: Hourglass,
        match: (p) => p.startsWith("/admin/mind/worry/"),
      },
      {
        href: "/admin/mind/urges/",
        label: "Urges",
        icon: Waves,
        match: (p) => p.startsWith("/admin/mind/urges/"),
      },
      {
        href: "/admin/mind/ground/",
        label: "Ground me",
        icon: Wind,
        match: (p) => p.startsWith("/admin/mind/ground/"),
      },
      {
        href: "/admin/mind/kind/",
        label: "Kind self-talk",
        icon: MessageCircleHeart,
        match: (p) => p.startsWith("/admin/mind/kind/"),
      },
      {
        href: "/admin/mind/good/",
        label: "Good things",
        icon: Sun,
        match: (p) => p.startsWith("/admin/mind/good/"),
      },
      {
        href: "/admin/mind/treats/",
        label: "Treats",
        icon: Gift,
        match: (p) => p.startsWith("/admin/mind/treats/"),
      },
      {
        href: "/admin/mind/values/",
        label: "Best version",
        icon: Compass,
        match: (p) => p.startsWith("/admin/mind/values/"),
      },
      {
        href: "/admin/mind/wheel/",
        label: "Life wheel",
        icon: ChartPie,
        match: (p) => p.startsWith("/admin/mind/wheel/"),
      },
      {
        href: "/admin/mind/memories/",
        label: "Memories",
        icon: Images,
        match: (p) => p.startsWith("/admin/mind/memories/"),
      },
      {
        href: "/admin/mind/letters/",
        label: "Future letters",
        icon: Mail,
        match: (p) => p.startsWith("/admin/mind/letters/"),
      },
      {
        href: "/admin/mind/boundaries/",
        label: "Boundaries",
        icon: Shield,
        match: (p) => p.startsWith("/admin/mind/boundaries/"),
      },
      {
        href: "/admin/mind/insights/",
        label: "Insights",
        icon: LineChart,
        match: (p) => p.startsWith("/admin/mind/insights/"),
      },
    ],
  },
  {
    group: "Grow",
    items: [
      {
        href: "/admin/learning/",
        label: "Learning",
        icon: Brain,
        match: (p) => p.startsWith("/admin/learning/"),
      },
      {
        href: "/admin/library/",
        label: "Library",
        icon: Library,
        match: (p) => p.startsWith("/admin/library/"),
      },
      {
        href: "/admin/discover/",
        label: "Discover",
        icon: Telescope,
        match: (p) => p.startsWith("/admin/discover/"),
      },
      {
        href: "/admin/whiteboard/",
        label: "Whiteboard",
        icon: PenTool,
        match: (p) => p.startsWith("/admin/whiteboard/"),
      },
      {
        href: "/admin/mindmaps/",
        label: "Mind maps",
        icon: Network,
        match: (p) => p.startsWith("/admin/mindmaps/"),
      },
    ],
  },
  {
    group: "Settings",
    items: [
      {
        href: "/admin/reminders/",
        label: "Reminders",
        icon: BellRing,
        match: (p) => p.startsWith("/admin/reminders/"),
      },
      {
        href: "/admin/export/",
        label: "Export data",
        icon: Download,
        match: (p) => p.startsWith("/admin/export/"),
      },
      {
        href: "/admin/security/",
        label: "Security",
        icon: ShieldCheck,
        match: (p) => p.startsWith("/admin/security/"),
      },
    ],
  },
];

// Sidebar state, remembered in this browser: which groups are open (only Plan
// by default, so the list stays short; the current page's group always opens)
// and which pages are pinned to the top.
const GROUPS_KEY = "admin-nav-groups";
const PINS_KEY = "admin-nav-pins";
const DEFAULT_OPEN = new Set(["Plan"]);
const navListeners = new Set<() => void>();
const readKey = (key: string, fallback: string) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const writeKey = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: just this page */
  }
  navListeners.forEach((l) => l());
};
const parse = <T,>(raw: string, fallback: T): T => {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};
const subscribeNav = (l: () => void) => {
  navListeners.add(l);
  return () => navListeners.delete(l);
};
function setGroupOpen(group: string, open: boolean) {
  writeKey(GROUPS_KEY, { ...parse<Record<string, boolean>>(readKey(GROUPS_KEY, "{}"), {}), [group]: open });
}
function togglePin(href: string) {
  const pins = parse<string[]>(readKey(PINS_KEY, "[]"), []);
  writeKey(PINS_KEY, pins.includes(href) ? pins.filter((h) => h !== href) : [...pins, href]);
}
function useGroups(): Record<string, boolean> {
  const raw = useSyncExternalStore(subscribeNav, () => readKey(GROUPS_KEY, "{}"), () => "{}");
  return useMemo(() => parse<Record<string, boolean>>(raw, {}), [raw]);
}
// The desktop sidebar can shrink to a strip of icons; remembered like the rest.
const RAIL_KEY = "admin-sidebar-rail";
export const toggleRail = () => writeKey(RAIL_KEY, readKey(RAIL_KEY, "false") !== "true");
const ROOMY = "(min-width: 1600px)";
const subscribeRoomy = (cb: () => void) => {
  const m = matchMedia(ROOMY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
function useRail(): boolean {
  return useSyncExternalStore(subscribeNav, () => readKey(RAIL_KEY, "false"), () => "false") === "true";
}
function usePins(): string[] {
  const raw = useSyncExternalStore(subscribeNav, () => readKey(PINS_KEY, "[]"), () => "[]");
  return useMemo(() => parse<string[]>(raw, []), [raw]);
}

function useAdminPath() {
  const raw = usePathname() ?? "/";
  return (
    basePath && raw.startsWith(basePath) ? raw.slice(basePath.length) : raw
  ).replace(/\/?$/, "/");
}

// ── Small shared stores: unread count, signed-in email ───────────────────────
let unread = 0;
let email = "";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (
  listeners.add(l),
  () => listeners.delete(l)
);

/** Re-count unread messages (call after changing a message's status). */
export async function refreshUnread() {
  const db = await adminClient();
  const [{ data }, { data: s }] = await Promise.all([
    db.from("messages").select("id").eq("status", "new"),
    db.auth.getSession(),
  ]);
  unread = data?.length ?? 0;
  email = s.session?.user.email ?? "";
  emit();
}
const useUnread = () =>
  useSyncExternalStore(
    subscribe,
    () => unread,
    () => 0,
  );
const useEmail = () =>
  useSyncExternalStore(
    subscribe,
    () => email,
    () => "",
  );

async function signOut(router: ReturnType<typeof useRouter>) {
  await signOutOnPurpose("local");
  router.replace(SCREEN_PATH.login);
}

// ── Sidebar ──────────────────────────────────────────────────────────────────
function ModeSwitch() {
  const mode = useAdminMode();
  const opts: { value: AdminMode; label: string; icon: typeof Sun }[] = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Admin appearance"
      className="flex rounded-md border border-a-line bg-a-sunken p-0.5"
    >
      {opts.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={mode === o.value}
          title={o.label}
          onClick={() => setAdminMode(o.value)}
          className="flex h-6 flex-1 items-center justify-center rounded text-a-faint transition-colors hover:text-a-text aria-checked:bg-a-panel aria-checked:text-a-text aria-checked:shadow-sm"
        >
          <o.icon className="size-3.5" />
          <span className="sr-only">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** The appearance switch as one button, for the narrow sidebar: each click moves to the next. */
function ModeCycle() {
  const mode = useAdminMode();
  const order: AdminMode[] = ["light", "dark", "system"];
  const name = { light: "Light", dark: "Dark", system: "System" } as const;
  const Icon = mode === "light" ? Sun : mode === "dark" ? Moon : Monitor;
  const next = order[(order.indexOf(mode) + 1) % order.length];
  return (
    <IconButton label={`Appearance: ${name[mode]}. Switch to ${name[next]}`} onClick={() => setAdminMode(next)}>
      <Icon className="size-4" />
    </IconButton>
  );
}

/** One page in the sidebar, with a pin to keep it at the top. */
function NavLink({ item: n, path, count, pinned, onNavigate, rail }: { item: NavItem; path: string; count: number; pinned: boolean; onNavigate?: () => void; rail?: boolean }) {
  const active = n.match(path);
  if (rail)
    return (
      <li>
        <Link
          href={n.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          title={n.label}
          className="relative mx-auto flex size-10 items-center justify-center rounded-full text-a-muted transition-colors hover:bg-a-hover hover:text-a-text aria-[current=page]:bg-a-accent-soft aria-[current=page]:text-a-accent"
        >
          <n.icon className="size-[18px] shrink-0" aria-hidden />
          <span className="sr-only">{n.label}</span>
          {n.badge === "unread" && count > 0 && (
            <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full border-2 border-a-panel bg-a-accent" aria-label={`${count} unread`} />
          )}
        </Link>
      </li>
    );
  return (
    <li className="group/nav relative">
      <Link
        href={n.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className="flex h-9 items-center gap-3 rounded-full pr-9 pl-3 text-[13.5px] pointer-coarse:h-10 text-a-muted transition-colors hover:bg-a-hover hover:text-a-text aria-[current=page]:bg-a-accent-soft aria-[current=page]:font-medium aria-[current=page]:text-a-accent"
      >
        <n.icon className="size-4 shrink-0" />
        <span className="flex-1 truncate">{n.label}</span>
        {n.badge === "unread" && count > 0 && (
          <span className="rounded-full bg-a-accent px-1.5 text-[11px] font-semibold text-a-on-accent tabular-nums" aria-label={`${count} unread`}>
            {count}
          </span>
        )}
      </Link>
      <button
        type="button"
        aria-pressed={pinned}
        aria-label={pinned ? `Unpin ${n.label}` : `Pin ${n.label} to the top`}
        title={pinned ? "Unpin" : "Pin to the top"}
        onClick={() => togglePin(n.href)}
        className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-a-faint opacity-0 transition-opacity group-hover/nav:opacity-100 hover:bg-a-hover hover:text-a-text focus-visible:opacity-100 aria-pressed:text-a-muted pointer-coarse:opacity-60"
      >
        {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
      </button>
    </li>
  );
}

function Sidebar({ onNavigate, rail = false, canRail = false }: { onNavigate?: () => void; rail?: boolean; canRail?: boolean }) {
  const path = useAdminPath();
  const count = useUnread();
  const mail = useEmail();
  const router = useRouter();
  const groups = useGroups();
  const pins = usePins();
  const pinned = pins.map((h) => NAV.flatMap((g) => g.items).find((n) => n.href === h)).filter((n): n is NavItem => Boolean(n));
  return (
    <div className="flex h-full flex-col">
      <div className={cx("flex h-16 shrink-0 items-center gap-3", rail ? "justify-center" : "pr-3 pl-5")}>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-a-text text-[13px] font-bold text-a-bg" aria-hidden={rail || undefined}>
          A
        </span>
        {!rail && <span className="a-serif flex-1 text-[22px] leading-none">Admin</span>}
        {canRail && !rail && (
          <IconButton label="Collapse sidebar (Ctrl+\\)" onClick={toggleRail}>
            <PanelLeftClose className="size-4" />
          </IconButton>
        )}
      </div>
      {canRail && rail && (
        <div className="flex justify-center pb-1">
          <IconButton label="Expand sidebar (Ctrl+\\)" onClick={toggleRail}>
            <PanelLeftOpen className="size-4" />
          </IconButton>
        </div>
      )}
      <nav
        aria-label="Admin"
        className={cx("flex-1 space-y-3 overflow-y-auto py-3", rail ? "px-1.5" : "px-2")}
      >
        {pinned.length > 0 && (
          <div>
            <p className={cx("pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-a-faint uppercase", rail ? "sr-only" : "px-3")}>Pinned</p>
            <ul className="space-y-px" aria-label="Pinned">
              {pinned.map((n) => (
                <NavLink key={n.href} item={n} path={path} count={count} pinned onNavigate={onNavigate} rail={rail} />
              ))}
            </ul>
          </div>
        )}
        {NAV.map((g) => {
          const here = g.items.some((n) => n.match(path));
          // The group holding the current page always stays open.
          const open = here || (groups[g.group] ?? DEFAULT_OPEN.has(g.group));
          const id = `nav-${g.group.toLowerCase()}`;
          return (
            <div key={g.group}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={id}
                aria-disabled={here || undefined}
                onClick={() => !here && setGroupOpen(g.group, !open)}
                title={here ? "Stays open: the page you’re on is in it" : rail ? `${g.group}: ${open ? "fold" : "show"} its ${g.items.length} pages` : undefined}
                className={cx(
                  "group flex items-center gap-1 rounded text-[10.5px] font-semibold tracking-[0.12em] text-a-faint uppercase hover:text-a-muted",
                  rail ? "mx-auto h-6 w-10 justify-center tracking-normal normal-case" : "w-full px-3 pb-1.5 text-left pointer-coarse:py-1.5",
                )}
              >
                {rail ? (
                  // Open: a divider. Folded: how many pages it holds. The name is in the title and for screen readers.
                  <>
                    {open ? (
                      <span className="h-px w-6 bg-a-line-strong" aria-hidden />
                    ) : (
                      <span className="rounded-full border border-a-line px-1.5 leading-4 tabular-nums group-hover:border-a-line-strong" aria-hidden>
                        +{g.items.length}
                      </span>
                    )}
                    <span className="sr-only">{g.group}</span>
                  </>
                ) : (
                  <>
                    <span className="flex-1">{g.group}</span>
                    {!open && <span className="font-normal tracking-normal normal-case tabular-nums">{g.items.length}</span>}
                    <ChevronRight className={cx("size-3 transition-transform", open && "rotate-90")} aria-hidden />
                  </>
                )}
              </button>
              <ul id={id} hidden={!open} className="space-y-px">
                {g.items.map((n) => (
                  <NavLink key={n.href} item={n} path={path} count={count} pinned={pins.includes(n.href)} onNavigate={onNavigate} rail={rail} />
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
      {rail ? (
        <div className="flex flex-col items-center gap-1 border-t border-a-line py-3">
          <ModeCycle />
          <a href={`${basePath}/`} target="_blank" rel="noopener noreferrer" title="View site" className="flex size-9 items-center justify-center rounded-full text-a-muted hover:bg-a-hover hover:text-a-text">
            <ExternalLink className="size-4" aria-hidden />
            <span className="sr-only">View site</span>
          </a>
          <IconButton label={`Sign out${mail ? ` (${mail})` : ""}`} onClick={() => signOut(router)}>
            <LogOut className="size-4" />
          </IconButton>
        </div>
      ) : (
        <div className="space-y-2 border-t border-a-line p-3">
          <ModeSwitch />
          <a
            href={`${basePath}/`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] text-a-muted hover:bg-a-hover hover:text-a-text"
          >
            <ExternalLink className="size-4" /> View site
          </a>
          <div className="flex items-center gap-2 px-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-a-accent-soft text-[11px] font-semibold text-a-accent uppercase">
              {mail[0] ?? "·"}
            </span>
            <span
              className="min-w-0 flex-1 truncate text-[12.5px] text-a-muted"
              title={mail}
            >
              {mail || "Signed in"}
            </span>
            <IconButton label="Sign out" onClick={() => signOut(router)}>
              <LogOut className="size-4" />
            </IconButton>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Command palette ──────────────────────────────────────────────────────────
type Command = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  run: () => void;
};

function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [content, setContent] = useState<{
    posts: ListRow[];
    projects: ListRow[];
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [captureCtx, setCaptureCtx] = useState<CaptureContext | null>(null);
  const saveCapture = useSaveCapture();
  const { toast } = useToast();

  // Mounted fresh each time it opens, so query and selection start empty.
  useEffect(() => {
    inputRef.current?.focus();
    loadCaptureContext().then(setCaptureCtx, () => setCaptureCtx(null));
    Promise.all([listItems("post"), listItems("project")]).then(
      ([posts, projects]) => setContent({ posts, projects }),
      () => setContent({ posts: [], projects: [] }),
    );
  }, []);

  const go = useCallback(
    (href: string) => () => {
      onClose();
      router.push(href);
    },
    [onClose, router],
  );

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      ...NAV.flatMap((g) =>
        g.items.map((n) => ({
          id: `nav-${n.href}`,
          group: "Go to",
          label: n.label,
          icon: n.icon,
          run: go(n.href),
        })),
      ),
      ...DOCS.map((d) => ({
        id: `doc-${d.key}`,
        group: "Pages",
        label: d.title,
        hint: d.description,
        icon: PanelsTopLeft,
        run: go(`/admin/pages/${d.key}/`),
      })),
      {
        id: "new-post",
        group: "Create",
        label: "New post",
        icon: Plus,
        run: go("/admin/posts/edit/"),
      },
      {
        id: "new-project",
        group: "Create",
        label: "New project",
        icon: Plus,
        run: go("/admin/work/edit/"),
      },
      ...(content?.posts ?? []).map((p) => ({
        id: `p-${p.id}`,
        group: "Posts",
        label: p.title,
        hint: p.status,
        icon: FileText,
        run: go(`/admin/posts/edit/?id=${p.id}`),
      })),
      ...(content?.projects ?? []).map((p) => ({
        id: `w-${p.id}`,
        group: "Work",
        label: p.title,
        hint: p.status,
        icon: Briefcase,
        run: go(`/admin/work/edit/?id=${p.id}`),
      })),
      ...(["light", "dark", "system"] as const).map((m) => ({
        id: `mode-${m}`,
        group: "Appearance",
        label:
          m === "system"
            ? "Match system"
            : `${m[0].toUpperCase()}${m.slice(1)} mode`,
        icon: m === "light" ? Sun : m === "dark" ? Moon : Monitor,
        run: () => {
          setAdminMode(m);
          onClose();
        },
      })),
      {
        id: "site",
        group: "Other",
        label: "View site",
        icon: ExternalLink,
        run: () => {
          window.open(`${basePath}/`, "_blank", "noopener");
          onClose();
        },
      },
      {
        id: "signout",
        group: "Other",
        label: "Sign out",
        icon: LogOut,
        run: () => {
          onClose();
          signOut(router);
        },
      },
    ];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return list.filter((c) => c.group !== "Posts" && c.group !== "Work");
    const found = list.filter((c) =>
      words.every((w) => `${c.label} ${c.group}`.toLowerCase().includes(w)),
    );
    // Whatever you typed can also be captured: first when nothing matches, else last.
    const draft = captureCtx ? parseCapture(query, new Date(), captureCtx)[0] : undefined;
    if (!draft) return found;
    const d = describeDraft(draft, isoDay(new Date()));
    const capture: Command = {
      id: "capture",
      group: "Capture",
      label: `${d.kind}: ${d.detail}`,
      icon: Sparkles,
      run: () => {
        onClose();
        saveCapture(draft).catch((e) => toast({ tone: "bad", title: "Couldn’t save that", body: explainOsError(e).message }));
      },
    };
    return found.length ? [...found, capture] : [capture];
  }, [content, query, go, onClose, router, captureCtx, saveCapture, toast]);

  if (!open) return null;
  let lastGroup = "";
  return (
    <div
      className="a-fade fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command menu"
        className="a-pop w-full max-w-lg overflow-hidden a-card shadow-a-lg"
      >
        <div className="flex items-center gap-2 border-b border-a-line px-3">
          <Search className="size-4 text-a-faint" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "Enter") commands[active]?.run();
              else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) =>
                  e.key === "ArrowDown"
                    ? Math.min(a + 1, commands.length - 1)
                    : Math.max(a - 1, 0),
                );
              }
            }}
            placeholder="Search pages, posts, projects, actions…"
            aria-label="Search commands"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
            aria-activedescendant={
              commands[active] ? `cmd-${commands[active].id}` : undefined
            }
            className="h-12 flex-1 bg-transparent text-[14px] outline-none a-bare placeholder:text-a-faint"
          />
          <Kbd>Esc</Kbd>
        </div>
        <ul
          id="cmd-list"
          role="listbox"
          className="max-h-[50vh] overflow-y-auto p-1.5"
        >
          {commands.length === 0 && (
            <li className="px-3 py-8 text-center text-[13px] text-a-muted">
              No matches.
            </li>
          )}
          {commands.map((c, i) => {
            const header =
              c.group !== lastGroup ? ((lastGroup = c.group), c.group) : null;
            return (
              <li key={c.id} role="presentation">
                {header && (
                  <p className="px-2 pt-2 pb-1 text-[11px] font-medium text-a-faint">
                    {header}
                  </p>
                )}
                <div
                  id={`cmd-${c.id}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={c.run}
                  className="flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2 text-[13px] aria-selected:bg-a-hover"
                >
                  {c.icon && <c.icon className="size-4 text-a-muted" />}
                  <span className="flex-1 truncate">{c.label}</span>
                  {c.hint && (
                    <span className="text-[12px] text-a-faint capitalize">
                      {c.hint}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// ── Shell ────────────────────────────────────────────────────────────────────
export type Crumb = { label: string; href?: string };

export function Shell({
  title,
  crumbs,
  actions,
  children,
  wide,
}: {
  title: React.ReactNode;
  crumbs?: Crumb[];
  actions?: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const [drawer, setDrawer] = useState(false);
  const menu = useRef<HTMLElement>(null);
  // The phone menu is a dialog: focus goes in, Tab stays in, Esc closes it, and focus returns to the menu button.
  useEffect(() => {
    if (!drawer) return;
    const before = document.activeElement as HTMLElement | null;
    menu.current?.querySelector<HTMLElement>('a[aria-current="page"], a')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setDrawer(false);
      if (e.key !== "Tab" || !menu.current) return;
      const items = [...menu.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")].filter((x) => x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus({ preventScroll: true });
    };
  }, [drawer]);
  const [palette, setPalette] = useState(false);
  const [capture, setCapture] = useState(false);
  const path = useAdminPath();
  const saved = useRail();
  // While a record is open beside the page, the sidebar steps back to icons,
  // unless the screen is wide enough for all three. The saved choice is untouched.
  const recordOpen = useRecordOpen();
  const roomy = useSyncExternalStore(subscribeRoomy, () => matchMedia(ROOMY).matches, () => true);
  const auto = recordOpen && !roomy && !saved;
  const rail = saved || auto;

  useEffect(() => {
    refreshUnread().catch(() => {});
  }, [path]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((o) => !o);
      }
      // Ctrl+\ (Cmd+\): the sidebar to a strip of icons and back.
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        toggleRail();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh">
      {/* A floating panel, inset from the screen edge like the cards. */}
      <aside aria-label="Sidebar" data-rail={rail || undefined} className={cx("sticky top-0 hidden h-dvh shrink-0 p-3 pr-0 transition-[width] duration-200 motion-reduce:transition-none lg:block", rail ? "w-[76px]" : "w-64")}>
        <div className="a-card h-full overflow-hidden">
          <Sidebar rail={rail} canRail={!auto} />
        </div>
      </aside>
      {drawer && (
        <div
          className="a-fade fixed inset-0 z-40 bg-black/30 lg:hidden"
          onClick={() => setDrawer(false)}
        >
          <aside
            ref={menu}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="a-pop h-full w-64 rounded-r-[var(--a-radius)] bg-a-panel shadow-a-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-2 left-56">
              <IconButton label="Close menu" onClick={() => setDrawer(false)}>
                <X className="size-4" />
              </IconButton>
            </div>
            <Sidebar onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 px-3 backdrop-blur-md sm:px-[var(--a-gutter)] [background:color-mix(in_oklch,var(--a-bg)_70%,transparent)]">
          <IconButton
            label="Open menu"
            className="lg:hidden"
            onClick={() => setDrawer(true)}
          >
            <Menu className="size-4" />
          </IconButton>
          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 flex-1 items-center gap-1 text-[13px]"
          >
            {(crumbs ?? []).map((c) => (
              <span
                key={c.label}
                className="flex items-center gap-1 text-a-muted"
              >
                {c.href ? (
                  <Link href={c.href} className="hover:text-a-text">
                    {c.label}
                  </Link>
                ) : (
                  c.label
                )}
                <ChevronRight className="size-3.5 text-a-faint" aria-hidden />
              </span>
            ))}
            <span className="truncate font-medium">{title}</span>
          </nav>
          <IconButton
            label="Search"
            className="sm:hidden"
            onClick={() => setPalette(true)}
          >
            <Search className="size-4" />
          </IconButton>
          <button
            type="button"
            onClick={() => setPalette(true)}
            className="hidden h-9 w-64 items-center gap-2 rounded-full border border-a-card-line bg-a-panel px-3.5 text-[13px] text-a-faint shadow-a transition-colors hover:text-a-muted sm:flex"
          >
            <Search className="size-3.5" /> Search
            <span className="ml-auto flex gap-0.5">
              <Kbd>Ctrl</Kbd>
              <Kbd>K</Kbd>
            </span>
          </button>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
        <div className="flex min-w-0 flex-1">
        <main
          id="main"
          data-wide={wide ? "" : undefined}
          // Width and page margins come from .a-main (globals.css). Below lg,
          // room for the bottom bar (and the home indicator on phones).
          className="a-main min-w-0 flex-1 pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:py-8"
        >
          <OfflineLine />
          {/* A bug in the screen leaves the sidebar and header working. */}
          <ScreenBoundary>{children}</ScreenBoundary>
        </main>
        {/* An open record (task, habit, event…) is shown here, beside the page
            that narrows to make room; on a phone it fills the screen. Empty, it
            takes no space. */}
        <div
          id="record-column"
          className="fixed inset-0 z-40 bg-a-panel empty:hidden lg:sticky lg:top-14 lg:z-auto lg:h-[calc(100dvh-3.5rem)] lg:w-[min(440px,40vw)] lg:shrink-0 lg:self-start lg:bg-transparent lg:pr-3 lg:pb-3"
        />
        </div>
      </div>
      <BottomBar
        path={path}
        onCapture={() => setCapture(true)}
        onMore={() => setDrawer(true)}
      />
      {capture && <CaptureSheet onClose={() => setCapture(false)} />}
      {palette && <CommandPalette open onClose={() => setPalette(false)} />}
    </div>
  );
}

// ── Offline ──────────────────────────────────────────────────────────────────
const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/** Said once, at the top of every screen, while the browser has no connection. */
function OfflineLine() {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <p role="status" data-offline className="mb-4 flex items-center gap-2 rounded-lg border border-a-line bg-a-sunken px-3 py-2 text-[13px]">
      <WifiOff className="size-4 shrink-0 text-a-muted" aria-hidden />
      <span>
        <span className="font-medium">You’re offline.</span> <span className="text-a-muted">Changes won’t save until the connection is back; ones that fail are tried again then.</span>
      </span>
    </p>
  );
}

// ── Bottom bar (phones and iPad portrait) ────────────────────────────────────
const BAR: { href: string; label: string; icon: React.ComponentType<{ className?: string }>; match: (p: string) => boolean }[] = [
  { href: "/admin/", label: "Today", icon: Sun, match: (p) => p === "/admin/" },
  { href: "/admin/tasks/", label: "Tasks", icon: SquareCheckBig, match: (p) => p.startsWith("/admin/tasks/") },
  { href: "/admin/calendar/", label: "Calendar", icon: CalendarDays, match: (p) => p.startsWith("/admin/calendar/") },
];

function BottomBar({ path, onCapture, onMore }: { path: string; onCapture: () => void; onMore: () => void }) {
  const item = "flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium";
  const link = (n: (typeof BAR)[number]) => {
    const on = n.match(path);
    return (
      <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={cx(item, on ? "text-a-text" : "text-a-muted")}>
        <n.icon className="size-5" />
        {n.label}
      </Link>
    );
  };
  return (
    <nav aria-label="Quick" data-testid="bottom-bar" className="fixed inset-x-0 bottom-0 z-30 border-t border-a-line bg-a-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <div className="mx-auto grid h-14 max-w-lg grid-cols-5">
        {link(BAR[0])}
        {link(BAR[1])}
        <button type="button" onClick={onCapture} aria-label="Capture" className={cx(item, "text-a-muted")}>
          <span className="flex size-10 items-center justify-center rounded-full bg-a-text text-a-bg shadow-a">
            <Plus className="size-5" />
          </span>
        </button>
        {link(BAR[2])}
        <button type="button" onClick={onMore} className={cx(item, "text-a-muted")}>
          <Menu className="size-5" />
          More
        </button>
      </div>
    </nav>
  );
}

/** The capture box as a sheet from the bottom: type, save, done. */
function CaptureSheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="a-fade fixed inset-0 z-50 flex items-end bg-black/30 lg:items-start lg:justify-center lg:pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Capture" className="a-pop w-full rounded-t-2xl border border-a-line bg-a-bg p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-a-lg lg:max-w-lg lg:rounded-2xl">
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-a-line-strong lg:hidden" aria-hidden />
        <CaptureBox autoFocus onSaved={onClose} onEmptyEscape={onClose} />
        <p className="px-1 text-[12px] text-a-faint">A task, $6 coffee, gym fri 5:30pm, worried about…, water: it goes where it belongs.</p>
      </div>
    </div>
  );
}

/** Page heading inside the shell: title, optional description and actions. */
export function PageTitle({ children, description, actions }: { children: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode }) {
  return <PageHead title={children} lede={description} actions={actions} />;
}
