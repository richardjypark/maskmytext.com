import { beforeEach, describe, expect, it } from "vitest";
import { createWordList } from "./word-list.js";

/** The list as a page has it that is opened now. */
function open() {
  const list = createWordList();
  list.load();
  return list;
}

/** The saved words as versions of the page before the numbers read them. */
const readByOlderVersion = () => JSON.parse(localStorage.getItem("maskWords")).filter((entry) => typeof entry === "string");

describe("word list", () => {
  beforeEach(() => localStorage.clear());

  it("keeps each word's number when others come and go, and after a reload", () => {
    const list = open();
    list.add(["bob"]);
    list.add(["alice smith", "carol"]);
    expect(list.byNumber()).toEqual(["bob", "alice smith", "carol"]);

    list.remove("alice smith");
    list.add(["a much longer name"]);
    expect(list.byNumber()).toEqual(["bob", "", "carol", "a much longer name"]);
    expect(list.save()).toBe(true);
    expect(open().byNumber()).toEqual(["bob", "", "carol", "a much longer name"]);
  });

  it("never gives a number to another word, not even the last one", () => {
    const list = open();
    list.add(["alice"]);
    list.add(["bob"]);
    list.remove("bob");
    list.remove("alice");
    list.save();

    const later = open();
    later.add(["carol"]);
    expect(later.byNumber()).toEqual(["", "", "carol"]);
  });

  it("gives a word its number back if it is added again on the same page, but doesn't save removed words", () => {
    const list = open();
    list.add(["alice", "bob"]);
    list.remove("alice");
    list.save();
    expect(localStorage.getItem("maskWords")).not.toContain("alice");

    list.add(["dave"]);
    list.add(["alice"]);
    expect(list.byNumber()).toEqual(["alice", "bob", "dave"]);
  });

  it("gives saved words without numbers those that they always had", () => {
    // Longest first in UTF-8, then in order. A word that differs only in case had none.
    localStorage.setItem("maskWords", JSON.stringify(["alice", "smith", "Alice", "stra\u00DFe", "li"]));
    const list = open();
    expect(list.byNumber()).toEqual(["stra\u00DFe", "alice", "smith", "li", "Alice"]);
    expect(list.words()).toEqual(["alice", "smith", "Alice", "stra\u00DFe", "li"]);
  });

  it("gives the same list the same numbers after it was cleared, in whatever order", () => {
    const list = open();
    list.add(["li", "alice"]);
    list.add(["bob"]);
    list.clear();
    expect(list.words()).toEqual([]);
    list.add(["bob", "alice", "li"]);
    expect(list.byNumber()).toEqual(["alice", "bob", "li"]);
  });

  it("can still be read by older versions, and takes the list that they save", () => {
    const list = open();
    list.add(["bob"]);
    list.add(["alice"]);
    list.save();
    expect(readByOlderVersion()).toEqual(["bob", "alice"]);

    localStorage.setItem("maskWords", JSON.stringify([...readByOlderVersion(), "christopher"]));
    expect(open().byNumber()).toEqual(["christopher", "alice", "bob"]);
  });

  it.each([
    ["too few numbers", ["a", "bb", 2, 2]],
    ["a number twice", ["a", "bb", 1, 1, 2]],
    ["a number above the highest", ["a", "bb", 1, 3, 2]],
    ["a number that isn't one", ["a", "bb", 0, 1, 2]],
    ["words that don't fit", ["a", "a", "bb", 1, 2, 3, 3]],
  ])("numbers the words anew if the saved numbers have %s", (_, saved) => {
    localStorage.setItem("maskWords", JSON.stringify(saved));
    expect(open().byNumber()).toEqual(["bb", "a"]);
  });

  it("only adds new words", () => {
    const list = open();
    expect(list.add(["alice", "alice"])).toBe(true);
    expect(list.add(["alice"])).toBe(false);
    expect(list.words()).toEqual(["alice"]);
  });
});
