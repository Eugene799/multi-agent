export type NavItem = {
  href: string;
  label: string;
  code: string;
  description: string;
};

export type NavSection = {
  label: string;
  code: string;
  items: NavItem[];
};

export const NAV_SECTIONS: NavSection[] = [
  {
    label: "Operate",
    code: "OPS",
    items: [
      { href: "/", label: "Dashboard", code: "01", description: "Fleet status and recent work" },
      { href: "/build/new", label: "New build", code: "02", description: "Brief a new crew" },
      { href: "/runs", label: "Build history", code: "03", description: "Every run and its plan" },
    ],
  },
  {
    label: "Studio",
    code: "STD",
    items: [
      { href: "/agents", label: "Agent control", code: "01", description: "The roster and its load" },
      { href: "/settings/models", label: "Model settings", code: "02", description: "Tiers and providers" },
    ],
  },
  {
    label: "Output",
    code: "OUT",
    items: [
      { href: "/files", label: "Project files", code: "01", description: "Workspace trees per run" },
      { href: "/tests", label: "Test results", code: "02", description: "Verification reports" },
    ],
  },
  {
    label: "Configure",
    code: "CFG",
    items: [
      { href: "/settings/deployment", label: "Deployment", code: "01", description: "Targets and branches" },
      { href: "/settings/account", label: "Account", code: "02", description: "Operator profile" },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((section) => section.items);

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/runs") return pathname === "/runs" || pathname.startsWith("/runs/");
  return pathname === href || pathname.startsWith(`${href}/`);
}
