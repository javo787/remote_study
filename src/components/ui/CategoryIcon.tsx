import { Atom, Briefcase, Calculator, ChartColumn, ChartPie, Cloud, CodeXml, GraduationCap, Languages, PenTool, type LucideProps } from "lucide-react";
import type { Category } from "@/server/db/schema";

const MAP = {
  briefcase: Briefcase,
  pen: PenTool,
  chart: ChartColumn,
  atom: Atom,
  pie: ChartPie,
  code: CodeXml,
  cloud: Cloud,
  graduation: GraduationCap,
  languages: Languages,
  calculator: Calculator,
} as const;

export function CategoryIcon({ icon, ...props }: { icon: Category["icon"] } & LucideProps) {
  const Icon = MAP[icon] ?? Briefcase;
  return <Icon aria-hidden="true" {...props} />;
}
