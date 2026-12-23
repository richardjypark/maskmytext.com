//! The Blood core's algorithm written in Rust, which tells apart what the algorithm gains and what the
//! language does. It follows `blood/src` function by function, but takes its input as `../r0` does.

mod folds;

use aho_corasick::{AhoCorasick, MatchKind};
use folds::FOLDS;
use js_sys::{Array, Set};
use std::collections::{HashMap, HashSet};
use wasm_bindgen::prelude::*;

const PREFIX: &[u8] = b"FIELD_";

#[wasm_bindgen]
pub fn mask_text(text: String, mask_words: &Set) -> String {
    if text.is_empty() {
        return text;
    }
    replace_matches(text, &unpack(mask_words), |word, _, out| {
        out.resize(out.len() + word.len(), b'*');
    })
}

#[wasm_bindgen]
pub fn mask_text_with_fields(text: String, mask_words: &Set) -> String {
    if text.is_empty() {
        return text;
    }
    let list = unpack(mask_words);
    let numbered = in_field_order(&list);
    let mut fields = HashMap::with_capacity(numbered.len());
    for (i, word) in numbered.iter().enumerate() {
        fields.insert(word.to_lowercase(), format!("FIELD_{}", i + 1));
    }
    for word in &list {
        let needle = folded_word(word);
        if !fields.contains_key(&needle) {
            let field = fields[&word.to_lowercase()].clone();
            fields.insert(needle, field);
        }
    }
    replace_matches(text, &list, |word, needle, out| {
        let field = fields
            .get(&word.to_lowercase())
            .or_else(|| fields.get(needle))
            .expect("every match has a field");
        out.extend_from_slice(field.as_bytes());
        out.extend_from_slice(suffix(word).as_bytes());
    })
}

fn unpack(mask_words: &Set) -> Vec<String> {
    let words = Array::from(mask_words);
    words
        .iter()
        .filter_map(|word| word.as_string())
        .filter(|word| !word.is_empty())
        .collect()
}

fn in_field_order(words: &[String]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut numbered = words.to_vec();
    numbered.retain(|word| seen.insert(word.to_lowercase()));
    sort_longest_first(&mut numbered);
    numbered
}

fn sort_longest_first(words: &mut [String]) {
    words.sort_by_key(|word| std::cmp::Reverse(word.len()));
}

fn replace_matches(
    text: String,
    words: &[String],
    hide: impl Fn(&str, &str, &mut Vec<u8>),
) -> String {
    if words.is_empty() {
        return text;
    }
    let automaton = AhoCorasick::builder()
        .match_kind(MatchKind::LeftmostFirst)
        .build(needles(words))
        .expect("the automaton fits in memory");
    let folded = Folded::of(&text);
    let mut out = Vec::with_capacity(text.len());
    let mut copied = 0;
    let mut drift = 0;
    for hit in automaton.find_iter(&folded.bytes) {
        let lo = folded.original(hit.start(), &mut drift);
        let hi = folded.original(hit.end(), &mut drift);
        let needle = std::str::from_utf8(&folded.bytes[hit.range()]).expect("a match is a word");
        out.extend_from_slice(&text.as_bytes()[copied..lo]);
        hide(&text[lo..hi], needle, &mut out);
        copied = hi;
    }
    out.extend_from_slice(&text.as_bytes()[copied..]);
    // SAFETY: `out` is made of whole `str`s and of pieces of `text` cut where slicing it as a `str` worked.
    unsafe { String::from_utf8_unchecked(out) }
}

fn needles(words: &[String]) -> Vec<String> {
    let mut distinct = HashSet::new();
    let mut needles: Vec<String> = words.iter().map(|word| folded_word(word)).collect();
    needles.retain(|needle| distinct.insert(needle.clone()));
    sort_longest_first(&mut needles);
    needles
}

fn folded_word(word: &str) -> String {
    word.chars().map(fold).collect()
}

struct Folded {
    bytes: Vec<u8>,
    drifts: Vec<(usize, usize)>,
}

impl Folded {
    fn of(text: &str) -> Folded {
        let source = text.as_bytes();
        let mut bytes = Vec::with_capacity(source.len());
        let mut drifts = Vec::new();
        let mut copied = 0;
        let mut at = 0;
        while at < source.len() {
            match source[at] {
                0..=0x7F => {
                    at += 1;
                    if source.get(at).is_some_and(u8::is_ascii) {
                        at = find_non_ascii(source, at);
                    }
                }
                0xE3..=0xE9 | 0xEB..=0xEE => at += 3,
                _ => {
                    let c = text[at..]
                        .chars()
                        .next()
                        .expect("the offset is inside the text");
                    let folded = fold(c);
                    if folded == c {
                        at += c.len_utf8();
                        continue;
                    }
                    bytes.extend_from_slice(&source[copied..at]);
                    at += c.len_utf8();
                    copied = at;
                    bytes.extend_from_slice(folded.encode_utf8(&mut [0; 4]).as_bytes());
                    if folded.len_utf8() != c.len_utf8() {
                        drifts.push((bytes.len(), at));
                    }
                }
            }
        }
        bytes.extend_from_slice(&source[copied..]);
        bytes.make_ascii_lowercase();
        Folded { bytes, drifts }
    }

    fn original(&self, at: usize, drift: &mut usize) -> usize {
        while *drift < self.drifts.len() && self.drifts[*drift].0 <= at {
            *drift += 1;
        }
        match *drift {
            0 => at,
            n => self.drifts[n - 1].1 + (at - self.drifts[n - 1].0),
        }
    }
}

fn find_non_ascii(bytes: &[u8], from: usize) -> usize {
    let mut at = from;
    while let Some(chunk) = bytes[at..].first_chunk::<16>() {
        if chunk.iter().fold(0, |all, b| all | b) >= 0x80 {
            break;
        }
        at += 16;
    }
    bytes[at..]
        .iter()
        .position(|b| *b >= 0x80)
        .map_or(bytes.len(), |n| at + n)
}

fn fold(c: char) -> char {
    static SHORT: [u16; 2048] = short_folds();
    let c32 = c as u32;
    let folded = match SHORT.get(c32 as usize) {
        Some(short) => u32::from(*short),
        None => FOLDS
            .binary_search_by_key(&c32, |f| f.0)
            .map_or(c32, |i| FOLDS[i].1),
    };
    char::from_u32(folded).unwrap_or(c)
}

const fn short_folds() -> [u16; 2048] {
    let mut folds = [0; 2048];
    let mut c = 0;
    while c < 2048 {
        folds[c] = c as u16;
        c += 1;
    }
    let mut i = 0;
    while FOLDS[i].0 < 2048 {
        folds[FOLDS[i].0 as usize] = FOLDS[i].1 as u16;
        i += 1;
    }
    folds
}

fn suffix(word: &str) -> &'static str {
    if word.len() > 1 && word.chars().all(|c| !c.is_alphabetic() || c.is_uppercase()) {
        "_A"
    } else if word.starts_with(char::is_uppercase) {
        "_F"
    } else {
        ""
    }
}

struct Field {
    plain: String,
    first: String,
    all: String,
}

#[wasm_bindgen]
pub fn decode_obfuscated_text(text: String, mask_words: &Set) -> String {
    if !text.contains("FIELD_") {
        return text;
    }
    let fields: Vec<Field> = in_field_order(&unpack(mask_words))
        .iter()
        .map(|word| {
            let plain = word.to_lowercase();
            Field {
                first: capitalize(&plain),
                all: word.to_uppercase(),
                plain,
            }
        })
        .collect();
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut copied = 0;
    let mut from = 0;
    while let Some(found) = memchr::memchr(b'F', &bytes[from..]) {
        let start = from + found;
        from = start + 1;
        if let Some((number, end)) = field_at(bytes, start, fields.len()) {
            out.push_str(&text[copied..start]);
            let field = &fields[number - 1];
            let rest = &bytes[end..];
            copied = end;
            if rest.starts_with(b"_A") {
                out.push_str(&field.all);
                copied += 2;
            } else if rest.starts_with(b"_F") && field_at(bytes, end + 1, fields.len()).is_none() {
                out.push_str(&field.first);
                copied += 2;
            } else {
                out.push_str(&field.plain);
            }
            from = copied;
        }
    }
    out.push_str(&text[copied..]);
    out
}

fn field_at(text: &[u8], at: usize, fields: usize) -> Option<(usize, usize)> {
    if !text[at..].starts_with(PREFIX) {
        return None;
    }
    let mut end = at + PREFIX.len();
    let mut number = 0;
    let mut found = None;
    while end < text.len() && text[end].is_ascii_digit() {
        if number <= fields {
            number = number * 10 + usize::from(text[end] - b'0');
        }
        end += 1;
        if number > 0 && number <= fields {
            found = Some((number, end));
        }
    }
    if found.is_some_and(|(_, named)| named < end) {
        let rest = &text[end..];
        if rest.starts_with(b"_A") || rest.starts_with(b"_F") {
            return None;
        }
    }
    found
}

fn capitalize(s: &str) -> String {
    let mut chars = s.chars();
    let first = chars
        .next()
        .map(|c| c.to_uppercase().to_string())
        .unwrap_or_default();
    first + chars.as_str()
}
