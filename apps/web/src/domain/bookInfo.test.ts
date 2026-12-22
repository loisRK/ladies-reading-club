import { describe, expect, it } from "vitest";
import cases from "./scenarios/book-info-cases.json";
import {
  normalizeBookInfo,
  normalizeRegisterInfo,
  validateBookInfo,
  validateRegisterInfo,
  type BookInfoInput,
} from "./bookInfo";

type Case = {
  id: string;
  input: BookInfoInput & { isbn?: string };
  ok: boolean;
  field?: string;
};
const all = (cases as { cases: Case[] }).cases;

describe("책 정보 검증 (DB update_book_info와 같은 표)", () => {
  it.each(all.filter((c) => !("isbn" in c.input)))(
    "$id",
    ({ input, ok, field }) => {
      const r = validateBookInfo(normalizeBookInfo(input));
      expect(r.ok).toBe(ok);
      if (!r.ok) expect(r.field).toBe(field);
    },
  );

  it("앞뒤 공백을 지우고 빈 칸은 null", () => {
    expect(
      normalizeBookInfo({
        title: " 고래 ",
        author: "",
        publisher: " 문학동네 ",
        coverUrl: "",
      }),
    ).toEqual({
      title: "고래",
      author: null,
      publisher: "문학동네",
      coverUrl: null,
    });
  });
});

describe("책 등록 검증 (DB register_book과 같은 표)", () => {
  it.each(all)("$id", ({ input, ok, field }) => {
    const r = validateRegisterInfo(
      normalizeRegisterInfo({ ...input, isbn: input.isbn ?? null }),
    );
    expect(r.ok).toBe(ok);
    if (!r.ok) expect(r.field).toBe(field);
  });

  it("isbn 공백을 지우고 빈 칸은 null", () => {
    const base = {
      title: "고래",
      author: null,
      publisher: null,
      coverUrl: null,
    };
    expect(
      normalizeRegisterInfo({ ...base, isbn: " 9788982819278 " }).isbn,
    ).toBe("9788982819278");
    expect(normalizeRegisterInfo({ ...base, isbn: "  " }).isbn).toBeNull();
  });
});
