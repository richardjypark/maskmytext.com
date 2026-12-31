const STORAGE_KEYS = {
  MASK_WORDS: "maskWords",
  THEME: "theme",
  MASK_MODE: "maskMode",
};

function safeGetItem(key) {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    console.warn(`Unable to read localStorage key '${key}':`, error);
    return null;
  }
}

/** Returns whether the browser has saved the value. */
function safeSetItem(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    console.warn(`Unable to write localStorage key '${key}':`, error);
    return false;
  }
}

function safeRemoveItem(key) {
  try {
    localStorage.removeItem(key);
  } catch (error) {
    console.warn(`Unable to remove localStorage key '${key}':`, error);
  }
}

function sanitizeMaskWords(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  const deduped = new Set();
  const words = [];

  for (const entry of value) {
    if (typeof entry !== "string") {
      continue;
    }

    const word = entry.trim();
    if (!word) {
      continue;
    }

    if (deduped.has(word)) {
      continue;
    }

    deduped.add(word);
    words.push(word);
  }

  return words;
}

/** The saved words, and after them their field numbers. Versions without numbers skip these. */
function readMaskWords() {
  const raw = safeGetItem(STORAGE_KEYS.MASK_WORDS);
  if (raw === null) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn("Invalid maskWords payload. Resetting localStorage key.", error);
    safeRemoveItem(STORAGE_KEYS.MASK_WORDS);
    return [];
  }
}

export function loadMaskWords() {
  return sanitizeMaskWords(readMaskWords());
}

/**
 * The number of each word's field, and then the highest number that a word has had. Empty if there are none,
 * or if they don't fit the words.
 */
export function loadFieldNumbers() {
  const saved = readMaskWords();
  const words = sanitizeMaskWords(saved);
  const numbers = saved.filter((entry) => Number.isInteger(entry));
  const highest = numbers[words.length];
  const fits =
    numbers.length === words.length + 1 &&
    new Set(numbers.slice(0, -1)).size === words.length &&
    numbers.every((number) => number > 0 && number <= highest);
  return fits ? numbers : [];
}

/** Returns whether all the words will still be there when the page is opened again. */
export function saveMaskWords(words, fieldNumbers = []) {
  const sanitized = sanitizeMaskWords(words);
  return safeSetItem(STORAGE_KEYS.MASK_WORDS, JSON.stringify([...sanitized, ...fieldNumbers]));
}

/** Calls `callback` when another tab has saved the words, or may have while the browser had put this page away. */
export function watchMaskWords(callback) {
  window.addEventListener("storage", ({ key }) => {
    if (key === STORAGE_KEYS.MASK_WORDS || key === null) callback();
  });
  window.addEventListener("pageshow", ({ persisted }) => {
    if (persisted) callback();
  });
}

export function clearMaskWords() {
  safeRemoveItem(STORAGE_KEYS.MASK_WORDS);
}

export function loadTheme(prefersDark) {
  const stored = safeGetItem(STORAGE_KEYS.THEME);
  if (stored === "dark" || stored === "light") {
    return stored;
  }

  return prefersDark ? "dark" : "light";
}

export function saveTheme(theme) {
  safeSetItem(STORAGE_KEYS.THEME, theme);
}

export function clearTheme() {
  safeRemoveItem(STORAGE_KEYS.THEME);
}

export function loadMaskMode() {
  const stored = safeGetItem(STORAGE_KEYS.MASK_MODE);
  if (stored === "asterisks" || stored === "field_numbers") {
    return stored;
  }

  return "asterisks";
}

export function saveMaskMode(mode) {
  safeSetItem(STORAGE_KEYS.MASK_MODE, mode);
}

export function clearMaskMode() {
  safeRemoveItem(STORAGE_KEYS.MASK_MODE);
}
