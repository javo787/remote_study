import type { ReactNode } from "react";

/**
 * Unlike a layout, a template is created anew on every move between pages, which is what lets the new page ease in
 * (`.page-enter`, see globals.css). Nothing else lives here: it holds no state and no data.
 */
export default function PortalTemplate({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
