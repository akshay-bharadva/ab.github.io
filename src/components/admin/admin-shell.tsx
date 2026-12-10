"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { basePath } from "@/lib/site-url";
import { SignOutButton } from "./screens";

const NAV = [
  { href: "/admin/", label: "Overview", match: (p: string) => p === "/admin/" },
  { href: "/admin/posts/", label: "Posts", match: (p: string) => p.startsWith("/admin/posts/") },
  { href: "/admin/work/", label: "Work", match: (p: string) => p.startsWith("/admin/work/") },
  { href: "/admin/messages/", label: "Messages", match: (p: string) => p.startsWith("/admin/messages/") },
  { href: "/admin/security/", label: "Security", match: (p: string) => p.startsWith("/admin/security/") },
];

export function AdminNav() {
  const raw = usePathname() ?? "/";
  const path = (basePath && raw.startsWith(basePath) ? raw.slice(basePath.length) : raw).replace(/\/?$/, "/");
  return (
    <nav aria-label="Admin" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-step--1">
      {NAV.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={n.match(path) ? "page" : undefined}
          className="text-muted hover:text-text aria-[current=page]:font-medium aria-[current=page]:text-text"
        >
          {n.label}
        </Link>
      ))}
      <Link href="/" className="text-muted hover:text-text">
        View site ↗
      </Link>
    </nav>
  );
}

export function Shell({ title, actions, children }: { title: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <AdminNav />
        <SignOutButton />
      </div>
      <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-step-3">{title}</h1>
        {actions}
      </div>
      <div className="mt-8">{children}</div>
    </div>
  );
}
