import type { OpportunityCategory } from "./types";
import { CATEGORY_PLURAL } from "./format";

export interface CategoryRoute {
  category: OpportunityCategory;
  label: string;
  route: string;
  tagline: string;
}

export const CATEGORY_ROUTES: CategoryRoute[] = [
  {
    category: "EMPLOYMENT",
    label: CATEGORY_PLURAL.EMPLOYMENT,
    route: "/opportunities/jobs",
    tagline: "Full-time, part-time, remote, hybrid and visa-sponsored jobs.",
  },
  {
    category: "HACKATHON",
    label: CATEGORY_PLURAL.HACKATHON,
    route: "/opportunities/hackathons",
    tagline: "AI, Web3, security, fintech and software hackathons.",
  },
  {
    category: "SCHOLARSHIP",
    label: CATEGORY_PLURAL.SCHOLARSHIP,
    route: "/opportunities/scholarships",
    tagline: "Undergraduate, master’s, PhD and fully funded scholarships.",
  },
  {
    category: "FELLOWSHIP",
    label: CATEGORY_PLURAL.FELLOWSHIP,
    route: "/opportunities/fellowships",
    tagline: "Research, technology, leadership and policy fellowships.",
  },
  {
    category: "GRANT",
    label: CATEGORY_PLURAL.GRANT,
    route: "/opportunities/grants",
    tagline: "Research, startup, innovation and nonprofit funding.",
  },
  {
    category: "INTERNSHIP",
    label: CATEGORY_PLURAL.INTERNSHIP,
    route: "/opportunities/internships",
    tagline: "Graduate, undergraduate, remote and international internships.",
  },
  {
    category: "ACCELERATOR",
    label: CATEGORY_PLURAL.ACCELERATOR,
    route: "/opportunities/accelerators",
    tagline: "Accelerators, incubators and venture studios.",
  },
  {
    category: "COMPETITION",
    label: CATEGORY_PLURAL.COMPETITION,
    route: "/opportunities/competitions",
    tagline: "Coding, business, innovation, research and design competitions.",
  },
  {
    category: "BOUNTY",
    label: CATEGORY_PLURAL.BOUNTY,
    route: "/opportunities/bounties",
    tagline: "Open-source, bug bounty, Web3 and paid development tasks.",
  },
  {
    category: "BOOTCAMP",
    label: CATEGORY_PLURAL.BOOTCAMP,
    route: "/opportunities/bootcamps",
    tagline: "Free, paid and sponsored technical training.",
  },
  {
    category: "CONFERENCE",
    label: CATEGORY_PLURAL.CONFERENCE,
    route: "/opportunities/conferences",
    tagline: "Technology events, research conferences and travel support.",
  },
  {
    category: "FREELANCING",
    label: CATEGORY_PLURAL.FREELANCING,
    route: "/opportunities/freelancing",
    tagline: "Short-term contracts, consulting and freelance projects.",
  },
];

export function categoryRoute(category: OpportunityCategory | string): CategoryRoute | undefined {
  return CATEGORY_ROUTES.find((entry) => entry.category === category);
}

export const MODULE_LINKS = [
  { href: "/opportunities", label: "Overview", exact: true },
  { href: "/opportunities/explore", label: "Explore" },
  { href: "/opportunities/recommended", label: "Recommended" },
  { href: "/opportunities/saved", label: "Saved" },
  { href: "/opportunities/applications", label: "Applications" },
  { href: "/opportunities/profile", label: "Profile" },
  { href: "/opportunities/documents", label: "Documents" },
  { href: "/opportunities/calendar", label: "Calendar" },
] as const;
