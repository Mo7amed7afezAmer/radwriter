"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  PanelLeft,
  LayoutGrid,
  ListChecks,
  LayoutTemplate,
  Workflow,
  BarChart3,
  Settings,
  Moon,
  Sun,
  CircleUserRound,
  CircleHelp,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { useUiStore } from "@/store/uiStore";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  icon: LucideIcon;
  href: string;
}

const TOP_NAV: NavItem[] = [
  { label: "Workspace", icon: LayoutGrid, href: "/" },
  { label: "Queue", icon: ListChecks, href: "/patients" },
  { label: "Templates", icon: LayoutTemplate, href: "/templates" },
  { label: "Integrations", icon: Workflow, href: "/integrations" },
  { label: "Analytics", icon: BarChart3, href: "/analytics" },
  { label: "Settings", icon: Settings, href: "/settings" },
];

function NavRow({
  item,
  expanded,
  active,
}: {
  item: NavItem;
  expanded: boolean;
  active: boolean;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      title={item.label}
      className={cn(
        "flex h-10 items-center rounded-xl transition",
        expanded ? "gap-3 px-3" : "justify-center px-0",
        !active && "hover:bg-[var(--hover)]"
      )}
      style={active ? { background: "var(--accent-soft)", color: "var(--accent)" } : { color: "var(--text)" }}
    >
      <Icon size={19} className="shrink-0" />
      {expanded && <span className="text-[13.5px] font-medium">{item.label}</span>}
    </Link>
  );
}

export default function Sidebar() {
  const pathname = usePathname();
  const expanded = useUiStore((s) => s.sidebarExpanded);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" || pathname === "/reports" : pathname.startsWith(href);

  return (
    <aside
      className="flex h-screen shrink-0 flex-col px-3 py-4 transition-[width] duration-200"
      style={{ width: expanded ? 236 : 72, background: "var(--canvas)" }}
    >
      {/* Top row — collapse toggle (no logo badge) */}
      <button
        type="button"
        onClick={toggleSidebar}
        className={cn(
          "flex h-10 items-center rounded-xl transition hover:bg-[var(--hover)]",
          expanded ? "gap-3 px-3" : "justify-center"
        )}
        style={{ color: "var(--text)" }}
        aria-label="Toggle sidebar"
      >
        <PanelLeft size={19} className="shrink-0" />
        {expanded && <span className="text-[15px] font-semibold">RadScribe</span>}
      </button>

      {/* Top nav */}
      <nav className="mt-4 flex flex-col gap-1">
        {TOP_NAV.map((item) => (
          <NavRow key={item.href} item={item} expanded={expanded} active={isActive(item.href)} />
        ))}
      </nav>

      {/* Bottom group */}
      <div className="mt-auto flex flex-col gap-1">
        <button
          type="button"
          onClick={toggleTheme}
          className={cn(
            "flex h-10 items-center rounded-xl transition hover:bg-[var(--hover)]",
            expanded ? "gap-3 px-3" : "justify-center"
          )}
          style={{ color: "var(--text)" }}
          aria-label="Toggle dark mode"
        >
          {theme === "dark" ? <Sun size={19} className="shrink-0" /> : <Moon size={19} className="shrink-0" />}
          {expanded && <span className="text-[13.5px] font-medium">Dark mode</span>}
        </button>

        <NavRow
          item={{ label: "Account", icon: CircleUserRound, href: "/users" }}
          expanded={expanded}
          active={isActive("/users")}
        />
        <NavRow
          item={{ label: "Help Center", icon: CircleHelp, href: "/help" }}
          expanded={expanded}
          active={isActive("/help")}
        />

        <div
          className={cn(
            "mt-2 flex h-9 items-center rounded-xl",
            expanded ? "gap-2 px-3" : "justify-center"
          )}
          style={{ color: "var(--text-muted)" }}
          title="HIPAA-ready"
        >
          <ShieldCheck size={17} className="shrink-0" />
          {expanded && <span className="text-[12px] font-medium">HIPAA-ready</span>}
        </div>
      </div>
    </aside>
  );
}
