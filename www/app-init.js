import { decodeObfuscatedText, maskText } from "./index.js";
import { registerServiceWorker } from "./sw-register.js";
import {
  clearMaskMode,
  clearMaskWords,
  clearTheme,
  loadMaskMode,
  loadTheme,
  saveMaskMode,
  saveTheme,
  watchMaskWords,
} from "./src/state/storage.js";
import { createWordList } from "./src/state/word-list.js";
import { createTextOutput } from "./src/ui/text-output.js";
import { renderWordChips } from "./src/ui/word-chips.js";

function parseWordInput(input) {
  return input
    .split(",")
    .map((word) => word.trim())
    .filter((word) => word.length > 0);
}

const buttonMessages = new WeakMap();

function showTemporaryButtonMessage(button, message, timeoutMs = 2000) {
  // After a second click, the button still shows the first message, and that isn't its own text.
  const shown = buttonMessages.get(button);
  clearTimeout(shown?.timer);
  const originalText = shown?.originalText ?? button.textContent;
  button.textContent = message;
  document.getElementById("announcement").textContent = message;
  const timer = setTimeout(() => {
    button.textContent = originalText;
    document.getElementById("announcement").textContent = "";
    buttonMessages.delete(button);
  }, timeoutMs);
  buttonMessages.set(button, { originalText, timer });
}

function isDarkPreference() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function hasSavedTheme() {
  try {
    return localStorage.getItem("theme") !== null;
  } catch (error) {
    console.warn("Unable to check theme preference in localStorage:", error);
    return false;
  }
}

function setTheme(theme, themeToggle) {
  document.documentElement.setAttribute("data-theme", theme);
  themeToggle.setAttribute("aria-label", theme === "dark" ? "Light mode" : "Dark mode");
  themeToggle.title = theme === "dark" ? "Light mode" : "Dark mode";
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.content = theme === "dark" ? "#0a0a0a" : "#ffffff";
  }
}

export function initApp() {
  const inputTextarea = document.getElementById("input");
  const outputDiv = document.getElementById("output");
  const clearBtn = document.getElementById("clear-btn");
  const copyBtn = document.getElementById("copy-btn");
  const themeToggle = document.getElementById("theme-toggle");
  const maskWordsInput = document.getElementById("mask-words-input");
  const wordChipsContainer = document.getElementById("word-chips");
  const clearWordsBtn = document.getElementById("clear-words-btn");
  const settingsBtn = document.getElementById("settings-btn");
  const settingsPopup = document.getElementById("settings-popup");
  const clearDataBtn = document.getElementById("clear-data-btn");
  const laterUpdateBtn = document.getElementById("later-update");
  const updateNowBtn = document.getElementById("update-now");
  const decodeInput = document.getElementById("decode-input");
  const decodeOutput = document.getElementById("decode-output");
  const clearDecodeBtn = document.getElementById("clear-decode-btn");
  const copyDecodeBtn = document.getElementById("copy-decode-btn");
  const wordsHeading = document.getElementById("words-heading");
  const outputHeading = document.getElementById("output-heading");
  const updateToast = document.getElementById("update-toast");

  const requiredElements = [
    inputTextarea,
    outputDiv,
    clearBtn,
    copyBtn,
    themeToggle,
    maskWordsInput,
    wordChipsContainer,
    clearWordsBtn,
    settingsBtn,
    settingsPopup,
    clearDataBtn,
    laterUpdateBtn,
    updateNowBtn,
    decodeInput,
    decodeOutput,
    clearDecodeBtn,
    copyDecodeBtn,
    wordsHeading,
    outputHeading,
    updateToast,
  ];

  if (requiredElements.some((element) => element === null)) {
    throw new Error("One or more required DOM elements are missing.");
  }

  const showOutput = createTextOutput(outputDiv);
  const showDecoded = createTextOutput(decodeOutput);
  const modeToggles = document.querySelectorAll(".mode-toggle");
  const maskWords = createWordList();
  maskWords.load();
  let wordsSaved = true;
  let maskMode = loadMaskMode();

  const updateMaskedText = () => {
    try {
      showOutput(maskText(inputTextarea.value, maskWords.byNumber(), maskMode));
    } catch (error) {
      console.error("Error masking text:", error);
      showOutput("An error occurred while masking text.");
    }
  };

  const syncDecodeOutput = () => {
    if (maskMode !== "field_numbers") {
      showDecoded("");
      return;
    }

    try {
      showDecoded(decodeObfuscatedText(decodeInput.value, maskWords.byNumber()));
    } catch (error) {
      console.error("Error decoding text:", error);
      showDecoded("An error occurred while decoding text.");
    }
  };

  /** Shows the words, and both texts with them. */
  const showWords = () => {
    renderWordChips(wordChipsContainer, maskWords.words(), removeWord);
    updateMaskedText();
    syncDecodeOutput();
  };

  /** Words that aren't saved are readable again next time, so the page must say so. */
  const storeWords = () => {
    wordsSaved = maskWords.save();
    const lost = !wordsSaved && maskWords.words().length > 0;
    document.getElementById("words-not-saved")?.classList.toggle("show", lost);
  };

  const removeWord = (word) => {
    maskWords.remove(word);
    storeWords();
    showWords();
  };

  const applyWords = (words) => {
    if (maskWords.add(words)) {
      storeWords();
      showWords();
    }
  };

  const processAndAddWords = () => {
    const words = parseWordInput(maskWordsInput.value);
    if (words.length === 0) {
      return;
    }

    applyWords(words);
    maskWordsInput.value = "";
  };

  /** Browsers join pasted lines, which would turn a list with one word per line into a single word. */
  const insertList = (event, data) => {
    const words = data.getData("text").trim().split(/[\t\n\v\r]+/);
    if (words.length > 1) {
      event.preventDefault();
      const { selectionStart, selectionEnd } = maskWordsInput;
      maskWordsInput.setRangeText(words.join(", "), selectionStart, selectionEnd, "end");
    }
  };

  const setMode = (mode) => {
    maskMode = mode;
    saveMaskMode(mode);
    document.documentElement.setAttribute("data-mask-mode", mode);
    for (const button of modeToggles) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    }
    const masks = mode === "asterisks";
    wordsHeading.textContent = masks ? "Words to mask" : "Words to obfuscate";
    outputHeading.textContent = masks ? "Masked output" : "Obfuscated output";
    outputDiv.dataset.placeholder = masks ? "secret123 becomes *********" : "secret123 becomes FIELD_1";
    updateMaskedText();
    syncDecodeOutput();
  };

  const prefersDark = isDarkPreference();
  const theme = loadTheme(prefersDark);
  setTheme(theme, themeToggle);
  setMode(maskMode);
  renderWordChips(wordChipsContainer, maskWords.words(), removeWord);

  // All tabs have the same words. Otherwise, two of them could give different words the same number.
  watchMaskWords(() => {
    if (wordsSaved) {
      maskWords.load();
      showWords();
    }
  });

  modeToggles.forEach((button) => {
    button.addEventListener("click", () => {
      setMode(button.dataset.mode || "asterisks");
    });
  });

  inputTextarea.addEventListener("input", updateMaskedText);

  maskWordsInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      processAndAddWords();
    }
  });

  maskWordsInput.addEventListener("blur", processAndAddWords);
  maskWordsInput.addEventListener("paste", (event) => insertList(event, event.clipboardData));
  maskWordsInput.addEventListener("drop", (event) => insertList(event, event.dataTransfer));

  clearWordsBtn.addEventListener("click", () => {
    maskWords.clear();
    storeWords();
    showWords();
  });

  clearBtn.addEventListener("click", () => {
    inputTextarea.value = "";
    showOutput("");
    inputTextarea.focus();
  });

  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(outputDiv.textContent);
      showTemporaryButtonMessage(copyBtn, "Copied");
    } catch (error) {
      console.error("Failed to copy text:", error);
      showTemporaryButtonMessage(copyBtn, "Couldn't copy");
    }
  });

  const showSettings = (show) => {
    settingsPopup.classList.toggle("show", show);
    settingsBtn.setAttribute("aria-expanded", String(show));
  };

  settingsBtn.addEventListener("click", () => {
    showSettings(!settingsPopup.classList.contains("show"));
  });

  document.addEventListener("click", (event) => {
    if (!settingsPopup.contains(event.target) && !settingsBtn.contains(event.target)) {
      showSettings(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && settingsPopup.classList.contains("show")) {
      showSettings(false);
      settingsBtn.focus();
    }
  });

  clearDataBtn.addEventListener("click", () => {
    maskWords.clear();
    storeWords();
    clearMaskWords();
    clearTheme();
    showWords();
    setMode("asterisks");
    clearMaskMode();

    const resetTheme = loadTheme(isDarkPreference());
    setTheme(resetTheme, themeToggle);

    showTemporaryButtonMessage(clearDataBtn, "Cleared");
  });

  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  mediaQuery.addEventListener("change", (event) => {
    const hasExplicitTheme = hasSavedTheme();
    if (!hasExplicitTheme) {
      setTheme(event.matches ? "dark" : "light", themeToggle);
    }
  });

  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    setTheme(next, themeToggle);
    saveTheme(next);
  });

  decodeInput.addEventListener("input", syncDecodeOutput);

  clearDecodeBtn.addEventListener("click", () => {
    decodeInput.value = "";
    showDecoded("");
    decodeInput.focus();
  });

  copyDecodeBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(decodeOutput.textContent);
      showTemporaryButtonMessage(copyDecodeBtn, "Copied");
    } catch (error) {
      console.error("Failed to copy decoded text:", error);
      showTemporaryButtonMessage(copyDecodeBtn, "Couldn't copy");
    }
  });

  laterUpdateBtn.addEventListener("click", () => {
    updateToast.classList.remove("show");
  });

  updateNowBtn.addEventListener("click", () => window.location.reload());

  window.__maskMyTextInitDone = true;
  document.getElementById("init-warning")?.classList.remove("show");
  document.documentElement.classList.remove("loading");
  document.documentElement.classList.add("js-loaded");

  updateMaskedText();

  registerServiceWorker({
    version: document.documentElement.dataset.version,
    onUpdate: () => {
      // Reloading throws away what someone has typed, and until then this page works as before.
      if ([inputTextarea, maskWordsInput, decodeInput].some((field) => field.value !== "")) {
        updateToast.classList.add("show");
      } else {
        window.location.reload();
      }
    },
  }).catch((error) => {
    console.error("Service worker registration setup failed:", error);
  });
}
