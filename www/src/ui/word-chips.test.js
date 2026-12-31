import { describe, expect, it, vi } from "vitest";
import { createWordChip, renderWordChips } from "./word-chips.js";

describe("word chip rendering", () => {
  it("renders chip content safely as text", () => {
    const removeHandler = vi.fn();
    const chip = createWordChip("<script>alert(1)</script>", removeHandler);

    expect(chip.textContent).toContain("<script>alert(1)</script>");
    expect(chip.querySelector("script")).toBeNull();
  });

  it("binds remove handler to chip button", () => {
    const removeHandler = vi.fn();
    const chip = createWordChip("secret", removeHandler);

    chip.querySelector("button")?.click();

    expect(removeHandler).toHaveBeenCalledTimes(1);
    expect(removeHandler).toHaveBeenCalledWith("secret");
  });

  it("renders all chips and clears stale nodes", () => {
    const container = document.createElement("div");
    const removeHandler = vi.fn();

    renderWordChips(container, ["alpha", "beta"], removeHandler);
    expect(container.children).toHaveLength(2);

    renderWordChips(container, ["gamma"], removeHandler);
    expect(container.children).toHaveLength(1);
    expect(container.textContent).toContain("gamma");
    expect(container.textContent).not.toContain("alpha");
  });

  it("keeps the chips of words that stay, in the order of the list", () => {
    const container = document.createElement("div");
    renderWordChips(container, ["alpha", "beta", "gamma"], vi.fn());
    const [, beta, gamma] = container.children;

    renderWordChips(container, ["beta", "delta", "gamma"], vi.fn());
    expect([...container.children].map((chip) => chip.firstChild.textContent)).toEqual(["beta", "delta", "gamma"]);
    expect(container.children[0]).toBe(beta);
    expect(container.children[2]).toBe(gamma);
  });

  it("moves the focus to the next chip when the focused one goes", () => {
    const container = document.createElement("div");
    document.body.append(container);
    renderWordChips(container, ["alpha", "beta"], vi.fn());
    container.querySelector("button").focus();

    renderWordChips(container, ["beta"], vi.fn());
    expect(document.activeElement).toBe(container.querySelector("button"));
    container.remove();
  });
});
