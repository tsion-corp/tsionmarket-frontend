"use client";

import {
  Award,
  Banknote,
  BookOpen,
  Briefcase,
  Bug,
  CalendarDays,
  Code,
  GraduationCap,
  Laptop,
  Rocket,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { OpportunityCategory } from "../lib/types";

const ICONS: Record<OpportunityCategory, LucideIcon> = {
  EMPLOYMENT: Briefcase,
  HACKATHON: Code,
  SCHOLARSHIP: GraduationCap,
  FELLOWSHIP: Award,
  GRANT: Banknote,
  INTERNSHIP: Rocket,
  ACCELERATOR: Zap,
  COMPETITION: Trophy,
  BOUNTY: Bug,
  BOOTCAMP: BookOpen,
  CONFERENCE: CalendarDays,
  FREELANCING: Laptop,
};

export function CategoryIcon({
  category,
  size = 18,
  className,
  strokeWidth = 1.7,
}: {
  category: OpportunityCategory | string;
  size?: number;
  className?: string;
  strokeWidth?: number;
}) {
  const Icon = ICONS[category as OpportunityCategory] ?? Briefcase;
  return <Icon size={size} strokeWidth={strokeWidth} className={className} aria-hidden />;
}

export function categoryIconComponent(category: OpportunityCategory): LucideIcon {
  return ICONS[category] ?? Briefcase;
}
