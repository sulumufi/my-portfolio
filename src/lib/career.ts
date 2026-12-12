// Single source of truth for the whole site: the 2D map, the 3D city,
// the timetable, the resume page and the Station Master's knowledge.
// Coordinates (x, y) are in the 2D map's SVG space.

export type LineId = "instinct" | "syscloud" | "ai" | "campus";
export type Side = "up" | "down" | "left" | "right";

export interface Line {
  id: LineId;
  name: string;
  color: string;
  years: string;
  /** polyline points: [x, y] or [x, y, height] (height only used by the elevated AI Express) */
  pts: [number, number, number?][];
}

export interface Station {
  id: string;
  x: number;
  y: number;
  line: LineId;
  /** other lines this station also belongs to (interchange with that line) */
  also?: LineId[];
  /** interchange / milestone with no project behind it */
  inter?: boolean;
  /** sits on the elevated AI Express */
  elevated?: boolean;
  /** current position on the network */
  here?: boolean;
  /** which side of the track the label (and in 3D, the building) sits on */
  side: Side;
  /** building height in the 3D city (impact) */
  h?: number;
  name: string;
  sub: string;
  // ticket card
  co?: string;
  big?: string;
  ml?: string;
  desc?: string;
  stack?: string[];
  /** the resume bullet, word for word */
  full?: string;
}

export const profile = {
  name: "Sulaiman T",
  title: "Senior Backend Engineer",
  location: "Bengaluru, India",
  email: "suluksm@gmail.com",
  linkedin: "https://www.linkedin.com/in/sulaiman-t-7a873b1b2",
  github: "https://github.com/sulumufi",
  tagline:
    "I build the systems underneath: distributed pipelines, ETL and workflow orchestration.",
  summary:
    "Senior Backend Engineer with 5+ years of experience building scalable backend systems across FinTech and enterprise SaaS. Proficient in Node.js, TypeScript, PostgreSQL, and AWS, specializing in distributed systems, ETL pipelines, workflow orchestration, and high-volume data processing.",
  careerStart: "2021-09-01",
};

export const skills: { group: string; items: string[] }[] = [
  { group: "Languages", items: ["JavaScript", "TypeScript", "Python", "SQL", "Shell"] },
  { group: "Backend", items: ["Node.js", "NestJS", "REST", "GraphQL", "PostGraphile", "Kafka"] },
  { group: "Cloud & DevOps", items: ["AWS", "Docker", "CI/CD", "Git", "Temporal"] },
  { group: "Databases", items: ["PostgreSQL", "MS SQL Server", "Redis"] },
  { group: "Tools & Concepts", items: ["Liquibase", "PySpark", "Microservices", "ETL", "Distributed Systems", "AI Agents", "MCP"] },
];

export const LINES: Record<LineId, Line> = {
  instinct: { id: "instinct", name: "Instinct Line", color: "#1FA463", years: "2026–now", pts: [[240, 700], [240, 600], [300, 540], [1220, 540]] },
  syscloud: { id: "syscloud", name: "SysCloud Line", color: "#2F6FED", years: "2021–26", pts: [[300, 1080], [1250, 1080], [1310, 1020], [1310, 860], [1250, 800], [300, 800], [240, 740], [240, 700]] },
  ai: { id: "ai", name: "AI Express", color: "#8B5CF6", years: "agents · MCP", pts: [[1150, 800, 0], [1030, 680, 1], [660, 680, 1], [520, 540, 0]] },
  campus: { id: "campus", name: "Campus Line", color: "#F28C28", years: "2016–21", pts: [[100, 1220], [160, 1220], [300, 1080]] },
};
export const LINE_ORDER: LineId[] = ["instinct", "syscloud", "ai", "campus"];

const SC_SE = "SysCloud · Software Engineer";
const SC_SR = "SysCloud · Senior Software Engineer";
const ID = "Instinct Digital · Senior Backend Engineer";

export const STATIONS: Station[] = [
  // ---------------------------------------------------------------- Campus Line
  { id: "mysore", x: 100, y: 1220, line: "campus", side: "down", h: 1.4, name: "Mysore", sub: "BCA · 2016–19", co: "University of Mysore", big: "8.0", ml: "CGPA · Bachelor of Computer Applications", desc: "Where the journey started.", stack: ["BCA"], full: "Bachelor of Computer Application (BCA), University of Mysore, 8/10 CGPA, 2016–2019." },
  { id: "pondy", x: 230, y: 1150, line: "campus", side: "right", h: 1.9, name: "Pondicherry", sub: "MCA · 2019–21", co: "Pondicherry Central University", big: "9.2", ml: "CGPA · Master of Computer Applications", desc: "Postgraduate studies before boarding the SysCloud Line.", stack: ["MCA"], full: "Master of Computer Application (MCA), Pondicherry Central University, 9.2/10 CGPA, 2019–2021." },
  { id: "start", x: 300, y: 1080, line: "syscloud", also: ["campus"], inter: true, side: "left", name: "Career Start", sub: "Sep 2021" },

  // ---------------------------------------------------------------- SysCloud · Software Engineer
  { id: "onboard", x: 410, y: 1080, line: "syscloud", side: "down", h: 4.2, name: "Onboarding Pipeline", sub: "2,500+ tenants", co: SC_SE, big: "2,500+", ml: "tenants onboarded", desc: "Owned customer onboarding end to end, from userId creation through database provisioning.", stack: ["AWS Lambda", "PostgreSQL"], full: "Owned customer onboarding pipeline from userId creation through DB provisioning, onboard 2500+ tenants." },
  { id: "msync", x: 530, y: 1080, line: "syscloud", side: "up", h: 3.8, name: "Metrics Sync", sub: "2M rows/day", co: SC_SE, big: "2M", ml: "rows synced per day", desc: "Scalable ECS service syncing metrics from tenant DBs to the master DB via SQS and triggers.", stack: ["ECS", "SQS", "PostgreSQL"], full: "Deployed scalable ECS syncing metrics from tenant DBs to master DB (2M rows/day) via SQS and triggers." },
  { id: "multicloud", x: 650, y: 1080, line: "syscloud", side: "down", h: 3.0, name: "Multicloud Restore", sub: "−70% duplication", co: SC_SE, big: "−70%", ml: "code duplication", desc: "Unified multicloud restore and export logic through config tables.", stack: ["PostgreSQL", "Config-driven"], full: "Unified multicloud restore/export logic via config tables, reducing code duplication 70 percent." },
  { id: "deletion", x: 770, y: 1080, line: "syscloud", side: "up", h: 2.6, name: "Business Deletion", sub: "20+ resources · <10 min", co: SC_SE, big: "<10 min", ml: "full tenant teardown", desc: "Workflow that tears down 20+ AWS resources per tenant and purges metadata.", stack: ["AWS", "Lambda"], full: "Authored a business deletion workflow that tears down over 20 AWS resources per tenant and purges metadata in under 10 minutes." },
  { id: "partner", x: 890, y: 1080, line: "syscloud", side: "down", h: 2.2, name: "Partner Portal", sub: "5-min onboarding", co: SC_SE, big: "5 min", ml: "for partners to onboard a customer", desc: "Designed the MSP Partner Portal schema and Lambda backend.", stack: ["Lambda", "PostgreSQL"], full: "Designed MSP Partner Portal schema and Lambda backend, letting partners onboard customers in 5 min." },
  { id: "drift", x: 1010, y: 1080, line: "syscloud", side: "up", h: 3.0, name: "Schema Drift Guard", sub: "20+ incidents/yr", co: SC_SE, big: "20+", ml: "production incidents prevented / yr", desc: "AWS CodePipeline + Liquibase diff that flags schema drift before it ships.", stack: ["Liquibase", "CodePipeline"], full: "Built AWS CodePipeline + Liquibase diff flagging schema drift, preventing 20+ production incidents annually." },
  { id: "trial", x: 1130, y: 1080, line: "syscloud", side: "down", h: 2.0, name: "Trial Expiry", sub: "−25% unpaid usage", co: SC_SE, big: "−25%", ml: "unpaid usage", desc: "Trial-expiry notifications (SES) and an automated soft-delete Lambda.", stack: ["SES", "Lambda"], full: "Implemented trial-expiry notifications (AWS SES) and automated soft-delete Lambda, reducing unpaid usage 25 percent." },
  { id: "promoted", x: 1310, y: 940, line: "syscloud", inter: true, side: "left", name: "Promoted", sub: "Senior · May 2025" },

  // ---------------------------------------------------------------- SysCloud · Senior Software Engineer
  { id: "role", x: 1150, y: 800, line: "syscloud", also: ["ai"], side: "down", h: 2.8, name: "Role Mgmt", sub: "Postgres RLS · AI agents", co: SC_SR, big: "RLS", ml: "secure, large-scale authorization", desc: "Owned enterprise role management: AI agents plus Postgres RLS to redesign functions and materialized views.", stack: ["PostgreSQL RLS", "AI agents"], full: "Drove end-to-end ownership of enterprise role management for the SysCloud platform, leveraging AI agents and PostgreSQL RLS to redesign functions and materialized views for secure, large-scale authorization." },
  { id: "ransom", x: 1010, y: 800, line: "syscloud", side: "up", h: 3.0, name: "Ransomware Recovery", sub: "snapshot restore", co: SC_SR, big: "Restore", ml: "from archived snapshots", desc: "Ransomware recovery system enabling safe file restoration for customers.", stack: ["PostgreSQL", "S3"], full: "Architected and delivered a ransomware recovery system that enables safe file restoration from archived snapshots, implementing robust PostgreSQL backend logic to support customer data recovery." },
  { id: "cred", x: 870, y: 800, line: "syscloud", side: "down", h: 3.6, name: "Credential Rotation", sub: "2,500+ schemas · 100%", co: SC_SR, big: "100%", ml: "compliance across 2,500+ schemas", desc: "Dynamic database credential rotation framework for every customer schema.", stack: ["PostgreSQL", "AWS"], full: "Implemented dynamic database credential rotation framework for 2500+ customer schemas (100 percent compliance)." },
  { id: "s3", x: 730, y: 800, line: "syscloud", side: "up", h: 3.4, name: "S3 Lifecycle Engine", sub: "−40% storage cost", co: SC_SR, big: "−40%", ml: "storage cost", desc: "Lambda engine that auto-moves objects to S3 Deep Archive.", stack: ["S3", "Lambda"], full: "Architected S3 lifecycle Engine Lambda that auto-moves objects to Deep Archive, reduce costs 40 percent." },
  { id: "cloudcfg", x: 590, y: 800, line: "syscloud", side: "down", h: 2.4, name: "Cloud Config Model", sub: "new clouds, zero code", co: SC_SR, big: "0", ml: "code changes to add a new cloud", desc: "Converted cloud-specific action flows into a config model with unlimited cloud support.", stack: ["Config-driven", "PostgreSQL"], full: "Converted cloud-specific action flows to config model, enabling unlimited cloud support with zero code changes." },
  { id: "transfer", x: 240, y: 700, line: "instinct", also: ["syscloud"], inter: true, side: "left", name: "Transfer", sub: "Feb 2026" },

  // ---------------------------------------------------------------- AI Express (elevated)
  { id: "aiagents", x: 845, y: 680, line: "ai", elevated: true, side: "up", name: "AI Agents", sub: "since 2025", co: "AI Express", big: "2", ml: "AI systems shipped", desc: "From AI agents for role management to an MCP framework that writes ETL mappings.", stack: ["AI agents", "MCP"], full: "Used AI agents with PostgreSQL RLS to redesign enterprise role management at SysCloud, then built an AI-powered MCP framework at Instinct Digital that automates ETL mapping generation, merging and validation for faster provider onboarding." },

  // ---------------------------------------------------------------- Instinct Digital
  { id: "scaffold", x: 380, y: 540, line: "instinct", side: "up", h: 2.2, name: "ETL Scaffolding", sub: "one-command onboarding", co: ID, big: "1", ml: "command to scaffold a client", desc: "Generates S3 adapters, Temporal workflow orchestration and validation configs.", stack: ["Bash", "TypeScript", "Temporal"], full: "Automated client onboarding with one-command ETL scaffolding using Bash, TypeScript, Temporal and AWS, generating S3 adapters, workflow orchestration and data validation configurations." },
  { id: "mcp", x: 520, y: 540, line: "instinct", also: ["ai"], side: "up", h: 3.2, name: "MCP ETL Framework ✦", sub: "AI mapping + validation", co: ID, big: "AI", ml: "generated ETL mappings", desc: "AI-powered MCP framework that generates, merges and validates ETL mappings for faster provider onboarding.", stack: ["MCP", "AI agents", "TypeScript"], full: "Built an AI-powered MCP framework to automate ETL mapping generation, merging and validation for faster provider onboarding." },
  { id: "monitor", x: 660, y: 540, line: "instinct", side: "down", h: 2.4, name: "ETL Monitoring", sub: "DynamoDB · SQS · SNS", co: ID, big: "Live", ml: "batch & step-level visibility", desc: "Failure detection, crash recovery and automated reports for every ETL batch.", stack: ["DynamoDB", "Lambda", "SQS", "SNS"], full: "Built an ETL monitoring and notification framework using AWS DynamoDB, Lambda, SQS, SNS and S3, enabling batch tracking, step-level visibility, failure detection, crash recovery and automated reports." },
  { id: "svc", x: 800, y: 540, line: "instinct", side: "up", h: 2.6, name: "Service Metrics", sub: "Glue · Parquet · QuickSight", co: ID, big: "Parquet", ml: "partitioned analytics datasets", desc: "Cross-client pipeline turning upload events into QuickSight analytics.", stack: ["EventBridge", "Glue", "PySpark"], full: "Developed a cross-client service metrics pipeline using EventBridge, Lambda, S3 and Glue (PySpark), transforming supplementary file upload events into partitioned Parquet datasets for QuickSight analytics." },
  { id: "dws", x: 940, y: 540, line: "instinct", side: "down", h: 2.8, name: "Morningstar DWS API", sub: "16 operations", co: ID, big: "16", ml: "versioned API operations", desc: "Async jobs, batching, concurrency control, retries and result aggregation, with legacy compatibility.", stack: ["TypeScript", "Node.js"], full: "Developed a versioned Morningstar DWS API integration with 16 operations, maintaining legacy compatibility while implementing asynchronous job processing, batching, concurrency control, retries and result aggregation." },
  { id: "fe", x: 1080, y: 540, line: "instinct", side: "down", h: 4.6, name: "FE Price Ingestion", sub: "−77% ingestion time", co: ID, big: "−77%", ml: "ingestion time", desc: "Parallel Temporal workflows and API batching for Financial Express prices.", stack: ["Temporal", "TypeScript", "AWS"], full: "Reduced Financial Express price ingestion time by 77% via parallel Temporal workflows and API batching." },
  { id: "payload", x: 1220, y: 540, line: "instinct", side: "up", h: 2.4, here: true, name: "Payload Partitioning", sub: "less memory, no timeouts", co: ID, big: "↓ mem", ml: "and fewer timeouts", desc: "Backward-compatible partitioning with record-aware batching and dependency-preserving fund grouping.", stack: ["TypeScript", "ETL"], full: "Designed a backward-compatible ETL payload partitioning strategy with record-aware batching and dependency-preserving fund grouping, reducing serialization overhead, importer memory usage and timeout risks." },
];

export interface Job {
  id: string;
  company: string;
  role: string;
  location: string;
  dates: string;
  line: LineId;
  stations: string[];
}

export const JOBS: Job[] = [
  { id: "instinct", company: "Instinct Digital", role: "Senior Backend Engineer", location: "Bengaluru, India", dates: "Feb 2026 – Present", line: "instinct", stations: ["mcp", "monitor", "svc", "scaffold", "dws", "fe", "payload"] },
  { id: "syscloud-sr", company: "SysCloud Technologies Pvt Ltd", role: "Senior Software Engineer", location: "Hyderabad, India", dates: "May 2025 – Jan 2026", line: "syscloud", stations: ["role", "ransom", "cred", "s3", "cloudcfg"] },
  { id: "syscloud-se", company: "SysCloud Technologies Pvt Ltd", role: "Software Engineer", location: "Hyderabad, India", dates: "Sep 2021 – Apr 2025", line: "syscloud", stations: ["onboard", "msync", "multicloud", "deletion", "partner", "drift", "trial"] },
];

export const EDUCATION = [
  { school: "Pondicherry Central University", degree: "Master of Computer Application (MCA)", score: "9.2/10 CGPA", location: "Puducherry, India", dates: "2019 – 2021", station: "pondy" },
  { school: "University of Mysore", degree: "Bachelor of Computer Application (BCA)", score: "8/10 CGPA", location: "Mysore, India", dates: "2016 – 2019", station: "mysore" },
];

// ---------------------------------------------------------------- helpers
export const stationById: Record<string, Station> = Object.fromEntries(STATIONS.map((s) => [s.id, s]));
export const PROJECT_IDS = STATIONS.filter((s) => !s.inter).map((s) => s.id);
/**
 * The scroll journey in the 3D city: every project, in the order the train passes it (education first).
 * AI Agents sits beside the SysCloud upper track, so it comes between Credential Rotation and S3.
 */
export const JOURNEY: string[] = (() => {
  const ids = PROJECT_IDS.filter((id) => id !== "aiagents");
  ids.splice(ids.indexOf("cred") + 1, 0, "aiagents");
  return ids;
})();
export const onLine = (s: Station, line: LineId) => s.line === line || (s.also ?? []).includes(line);
export const stopNumber = (s: Station) => STATIONS.filter((x) => x.line === s.line && !x.inter).indexOf(s) + 1;

/** "5y 3m" since the career start date */
export function tenure(now = new Date()) {
  const start = new Date(profile.careerStart);
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (months < 0) months = 0;
  return `${Math.floor(months / 12)}y ${months % 12}m`;
}

/** Where a station sits in the career: organisation, role, dates, location */
export function contextFor(s: Station): { org: string; role: string; dates: string; location: string } | null {
  const job = JOBS.find((j) => j.stations.includes(s.id));
  if (job) return { org: job.company, role: job.role, dates: job.dates, location: job.location };
  const edu = EDUCATION.find((e) => e.station === s.id);
  if (edu) return { org: edu.school, role: edu.degree, dates: edu.dates, location: edu.location };
  if (s.line === "ai") return { org: "SysCloud → Instinct Digital", role: "AI work across both roles", dates: "2025 – Present", location: "Hyderabad → Bengaluru" };
  return null;
}

/** previous / next project stop on the same line */
export function neighbours(s: Station): { prev: Station | null; next: Station | null } {
  const stops = STATIONS.filter((x) => x.line === s.line && !x.inter);
  const i = stops.indexOf(s);
  return { prev: stops[i - 1] ?? null, next: stops[i + 1] ?? null };
}

/** other projects that share technology with this one (or the AI Express stops) */
export function related(s: Station, max = 4): { station: Station; via: string }[] {
  if (s.line === "ai") return STATIONS.filter((x) => x.id !== s.id && !x.inter && onLine(x, "ai")).map((x) => ({ station: x, via: "AI Express" }));
  const mine = new Set((s.stack ?? []).map((t) => t.toLowerCase()));
  const out: { station: Station; via: string }[] = [];
  for (const x of STATIONS) {
    if (x.id === s.id || x.inter || x.line === "campus" || x.line === "ai") continue;
    const shared = (x.stack ?? []).find((t) => mine.has(t.toLowerCase()));
    if (shared) out.push({ station: x, via: shared });
  }
  return out.slice(0, max);
}
