const wordOf = new WeakMap();

export function createWordChip(word, onRemove) {
  const chip = document.createElement("div");
  chip.className = "word-chip";
  wordOf.set(chip, word);

  const text = document.createElement("span");
  text.textContent = word;

  const button = document.createElement("button");
  button.type = "button";
  button.title = "Remove word";
  button.setAttribute("aria-label", `Remove ${word}`);
  button.textContent = "×";
  button.addEventListener("click", () => onRemove(word));

  chip.append(text, button);
  return chip;
}

/** Keeps the chips of words that are still there, because drawing thousands of them again takes long. */
export function renderWordChips(container, words, onRemove) {
  const wanted = new Set(words);
  const kept = new Map();
  for (const chip of [...container.children]) {
    const word = wordOf.get(chip);
    if (wanted.has(word)) {
      kept.set(word, chip);
      continue;
    }
    // Otherwise, someone who removes words with the keyboard starts again at the top of the page.
    if (chip.contains(document.activeElement)) {
      (chip.nextElementSibling ?? chip.previousElementSibling)?.querySelector("button").focus();
    }
    chip.remove();
  }

  let next = container.firstElementChild;
  for (const word of wanted) {
    const chip = kept.get(word) ?? createWordChip(word, onRemove);
    if (chip === next) {
      next = next.nextElementSibling;
    } else {
      container.insertBefore(chip, next);
    }
  }
}
