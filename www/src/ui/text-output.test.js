import { describe, expect, it } from "vitest";
import { createTextOutput } from "./text-output.js";

const LINE = "Dear ********, the rest is ordinary text.\n";

function setUp() {
  const container = document.createElement("div");
  return { container, show: createTextOutput(container) };
}

describe("text output", () => {
  it("shows markup as text", () => {
    const { container, show } = setUp();
    show("<b>bold</b>");
    expect(container.textContent).toBe("<b>bold</b>");
    expect(container.querySelector("b")).toBeNull();
  });

  it("is empty without a text, so that the placeholder shows", () => {
    const { container, show } = setUp();
    show(LINE);
    show("");
    expect(container.childNodes).toHaveLength(0);
  });

  it("only replaces the block that a change touches", () => {
    const { container, show } = setUp();
    const text = LINE.repeat(1000);
    show(text);
    const nodes = () => [...container.children].map((element) => element.firstChild);
    const before = nodes();
    expect(before.length).toBeGreaterThan(5);

    const middle = text.length / 2;
    show(`${text.slice(0, middle)}x${text.slice(middle)}`);
    const kept = nodes().filter((node) => before.includes(node));
    expect(kept).toHaveLength(before.length - 1);
  });

  it("shows exactly the text after any change, and divides it only after line ends", () => {
    // A fixed sequence, so that a failure can be repeated.
    let seed = 1;
    const random = (below) => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    const pieces = ["", "\n", "x", "\n\n", LINE, "no line end ", LINE.repeat(150), "y".repeat(9000)];
    const { container, show } = setUp();
    let text = LINE.repeat(500);
    for (let i = 0; i < 1500; i++) {
      if (text.length > 60000) text = text.slice(random(40000));
      const from = random(text.length + 1);
      const to = random(4) === 0 ? Math.min(text.length, from + random(12000)) : from + random(3);
      text = text.slice(0, from) + pieces[random(pieces.length)] + text.slice(to);
      show(text);
      const blocks = [...container.children].map((element) => element.textContent);
      expect(blocks.join("") === text, `text after change ${i}`).toBe(true);
      expect(blocks.slice(0, -1).every((block) => block.endsWith("\n")), `blocks after change ${i}`).toBe(true);
      expect(blocks.includes("")).toBe(false);
    }
  });
});
