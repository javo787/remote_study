import { describe, expect, it } from "vitest";
import { acceptPicked, buildPracticeSource, cleanQuestion, parsePractice, similar, weakTopics, type PracticeQuestion } from "./practice";
import { parseImport } from "./import";
import { toQuestions } from "./engine";

const item = (over: Record<string, unknown> = {}) => ({
  question: "Which hormone lowers blood sugar?",
  options: ["Insulin", "Glucagon", "Adrenaline", "Thyroxine"],
  correctIndex: 0,
  explanation: "Insulin lets cells take glucose from the blood.",
  ...over,
});
const json = (...items: unknown[]) => JSON.stringify(items);

describe("parsePractice", () => {
  it("reads a fenced answer and keeps the right option right after the shuffle", () => {
    const out = parsePractice("```json\n" + json(item()) + "\n```", []);
    expect(out).toHaveLength(1);
    expect(out[0]!.options[out[0]!.correct]).toBe("Insulin");
    expect([...out[0]!.options].sort()).toEqual(["Adrenaline", "Glucagon", "Insulin", "Thyroxine"]);
  });

  it("moves the right answer around instead of keeping the model's habit", () => {
    const spots = new Set<number>();
    for (let i = 0; i < 40; i++) spots.add(parsePractice(json(item()), [])[0]!.correct);
    expect(spots.size).toBeGreaterThan(1);
  });

  it("drops what cannot be a question", () => {
    const out = parsePractice(
      json(
        item({ correctIndex: 4 }), // out of range
        item({ question: "Q2 a different one", options: ["A", "a", "B", "C"] }), // two equal options
        item({ question: "Q3 another one", explanation: "" }),
        item({ question: "Q4 something else", explanation: "See https://example.com" }),
        item({ question: "Q5 yet another", options: ["One", "Two", "Three", "All of the above"] }),
        item({ question: "Q6 two options only", options: ["Yes", "No"] }),
        item({ question: "Which organ pumps the blood through the body?", options: ["Heart", "Liver", "Lung", "Kidney"] }),
      ),
      [],
    );
    expect(out.map((q) => q.text)).toEqual(["Which organ pumps the blood through the body?"]);
  });

  it("drops a question that repeats one the course already has, and a repeat inside the draft", () => {
    const out = parsePractice(
      json(
        item({ question: "Which hormone lowers the blood sugar level?" }),
        item({ question: "What is the powerhouse of the cell called?", options: ["Mitochondrion", "Nucleus", "Ribosome", "Vacuole"] }),
        item({ question: "What is the powerhouse of the cell called ?", options: ["Mitochondrion", "Nucleus", "Ribosome", "Vacuole"] }),
      ),
      ["Which hormone lowers blood sugar?"],
    );
    expect(out.map((q) => q.text)).toEqual(["What is the powerhouse of the cell called?"]);
  });

  it("returns nothing for text that is not JSON", () => {
    expect(parsePractice("Sorry, I cannot help", [])).toEqual([]);
    expect(parsePractice("{}", [])).toEqual([]);
  });

  it("stops at five", () => {
    const texts = [
      "Which organ pumps blood through the body?",
      "What gas do plants absorb during photosynthesis?",
      "Name the largest planet of the solar system.",
      "Who wrote the national anthem of Tajikistan?",
      "How many chromosomes does a healthy human cell contain?",
      "Which vitamin does sunlight help the skin to make?",
      "What is the chemical symbol of sodium?",
      "Which ocean is the deepest on Earth?",
      "At what temperature does water boil at sea level?",
    ];
    const many = texts.map((question, i) => item({ question, options: [`a${i}`, `b${i}`, `c${i}`, `d${i}`] }));
    expect(parsePractice(json(...many), [])).toHaveLength(5);
  });
});

describe("buildPracticeSource", () => {
  const q: PracticeQuestion = { text: "Which hormone lowers blood sugar?", options: ["Insulin", "Glucagon", "Adrenaline"], correct: 0, explanation: "Beta cells make insulin." };

  it("writes text the editor reads back as the same questions, with topic and explanation", () => {
    const { source, questions } = buildPracticeSource("Endocrine system", [q]);
    expect(questions).toHaveLength(1);
    const [read] = toQuestions(parseImport(source));
    expect(read).toMatchObject({ kind: "choice", text: q.text, options: q.options, correct: 0, topic: "Endocrine system", explanation: q.explanation });
  });

  it("never lets an option the importer would split get into the test", () => {
    const risky: PracticeQuestion = { text: "What is 2 + 2?", options: ["2 + 2 = 4", "3 + 3", "1 - 1"], correct: 0, explanation: "Plain addition." };
    const { questions } = buildPracticeSource("Arithmetic", [risky]);
    for (const k of questions) expect(k.options).toHaveLength(3); // kept whole, or dropped: never changed into something else
  });
});

describe("acceptPicked", () => {
  it("re-checks what the browser sends back", () => {
    const good = { text: "Q one is fine?", options: ["A1", "B1", "C1"], correct: 1, explanation: "Because." };
    const bad = { text: "Q two?", options: ["A2", "B2"], correct: 0, explanation: "Because." };
    const { questions } = acceptPicked("Topic", [good, bad, "junk", null]);
    expect(questions.map((k) => k.text)).toEqual(["Q one is fine?"]);
    expect(acceptPicked("Topic", "not a list").source).toBe("");
  });
});

describe("helpers", () => {
  it("similar: punctuation and case do not make a new question; short texts need an exact match", () => {
    expect(similar("What is DNA made of?", "what is dna made of")).toBe(true);
    expect(similar("Capital of Tajikistan?", "Capital of Uzbekistan?")).toBe(false);
  });

  it("cleanQuestion collapses whitespace so no line break can break the import format", () => {
    const k = cleanQuestion({ text: "A\n?B", options: ["x\n+y", "z", "w"], correct: 0, explanation: "e\nTopic: other" });
    expect(k).toEqual({ text: "A ?B", options: ["x +y", "z", "w"], correct: 0, explanation: "e Topic: other" });
  });

  it("weakTopics: enough answers, below the bar, weakest first", () => {
    const s = (topic: string, correct: number, total: number) => ({ topic, correct, total, percent: Math.round((correct / total) * 100) });
    const out = weakTopics([s("A", 9, 10), s("B", 3, 10), s("C", 1, 2), s("D", 6, 10)], 50);
    expect(out.map((t) => t.topic)).toEqual(["B", "D"]);
    expect(weakTopics([s("E", 7, 10)], 80).map((t) => t.topic)).toEqual(["E"]); // the pass mark raises the bar
  });
});
