import { describe, expect, it } from "vitest";
import { contentDisposition, downloadName, extensionOf, fileType, formatBytes, kindFor, matchesContent } from "./library";

const bytes = (text: string) => new TextEncoder().encode(text);
const hex = (value: string) => Uint8Array.from(value.match(/../g)!.map((b) => parseInt(b, 16)));

describe("accepted files", () => {
  it("takes books, slides, documents, audio and pictures, and nothing a browser would run", () => {
    for (const ext of ["pdf", "epub", "djvu", "pptx", "ppt", "docx", "mp3", "m4a", "jpg", "png"]) expect(fileType(ext), ext).not.toBeNull();
    for (const ext of ["html", "htm", "svg", "js", "exe", "apk", "zip", "", "constructor", "__proto__"]) expect(fileType(ext), ext).toBeNull();
    expect(extensionOf("Grammar.Book.PDF")).toBe("pdf");
    expect(extensionOf("no-extension")).toBe("");
  });

  it("believes the first bytes, not the name", () => {
    expect(matchesContent("pdf", bytes("%PDF-1.7 ..."))).toBe(true);
    expect(matchesContent("pdf", bytes("<!doctype html>"))).toBe(false);
    expect(matchesContent("pptx", hex("504b030414000600"))).toBe(true);
    expect(matchesContent("ppt", hex("d0cf11e0a1b11ae1"))).toBe(true);
    expect(matchesContent("ppt", hex("504b0304"))).toBe(false);
    expect(matchesContent("m4a", bytes("\0\0\0 ftypM4A "))).toBe(true);
    expect(matchesContent("djvu", bytes("AT&TFORM....DJVU"))).toBe(true);
    expect(matchesContent("pdf", new Uint8Array(0))).toBe(false);
  });

  it("guesses the kind from the format", () => {
    expect([kindFor("pdf"), kindFor("pptx"), kindFor("mp3"), kindFor("docx")]).toEqual(["book", "presentation", "audio", "handout"]);
  });
});

describe("download names", () => {
  it("keeps the title and drops what file systems refuse", () => {
    expect(downloadName('Математика: ММТ / "2026"', "pdf")).toBe("Математика ММТ 2026.pdf");
    expect(downloadName("..", "pdf")).toBe("material.pdf");
    expect([...downloadName("я".repeat(300), "pdf")]).toHaveLength(104);
  });

  it("writes a header that is pure ASCII and still carries Cyrillic", () => {
    const value = contentDisposition("attachment", "Грамматика (1).pdf");
    expect(value).toMatch(/^[\x20-\x7e]+$/);
    expect(value).toContain('attachment; filename="');
    expect(decodeURIComponent(value.split("filename*=UTF-8''")[1]!)).toBe("Грамматика (1).pdf");
    expect(contentDisposition("inline", 'a"b.pdf')).toContain('filename="a_b.pdf"');
  });
});

describe("sizes", () => {
  it("reads naturally in each language", () => {
    const u = { b: "B", kb: "KB", mb: "MB", gb: "GB" };
    expect(formatBytes(512, u, "en")).toBe("512 B");
    expect(formatBytes(4.25 * 1024 * 1024, u, "en")).toBe("4.3 MB");
    expect(formatBytes(4.25 * 1024 * 1024, u, "ru")).toBe("4,3 MB");
    expect(formatBytes(10 * 1024 ** 3, u, "en")).toBe("10 GB");
  });
});
