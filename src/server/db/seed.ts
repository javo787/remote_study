import "server-only";
import { addDays, todayKey, zoned } from "@/lib/date";
import { hashPassword } from "@/server/password";
import type {
  Assignment,
  CertificateRecord,
  Category,
  Conversation,
  Course,
  CourseBadge,
  CourseFormat,
  CourseLevel,
  CourseStatus,
  Db,
  Enrollment,
  LessonLogEntry,
  LiveSession,
  Module,
  Payout,
  Review,
  SavedCourse,
  Submission,
  Transaction,
  UserRecord,
} from "./schema";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261202);
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;
const between = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;

/** ISO instant for "N days from today at hh:mm" in the app time zone. */
export function localAt(dayOffset: number, hour: number, minute = 0): string {
  const key = addDays(todayKey(), dayOffset);
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  const target = Date.UTC(y, m - 1, d, hour, minute);
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const z = zoned(new Date(guess));
    const have = Date.UTC(
      Number(z.key.slice(0, 4)),
      Number(z.key.slice(5, 7)) - 1,
      Number(z.key.slice(8, 10)),
      z.hour,
      z.minute,
    );
    guess += target - have;
  }
  return new Date(guess).toISOString();
}

/** Demo password for every seeded account. */
export const DEMO_PASSWORD = "demo1234";
const DEMO_HASH = hashPassword(DEMO_PASSWORD, "learnio-demo-salt");

/* -------------------------------------------------------------------------- */
/* Categories                                                                 */
/* -------------------------------------------------------------------------- */

const categories: Category[] = [
  { id: "project-management", name: "Project Management", icon: "briefcase" },
  { id: "ux-ui-design", name: "UX/UI Design", icon: "pen" },
  { id: "digital-marketing", name: "Digital Marketing", icon: "chart" },
  { id: "data-science", name: "Data Science", icon: "atom" },
  { id: "data-analysis", name: "Data Analysis", icon: "pie" },
  { id: "front-end", name: "Front-End Development", icon: "code" },
  { id: "devops-cloud", name: "DevOps & Cloud", icon: "cloud" },
];

const topics: Record<string, string[]> = {
  "project-management": ["Scope and stakeholders", "Risk registers", "Sprint planning", "Estimation workshops", "Status reporting", "Retrospectives", "Roadmaps", "Delivery metrics"],
  "ux-ui-design": ["User interviews", "Journey mapping", "Wireframing", "Component libraries", "Interaction states", "Usability testing", "Design tokens", "Handoff to engineering"],
  "digital-marketing": ["Audience research", "Content calendars", "Search intent", "Landing page tests", "Email lifecycles", "Paid channels", "Attribution", "Reporting"],
  "data-science": ["Feature engineering", "Model baselines", "Cross-validation", "Regularisation", "Evaluation metrics", "Pipelines", "Error analysis", "Deployment"],
  "data-analysis": ["Cleaning messy data", "Pivot tables", "Joins and windows", "Charts that explain", "Cohort analysis", "Dashboards", "A/B test reading", "Storytelling"],
  "front-end": ["Layout systems", "Component patterns", "State management", "Accessibility", "Performance budgets", "Testing", "Forms and validation", "Shipping to production"],
  "devops-cloud": ["Containers", "CI pipelines", "Infrastructure as code", "Observability", "Secrets management", "Autoscaling", "Incident response", "Cost control"],
};

const moduleTitles = ["Getting started", "Core concepts", "Hands-on project", "Going deeper", "Real-world scenarios", "Wrap-up and next steps"];

/* -------------------------------------------------------------------------- */
/* Users                                                                      */
/* -------------------------------------------------------------------------- */

const users: UserRecord[] = [];
let userSeq = 0;

function addUser(u: Partial<UserRecord> & Pick<UserRecord, "id" | "name" | "email" | "role">): UserRecord {
  const rec: UserRecord = {
    passwordHash: DEMO_HASH,
    verified: true,
    status: "active",
    joinedAt: localAt(-between(3, 240), 10),
    hue: (++userSeq * 47) % 360,
    ...u,
  };
  users.push(rec);
  return rec;
}

// --- Demo accounts (all use DEMO_PASSWORD) ---
addUser({
  id: "u-student",
  name: "Demo Student",
  email: "student@anvil.test",
  role: "student",
  phone: "+992 900 00 00 01",
  country: "Tajikistan",
  joinedAt: localAt(-120, 9),
});
addUser({
  id: "u-admin",
  name: "Aziza Rahimova",
  email: "admin@anvil.test",
  role: "admin",
  phone: "+992 900 00 00 03",
  country: "Tajikistan",
  joinedAt: localAt(-300, 9),
});

// The person in the hub room who starts the teacher's lesson on the TV. Built by hand so the random streams
// the rest of the demo data draws from stay as they were.
users.push({
  id: "u-mentor",
  name: "Demo Mentor",
  email: "mentor@anvil.test",
  role: "mentor",
  phone: "+992 900 00 00 04",
  country: "Tajikistan",
  passwordHash: DEMO_HASH,
  verified: true,
  status: "active",
  joinedAt: localAt(-60, 9),
  hue: 205,
  leadId: "u-senior",
});

// The senior teacher the admin appointed: leads the demo teacher and the demo mentor. Hidden from the public list
// until he chooses otherwise. Also built by hand, for the same reason.
users.push({
  id: "u-senior",
  name: "Demo Senior Teacher",
  email: "senior@anvil.test",
  role: "senior",
  phone: "+992 900 00 00 05",
  country: "Tajikistan",
  passwordHash: DEMO_HASH,
  verified: true,
  status: "active",
  joinedAt: localAt(-90, 9),
  hue: 28,
  headline: "Senior teacher",
  showInDirectory: false,
});

// --- Instructors ---
const instructors: Array<Partial<UserRecord> & Pick<UserRecord, "id" | "name" | "email">> = [
  { id: "u-theresa", name: "Theresa Webb", email: "theresa.webb@anvil.test", headline: "Senior UX Designer", categoryId: "ux-ui-design", rating: 4.1, reviewsCount: 35, bio: "Ten years shaping research-led digital products for banks, marketplaces and early-stage startups. She teaches the process she actually uses on Monday morning." },
  { id: "u-john", name: "John Smith", email: "john.smith@anvil.test", headline: "Agile Coach & Scrum Master", categoryId: "project-management", rating: 3.6, reviewsCount: 53, bio: "Has coached more than a hundred delivery teams out of status-meeting culture and into steady shipping. Pragmatic, a little blunt, never dogmatic." },
  { id: "u-teacher", name: "Emily Davis", email: "teacher@anvil.test", headline: "Product Designer", categoryId: "ux-ui-design", rating: 3.5, reviewsCount: 160, country: "United States", phone: "+1 415 555 0134", bio: "Designs mobile and web products and runs her classes like a studio: short theory, long critique. Known for design-system courses that people finish." },
  { id: "u-alex", name: "Alex Brown", email: "alex.brown@anvil.test", headline: "Data Scientist", categoryId: "data-science", rating: 3.5, reviewsCount: 40, bio: "Applied machine learning for logistics and healthcare. Explains models with small datasets you can hold in your head." },
  { id: "u-sarah", name: "Sarah Johnson", email: "sarah.johnson@anvil.test", headline: "Senior Project Manager", categoryId: "project-management", rating: 4.7, reviewsCount: 112, bio: "Runs multi-country programmes and teaches the unglamorous parts: scope, risk and honest status reports." },
  { id: "u-patricia", name: "Patricia Moore", email: "patricia.moore@anvil.test", headline: "Data Analyst", categoryId: "data-analysis", rating: 4.7, reviewsCount: 87, bio: "Turns spreadsheets and SQL tables into decisions. Her students leave with a portfolio dashboard, not a certificate alone." },
  { id: "u-david", name: "David Wilson", email: "david.wilson@anvil.test", headline: "DevOps Engineer", categoryId: "devops-cloud", rating: 4.4, reviewsCount: 64, bio: "Platform engineer who has been paged at 3 a.m. often enough to teach incident response properly." },
  { id: "u-michael", name: "Michael Chen", email: "michael.chen@anvil.test", headline: "Front-End Engineer", categoryId: "front-end", rating: 4.6, reviewsCount: 142, bio: "Builds design systems and fast interfaces. Teaches layout and component thinking from first principles." },
  { id: "u-nodira", name: "Nodira Ismoilova", email: "nodira.ismoilova@anvil.test", headline: "Digital Marketing Lead", categoryId: "digital-marketing", rating: 4.5, reviewsCount: 58, country: "Uzbekistan", bio: "Grows B2C products across Central Asia and the CIS. Her courses are built on real campaign post-mortems." },
];
for (const i of instructors) addUser({ ...i, role: "teacher", country: i.country ?? "United States", ...(i.id === "u-teacher" ? { leadId: "u-senior" } : {}) });

// --- Students ---
const studentNames = [
  ["Hugo Pereira", "Portugal"], ["Rami Kim", "South Korea"], ["John Doe", "United States"], ["Youssef Diallo", "Senegal"],
  ["Eli Chen", "Canada"], ["Vera Popescu", "Romania"], ["Rustam Karimov", "Tajikistan"], ["Dilnoza Yusupova", "Uzbekistan"],
  ["Farrukh Nazarov", "Tajikistan"], ["Madina Rahimova", "Tajikistan"], ["Sherzod Aliyev", "Uzbekistan"], ["Zarina Sodikova", "Uzbekistan"],
  ["Yuki Schmidt", "France"], ["Simon Dahl", "Vietnam"], ["Maya Osman", "United States"], ["Jane Smith", "United Kingdom"],
  ["Rina Moreau", "France"], ["Enzo Zhang", "Singapore"], ["Noah Brooks", "Australia"], ["Lucas Suzuki", "Japan"],
  ["Maya Lefebvre", "Canada"], ["Ryan Jensen", "Denmark"], ["Chloe Monash", "Australia"], ["Aliya Nurlanova", "Kazakhstan"],
  ["Temur Hasanov", "Tajikistan"], ["Kamila Bekova", "Kyrgyzstan"], ["Bakhtiyor Ergashev", "Uzbekistan"], ["Sofia Marino", "Italy"],
] as const;
const students: UserRecord[] = studentNames.map(([name, country], i) => {
  const slug = name.toLowerCase().replace(/[^a-z]+/g, ".");
  return addUser({
    id: `u-s${i + 1}`,
    name,
    email: `${slug}@example.com`,
    role: "student",
    country,
    phone: `+${between(100, 999)}${between(1000000, 9999999)}`,
    verified: i % 9 !== 4,
    status: i === 11 ? "suspended" : "active",
    joinedAt: localAt(-between(0, 95), between(8, 20)),
  });
});
const demoStudent = users.find((u) => u.id === "u-student")!;

/* -------------------------------------------------------------------------- */
/* Courses                                                                    */
/* -------------------------------------------------------------------------- */

const courses: Course[] = [];

interface CourseSeed {
  id: string;
  title: string;
  summary: string;
  cat: string;
  format: CourseFormat;
  teacher: string;
  price: number;
  was?: number;
  lessons: number;
  level?: CourseLevel;
  status?: CourseStatus;
  badge?: CourseBadge;
  rating: number;
  reviews: number;
  students: number;
  hue: number;
}

function buildModules(courseId: string, cat: string, lessonTotal: number, format: CourseFormat): Module[] {
  const pool = topics[cat] ?? topics["front-end"]!;
  const moduleCount = Math.max(3, Math.min(5, Math.round(lessonTotal / 5)));
  const base = Math.floor(lessonTotal / moduleCount);
  let extra = lessonTotal - base * moduleCount;
  let li = 0;
  return Array.from({ length: moduleCount }, (_, mi) => {
    const count = base + (extra-- > 0 ? 1 : 0);
    return {
      id: `${courseId}-m${mi + 1}`,
      title: `${mi + 1}. ${moduleTitles[mi % moduleTitles.length]}`,
      lessons: Array.from({ length: count }, (_, k) => {
        const n = li++;
        const isQuiz = k === count - 1 && mi < moduleCount - 1;
        const isLive = format === "live" && k === 1;
        return {
          id: `${courseId}-l${n + 1}`,
          title: isQuiz ? `Checkpoint quiz: ${pool[(n + 3) % pool.length]}` : pool[n % pool.length]!,
          durationMin: isQuiz ? 10 : isLive ? 60 : between(8, 24),
          kind: isQuiz ? "quiz" : isLive ? "live" : k % 4 === 3 ? "reading" : "video",
          preview: n < 2,
        };
      }),
    };
  });
}

const courseSeeds: CourseSeed[] = [
  { id: "c-ux-foundations", title: "UX Design Foundations: From Research to Prototype", summary: "Run a full discovery cycle — interviews, synthesis, flows and a clickable prototype you can test next week.", cat: "ux-ui-design", format: "recorded", teacher: "u-theresa", price: 89.99, was: 299.99, lessons: 28, badge: "bestseller", rating: 4.8, reviews: 44000, students: 312, hue: 18 },
  { id: "c-design-systems", title: "Design Systems and Prototyping in Practice", summary: "Build a token-based component library and ship it with documentation your engineers will actually read.", cat: "ux-ui-design", format: "recorded", teacher: "u-teacher", price: 79.99, lessons: 22, level: "intermediate", rating: 3.6, reviews: 175, students: 175, hue: 28 },
  { id: "c-uiux-masterclass", title: "UI/UX Design Masterclass", summary: "A live studio course: weekly briefs, group critique and a portfolio-grade case study by the end.", cat: "ux-ui-design", format: "live", teacher: "u-teacher", price: 149.99, lessons: 18, level: "intermediate", rating: 4.2, reviews: 38, students: 38, hue: 340 },
  { id: "c-figma-auto", title: "Figma Auto Layout Deep Dive", summary: "Responsive components, variants and variables — finally explained without hand-waving.", cat: "ux-ui-design", format: "recorded", teacher: "u-teacher", price: 39.99, lessons: 14, status: "pending", level: "intermediate", rating: 0, reviews: 0, students: 0, hue: 300 },
  { id: "c-pm-essentials", title: "Project Management Essentials", summary: "Cover all three delivery domains with 900 practice questions, and sit two full mock exams.", cat: "project-management", format: "recorded", teacher: "u-sarah", price: 89.99, was: 299.99, lessons: 32, badge: "bestseller", rating: 4.7, reviews: 32000, students: 540, hue: 210 },
  { id: "c-agile-delivery", title: "Agile Delivery for Teams", summary: "Facilitate every scrum ceremony, split work that will not fit a sprint, and hand over cleanly.", cat: "project-management", format: "live", teacher: "u-john", price: 59.99, was: 129.99, lessons: 20, badge: "popular", rating: 4.9, reviews: 38000, students: 266, hue: 225 },
  { id: "c-scrum", title: "Agile Methodology and Scrum", summary: "The practical path from waterfall habits to a working Scrum team in six weeks.", cat: "project-management", format: "recorded", teacher: "u-john", price: 69.99, lessons: 24, rating: 3.6, reviews: 53, students: 53, hue: 200 },
  { id: "c-product-discovery", title: "Product Discovery Workshop", summary: "Frame problems, test assumptions and write a one-page bet your leadership can say yes to.", cat: "project-management", format: "live", teacher: "u-sarah", price: 119.99, lessons: 12, status: "pending", level: "advanced", rating: 0, reviews: 0, students: 0, hue: 190 },
  { id: "c-spreadsheets", title: "Spreadsheet Data Analysis", summary: "Build pivot tables that survive new data, write formulas that do not break, and publish a report.", cat: "data-analysis", format: "recorded", teacher: "u-patricia", price: 49.99, was: 89.99, lessons: 19, badge: "new", level: "beginner", rating: 4.7, reviews: 37000, students: 410, hue: 145 },
  { id: "c-python-data", title: "Python for Data Analysis", summary: "pandas, plotting and notebooks — go from CSV to a decision memo in one weekend project.", cat: "data-analysis", format: "recorded", teacher: "u-patricia", price: 74.99, lessons: 35, level: "intermediate", rating: 4.6, reviews: 5200, students: 380, hue: 160 },
  { id: "c-ml-foundations", title: "Machine Learning Foundations", summary: "Live cohort: baselines, validation and honest evaluation on datasets small enough to reason about.", cat: "data-science", format: "live", teacher: "u-alex", price: 139.99, lessons: 27, level: "intermediate", rating: 3.8, reviews: 40, students: 40, hue: 262 },
  { id: "c-sql-storytelling", title: "Data Storytelling with SQL", summary: "Write queries that answer business questions, then turn the output into a story people remember.", cat: "data-science", format: "recorded", teacher: "u-alex", price: 64.99, lessons: 21, rating: 4.3, reviews: 920, students: 150, hue: 275 },
  { id: "c-css-grid", title: "CSS Grid & Flexbox Complete Guide", summary: "Stop guessing at layout. Learn the two systems well enough to pick the right one in seconds.", cat: "front-end", format: "recorded", teacher: "u-michael", price: 49.99, lessons: 25, level: "beginner", rating: 3.5, reviews: 71, students: 71, hue: 38 },
  { id: "c-react-patterns", title: "Advanced React Patterns & Performance", summary: "Live workshops on composition, rendering cost and the patterns that keep large codebases calm.", cat: "front-end", format: "live", teacher: "u-michael", price: 129.99, lessons: 31, level: "advanced", badge: "popular", rating: 4.8, reviews: 2100, students: 210, hue: 195 },
  { id: "c-js-fundamentals", title: "JavaScript Fundamentals", summary: "The language, not the framework: scope, async, modules and the debugging habits that last.", cat: "front-end", format: "recorded", teacher: "u-michael", price: 44.99, lessons: 34, level: "beginner", rating: 4.5, reviews: 8800, students: 760, hue: 48 },
  { id: "c-fullstack", title: "Full Stack Development Bootcamp", summary: "A twelve-week live programme: ship an authenticated, deployed product with a real database.", cat: "front-end", format: "live", teacher: "u-michael", price: 399, was: 599, lessons: 30, level: "intermediate", rating: 4.7, reviews: 640, students: 96, hue: 8 },
  { id: "c-devops-cloud", title: "DevOps & Cloud Infrastructure", summary: "From a laptop to a monitored, autoscaled deployment — containers, pipelines and incident drills.", cat: "devops-cloud", format: "live", teacher: "u-david", price: 169.99, lessons: 22, level: "advanced", rating: 4.4, reviews: 310, students: 88, hue: 170 },
  { id: "c-k8s", title: "Kubernetes in Production", summary: "Operate clusters you do not fear: upgrades, quotas, observability and cost.", cat: "devops-cloud", format: "recorded", teacher: "u-david", price: 109.99, lessons: 26, status: "pending", level: "advanced", rating: 0, reviews: 0, students: 0, hue: 215 },
  { id: "c-seo", title: "SEO and Content Strategy", summary: "Plan content around search intent and measure what earns links instead of what merely gets traffic.", cat: "digital-marketing", format: "recorded", teacher: "u-nodira", price: 54.99, lessons: 18, rating: 4.5, reviews: 1500, students: 190, hue: 14 },
  { id: "c-growth", title: "Growth Marketing Analytics", summary: "Funnels, cohorts and attribution for small teams with small budgets.", cat: "digital-marketing", format: "live", teacher: "u-nodira", price: 99.99, lessons: 16, status: "draft", rating: 0, reviews: 0, students: 0, hue: 330 },
  { id: "c-legacy-pm", title: "Waterfall Planning Refresher", summary: "Archived: the classic plan-driven toolkit, kept for existing students.", cat: "project-management", format: "recorded", teacher: "u-john", price: 29.99, lessons: 12, status: "archived", rating: 3.9, reviews: 80, students: 12, hue: 120 },
];

for (const s of courseSeeds) {
  courses.push({
    id: s.id,
    title: s.title,
    summary: s.summary,
    categoryId: s.cat,
    format: s.format,
    status: s.status ?? "published",
    level: s.level ?? "beginner",
    instructorId: s.teacher,
    price: s.price,
    compareAtPrice: s.was,
    rating: s.rating,
    reviewsCount: s.reviews,
    studentsCount: s.students,
    badge: s.badge,
    hue: s.hue,
    modules: buildModules(s.id, s.cat, s.lessons, s.format),
    createdAt: localAt(-between(40, 200), 11),
    submittedAt: s.status === "pending" ? localAt(-between(0, 4), between(9, 17)) : undefined,
  });
}

const courseById = new Map(courses.map((c) => [c.id, c]));
const totalLessons = (id: string) => courseById.get(id)!.modules.reduce((n, m) => n + m.lessons.length, 0);

/* -------------------------------------------------------------------------- */
/* Enrollments                                                                */
/* -------------------------------------------------------------------------- */

const enrollments: Enrollment[] = [];
let enrSeq = 0;

function enroll(studentId: string, courseId: string, pct: number, daysAgo: number) {
  const total = totalLessons(courseId);
  const done = Math.min(total, Math.round((pct / 100) * total));
  const course = courseById.get(courseId)!;
  const lessons = course.modules.flatMap((m) => m.lessons);
  enrollments.push({
    id: `e-${++enrSeq}`,
    courseId,
    studentId,
    lessonsDone: done,
    enrolledAt: localAt(-daysAgo, between(8, 21)),
    completedAt: done >= total ? localAt(-Math.max(0, daysAgo - between(5, 20)), 18) : undefined,
    lastLessonId: lessons[Math.min(done, lessons.length - 1)]?.id,
  });
}

// Demo student — mirrors the reference screens.
enroll(demoStudent.id, "c-devops-cloud", 100, 23);
enroll(demoStudent.id, "c-fullstack", 30, 30);
enroll(demoStudent.id, "c-uiux-masterclass", 51, 68);
enroll(demoStudent.id, "c-react-patterns", 45, 350);
enroll(demoStudent.id, "c-python-data", 68, 17);
enroll(demoStudent.id, "c-ml-foundations", 26, 12);
enroll(demoStudent.id, "c-js-fundamentals", 41, 9);

const sellable = courses.filter((c) => c.status === "published");
for (const st of students) {
  const n = between(1, 4);
  const chosen = new Set<string>();
  while (chosen.size < n) chosen.add(pick(sellable).id);
  for (const id of chosen) {
    const r = rand();
    const pct = r < 0.25 ? 100 : r < 0.3 ? 0 : between(5, 95);
    enroll(st.id, id, pct, between(0, 60));
  }
}
// Guarantee the demo teacher has a healthy roster across all three of her courses.
for (const st of students.slice(0, 12)) {
  for (const id of ["c-design-systems", "c-uiux-masterclass"]) {
    if (!enrollments.some((e) => e.studentId === st.id && e.courseId === id) && rand() > 0.35) {
      enroll(st.id, id, between(5, 100), between(0, 45));
    }
  }
}
for (const c of courses) {
  const actual = enrollments.filter((e) => e.courseId === c.id).length;
  c.studentsCount = Math.max(c.studentsCount, actual);
}

/* -------------------------------------------------------------------------- */
/* Live sessions, assignments, submissions                                    */
/* -------------------------------------------------------------------------- */

const DEMO_MEET = "https://meet.google.com/abc-defg-hij";
const DEMO_ZOOM = "https://zoom.us/j/81234567890";
// The two live classes the demo mentor sits with.
for (const id of ["c-fullstack", "c-uiux-masterclass"]) courseById.get(id)!.mentorIds = ["u-mentor"];

const sessions: LiveSession[] = [];
let sesSeq = 0;
const sessionTitles = ["Kick-off and expectations", "Project walkthrough", "Guest lecture", "Office hours", "Critique session", "Q&A and review", "Demo day rehearsal"];

for (const c of courses.filter((x) => x.format === "live" && x.status === "published")) {
  // one recent past, one today-ish, two upcoming
  const offsets = [-between(3, 9), between(0, 1), between(2, 6), between(8, 20)];
  offsets.forEach((off, i) => {
    sessions.push({
      id: `s-${++sesSeq}`,
      courseId: c.id,
      title: sessionTitles[(sesSeq + i) % sessionTitles.length]!,
      startsAt: localAt(off, pick([9, 11, 14, 15, 17, 18]), pick([0, 30])),
      durationMin: pick([45, 60, 90]),
      room: "In the app",
      status: off < 0 ? "ended" : "scheduled",
      // Every other upcoming lesson has a link, so the "waiting for the link" state shows up in the demo too.
      ...(off >= 0 && sesSeq % 2 === 0 ? { meetingUrl: sesSeq % 4 === 0 ? DEMO_ZOOM : DEMO_MEET } : {}),
    });
  });
}
// Fixed items the demo teacher always sees
sessions.push(
  { id: `s-${++sesSeq}`, courseId: "c-uiux-masterclass", title: "Project Walkthrough", startsAt: localAt(27, 15, 0), durationMin: 90, room: "In the app", status: "scheduled", meetingUrl: DEMO_MEET },
  { id: `s-${++sesSeq}`, courseId: "c-design-systems", title: "Guest Lecture", startsAt: localAt(12, 11, 0), durationMin: 45, room: "In the app", status: "scheduled" },
  { id: `s-${++sesSeq}`, courseId: "c-fullstack", title: "Auth & sessions workshop", startsAt: localAt(0, 19, 30), durationMin: 60, room: "In the app", status: "scheduled", meetingUrl: DEMO_MEET },
  { id: `s-${++sesSeq}`, courseId: "c-fullstack", title: "Deployment clinic", startsAt: localAt(1, 12, 0), durationMin: 60, room: "In the app", status: "scheduled", meetingUrl: DEMO_ZOOM },
);

const assignments: Assignment[] = [
  { id: "a-1", courseId: "c-fullstack", title: "Reading Response", dueAt: localAt(0, 22, 0), maxScore: 10, status: "open" },
  { id: "a-2", courseId: "c-fullstack", title: "Build a REST endpoint", dueAt: localAt(5, 23, 0), maxScore: 20, status: "open" },
  { id: "a-3", courseId: "c-uiux-masterclass", title: "Case study draft", dueAt: localAt(3, 18, 0), maxScore: 30, status: "open" },
  { id: "a-4", courseId: "c-uiux-masterclass", title: "Usability test report", dueAt: localAt(-6, 18, 0), maxScore: 20, status: "closed" },
  { id: "a-5", courseId: "c-design-systems", title: "Token architecture review", dueAt: localAt(7, 20, 0), maxScore: 15, status: "open" },
  { id: "a-6", courseId: "c-design-systems", title: "Component spec: Button", dueAt: localAt(-10, 20, 0), maxScore: 15, status: "closed" },
  { id: "a-7", courseId: "c-react-patterns", title: "Refactor a render-heavy list", dueAt: localAt(9, 21, 0), maxScore: 25, status: "open" },
  { id: "a-8", courseId: "c-python-data", title: "Cohort analysis notebook", dueAt: localAt(4, 21, 0), maxScore: 25, status: "open" },
  { id: "a-9", courseId: "c-devops-cloud", title: "Incident post-mortem", dueAt: localAt(-14, 21, 0), maxScore: 20, status: "closed" },
];

const submissions: Submission[] = [];
let subSeq = 0;
for (const a of assignments) {
  const roster = enrollments.filter((e) => e.courseId === a.courseId && e.studentId !== demoStudent.id);
  for (const e of roster) {
    if (rand() < (a.status === "closed" ? 0.85 : 0.35)) {
      const graded = rand() < (a.status === "closed" ? 0.8 : 0.4);
      submissions.push({
        id: `sub-${++subSeq}`,
        assignmentId: a.id,
        studentId: e.studentId,
        submittedAt: localAt(a.status === "closed" ? -between(7, 12) : -between(0, 2), between(9, 20)),
        score: graded ? Math.round(a.maxScore * (0.55 + rand() * 0.45)) : undefined,
      });
    }
  }
}
submissions.push({ id: `sub-${++subSeq}`, assignmentId: "a-4", studentId: demoStudent.id, submittedAt: localAt(-7, 17, 20), score: 17 });

/* -------------------------------------------------------------------------- */
/* Reviews                                                                    */
/* -------------------------------------------------------------------------- */

const reviewTexts: Array<[string, string]> = [
  ["Worth every minute.", "Dense in the best way. I rewatched two lectures and took pages of notes."],
  ["Good, with caveats.", "A couple of videos are slightly out of date, but the exercises make up for it."],
  ["Clear and thorough.", "Covers the fundamentals without skipping the awkward parts."],
  ["Better than I expected.", "The projects are the best part — they felt like real work."],
  ["Practical and honest.", "The instructor answers questions quickly and does not pretend things are easy."],
  ["Solid course.", "Would love more advanced material at the end, otherwise very happy."],
];
const reviews: Review[] = [];
let revSeq = 0;
for (const e of enrollments.filter((x) => x.lessonsDone > 4 && courseById.get(x.courseId)!.status === "published")) {
  if (rand() > 0.45) continue;
  const [title, text] = pick(reviewTexts);
  const r = rand();
  reviews.push({
    id: `r-${++revSeq}`,
    courseId: e.courseId,
    studentId: e.studentId,
    rating: between(2, 5),
    title,
    text,
    status: r < 0.7 ? "published" : r < 0.88 ? "pending" : "hidden",
    createdAt: localAt(-between(0, 50), between(8, 21)),
  });
}

/* -------------------------------------------------------------------------- */
/* Certificates                                                               */
/* -------------------------------------------------------------------------- */

const certificates: CertificateRecord[] = [];
let certSeq = 0;
for (const e of enrollments.filter((x) => x.completedAt)) {
  certificates.push({
    id: `cert-${++certSeq}`,
    code: `LRN-${new Date(e.completedAt!).getUTCFullYear()}-${String(1000 + certSeq * 37).slice(-4)}${String.fromCharCode(65 + (certSeq % 26))}`,
    courseId: e.courseId,
    studentId: e.studentId,
    issuedAt: e.completedAt!,
    status: certSeq % 11 === 0 ? "revoked" : "issued",
  });
}

/* -------------------------------------------------------------------------- */
/* Finance                                                                    */
/* -------------------------------------------------------------------------- */

const transactions: Transaction[] = [];
let txSeq = 0;
for (const e of enrollments) {
  const c = courseById.get(e.courseId)!;
  const r = rand();
  transactions.push({
    id: `tx-${++txSeq}`,
    studentId: e.studentId,
    courseId: e.courseId,
    amount: c.price,
    currency: "TJS",
    status: r < 0.9 ? "paid" : r < 0.95 ? "refunded" : r < 0.98 ? "pending" : "failed",
    method: pick(["card", "card", "bank", "wallet"] as const),
    createdAt: e.enrolledAt,
  });
}
transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

const payouts: Payout[] = [];
let payoutSeq = 0;
for (const t of users.filter((u) => u.role === "teacher")) {
  const owned = transactions.filter((x) => x.status === "paid" && courseById.get(x.courseId)!.instructorId === t.id);
  const monthly = owned.reduce((n, x) => n + x.amount, 0) * 0.7;
  for (let m = 0; m < 3; m++) {
    payouts.push({
      id: `po-${++payoutSeq}`,
      teacherId: t.id,
      amount: Math.round((monthly / 3) * (0.8 + rand() * 0.4) * 100) / 100,
      status: m === 0 ? "scheduled" : m === 1 ? "processing" : "paid",
      periodEnd: localAt(-30 * m, 12),
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Messages                                                                   */
/* -------------------------------------------------------------------------- */

let msgSeq = 0;
const msg = (fromId: string, text: string, off: number, h: number, m: number, read = true) => ({
  id: `m-${++msgSeq}`,
  fromId,
  text,
  sentAt: localAt(off, h, m),
  read,
});

const conversations: Conversation[] = [
  {
    id: "cv-1",
    studentId: "u-s3",
    teacherId: "u-teacher",
    courseId: "c-css-grid",
    messages: [msg("u-s3", "Is the recording of week two available yet?", 0, 6, 50), msg("u-teacher", "It went up this morning, under Recordings.", 0, 7, 10)],
  },
  {
    id: "cv-2",
    studentId: "u-student",
    teacherId: "u-teacher",
    courseId: "c-uiux-masterclass",
    messages: [
      msg("u-student", "Hi Emily, when is the next live critique?", -1, 17, 40),
      msg("u-teacher", "Thursday at 18:00 UTC. See the calendar for the room link.", 0, 6, 4, false),
    ],
  },
  {
    id: "cv-3",
    studentId: "u-s16",
    teacherId: "u-teacher",
    courseId: "c-uiux-masterclass",
    messages: [msg("u-s16", "Could you look at my case study outline before Friday?", -5, 14, 5), msg("u-teacher", "Send it over — I will leave comments tonight.", -5, 14, 40)],
  },
  {
    id: "cv-4",
    studentId: "u-s2",
    teacherId: "u-teacher",
    courseId: "c-design-systems",
    messages: [msg("u-s2", "Thanks, that token explanation finally clicked.", -6, 9, 12), msg("u-teacher", "Glad it helped. Keep going.", -6, 9, 30)],
  },
  {
    id: "cv-5",
    studentId: "u-s1",
    teacherId: "u-teacher",
    courseId: "c-css-grid",
    messages: [msg("u-s1", "Chapter four is the one that matters for the final project, right?", -7, 20, 15), msg("u-teacher", "Yes — and chapter six if you want bonus points.", -7, 20, 50)],
  },
  {
    id: "cv-6",
    studentId: "u-student",
    teacherId: "u-michael",
    courseId: "c-react-patterns",
    messages: [msg("u-student", "Could you share the slides from today's workshop?", -2, 19, 10), msg("u-michael", "Uploaded to the course page — check Resources.", -2, 20, 5)],
  },
];

const saved: SavedCourse[] = [
  { studentId: "u-student", courseId: "c-ux-foundations" },
  { studentId: "u-student", courseId: "c-agile-delivery" },
  { studentId: "u-student", courseId: "c-spreadsheets" },
  { studentId: "u-student", courseId: "c-seo" },
];

/* -------------------------------------------------------------------------- */
/* Lesson log (drives the activity chart, streak and calendar)                */
/* -------------------------------------------------------------------------- */

const lessonLog: LessonLogEntry[] = [];
{
  const perDay = [0, 6, 3, 7, 6, 2, 9, 5, 3, 2, 4, 5, 3, 3]; // oldest → today
  const active = enrollments.filter((e) => e.studentId === demoStudent.id && e.lessonsDone > 0 && !e.completedAt);
  let seq = 0;
  perDay.forEach((count, i) => {
    const offset = i - (perDay.length - 1);
    for (let k = 0; k < count; k++) {
      const e = active[(i + k) % active.length]!;
      const lessons = courseById.get(e.courseId)!.modules.flatMap((m) => m.lessons);
      const lesson = lessons[Math.max(0, e.lessonsDone - 1 - ((i + k) % Math.max(1, Math.min(e.lessonsDone, 8))))]!;
      lessonLog.push({
        id: `ll-${++seq}`,
        studentId: demoStudent.id,
        courseId: e.courseId,
        lessonId: lesson.id,
        title: lesson.title,
        at: localAt(offset, 7 + ((k * 2 + i) % 14), (k * 13 + i * 7) % 60),
        durationMin: lesson.durationMin,
      });
    }
  });
  lessonLog.sort((a, b) => b.at.localeCompare(a.at));
}

export function createSeed(): Db {
  return {
    users,
    categories,
    courses,
    enrollments,
    sessions,
    assignments,
    submissions,
    reviews,
    certificates,
    transactions,
    payouts,
    conversations,
    saved,
    lessonLog,
  };
}
