import { studyDay } from "@/lib/srs/day";
import { emptyMemory, isDue, review } from "@/lib/srs/scheduler";
import { SRS, STATE, type CardMemory, type Rating } from "@/lib/srs/types";
import type { CardRecord, CardStateRecord, Db, DeckRecord, StudyDayRecord } from "./schema";

/**
 * Demo flashcards for the demo courses, with a few weeks of practice by the classmates, so the teacher's and the mentor's
 * screens are alive the first time they are opened: somebody has a long streak, somebody rushes through, somebody gave
 * up, somebody has not started. The practice is played out with the real scheduler (the same FSRS the students run).
 */

const DAY = 86_400_000;
const COURSE = "c-uiux-masterclass";
const TEACHER = "u-teacher";

type Pair = readonly [front: string, back: string, extra?: string];

const UX_TERMS: Pair[] = [
  ["Wireframe", "A simple outline of a screen that shows layout and content, without colours or images.", "Example: a grey-box sketch of the sign-up page."],
  ["Persona", "A fictional but research-based user who stands for a group of real users.", "Example: Maya, 17, studies for her exam on a phone."],
  ["User flow", "The path a user takes through a product to finish one task, step by step."],
  ["Affordance", "A visual hint about how something can be used.", "Example: a button that looks pressable."],
  ["Usability test", "Watching real people try to use a product, to find where they get stuck."],
  ["Prototype", "A clickable model of a product, used to test an idea before it is built."],
  ["Information architecture", "How content is organised and labelled so that people can find it."],
  ["Accessibility", "Designing so that people with different abilities can use the product.", "Example: enough colour contrast, text for every image."],
  ["Heuristic evaluation", "An expert's review of an interface against well-known usability rules."],
  ["Call to action", "A button or a link that asks the user to take the next step.", "Example: “Start free lesson”."],
  ["Visual hierarchy", "Using size, colour and space to show what matters most first."],
  ["A/B test", "Showing two versions of a design to different users to see which one works better."],
  ["Touchpoint", "Any moment where a person meets a product or a service.", "Example: the app, an email receipt, a support chat."],
  ["Onboarding", "The first steps that help a new user understand a product and start using it."],
  ["Empty state", "What a screen shows when there is no content yet.", "Example: “No lessons yet. Join a course.”"],
  ["Microcopy", "The small pieces of text in an interface, such as button labels and hints."],
  ["Card sorting", "A method where users group topics into categories, to shape the navigation."],
  ["Mental model", "What a person believes about how something works."],
  ["Cognitive load", "How much mental effort a screen asks of a person at one moment."],
  ["Responsive design", "A layout that adapts to different screen sizes."],
  ["Breadcrumbs", "A trail of links that shows where the current page sits in the site."],
  ["Feedback", "A visible response to an action, so the user knows that it worked.", "Example: a “Saved” message."],
  ["Conversion rate", "The share of visitors who complete a wanted action."],
  ["Pain point", "A problem or a frustration a user meets on the way to a goal."],
];

const DESIGN_WORDS: Pair[] = [
  ["Named, reusable values such as colours and spacing that a whole team shares", "design tokens / tokens"],
  ["A saved, reusable piece of interface, like a button or a card", "component"],
  ["The space between the edge of an element and its content", "padding"],
  ["Columns and gutters that line the elements of a page up", "grid / layout grid"],
  ["Another version of one component, such as a disabled button", "variant"],
  ["The text that appears when you hover over an icon to explain it", "tooltip"],
  ["The colour that marks the main action of a product", "primary colour / primary color / brand colour"],
  ["The typefaces, sizes and weights chosen for a product", "typography"],
  ["A set of icons drawn in one consistent style", "icon set / iconography / icons"],
  ["The empty area around and between elements that lets a design breathe", "white space / whitespace / negative space"],
  ["The text on a button that says what it will do, such as “Submit”", "label / button label"],
  ["The small round picture or the initials that stand for a person", "avatar"],
];

const PROTOTYPING: Pair[] = [
  ["Low-fidelity prototype", "A rough, quick model (paper or grey boxes) used to test an idea early."],
  ["High-fidelity prototype", "A detailed model that looks and behaves almost like the finished product."],
  ["Hotspot", "A tappable area of a prototype that leads to another screen."],
  ["Transition", "The animation between two screens or two states."],
  ["Micro-interaction", "A small, single-purpose response, like a heart that pops when you like something."],
  ["Handoff", "Passing finished designs and their specifications to the engineers."],
];

const JAVASCRIPT: Pair[] = [
  ["const", "Declares a variable that cannot be assigned again."],
  ["let", "Declares a variable that can change, and lives only inside its block."],
  ["Array.map()", "Returns a new array made by changing every item with a function."],
  ["Array.filter()", "Returns a new array with only the items that pass a test."],
  ["Promise", "An object for a result that will arrive later, or fail."],
  ["async / await", "A way to write code that waits for a Promise like ordinary top-to-bottom code."],
  ["Closure", "A function that remembers the variables of the place where it was created."],
  ["===", "Strict equality: the same value and the same type, with no conversion."],
];

/** A small repeatable random generator: the demo must look the same every time it is seeded. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Plan {
  /** 0 is today, 1 yesterday. Oldest first when played. */
  days: number[];
  /** 0..1: how well the student remembers. */
  skill: number;
  /** Chance that an answer is given without reading the card. */
  rush: number;
  /** Today's session stops after this many answers (the student left in the middle). */
  stopToday?: number;
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Who studied how: by position in the class list. The demo student has a streak and has not started today. */
const PLANS: Array<{ who: "demo" | number; plan: Plan }> = [
  { who: "demo", plan: { days: range(1, 5).reverse(), skill: 0.8, rush: 0.04 } },
  { who: 0, plan: { days: range(0, 8).reverse(), skill: 0.88, rush: 0.02 } },
  { who: 1, plan: { days: [0, 1, 2, 4, 5, 7].reverse(), skill: 0.72, rush: 0.06 } },
  { who: 2, plan: { days: [0, 1, 3, 6].reverse(), skill: 0.5, rush: 0.4, stopToday: 6 } },
  { who: 3, plan: { days: [8, 9, 10, 11].reverse(), skill: 0.65, rush: 0.1 } },
  { who: 4, plan: { days: [1, 2, 3].reverse(), skill: 0.6, rush: 0.08 } },
];

export interface DemoCards {
  decks: DeckRecord[];
  cards: CardRecord[];
  cardStates: CardStateRecord[];
  studyDays: StudyDayRecord[];
}

export function demoCards(seed: Pick<Db, "enrollments" | "courses">, now: Date = new Date()): DemoCards {
  const at0 = now.getTime();
  const iso = (ms: number) => new Date(ms).toISOString();
  const decks: DeckRecord[] = [];
  const cards: CardRecord[] = [];

  const addDeck = (id: string, courseId: string, createdBy: string, title: string, description: string, answerMode: DeckRecord["answerMode"], status: DeckRecord["status"], pairs: Pair[], createdDaysAgo: number) => {
    const createdAt = iso(at0 - createdDaysAgo * DAY);
    decks.push({
      id,
      courseId,
      title,
      description,
      status,
      answerMode,
      newPerDay: 10,
      reviewsPerDay: 100,
      cardCount: pairs.length,
      createdBy,
      createdAt,
      updatedAt: createdAt,
      ...(status === "published" ? { publishedAt: createdAt } : {}),
    });
    pairs.forEach(([front, back, extra], i) => {
      cards.push({ id: `${id}-c${i + 1}`, deckId: id, front, back, ...(extra ? { extra } : {}), position: i + 1, createdAt, updatedAt: createdAt });
    });
  };

  addDeck("d-ux-terms", COURSE, TEACHER, "UX words you must know", "The vocabulary of the course. Ten minutes a day is enough.", "flip", "published", UX_TERMS, 16);
  addDeck("d-design-words", COURSE, TEACHER, "Design system: name the term", "Read the description and type the word. Checked by the server.", "type", "published", DESIGN_WORDS, 15);
  addDeck("d-prototyping", COURSE, TEACHER, "Prototyping (draft)", "Not published yet.", "flip", "draft", PROTOTYPING, 2);
  addDeck("d-js-basics", "c-fullstack", "u-mentor", "JavaScript in one line", "What every line of code on the course means.", "flip", "published", JAVASCRIPT, 9);

  /* ---- a few weeks of practice on the course's two published decks ---- */
  const roster = seed.enrollments.filter((e) => e.courseId === COURSE).map((e) => e.studentId);
  const classmates = roster.filter((id) => id !== "u-student");
  const cardStates: CardStateRecord[] = [];
  const studyDays: StudyDayRecord[] = [];
  const todayKey = studyDay(now);
  const inDeck = (deckId: string) => cards.filter((c) => c.deckId === deckId);
  const played = [decks[0]!, decks[1]!];

  PLANS.forEach(({ who, plan }, index) => {
    const studentId = who === "demo" ? "u-student" : classmates[who];
    if (!studentId) return;
    const rnd = random(1000 + index * 7919);
    const memories = new Map<string, CardMemory>();
    const firstSeen = new Map<string, string>();

    for (const daysAgo of plan.days) {
      // The study day is the UTC date here, so any time between 10:00 and 16:00 UTC belongs to it.
      const dayStart = Date.parse(`${studyDay(new Date(at0 - daysAgo * DAY))}T00:00:00.000Z`);
      let clock = dayStart + (10 + rnd() * 5) * 3_600_000;
      if (daysAgo === 0) clock = Math.min(clock, at0 - 60 * 60_000);
      if (clock < dayStart + 60_000 || clock > at0) continue;

      let leftToday = plan.stopToday !== undefined && daysAgo === 0 ? plan.stopToday : Infinity;
      let all = true;
      const rows: StudyDayRecord[] = [];

      for (const deck of played) {
        const row: StudyDayRecord = {
          id: `${studentId}:${deck.id}:${studyDay(new Date(clock))}`,
          studentId,
          deckId: deck.id,
          courseId: COURSE,
          day: studyDay(new Date(clock)),
          newCards: 0, learns: 0, reviews: 0, again: 0, rushed: 0, ms: 0,
          cleared: false,
          firstAt: iso(clock),
          lastAt: iso(clock),
          expireAt: new Date(clock + 420 * DAY),
        };
        const list = inDeck(deck.id);
        const dueNow = list.filter((c) => memories.has(c.id) && isDue(memories.get(c.id)!, new Date(clock)));
        const fresh = list.filter((c) => !memories.has(c.id)).slice(0, deck.newPerDay);
        const queue = [...dueNow.slice(0, deck.reviewsPerDay), ...fresh];

        const answer = (card: CardRecord, when?: number) => {
          if (leftToday <= 0) return false;
          const before = memories.get(card.id) ?? emptyMemory(new Date(clock));
          const wasNew = !memories.has(card.id);
          if (wasNew) firstSeen.set(card.id, iso(clock));
          const hurried = rnd() < plan.rush;
          const forget = wasNew ? 0.1 + 0.35 * (1 - plan.skill) : 0.05 + 0.5 * (1 - plan.skill) + 0.04 * before.lapses;
          const roll = rnd();
          const rating: Rating = roll < forget ? 1 : roll < forget + 0.12 ? 2 : roll > 0.86 ? 4 : 3;
          const took = hurried ? 400 + rnd() * 900 : (deck.answerMode === "type" ? 6000 : 3500) + rnd() * 7000;
          const at = when ?? (clock += took + 1500);

          memories.set(card.id, review(before, rating, new Date(at)));
          if (wasNew) row.newCards += 1;
          if (before.state === STATE.review) row.reviews += 1;
          else row.learns += 1;
          if (rating === 1) row.again += 1;
          if (took < SRS.rushedMs) row.rushed += 1;
          row.ms += Math.min(took, SRS.maxCardMs);
          if (at > Date.parse(row.lastAt)) row.lastAt = iso(at);
          leftToday -= 1;
          return true;
        };

        for (const card of queue) {
          if (!answer(card)) {
            all = false;
            break;
          }
          // A card that was forgotten comes back ten minutes later, and is answered again.
          const after = memories.get(card.id)!;
          if (after.state !== STATE.review && Date.parse(after.due) - clock <= SRS.learnAheadMs) {
            if (!answer(card, Math.max(clock, Date.parse(after.due)))) {
              all = false;
              break;
            }
          }
        }
        if (row.newCards + row.learns + row.reviews > 0) rows.push(row);
        if (leftToday <= 0) all = false;
      }
      // The last deck of the day says whether everything was done.
      if (rows.length && all) rows[rows.length - 1]!.cleared = true;
      studyDays.push(...rows);
    }

    for (const [cardId, memory] of memories) {
      const card = cards.find((c) => c.id === cardId)!;
      cardStates.push({ id: `${studentId}:${cardId}`, studentId, cardId, deckId: card.deckId, courseId: COURSE, firstSeenAt: firstSeen.get(cardId) ?? iso(at0), ...memory });
    }
  });

  // Nothing to say about a study day in the future of a seed made a minute after midnight.
  return { decks, cards, cardStates, studyDays: studyDays.filter((d) => d.day <= todayKey) };
}
