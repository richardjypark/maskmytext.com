import { loadFieldNumbers, loadMaskWords, saveMaskWords } from "./storage.js";

/**
 * The words to hide, in the order in which they were added, and the numbers of their fields. A word keeps its
 * number until the list is cleared, and no other word gets it, so older texts still decode when the list has
 * changed.
 */
export function createWordList() {
  let numbers, removed, highest;

  const list = {
    /** Starts again at number 1. */
    clear() {
      numbers = new Map();
      // In case a word is added again. Only this page remembers them, because people want removed words gone.
      removed = new Map();
      highest = 0;
    },

    /** Takes the saved list. If it has no numbers, the words get those that they always had. */
    load() {
      list.clear();
      const words = loadMaskWords();
      const saved = loadFieldNumbers();
      if (saved.length > 0) {
        highest = saved.pop();
        numbers = new Map(words.map((word, i) => [word, saved[i]]));
      } else {
        list.add(words);
      }
    },

    /** Returns whether all the words will still be there when the page is opened again. */
    save: () => saveMaskWords(list.words(), highest > 0 ? [...numbers.values(), highest] : []),

    /** Returns whether any of the words is new. */
    add(words) {
      const added = new Set(words.filter((word) => !numbers.has(word)));
      for (const word of added) numbers.set(word, 0);
      for (const word of inFieldOrder([...added])) numbers.set(word, removed.get(word) ?? ++highest);
      return added.size > 0;
    },

    remove(word) {
      removed.set(word, numbers.get(word));
      numbers.delete(word);
    },

    words: () => [...numbers.keys()],

    /** The word with number 1 first, and `""` for each number whose word is gone. */
    byNumber() {
      const words = Array(highest).fill("");
      for (const [word, number] of numbers) words[number - 1] = word;
      return words;
    },
  };

  list.clear();
  return list;
}

/**
 * The order in which words that are added together get their numbers: by their size in UTF-8, the longest first.
 * Words that differ only in case from an earlier one come last, because they never had a number. That way, the
 * same list has the same numbers in every browser, and those that it had before numbers were saved.
 */
function inFieldOrder(words) {
  const first = new Map();
  for (const word of words) if (!first.has(word.toLowerCase())) first.set(word.toLowerCase(), word);
  const encoder = new TextEncoder();
  const sized = [...first.values()].map((word) => [word, encoder.encode(word).length]);
  const ordered = sized.sort(([, a], [, b]) => b - a).map(([word]) => word);
  return new Set([...ordered, ...words]);
}
