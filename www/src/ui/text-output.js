const BLOCK_SIZE = 4096;

/** Divides `text` after line ends into blocks of at least `BLOCK_SIZE`, except for the last one. */
function divide(text) {
  const blocks = [];
  for (let from = 0; from < text.length; ) {
    const lineEnd = text.indexOf("\n", from + BLOCK_SIZE - 1);
    const to = lineEnd < 0 ? text.length : lineEnd + 1;
    blocks.push(text.slice(from, to));
    from = to;
  }
  return blocks;
}

/**
 * Shows long texts in `container` without delay. The text is divided into blocks of whole lines: a change only
 * replaces the blocks that it touches, and main.css lets the browser skip those that are out of view.
 * Returns the function that shows a text.
 */
export function createTextOutput(container) {
  let blocks = [];

  // Between blocks, browsers may add line ends of their own to what someone selects and copies.
  container.addEventListener("copy", (event) => {
    const selection = window.getSelection();
    if (selection.rangeCount !== 1) return;
    const range = selection.getRangeAt(0);
    if (range.collapsed || !container.contains(range.commonAncestorContainer)) return;
    event.clipboardData.setData("text/plain", range.toString());
    event.preventDefault();
  });

  return (text) => {
    // A block without a line end can only be the last one, or the page would show a line end that isn't there.
    let first = 0;
    let from = 0;
    while (first < blocks.length && text.startsWith(blocks[first], from)) {
      const end = from + blocks[first].length;
      if (end < text.length && !blocks[first].endsWith("\n")) break;
      from = end;
      first++;
    }

    let last = blocks.length;
    let to = text.length;
    while (last > first && to - blocks[last - 1].length >= from && text.endsWith(blocks[last - 1], to)) {
      to -= blocks[last - 1].length;
      last--;
    }
    while (last < blocks.length && to > from && text[to - 1] !== "\n") {
      to += blocks[last].length;
      last++;
    }

    const changed = divide(text.slice(from, to));
    const old = [...container.children].slice(first, last);
    const next = container.children[last] ?? null;
    changed.forEach((block, i) => {
      const element = old[i] ?? document.createElement("div");
      element.className = "text-block";
      element.textContent = block;
      if (i >= old.length) container.insertBefore(element, next);
    });
    for (const element of old.slice(changed.length)) element.remove();
    blocks = [...blocks.slice(0, first), ...changed, ...blocks.slice(last)];
  };
}
