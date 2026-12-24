# Rust vs Blood

In December 2026 the site's text core moved from Rust to Blood. A first visit now downloads a tenth of what it did, and after a keystroke, texts of up to 10 KB are masked again 14 to 37 times faster. Most of the speed comes from a better algorithm, not from the language: the same algorithm written in Rust gets most of it too.

| Chromium, 10 words | Old Rust core (R0) | New algorithm in Rust (R2) | Blood (B0) |
| --- | ---: | ---: | ---: |
| Downloaded by a first visit | 693 KB | 205 KB | 73 KB |
| First keystroke | 14.6 ms | 3.7 ms | 2.7 ms |
| Each later keystroke, 100 B of text | 1.04 ms | 0.09 ms | 0.03 ms |
| Each later keystroke, 10 KB of text | 1.31 ms | 0.19 ms | 0.09 ms |
| Each later keystroke, 1 MB of text | 15.1 ms | 10.5 ms | 7.1 ms |

A screen usually shows a new picture every 16.7 ms. On this desktop, all of these times are shorter than that, so the difference that people are most likely to notice is the download.

Almost half of the old download was a second copy of the core, which the service worker saved and the page never used. Leaving that out doesn't take another language: with one copy each, the three sites come to 358, 114 and 73 KB.

In Node, Blood was faster than the old Rust core on 39 of 41 workloads, tied on one and slower on one. Against the same algorithm in Rust it was faster on 32, tied on 5 and slower on 4. A clean build takes 3 seconds with Blood and 25 with Rust.

## What changed after the full run

The times above and all tables at the end come from one full run. After it, the Blood core, its JavaScript and R2 got their last fixes, which [DIFFERENCES.md](../parity/DIFFERENCES.md) lists. The downloads above already include those. The rest changed like this:

- **Speed:** non-English text takes about 10% less time. Everything else is the same within 7%. This comes from a one-off check of 13 workloads, in which the final core and the one from the full run took turns.
- **1 MB of non-English text:** Blood now ties with the old Rust core. In the full run, this was the one workload where it was slower.
- **Memory:** masking 10 MB takes 30 MiB instead of 49, and decoding it 21 instead of 41. That is as much as the old Rust core needs. The JavaScript used to make room for three bytes per character, the most that UTF-8 can take.
- **Size:** the core has 47.9 KB with gzip instead of 47.3 KB.
- **Sites:** the full run built the sites with a Rust core from commit `7a30b9f`. `bench/browser.mjs` now takes `33e4a69`, the last commit before Blood. It has the same core, but loads the scripts from the network first, as the Blood site now does too.

Later still, the core learned to find words in other spellings and to hide words that overlap, and the fields got permanent numbers, as [DIFFERENCES.md](../parity/DIFFERENCES.md) says. That costs a part of the gains. In one-off checks against the version before:

- **Size:** the core has 54.9 KB with gzip instead of 47.9 KB. With the page's own scripts, a first visit downloads 7.6 KB more.
- **Speed:** hiding takes 1.0 to 1.4 times as long, and decoding 1.2 to 1.8 times, or 2.6 times if the text is full of fields. With 10 KB of text and 10 words, that is 0.08 ms instead of 0.06 to hide them, and 0.03 ms instead of 0.02 to decode.
- **Memory:** the same for ordinary text. But 10 MB in which every word is followed by two spaces needs 129 MiB instead of 33.

`node bench/run.mjs --build` measures the final files and replaces the tables. It needs a computer that is otherwise idle, and this one no longer was.

## Where the gains come from

This is one call in Node that masks 10 KB of text with 10 words:

| Build | Time |
| --- | ---: |
| Old Rust core (R0) | 1.31 ms |
| Built for speed instead of size (R1) | 0.88 ms |
| With the new algorithm (R2) | 0.17 ms |
| In Blood (B0) | 0.085 ms |

- **The algorithm does most of it.** The old core compiles a regular expression from the word list on every keystroke. The new one lowercases the text and the words ("case folding") and searches with an Aho-Corasick automaton, which takes much less time to build.
- **On long texts, the rest is mostly how text gets into WebAssembly.** wasm-bindgen's JavaScript copies ASCII text one character at a time, while the Blood wrapper calls the browser's `encodeInto`. The rows "mask with no list" show only that step: 3.6 ms against 0.8 ms for 1 MB. In a one-off check, R2 with `encodeInto` masked 1 MB in 5.0 ms and Blood took 5.4 ms.
- **On short texts, it is the libraries.** With 10 words and one byte of text, a call takes 73 µs with Rust's `aho-corasick` crate and 17 µs with Blood's `regex` package. With 1,000 words the crate wins, 2.2 ms to 3.8 ms.

So these numbers don't show that either language is faster than the other.

## Where Blood is slower or bigger

Compared with the old Rust core:

- **Reading the word list to decode:** 1.3 to 1.9 times as long, for example 11 µs against 7 µs with 10 words. In a one-off check with the final core, decoding 100 B took 10% longer, which is 1 µs.

Compared with the same algorithm in Rust:

- **1,000 words:** 4.3 ms against 2.8 ms on 100 B of text, and 5.6 MiB of memory against 1.6 MiB. Blood's `regex` package fills a table of up to 4 MiB on every call.
- **Decoding 100 B:** 11 µs against 7 µs.

Compared with Blood's own default build:

- **Without SIMD (B0n)**, text without a match takes 15 to 20 times as long. At 1 MB that is 7 times as long as with the old Rust core.
- **Built for size (B1)**, the download is 3 KB smaller, and short texts take up to twice as long.

## Run it again

```sh
node bench/run.mjs            # everything, about 12 minutes; replaces the tables in this file
node bench/run.mjs --quick    # the workloads that matter most, about a minute; only prints its tables
node bench/run.mjs --build    # as the first, but makes every build again
```

This needs Rust with the `wasm32-unknown-unknown` target, wasm-pack, Blood 0.0.19 in `~/.blood`, clang 19 or newer, lld and Node 24. The sites with a Rust core are built from commit `33e4a69`, so the clone must have the full history. In `www/`, run `pnpm install` and `pnpm exec playwright install chromium` first. To use another Chromium, name it in `CHROMIUM`. The builds end up in `bench/out/`, and what the compilers leave behind in `~/.cache/maskmytext-bench`.

## The builds

| Build | How it is made |
| --- | --- |
| R0 | `wasm-pack build --release` on `bench/rust/r0`, with `opt-level = "s"` from its `Cargo.toml` and no `RUSTFLAGS` |
| R1 | R0 with `CARGO_PROFILE_RELEASE_OPT_LEVEL=3`, `CARGO_PROFILE_RELEASE_LTO=fat`, `CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1`, `CARGO_PROFILE_RELEASE_PANIC=abort` and `RUSTFLAGS="-C target-feature=+simd128"` |
| R2 | R1's settings on `bench/rust/r2`, which follows `blood/src` function by function |
| R2z | R2 with `CARGO_PROFILE_RELEASE_OPT_LEVEL=z` and no `RUSTFLAGS`; weighed but not timed |
| B0 | `blood build . --target wasm32-unknown-unknown --emit cdylib`, always from a clean copy |
| B1 | B0 with `--opt z` |
| B0n | B0 with `BLOOD_CPU=-mno-simd128` |

Every build then gets `wasm-opt -O`, from the copy that wasm-pack keeps. The site uses the Blood core without that step. It would save about 1 KB, and in a one-off check all seven workloads tied with and without it.

**The deployment workflow uses Clang 20**, and this computer has Clang 23. The workflow's file is 0.4 KB bigger with gzip. In a one-off check it tied with the local one on six workloads and took 12% longer with 1,000 words.

**R0 is what the site had before Blood.** CI set `RUSTFLAGS="-C opt-level=3"` for its first build, but `pnpm test` and `pnpm build:prod` built again with only `-D warnings`, which doesn't change the code, and that file was deployed. Its code section had 540,872 bytes, and an older local build with R0's settings has 540,789. The deployed file came from an older compiler (rustc 1.93.1), but ran within 6% of R0 on six workloads.

## Method

- Every build is called through the JavaScript that its site uses. The inputs come from a fixed seed, and all builds must give the same output before anything is timed. On other inputs, R0 and R1 leave some words readable that R2 and Blood hide: see [DIFFERENCES.md](../parity/DIFFERENCES.md).
- Each build gets a new process for each workload, runs for half a second to warm up, and then takes turns with the others in the order A B … B A.
- A sample is a batch of calls that lasts at least 27 ms. There are 30 samples, or 14 for 10 MB texts and in Chromium.
- The tables show medians. A comparison is the median ratio of samples taken next to each other. It counts as a tie if the ratio's 95% interval includes a difference below 5%.

## What the numbers don't show

- **Other devices.** This is one desktop computer with a processor from 2014. No phone and no real Safari was available. In a rough check in Playwright's Firefox 137 and WebKit 18.4, the Blood site was faster than the old one with 100 B, 10 KB and 1 MB of text.
- **A quiet machine.** Other programs used 6 to 9% of the processor, and its clock speed wasn't fixed.
- **Real text.** The texts are random sentences made from short lists of words.
- **The slowest single call.** A p95 here is over samples, and each sample is the average of many calls.
- **Network time.** The pages came from the same computer, so "From navigation to usable" leaves out the download.
- **What overflow checks cost.** Blood checks integer arithmetic in release builds and Rust doesn't. In a one-off check, all seven workloads tied with these checks on and off in R2.
- **One continuous run.** The Node tables and the Chromium tables were measured in two runs a few minutes apart, with the same build files.

The one-off checks aren't part of `run.mjs`.

## All tables

<!-- Written by run.mjs from here -->

### Machine and tools

|  |  |
| --- | --- |
| Date | 2026-12-23 |
| Commit | 7a30b9f, with uncommitted changes |
| Processor | Intel(R) Core(TM) i5-4460  CPU @ 3.20GHz, 4 threads, "schedutil" governor |
| Memory | 7.6 GiB |
| System | Linux 7.2.15-1-omarchy |
| Node | v24.24.0, V8 13.6.233.17-node.66 |
| Rust | rustc 1.100.1 (20ddd0171 2026-11-25), wasm-pack 0.14.0 |
| Blood | blood 0.0.19 (#5e13f0cd, store vintage #c0ae8ad1) |
| wasm-opt | wasm-opt version 117 (version_117), `-O` on every build |
| Other programs' use of the processor | 6.1% before the run, 8.5% after |

### Size

| Build | What it is | Raw | `gzip -9` | Brotli 11 | SHA-256 |
| --- | --- | ---: | ---: | ---: | ---: |
| R0 | Rust as shipped | 948,467 | 333,997 | 228,783 | `96e60cf213d9` |
| R1 | Rust, built for speed | 978,585 | 347,029 | 243,429 | `4eab9ddee91d` |
| R2 | R1 with Blood's algorithm | 212,115 | 87,498 | 71,375 | `f17aeb468cf4` |
| R2z | R2, built for size | 178,033 | 75,425 | 63,133 | `128bf27eac80` |
| B0 | Blood, default build | 112,864 | 46,032 | 38,852 | `3db0cce77896` |
| B1 | Blood, `--opt z` | 99,323 | 43,153 | 36,325 | `e241ae39b898` |
| B0n | B0 without SIMD | 211,704 | 64,821 | 49,092 | `4744734b23a6` |
| B0 raw | B0 before `wasm-opt`, as the site uses it | 121,455 | 47,275 | 39,664 | `2fa9419f00e1` |

### Time per call: asterisks

| Workload | R0 | R1 | R2 | B0 | B1 | B0n | B0 vs R0 | B0 vs R1 | B0 vs R2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| mask, 100 B, 1 word | 276 µs | 213 µs | 26.3 µs | 5.54 µs | 7.48 µs | 6.29 µs | 48.2× faster | 38.0× faster | 4.91× faster |
| mask, 100 B, 10 words | 1.01 ms | 577 µs | 80.9 µs | 20.2 µs | 38.5 µs | 27.5 µs | 51.4× faster | 28.6× faster | 3.81× faster |
| mask, 100 B, 100 words | 2.69 ms | 1.95 ms | 766 µs | 215 µs | 373 µs | 280 µs | 12.3× faster | 9.23× faster | 3.62× faster |
| mask, 100 B, 1,000 words | 14.9 ms | 12.9 ms | 2.84 ms | 4.27 ms | 4.67 ms | 3.96 ms | 3.45× faster | 3.04× faster | 1.59× slower |
| mask, 10 KB, 1 word | 428 µs | 345 µs | 76.4 µs | 49.6 µs | 40.5 µs | 65.8 µs | 8.35× faster | 6.67× faster | 1.56× faster |
| mask, 10 KB, 10 words | 1.31 ms | 879 µs | 168 µs | 85.2 µs | 106 µs | 87.2 µs | 16.3× faster | 10.9× faster | 2.05× faster |
| mask, 10 KB, 100 words | 3.62 ms | 3.18 ms | 758 µs | 280 µs | 403 µs | 317 µs | 12.5× faster | 11.1× faster | 2.71× faster |
| mask, 10 KB, 1,000 words | 25.8 ms | 22.0 ms | 2.39 ms | 4.15 ms | 4.96 ms | 4.08 ms | 6.43× faster | 5.32× faster | 1.78× slower |
| mask, 1 MB, 1 word | 9.25 ms | 8.14 ms | 4.97 ms | 4.41 ms | 3.53 ms | 6.22 ms | 2.12× faster | 1.86× faster | 1.15× faster |
| mask, 1 MB, 10 words | 15.1 ms | 14.7 ms | 9.29 ms | 5.75 ms | 6.92 ms | 6.67 ms | 2.62× faster | 2.51× faster | 1.54× faster |
| mask, 1 MB, 100 words | 15.8 ms | 14.9 ms | 8.83 ms | 6.26 ms | 7.54 ms | 7.54 ms | 2.46× faster | 2.34× faster | 1.43× faster |
| mask, 1 MB, 1,000 words | 35.1 ms | 34.8 ms | 20.5 ms | 22.2 ms | 22.1 ms | 19.4 ms | 1.77× faster | 1.61× faster | 1.07× slower |
| mask, 10 MB, 1 word | 79.4 ms | 73.5 ms | 58.9 ms | 42.0 ms | 36.3 ms | 57.3 ms | 1.84× faster | 1.70× faster | 1.38× faster |
| mask, 10 MB, 10 words | 124 ms | 122 ms | 100 ms | 55.5 ms | 68.5 ms | 64.3 ms | 2.22× faster | 2.24× faster | 1.76× faster |

### Time per call: fields

| Workload | R0 | R1 | R2 | B0 | B1 | B0n | B0 vs R0 | B0 vs R1 | B0 vs R2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| fields, 100 B, 1 word | 240 µs | 198 µs | 22.5 µs | 5.46 µs | 6.66 µs | 5.74 µs | 44.1× faster | 34.6× faster | 4.23× faster |
| fields, 100 B, 10 words | 922 µs | 555 µs | 75.1 µs | 20.9 µs | 34.5 µs | 27.1 µs | 44.6× faster | 26.4× faster | 3.51× faster |
| fields, 10 KB, 1 word | 379 µs | 322 µs | 76.7 µs | 52.1 µs | 44.1 µs | 69.2 µs | 7.42× faster | 5.93× faster | 1.46× faster |
| fields, 10 KB, 10 words | 1.26 ms | 936 µs | 179 µs | 96.9 µs | 137 µs | 114 µs | 11.5× faster | 8.73× faster | 1.75× faster |
| fields, 10 KB, 100 words | 3.67 ms | 3.01 ms | 819 µs | 289 µs | 447 µs | 354 µs | 12.2× faster | 10.4× faster | 2.77× faster |
| fields, 1 MB, 10 words | 15.4 ms | 15.6 ms | 11.4 ms | 7.95 ms | 9.66 ms | 8.68 ms | 1.97× faster | 2.02× faster | 1.46× faster |
| fields, 1 MB, 1,000 words | 39.3 ms | 36.7 ms | 21.5 ms | 20.9 ms | 23.4 ms | 20.0 ms | 1.91× faster | 1.74× faster | tie |
| fields, 10 MB, 10 words | 160 ms | 142 ms | 112 ms | 78.3 ms | 89.2 ms | 87.7 ms | 2.10× faster | 1.94× faster | 1.44× faster |

### Time per call: decoding

| Workload | R0 | R1 | R2 | B0 | B1 | B0n | B0 vs R0 | B0 vs R1 | B0 vs R2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| decode, 100 B, 10 words | 9.45 µs | 7.55 µs | 6.99 µs | 10.9 µs | 13.1 µs | 10.3 µs | tie | 1.46× slower | 1.48× slower |
| decode, 10 KB, 1 word | 111 µs | 103 µs | 47.1 µs | 8.56 µs | 9.03 µs | 18.5 µs | 14.1× faster | 12.4× faster | 5.37× faster |
| decode, 10 KB, 10 words | 140 µs | 116 µs | 53.7 µs | 20.1 µs | 30.7 µs | 27.3 µs | 6.23× faster | 5.37× faster | 2.71× faster |
| decode, 10 KB, 100 words | 238 µs | 203 µs | 143 µs | 141 µs | 140 µs | 138 µs | 1.71× faster | 1.42× faster | tie |
| decode, 1 MB, 10 words | 14.1 ms | 10.3 ms | 5.40 ms | 1.91 ms | 2.35 ms | 2.84 ms | 7.41× faster | 5.49× faster | 2.83× faster |
| decode, 1 MB, 1,000 words | 15.4 ms | 11.7 ms | 6.24 ms | 2.97 ms | 3.47 ms | 3.76 ms | 5.22× faster | 3.97× faster | 2.14× faster |
| decode, 10 MB, 10 words | 142 ms | 103 ms | 50.2 ms | 17.0 ms | 20.9 ms | 24.7 ms | 8.16× faster | 6.16× faster | 2.95× faster |

### Time per call: no match

| Workload | R0 | R1 | R2 | B0 | B1 | B0n | B0 vs R0 | B0 vs R1 | B0 vs R2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| mask nothing, 10 KB, 10 words | 1.03 ms | 695 µs | 150 µs | 40.6 µs | 64.3 µs | 592 µs | 25.6× faster | 18.4× faster | 3.66× faster |
| mask nothing, 1 MB, 10 words | 7.37 ms | 8.59 ms | 7.41 ms | 2.65 ms | 3.63 ms | 52.0 ms | 2.77× faster | 3.13× faster | 2.89× faster |
| decode nothing, 10 KB, 10 words | 41.0 µs | 42.3 µs | 42.9 µs | 6.20 µs | 5.78 µs | 15.2 µs | 6.32× faster | 6.54× faster | 6.64× faster |
| decode nothing, 1 MB, 10 words | 4.38 ms | 4.36 ms | 4.31 ms | 993 µs | 974 µs | 1.91 ms | 4.42× faster | 4.30× faster | 4.39× faster |

### Time per call: every word matches

| Workload | R0 | R1 | R2 | B0 | B1 | B0n | B0 vs R0 | B0 vs R1 | B0 vs R2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| mask dense, 10 KB, 10 words | 1.50 ms | 1.25 ms | 281 µs | 170 µs | 214 µs | 183 µs | 9.23× faster | 7.09× faster | 1.70× faster |
| mask dense, 1 MB, 10 words | 50.1 ms | 50.7 ms | 16.9 ms | 12.6 ms | 15.8 ms | 14.5 ms | 3.99× faster | 3.77× faster | 1.32× faster |
| fields dense, 10 KB, 10 words | 1.76 ms | 1.50 ms | 422 µs | 396 µs | 457 µs | 452 µs | 4.51× faster | 3.80× faster | tie |

### Time per call: non-English text

| Workload | R0 | R1 | R2 | B0 | B1 | B0n | B0 vs R0 | B0 vs R1 | B0 vs R2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| mask non-ASCII, 100 B, 10 words | 1.32 ms | 827 µs | 135 µs | 33.1 µs | 52.8 µs | 40.5 µs | 41.4× faster | 26.5× faster | 4.47× faster |
| mask non-ASCII, 10 KB, 10 words | 1.37 ms | 1.07 ms | 304 µs | 200 µs | 258 µs | 307 µs | 7.42× faster | 5.27× faster | 1.47× faster |
| mask non-ASCII, 1 MB, 10 words | 14.9 ms | 13.8 ms | 16.5 ms | 17.1 ms | 18.1 ms | 28.9 ms | 1.10× slower | 1.17× slower | tie |
| fields non-ASCII, 10 KB, 10 words | 1.75 ms | 1.20 ms | 377 µs | 292 µs | 341 µs | 429 µs | 6.07× faster | 4.21× faster | 1.35× faster |
| decode non-ASCII, 10 KB, 10 words | 132 µs | 126 µs | 64.7 µs | 67.1 µs | 75.7 µs | 70.3 µs | 1.87× faster | 1.68× faster | tie |

### Where the time goes

| Workload | R0 | R1 | R2 | B0 | B1 | B0n | B0 vs R0 | B0 vs R1 | B0 vs R2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| mask with no list, 100 B, 0 words | 0.85 µs | 0.78 µs | 0.82 µs | 0.81 µs | 0.90 µs | 0.87 µs | tie | tie | tie |
| mask with no list, 10 KB, 0 words | 38.7 µs | 37.3 µs | 38.7 µs | 3.83 µs | 3.84 µs | 3.55 µs | 10.1× faster | 10.1× faster | 11.0× faster |
| mask with no list, 1 MB, 0 words | 3.79 ms | 3.71 ms | 3.60 ms | 815 µs | 837 µs | 825 µs | 4.51× faster | 4.51× faster | 4.36× faster |
| decode no field, 6 B, 1 word | 1.26 µs | 1.16 µs | 1.19 µs | 2.29 µs | 2.58 µs | 2.07 µs | 1.86× slower | 2.05× slower | 2.05× slower |
| decode no field, 6 B, 10 words | 7.20 µs | 6.60 µs | 6.57 µs | 10.8 µs | 12.2 µs | 9.08 µs | 1.47× slower | 1.52× slower | 1.50× slower |
| decode no field, 6 B, 100 words | 63.5 µs | 58.3 µs | 55.6 µs | 88.7 µs | 116 µs | 85.3 µs | 1.47× slower | 1.68× slower | 1.63× slower |
| decode no field, 6 B, 1,000 words | 819 µs | 778 µs | 699 µs | 1.16 ms | 1.32 ms | 1.11 ms | 1.33× slower | 1.40× slower | 1.72× slower |
| mask one byte, 1 B, 1 word | 258 µs | 199 µs | 22.5 µs | 4.16 µs | 5.87 µs | 4.92 µs | 59.2× faster | 46.7× faster | 5.86× faster |
| mask one byte, 1 B, 10 words | 869 µs | 500 µs | 73.0 µs | 16.8 µs | 33.8 µs | 21.5 µs | 50.8× faster | 27.4× faster | 4.21× faster |
| mask one byte, 1 B, 100 words | 2.28 ms | 1.59 ms | 691 µs | 199 µs | 327 µs | 244 µs | 11.1× faster | 7.78× faster | 3.48× faster |
| mask one byte, 1 B, 1,000 words | 12.2 ms | 10.5 ms | 2.16 ms | 3.83 ms | 4.54 ms | 3.89 ms | 3.10× faster | 2.68× faster | 1.75× slower |
| mask one byte, one word in many spellings, 1 B, 1,000 words | 899 µs | 698 µs | 362 µs | 331 µs | 342 µs | 311 µs | 2.49× faster | 2.07× faster | tie |

### Peak WebAssembly memory

| Workload | R0 | R1 | R2 | B0 | B1 | B0n |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| mask, 100 B, 10 words | 1.75 MiB | 1.69 MiB | 1.13 MiB | 1.25 MiB | 1.25 MiB | 1.25 MiB |
| mask, 100 B, 1,000 words | 5.38 MiB | 5.31 MiB | 1.56 MiB | 5.63 MiB | 5.63 MiB | 5.63 MiB |
| mask, 1 MB, 10 words | 4.69 MiB | 4.63 MiB | 4.06 MiB | 6.00 MiB | 6.00 MiB | 6.00 MiB |
| mask, 1 MB, 1,000 words | 8.31 MiB | 8.25 MiB | 4.56 MiB | 10.4 MiB | 10.4 MiB | 10.4 MiB |
| mask, 10 MB, 10 words | 30.4 MiB | 30.4 MiB | 29.8 MiB | 48.9 MiB | 48.9 MiB | 48.9 MiB |
| fields, 10 MB, 10 words | 49.9 MiB | 49.9 MiB | 48.9 MiB | 49.3 MiB | 49.3 MiB | 49.3 MiB |
| decode, 10 MB, 10 words | 21.3 MiB | 21.3 MiB | 20.9 MiB | 40.8 MiB | 40.8 MiB | 40.8 MiB |

### Startup in Node

| Build | Compile and instantiate | p95 | To the first result | p95 | Memory after it |
| --- | ---: | ---: | ---: | ---: | ---: |
| R0 | 5.95 ms | 6.55 ms | 19.7 ms | 23.9 ms | 1.75 MiB |
| R1 | 3.25 ms | 6.78 ms | 29.6 ms | 34.0 ms | 1.69 MiB |
| R2 | 1.22 ms | 1.67 ms | 6.04 ms | 6.95 ms | 1.13 MiB |
| B0 | 940 µs | 1.26 ms | 4.79 ms | 5.54 ms | 1.25 MiB |
| B1 | 968 µs | 4.08 ms | 4.29 ms | 6.82 ms | 1.25 MiB |
| B0n | 1.26 ms | 1.42 ms | 7.32 ms | 7.98 ms | 1.25 MiB |

### Chromium 136.0.7103.25: the cores

| Workload | R0 | R1 | R2 | B0 | B0 vs R0 | B0 vs R1 | B0 vs R2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| mask, 100 B, 10 words | 881 µs | 492 µs | 58.3 µs | 18.5 µs | 47.7× faster | 26.8× faster | 3.13× faster |
| mask, 10 KB, 10 words | 1.06 ms | 729 µs | 146 µs | 75.6 µs | 13.7× faster | 9.56× faster | 1.84× faster |
| mask, 1 MB, 10 words | 11.7 ms | 11.8 ms | 7.84 ms | 6.52 ms | 1.80× faster | 1.80× faster | 1.20× faster |
| fields, 10 KB, 10 words | 1.11 ms | 921 µs | 158 µs | 92.3 µs | 12.2× faster | 10.0× faster | 1.74× faster |
| decode, 10 KB, 10 words | 112 µs | 88.5 µs | 64.0 µs | 31.0 µs | 3.69× faster | 3.25× faster | 2.20× faster |
| mask non-ASCII, 10 KB, 10 words | 1.42 ms | 1.00 ms | 353 µs | 229 µs | 6.23× faster | 4.62× faster | 1.63× faster |

### Chromium 136.0.7103.25: the whole site

|  | Site with R0 | Site with R2 | Site with B0 | B0 vs R0 | B0 vs R2 |
| --- | ---: | ---: | ---: | ---: | ---: |
| From navigation to usable | 50.9 ms | 42.0 ms | 39.9 ms | 1.29× faster (1.10–1.46) | tie (1.02–1.19×) |
| First keystroke, 100 B, 10 words | 14.6 ms | 3.70 ms | 2.65 ms | 5.57× faster (4.87–5.85) | 1.41× faster (1.19–1.52) |
| Each later keystroke, 100 B, 10 words | 1.04 ms | 87.6 µs | 29.5 µs | 36.8× faster (27.3–55.2) | 2.92× faster (1.90–3.65) |
| Each later keystroke, 10 KB, 10 words | 1.31 ms | 193 µs | 90.8 µs | 14.2× faster (12.2–18.8) | 2.26× faster (1.60–2.65) |
| Each later keystroke, 1 MB, 10 words | 15.1 ms | 10.5 ms | 7.07 ms | 2.27× faster (1.40–3.04) | 1.52× faster (1.09–1.75) |
| Downloaded by a first visit, bytes with gzip | 692,550 | 199,407 | 69,913 | 9.91× smaller | 2.85× smaller |
| of which WebAssembly | 668,006 | 175,008 | 47,281 | 14.1× smaller | 3.70× smaller |

### Build time

|  | Clean build | After changing one line |
| --- | ---: | ---: |
| Rust (`wasm-pack build`) | 25.4 s | 10.9 s |
| Blood (`blood build`) | 2.85 s | 1.73 s |

<details>

<summary>Every measurement: median, 95% interval, p95 and WebAssembly memory</summary>

| Workload | Build | Median | 95% interval | p95 | Memory | Samples |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| mask, 100 B, 1 word | R0 | 276 µs | 269 µs – 283 µs | 336 µs | 1.50 MiB | 30 |
|  | R1 | 213 µs | 199 µs – 231 µs | 305 µs | 1.44 MiB | 30 |
|  | R2 | 26.3 µs | 24.3 µs – 30.6 µs | 42.9 µs | 1.13 MiB | 30 |
|  | B0 | 5.54 µs | 5.13 µs – 6.13 µs | 8.20 µs | 1.19 MiB | 30 |
|  | B1 | 7.48 µs | 7.10 µs – 8.09 µs | 10.3 µs | 1.19 MiB | 30 |
|  | B0n | 6.29 µs | 6.06 µs – 6.62 µs | 7.72 µs | 1.19 MiB | 30 |
| mask, 100 B, 10 words | R0 | 1.01 ms | 922 µs – 1.09 ms | 1.33 ms | 1.75 MiB | 30 |
|  | R1 | 577 µs | 531 µs – 683 µs | 911 µs | 1.69 MiB | 30 |
|  | R2 | 80.9 µs | 70.6 µs – 85.9 µs | 107 µs | 1.13 MiB | 30 |
|  | B0 | 20.2 µs | 19.1 µs – 23.2 µs | 32.4 µs | 1.25 MiB | 30 |
|  | B1 | 38.5 µs | 34.1 µs – 41.4 µs | 47.5 µs | 1.25 MiB | 30 |
|  | B0n | 27.5 µs | 24.8 µs – 29.5 µs | 37.4 µs | 1.25 MiB | 30 |
| mask, 100 B, 100 words | R0 | 2.69 ms | 2.63 ms – 2.82 ms | 3.32 ms | 1.94 MiB | 30 |
|  | R1 | 1.95 ms | 1.88 ms – 2.15 ms | 2.64 ms | 1.88 MiB | 30 |
|  | R2 | 766 µs | 697 µs – 842 µs | 1.06 ms | 1.31 MiB | 30 |
|  | B0 | 215 µs | 199 µs – 233 µs | 306 µs | 2.25 MiB | 30 |
|  | B1 | 373 µs | 350 µs – 422 µs | 519 µs | 2.25 MiB | 30 |
|  | B0n | 280 µs | 263 µs – 309 µs | 367 µs | 2.25 MiB | 30 |
| mask, 100 B, 1,000 words | R0 | 14.9 ms | 14.6 ms – 15.3 ms | 19.0 ms | 5.38 MiB | 30 |
|  | R1 | 12.9 ms | 12.4 ms – 13.7 ms | 16.2 ms | 5.31 MiB | 30 |
|  | R2 | 2.84 ms | 2.43 ms – 3.04 ms | 3.78 ms | 1.56 MiB | 30 |
|  | B0 | 4.27 ms | 3.96 ms – 4.67 ms | 6.10 ms | 5.63 MiB | 30 |
|  | B1 | 4.67 ms | 4.20 ms – 5.24 ms | 6.59 ms | 5.63 MiB | 30 |
|  | B0n | 3.96 ms | 3.84 ms – 4.27 ms | 5.74 ms | 5.63 MiB | 30 |
| mask, 10 KB, 1 word | R0 | 428 µs | 411 µs – 456 µs | 543 µs | 1.50 MiB | 30 |
|  | R1 | 345 µs | 322 µs – 357 µs | 395 µs | 1.44 MiB | 30 |
|  | R2 | 76.4 µs | 74.5 µs – 85.4 µs | 103 µs | 1.13 MiB | 30 |
|  | B0 | 49.6 µs | 47.9 µs – 52.1 µs | 71.0 µs | 1.25 MiB | 30 |
|  | B1 | 40.5 µs | 38.5 µs – 43.2 µs | 52.3 µs | 1.25 MiB | 30 |
|  | B0n | 65.8 µs | 63.5 µs – 67.3 µs | 75.7 µs | 1.25 MiB | 30 |
| mask, 10 KB, 10 words | R0 | 1.31 ms | 1.25 ms – 1.38 ms | 1.68 ms | 1.75 MiB | 30 |
|  | R1 | 879 µs | 834 µs – 950 µs | 1.26 ms | 1.69 MiB | 30 |
|  | R2 | 168 µs | 155 µs – 192 µs | 222 µs | 1.13 MiB | 30 |
|  | B0 | 85.2 µs | 73.3 µs – 94.8 µs | 126 µs | 1.31 MiB | 30 |
|  | B1 | 106 µs | 97.2 µs – 120 µs | 158 µs | 1.31 MiB | 30 |
|  | B0n | 87.2 µs | 80.6 µs – 96.9 µs | 150 µs | 1.31 MiB | 30 |
| mask, 10 KB, 100 words | R0 | 3.62 ms | 3.46 ms – 3.86 ms | 4.65 ms | 1.94 MiB | 30 |
|  | R1 | 3.18 ms | 2.92 ms – 3.33 ms | 4.05 ms | 1.88 MiB | 30 |
|  | R2 | 758 µs | 712 µs – 834 µs | 944 µs | 1.31 MiB | 30 |
|  | B0 | 280 µs | 264 µs – 310 µs | 391 µs | 2.31 MiB | 30 |
|  | B1 | 403 µs | 390 µs – 447 µs | 550 µs | 2.31 MiB | 30 |
|  | B0n | 317 µs | 302 µs – 349 µs | 435 µs | 2.31 MiB | 30 |
| mask, 10 KB, 1,000 words | R0 | 25.8 ms | 25.0 ms – 27.6 ms | 29.3 ms | 5.38 MiB | 30 |
|  | R1 | 22.0 ms | 21.8 ms – 22.7 ms | 25.5 ms | 5.31 MiB | 30 |
|  | R2 | 2.39 ms | 2.27 ms – 2.68 ms | 3.42 ms | 1.69 MiB | 30 |
|  | B0 | 4.15 ms | 4.03 ms – 4.61 ms | 5.97 ms | 5.69 MiB | 30 |
|  | B1 | 4.96 ms | 4.61 ms – 5.27 ms | 6.49 ms | 5.69 MiB | 30 |
|  | B0n | 4.08 ms | 3.82 ms – 4.61 ms | 5.61 ms | 5.69 MiB | 30 |
| mask, 1 MB, 1 word | R0 | 9.25 ms | 8.69 ms – 9.54 ms | 10.2 ms | 4.44 MiB | 30 |
|  | R1 | 8.14 ms | 7.92 ms – 8.44 ms | 9.26 ms | 4.38 MiB | 30 |
|  | R2 | 4.97 ms | 4.81 ms – 5.33 ms | 5.72 ms | 4.06 MiB | 30 |
|  | B0 | 4.41 ms | 4.30 ms – 4.59 ms | 4.80 ms | 5.94 MiB | 30 |
|  | B1 | 3.53 ms | 3.29 ms – 3.61 ms | 3.79 ms | 5.94 MiB | 30 |
|  | B0n | 6.22 ms | 5.93 ms – 6.51 ms | 6.69 ms | 5.94 MiB | 30 |
| mask, 1 MB, 10 words | R0 | 15.1 ms | 14.7 ms – 15.7 ms | 16.7 ms | 4.69 MiB | 30 |
|  | R1 | 14.7 ms | 13.9 ms – 15.0 ms | 16.4 ms | 4.63 MiB | 30 |
|  | R2 | 9.29 ms | 8.87 ms – 9.53 ms | 10.4 ms | 4.06 MiB | 30 |
|  | B0 | 5.75 ms | 5.64 ms – 5.92 ms | 6.47 ms | 6.00 MiB | 30 |
|  | B1 | 6.92 ms | 6.82 ms – 7.13 ms | 8.00 ms | 6.00 MiB | 30 |
|  | B0n | 6.67 ms | 6.52 ms – 6.81 ms | 7.49 ms | 6.00 MiB | 30 |
| mask, 1 MB, 100 words | R0 | 15.8 ms | 15.1 ms – 16.3 ms | 17.9 ms | 4.88 MiB | 30 |
|  | R1 | 14.9 ms | 14.2 ms – 15.7 ms | 16.9 ms | 4.81 MiB | 30 |
|  | R2 | 8.83 ms | 8.60 ms – 9.29 ms | 9.79 ms | 4.25 MiB | 30 |
|  | B0 | 6.26 ms | 6.09 ms – 6.48 ms | 7.43 ms | 7.00 MiB | 30 |
|  | B1 | 7.54 ms | 7.33 ms – 7.94 ms | 8.26 ms | 7.00 MiB | 30 |
|  | B0n | 7.54 ms | 7.24 ms – 7.84 ms | 8.29 ms | 7.00 MiB | 30 |
| mask, 1 MB, 1,000 words | R0 | 35.1 ms | 34.3 ms – 40.8 ms | 44.0 ms | 8.31 MiB | 30 |
|  | R1 | 34.8 ms | 31.8 ms – 35.4 ms | 39.2 ms | 8.25 MiB | 30 |
|  | R2 | 20.5 ms | 19.3 ms – 21.2 ms | 22.1 ms | 4.56 MiB | 30 |
|  | B0 | 22.2 ms | 20.3 ms – 22.6 ms | 23.3 ms | 10.4 MiB | 30 |
|  | B1 | 22.1 ms | 21.5 ms – 24.5 ms | 26.4 ms | 10.4 MiB | 30 |
|  | B0n | 19.4 ms | 18.7 ms – 20.2 ms | 22.8 ms | 10.4 MiB | 30 |
| mask, 10 MB, 1 word | R0 | 79.4 ms | 74.4 ms – 87.3 ms | 89.7 ms | 30.2 MiB | 14 |
|  | R1 | 73.5 ms | 68.6 ms – 76.5 ms | 85.1 ms | 30.1 MiB | 14 |
|  | R2 | 58.9 ms | 54.9 ms – 66.6 ms | 68.8 ms | 29.8 MiB | 14 |
|  | B0 | 42.0 ms | 41.0 ms – 46.2 ms | 52.1 ms | 48.9 MiB | 14 |
|  | B1 | 36.3 ms | 34.8 ms – 37.7 ms | 38.4 ms | 48.9 MiB | 14 |
|  | B0n | 57.3 ms | 54.2 ms – 62.6 ms | 65.6 ms | 48.9 MiB | 14 |
| mask, 10 MB, 10 words | R0 | 124 ms | 119 ms – 135 ms | 137 ms | 30.4 MiB | 14 |
|  | R1 | 122 ms | 118 ms – 135 ms | 141 ms | 30.4 MiB | 14 |
|  | R2 | 100 ms | 92.2 ms – 104 ms | 109 ms | 29.8 MiB | 14 |
|  | B0 | 55.5 ms | 54.1 ms – 57.8 ms | 59.8 ms | 48.9 MiB | 14 |
|  | B1 | 68.5 ms | 63.7 ms – 71.8 ms | 75.8 ms | 48.9 MiB | 14 |
|  | B0n | 64.3 ms | 63.6 ms – 66.0 ms | 67.1 ms | 48.9 MiB | 14 |
| fields, 100 B, 1 word | R0 | 240 µs | 226 µs – 261 µs | 396 µs | 1.50 MiB | 30 |
|  | R1 | 198 µs | 171 µs – 224 µs | 279 µs | 1.44 MiB | 30 |
|  | R2 | 22.5 µs | 21.6 µs – 23.1 µs | 37.6 µs | 1.13 MiB | 30 |
|  | B0 | 5.46 µs | 5.21 µs – 5.82 µs | 8.72 µs | 1.19 MiB | 30 |
|  | B1 | 6.66 µs | 6.33 µs – 7.41 µs | 9.53 µs | 1.19 MiB | 30 |
|  | B0n | 5.74 µs | 5.47 µs – 5.94 µs | 7.45 µs | 1.19 MiB | 30 |
| fields, 100 B, 10 words | R0 | 922 µs | 887 µs – 973 µs | 1.04 ms | 1.75 MiB | 30 |
|  | R1 | 555 µs | 523 µs – 597 µs | 768 µs | 1.69 MiB | 30 |
|  | R2 | 75.1 µs | 67.7 µs – 79.7 µs | 108 µs | 1.13 MiB | 30 |
|  | B0 | 20.9 µs | 19.3 µs – 23.7 µs | 32.5 µs | 1.25 MiB | 30 |
|  | B1 | 34.5 µs | 32.7 µs – 37.2 µs | 53.0 µs | 1.25 MiB | 30 |
|  | B0n | 27.1 µs | 25.1 µs – 29.2 µs | 38.4 µs | 1.25 MiB | 30 |
| fields, 10 KB, 1 word | R0 | 379 µs | 355 µs – 411 µs | 523 µs | 1.56 MiB | 30 |
|  | R1 | 322 µs | 292 µs – 342 µs | 438 µs | 1.50 MiB | 30 |
|  | R2 | 76.7 µs | 71.9 µs – 81.2 µs | 116 µs | 1.13 MiB | 30 |
|  | B0 | 52.1 µs | 48.5 µs – 63.5 µs | 83.9 µs | 1.25 MiB | 30 |
|  | B1 | 44.1 µs | 41.6 µs – 49.6 µs | 61.5 µs | 1.25 MiB | 30 |
|  | B0n | 69.2 µs | 66.0 µs – 74.7 µs | 89.7 µs | 1.25 MiB | 30 |
| fields, 10 KB, 10 words | R0 | 1.26 ms | 1.15 ms – 1.32 ms | 1.56 ms | 1.75 MiB | 30 |
|  | R1 | 936 µs | 837 µs – 1.04 ms | 1.45 ms | 1.69 MiB | 30 |
|  | R2 | 179 µs | 155 µs – 218 µs | 298 µs | 1.13 MiB | 30 |
|  | B0 | 96.9 µs | 92.7 µs – 128 µs | 172 µs | 1.31 MiB | 30 |
|  | B1 | 137 µs | 132 µs – 145 µs | 187 µs | 1.31 MiB | 30 |
|  | B0n | 114 µs | 104 µs – 127 µs | 175 µs | 1.31 MiB | 30 |
| fields, 10 KB, 100 words | R0 | 3.67 ms | 3.56 ms – 3.85 ms | 4.45 ms | 1.94 MiB | 30 |
|  | R1 | 3.01 ms | 2.76 ms – 3.28 ms | 4.47 ms | 1.88 MiB | 30 |
|  | R2 | 819 µs | 764 µs – 875 µs | 1.17 ms | 1.31 MiB | 30 |
|  | B0 | 289 µs | 270 µs – 332 µs | 428 µs | 2.31 MiB | 30 |
|  | B1 | 447 µs | 409 µs – 517 µs | 629 µs | 2.31 MiB | 30 |
|  | B0n | 354 µs | 341 µs – 393 µs | 534 µs | 2.31 MiB | 30 |
| fields, 1 MB, 10 words | R0 | 15.4 ms | 15.0 ms – 15.7 ms | 20.2 ms | 6.63 MiB | 30 |
|  | R1 | 15.6 ms | 15.1 ms – 16.0 ms | 18.9 ms | 6.56 MiB | 30 |
|  | R2 | 11.4 ms | 10.8 ms – 12.3 ms | 14.8 ms | 6.00 MiB | 30 |
|  | B0 | 7.95 ms | 7.52 ms – 8.62 ms | 10.5 ms | 6.00 MiB | 30 |
|  | B1 | 9.66 ms | 9.04 ms – 10.7 ms | 12.8 ms | 6.00 MiB | 30 |
|  | B0n | 8.68 ms | 8.28 ms – 9.14 ms | 13.2 ms | 6.00 MiB | 30 |
| fields, 1 MB, 1,000 words | R0 | 39.3 ms | 37.0 ms – 42.7 ms | 45.6 ms | 10.3 MiB | 30 |
|  | R1 | 36.7 ms | 36.2 ms – 37.6 ms | 39.5 ms | 10.3 MiB | 30 |
|  | R2 | 21.5 ms | 20.6 ms – 22.1 ms | 23.3 ms | 6.56 MiB | 30 |
|  | B0 | 20.9 ms | 20.0 ms – 22.0 ms | 22.8 ms | 10.5 MiB | 30 |
|  | B1 | 23.4 ms | 22.6 ms – 24.6 ms | 26.0 ms | 10.5 MiB | 30 |
|  | B0n | 20.0 ms | 19.4 ms – 21.0 ms | 24.1 ms | 10.5 MiB | 30 |
| fields, 10 MB, 10 words | R0 | 160 ms | 158 ms – 168 ms | 169 ms | 49.9 MiB | 14 |
|  | R1 | 142 ms | 138 ms – 168 ms | 169 ms | 49.9 MiB | 14 |
|  | R2 | 112 ms | 105 ms – 120 ms | 121 ms | 48.9 MiB | 14 |
|  | B0 | 78.3 ms | 71.6 ms – 81.0 ms | 83.3 ms | 49.3 MiB | 14 |
|  | B1 | 89.2 ms | 84.2 ms – 94.8 ms | 98.5 ms | 49.3 MiB | 14 |
|  | B0n | 87.7 ms | 81.5 ms – 95.4 ms | 97.6 ms | 49.3 MiB | 14 |
| decode, 100 B, 10 words | R0 | 9.45 µs | 9.11 µs – 10.1 µs | 12.1 µs | 1.50 MiB | 30 |
|  | R1 | 7.55 µs | 6.86 µs – 8.79 µs | 10.5 µs | 1.44 MiB | 30 |
|  | R2 | 6.99 µs | 6.38 µs – 8.06 µs | 10.4 µs | 1.13 MiB | 30 |
|  | B0 | 10.9 µs | 10.0 µs – 13.0 µs | 16.1 µs | 1.19 MiB | 30 |
|  | B1 | 13.1 µs | 11.9 µs – 14.9 µs | 18.5 µs | 1.19 MiB | 30 |
|  | B0n | 10.3 µs | 9.38 µs – 10.9 µs | 13.0 µs | 1.19 MiB | 30 |
| decode, 10 KB, 1 word | R0 | 111 µs | 103 µs – 121 µs | 152 µs | 1.50 MiB | 30 |
|  | R1 | 103 µs | 99.6 µs – 116 µs | 161 µs | 1.44 MiB | 30 |
|  | R2 | 47.1 µs | 39.9 µs – 55.8 µs | 71.3 µs | 1.13 MiB | 30 |
|  | B0 | 8.56 µs | 8.01 µs – 9.78 µs | 11.2 µs | 1.25 MiB | 30 |
|  | B1 | 9.03 µs | 7.60 µs – 11.2 µs | 13.8 µs | 1.25 MiB | 30 |
|  | B0n | 18.5 µs | 17.4 µs – 21.8 µs | 30.0 µs | 1.25 MiB | 30 |
| decode, 10 KB, 10 words | R0 | 140 µs | 124 µs – 155 µs | 184 µs | 1.50 MiB | 30 |
|  | R1 | 116 µs | 104 µs – 135 µs | 182 µs | 1.44 MiB | 30 |
|  | R2 | 53.7 µs | 49.8 µs – 63.2 µs | 90.8 µs | 1.13 MiB | 30 |
|  | B0 | 20.1 µs | 19.0 µs – 22.3 µs | 36.5 µs | 1.25 MiB | 30 |
|  | B1 | 30.7 µs | 25.3 µs – 32.6 µs | 41.6 µs | 1.25 MiB | 30 |
|  | B0n | 27.3 µs | 25.6 µs – 28.8 µs | 37.2 µs | 1.25 MiB | 30 |
| decode, 10 KB, 100 words | R0 | 238 µs | 223 µs – 274 µs | 330 µs | 1.50 MiB | 30 |
|  | R1 | 203 µs | 183 µs – 227 µs | 260 µs | 1.44 MiB | 30 |
|  | R2 | 143 µs | 127 µs – 153 µs | 183 µs | 1.13 MiB | 30 |
|  | B0 | 141 µs | 124 µs – 161 µs | 186 µs | 1.25 MiB | 30 |
|  | B1 | 140 µs | 127 µs – 170 µs | 225 µs | 1.25 MiB | 30 |
|  | B0n | 138 µs | 115 µs – 147 µs | 191 µs | 1.25 MiB | 30 |
| decode, 1 MB, 10 words | R0 | 14.1 ms | 12.3 ms – 14.8 ms | 15.1 ms | 3.44 MiB | 30 |
|  | R1 | 10.3 ms | 10.1 ms – 11.0 ms | 11.7 ms | 3.38 MiB | 30 |
|  | R2 | 5.40 ms | 5.02 ms – 5.61 ms | 6.12 ms | 3.06 MiB | 30 |
|  | B0 | 1.91 ms | 1.81 ms – 1.94 ms | 2.10 ms | 5.13 MiB | 30 |
|  | B1 | 2.35 ms | 2.27 ms – 2.44 ms | 2.63 ms | 5.13 MiB | 30 |
|  | B0n | 2.84 ms | 2.79 ms – 2.90 ms | 3.10 ms | 5.13 MiB | 30 |
| decode, 1 MB, 1,000 words | R0 | 15.4 ms | 14.8 ms – 15.8 ms | 16.3 ms | 3.63 MiB | 30 |
|  | R1 | 11.7 ms | 11.2 ms – 11.8 ms | 12.7 ms | 3.56 MiB | 30 |
|  | R2 | 6.24 ms | 5.94 ms – 6.49 ms | 6.92 ms | 3.31 MiB | 30 |
|  | B0 | 2.97 ms | 2.82 ms – 2.99 ms | 3.38 ms | 5.44 MiB | 30 |
|  | B1 | 3.47 ms | 3.36 ms – 3.63 ms | 4.08 ms | 5.44 MiB | 30 |
|  | B0n | 3.76 ms | 3.56 ms – 3.95 ms | 4.33 ms | 5.44 MiB | 30 |
| decode, 10 MB, 10 words | R0 | 142 ms | 135 ms – 146 ms | 147 ms | 21.3 MiB | 14 |
|  | R1 | 103 ms | 102 ms – 107 ms | 109 ms | 21.3 MiB | 14 |
|  | R2 | 50.2 ms | 46.1 ms – 52.9 ms | 53.3 ms | 20.9 MiB | 14 |
|  | B0 | 17.0 ms | 15.1 ms – 19.7 ms | 20.5 ms | 40.8 MiB | 14 |
|  | B1 | 20.9 ms | 18.8 ms – 21.8 ms | 23.4 ms | 40.8 MiB | 14 |
|  | B0n | 24.7 ms | 23.5 ms – 25.4 ms | 25.8 ms | 40.8 MiB | 14 |
| mask nothing, 10 KB, 10 words | R0 | 1.03 ms | 966 µs – 1.14 ms | 1.39 ms | 1.75 MiB | 30 |
|  | R1 | 695 µs | 625 µs – 759 µs | 1.04 ms | 1.69 MiB | 30 |
|  | R2 | 150 µs | 140 µs – 179 µs | 250 µs | 1.13 MiB | 30 |
|  | B0 | 40.6 µs | 36.4 µs – 47.4 µs | 58.5 µs | 1.38 MiB | 30 |
|  | B1 | 64.3 µs | 59.2 µs – 74.2 µs | 89.6 µs | 1.38 MiB | 30 |
|  | B0n | 592 µs | 553 µs – 644 µs | 781 µs | 1.38 MiB | 30 |
| mask nothing, 1 MB, 10 words | R0 | 7.37 ms | 6.93 ms – 7.63 ms | 7.99 ms | 3.69 MiB | 30 |
|  | R1 | 8.59 ms | 7.93 ms – 8.78 ms | 9.12 ms | 3.63 MiB | 30 |
|  | R2 | 7.41 ms | 7.14 ms – 7.99 ms | 8.25 ms | 4.06 MiB | 30 |
|  | B0 | 2.65 ms | 2.57 ms – 2.71 ms | 2.87 ms | 6.06 MiB | 30 |
|  | B1 | 3.63 ms | 3.48 ms – 3.69 ms | 3.93 ms | 6.06 MiB | 30 |
|  | B0n | 52.0 ms | 51.1 ms – 52.7 ms | 54.6 ms | 6.06 MiB | 30 |
| decode nothing, 10 KB, 10 words | R0 | 41.0 µs | 37.7 µs – 46.9 µs | 51.1 µs | 1.50 MiB | 30 |
|  | R1 | 42.3 µs | 39.0 µs – 44.1 µs | 55.3 µs | 1.44 MiB | 30 |
|  | R2 | 42.9 µs | 39.4 µs – 46.4 µs | 62.4 µs | 1.13 MiB | 30 |
|  | B0 | 6.20 µs | 5.80 µs – 6.78 µs | 9.27 µs | 1.25 MiB | 30 |
|  | B1 | 5.78 µs | 5.42 µs – 6.80 µs | 8.62 µs | 1.25 MiB | 30 |
|  | B0n | 15.2 µs | 14.7 µs – 15.8 µs | 18.8 µs | 1.25 MiB | 30 |
| decode nothing, 1 MB, 10 words | R0 | 4.38 ms | 4.26 ms – 4.44 ms | 4.69 ms | 2.44 MiB | 30 |
|  | R1 | 4.36 ms | 4.18 ms – 4.45 ms | 4.61 ms | 2.38 MiB | 30 |
|  | R2 | 4.31 ms | 4.15 ms – 4.46 ms | 4.67 ms | 2.06 MiB | 30 |
|  | B0 | 993 µs | 955 µs – 1.03 ms | 1.16 ms | 5.00 MiB | 30 |
|  | B1 | 974 µs | 962 µs – 1.00 ms | 1.09 ms | 5.00 MiB | 30 |
|  | B0n | 1.91 ms | 1.81 ms – 1.97 ms | 2.21 ms | 5.00 MiB | 30 |
| mask dense, 10 KB, 10 words | R0 | 1.50 ms | 1.42 ms – 1.67 ms | 2.13 ms | 1.75 MiB | 30 |
|  | R1 | 1.25 ms | 1.11 ms – 1.39 ms | 1.86 ms | 1.69 MiB | 30 |
|  | R2 | 281 µs | 252 µs – 298 µs | 452 µs | 1.13 MiB | 30 |
|  | B0 | 170 µs | 151 µs – 218 µs | 262 µs | 1.31 MiB | 30 |
|  | B1 | 214 µs | 204 µs – 229 µs | 288 µs | 1.31 MiB | 30 |
|  | B0n | 183 µs | 175 µs – 202 µs | 222 µs | 1.31 MiB | 30 |
| mask dense, 1 MB, 10 words | R0 | 50.1 ms | 48.8 ms – 54.0 ms | 60.2 ms | 4.69 MiB | 30 |
|  | R1 | 50.7 ms | 48.4 ms – 52.9 ms | 56.5 ms | 4.63 MiB | 30 |
|  | R2 | 16.9 ms | 16.4 ms – 17.2 ms | 19.2 ms | 4.06 MiB | 30 |
|  | B0 | 12.6 ms | 12.4 ms – 13.4 ms | 15.2 ms | 6.00 MiB | 30 |
|  | B1 | 15.8 ms | 15.0 ms – 16.4 ms | 17.6 ms | 6.00 MiB | 30 |
|  | B0n | 14.5 ms | 14.0 ms – 15.0 ms | 16.1 ms | 6.00 MiB | 30 |
| fields dense, 10 KB, 10 words | R0 | 1.76 ms | 1.65 ms – 1.89 ms | 2.31 ms | 1.75 MiB | 30 |
|  | R1 | 1.50 ms | 1.39 ms – 1.68 ms | 2.00 ms | 1.69 MiB | 30 |
|  | R2 | 422 µs | 389 µs – 494 µs | 626 µs | 1.13 MiB | 30 |
|  | B0 | 396 µs | 338 µs – 455 µs | 535 µs | 1.31 MiB | 30 |
|  | B1 | 457 µs | 416 µs – 500 µs | 671 µs | 1.31 MiB | 30 |
|  | B0n | 452 µs | 398 µs – 475 µs | 656 µs | 1.31 MiB | 30 |
| mask non-ASCII, 100 B, 10 words | R0 | 1.32 ms | 1.26 ms – 1.40 ms | 1.82 ms | 1.94 MiB | 30 |
|  | R1 | 827 µs | 736 µs – 998 µs | 1.21 ms | 1.88 MiB | 30 |
|  | R2 | 135 µs | 125 µs – 168 µs | 209 µs | 1.13 MiB | 30 |
|  | B0 | 33.1 µs | 29.4 µs – 34.7 µs | 48.3 µs | 1.31 MiB | 30 |
|  | B1 | 52.8 µs | 46.3 µs – 63.7 µs | 72.7 µs | 1.31 MiB | 30 |
|  | B0n | 40.5 µs | 38.7 µs – 44.2 µs | 60.7 µs | 1.31 MiB | 30 |
| mask non-ASCII, 10 KB, 10 words | R0 | 1.37 ms | 1.28 ms – 1.55 ms | 2.25 ms | 1.94 MiB | 30 |
|  | R1 | 1.07 ms | 931 µs – 1.22 ms | 1.42 ms | 1.88 MiB | 30 |
|  | R2 | 304 µs | 274 µs – 380 µs | 432 µs | 1.19 MiB | 30 |
|  | B0 | 200 µs | 168 µs – 217 µs | 283 µs | 1.38 MiB | 30 |
|  | B1 | 258 µs | 218 µs – 275 µs | 341 µs | 1.38 MiB | 30 |
|  | B0n | 307 µs | 282 µs – 336 µs | 403 µs | 1.38 MiB | 30 |
| mask non-ASCII, 1 MB, 10 words | R0 | 14.9 ms | 14.3 ms – 15.5 ms | 19.3 ms | 5.81 MiB | 30 |
|  | R1 | 13.8 ms | 13.4 ms – 15.0 ms | 18.4 ms | 5.75 MiB | 30 |
|  | R2 | 16.5 ms | 15.1 ms – 17.2 ms | 18.9 ms | 5.44 MiB | 30 |
|  | B0 | 17.1 ms | 15.9 ms – 18.3 ms | 22.7 ms | 4.94 MiB | 30 |
|  | B1 | 18.1 ms | 16.4 ms – 18.6 ms | 20.1 ms | 4.94 MiB | 30 |
|  | B0n | 28.9 ms | 27.7 ms – 29.8 ms | 33.7 ms | 4.94 MiB | 30 |
| fields non-ASCII, 10 KB, 10 words | R0 | 1.75 ms | 1.53 ms – 1.87 ms | 2.27 ms | 1.94 MiB | 30 |
|  | R1 | 1.20 ms | 1.08 ms – 1.30 ms | 1.80 ms | 1.88 MiB | 30 |
|  | R2 | 377 µs | 371 µs – 413 µs | 507 µs | 1.19 MiB | 30 |
|  | B0 | 292 µs | 265 µs – 308 µs | 420 µs | 1.38 MiB | 30 |
|  | B1 | 341 µs | 323 µs – 378 µs | 579 µs | 1.38 MiB | 30 |
|  | B0n | 429 µs | 403 µs – 453 µs | 563 µs | 1.38 MiB | 30 |
| decode non-ASCII, 10 KB, 10 words | R0 | 132 µs | 126 µs – 142 µs | 168 µs | 1.50 MiB | 30 |
|  | R1 | 126 µs | 109 µs – 140 µs | 191 µs | 1.44 MiB | 30 |
|  | R2 | 64.7 µs | 60.5 µs – 67.2 µs | 94.0 µs | 1.13 MiB | 30 |
|  | B0 | 67.1 µs | 64.2 µs – 71.5 µs | 102 µs | 1.19 MiB | 30 |
|  | B1 | 75.7 µs | 71.0 µs – 80.0 µs | 100 µs | 1.19 MiB | 30 |
|  | B0n | 70.3 µs | 66.4 µs – 72.5 µs | 85.6 µs | 1.19 MiB | 30 |
| mask with no list, 100 B, 0 words | R0 | 0.85 µs | 0.79 µs – 0.87 µs | 1.09 µs | 1.50 MiB | 30 |
|  | R1 | 0.78 µs | 0.75 µs – 0.86 µs | 1.21 µs | 1.44 MiB | 30 |
|  | R2 | 0.82 µs | 0.71 µs – 0.94 µs | 1.23 µs | 1.13 MiB | 30 |
|  | B0 | 0.81 µs | 0.77 µs – 0.99 µs | 1.54 µs | 1.19 MiB | 30 |
|  | B1 | 0.90 µs | 0.81 µs – 0.99 µs | 1.22 µs | 1.19 MiB | 30 |
|  | B0n | 0.87 µs | 0.78 µs – 0.96 µs | 1.16 µs | 1.19 MiB | 30 |
| mask with no list, 10 KB, 0 words | R0 | 38.7 µs | 34.3 µs – 44.5 µs | 53.2 µs | 1.50 MiB | 30 |
|  | R1 | 37.3 µs | 34.3 µs – 43.9 µs | 62.7 µs | 1.44 MiB | 30 |
|  | R2 | 38.7 µs | 35.2 µs – 46.8 µs | 58.5 µs | 1.13 MiB | 30 |
|  | B0 | 3.83 µs | 3.30 µs – 4.38 µs | 5.70 µs | 1.25 MiB | 30 |
|  | B1 | 3.84 µs | 3.18 µs – 4.76 µs | 6.48 µs | 1.25 MiB | 30 |
|  | B0n | 3.55 µs | 3.34 µs – 4.00 µs | 4.69 µs | 1.25 MiB | 30 |
| mask with no list, 1 MB, 0 words | R0 | 3.79 ms | 3.59 ms – 3.91 ms | 4.28 ms | 2.44 MiB | 30 |
|  | R1 | 3.71 ms | 3.59 ms – 3.87 ms | 4.04 ms | 2.38 MiB | 30 |
|  | R2 | 3.60 ms | 3.57 ms – 3.64 ms | 4.00 ms | 2.06 MiB | 30 |
|  | B0 | 815 µs | 803 µs – 842 µs | 932 µs | 5.00 MiB | 30 |
|  | B1 | 837 µs | 821 µs – 850 µs | 909 µs | 5.00 MiB | 30 |
|  | B0n | 825 µs | 813 µs – 833 µs | 899 µs | 5.00 MiB | 30 |
| decode no field, 6 B, 1 word | R0 | 1.26 µs | 1.19 µs – 1.36 µs | 1.76 µs | 1.50 MiB | 30 |
|  | R1 | 1.16 µs | 1.08 µs – 1.33 µs | 1.65 µs | 1.44 MiB | 30 |
|  | R2 | 1.19 µs | 1.09 µs – 1.31 µs | 1.56 µs | 1.13 MiB | 30 |
|  | B0 | 2.29 µs | 2.14 µs – 2.67 µs | 3.60 µs | 1.19 MiB | 30 |
|  | B1 | 2.58 µs | 2.37 µs – 2.72 µs | 2.99 µs | 1.19 MiB | 30 |
|  | B0n | 2.07 µs | 1.94 µs – 2.16 µs | 2.74 µs | 1.19 MiB | 30 |
| decode no field, 6 B, 10 words | R0 | 7.20 µs | 6.18 µs – 8.76 µs | 10.5 µs | 1.50 MiB | 30 |
|  | R1 | 6.60 µs | 5.98 µs – 7.56 µs | 10.1 µs | 1.44 MiB | 30 |
|  | R2 | 6.57 µs | 6.23 µs – 7.33 µs | 9.58 µs | 1.13 MiB | 30 |
|  | B0 | 10.8 µs | 9.08 µs – 12.1 µs | 15.1 µs | 1.19 MiB | 30 |
|  | B1 | 12.2 µs | 10.3 µs – 14.0 µs | 17.8 µs | 1.19 MiB | 30 |
|  | B0n | 9.08 µs | 8.17 µs – 9.84 µs | 13.3 µs | 1.19 MiB | 30 |
| decode no field, 6 B, 100 words | R0 | 63.5 µs | 57.7 µs – 67.4 µs | 85.7 µs | 1.50 MiB | 30 |
|  | R1 | 58.3 µs | 49.1 µs – 61.2 µs | 85.0 µs | 1.44 MiB | 30 |
|  | R2 | 55.6 µs | 53.1 µs – 60.3 µs | 79.2 µs | 1.13 MiB | 30 |
|  | B0 | 88.7 µs | 86.1 µs – 95.2 µs | 137 µs | 1.19 MiB | 30 |
|  | B1 | 116 µs | 106 µs – 124 µs | 153 µs | 1.19 MiB | 30 |
|  | B0n | 85.3 µs | 82.8 µs – 89.2 µs | 109 µs | 1.19 MiB | 30 |
| decode no field, 6 B, 1,000 words | R0 | 819 µs | 741 µs – 841 µs | 1.13 ms | 1.56 MiB | 30 |
|  | R1 | 778 µs | 631 µs – 856 µs | 1.18 ms | 1.50 MiB | 30 |
|  | R2 | 699 µs | 619 µs – 803 µs | 1.07 ms | 1.19 MiB | 30 |
|  | B0 | 1.16 ms | 986 µs – 1.25 ms | 1.83 ms | 1.38 MiB | 30 |
|  | B1 | 1.32 ms | 1.22 ms – 1.64 ms | 2.11 ms | 1.38 MiB | 30 |
|  | B0n | 1.11 ms | 968 µs – 1.24 ms | 1.63 ms | 1.38 MiB | 30 |
| mask one byte, 1 B, 1 word | R0 | 258 µs | 238 µs – 282 µs | 327 µs | 1.50 MiB | 30 |
|  | R1 | 199 µs | 181 µs – 233 µs | 294 µs | 1.44 MiB | 30 |
|  | R2 | 22.5 µs | 20.9 µs – 31.3 µs | 41.5 µs | 1.13 MiB | 30 |
|  | B0 | 4.16 µs | 3.84 µs – 4.81 µs | 7.16 µs | 1.19 MiB | 30 |
|  | B1 | 5.87 µs | 4.94 µs – 6.25 µs | 8.48 µs | 1.19 MiB | 30 |
|  | B0n | 4.92 µs | 4.62 µs – 5.53 µs | 6.71 µs | 1.19 MiB | 30 |
| mask one byte, 1 B, 10 words | R0 | 869 µs | 746 µs – 984 µs | 1.15 ms | 1.75 MiB | 30 |
|  | R1 | 500 µs | 456 µs – 542 µs | 795 µs | 1.69 MiB | 30 |
|  | R2 | 73.0 µs | 61.4 µs – 87.4 µs | 109 µs | 1.13 MiB | 30 |
|  | B0 | 16.8 µs | 15.5 µs – 19.5 µs | 28.2 µs | 1.25 MiB | 30 |
|  | B1 | 33.8 µs | 28.7 µs – 37.4 µs | 40.7 µs | 1.25 MiB | 30 |
|  | B0n | 21.5 µs | 20.0 µs – 23.0 µs | 27.6 µs | 1.25 MiB | 30 |
| mask one byte, 1 B, 100 words | R0 | 2.28 ms | 1.97 ms – 2.42 ms | 2.84 ms | 1.94 MiB | 30 |
|  | R1 | 1.59 ms | 1.47 ms – 1.79 ms | 2.38 ms | 1.88 MiB | 30 |
|  | R2 | 691 µs | 642 µs – 769 µs | 1.08 ms | 1.31 MiB | 30 |
|  | B0 | 199 µs | 174 µs – 246 µs | 329 µs | 2.25 MiB | 30 |
|  | B1 | 327 µs | 285 µs – 376 µs | 482 µs | 2.25 MiB | 30 |
|  | B0n | 244 µs | 229 µs – 280 µs | 368 µs | 2.25 MiB | 30 |
| mask one byte, 1 B, 1,000 words | R0 | 12.2 ms | 11.4 ms – 12.6 ms | 13.2 ms | 5.38 MiB | 30 |
|  | R1 | 10.5 ms | 10.1 ms – 11.1 ms | 11.7 ms | 5.31 MiB | 30 |
|  | R2 | 2.16 ms | 2.05 ms – 2.52 ms | 3.03 ms | 1.56 MiB | 30 |
|  | B0 | 3.83 ms | 3.66 ms – 4.09 ms | 5.17 ms | 5.63 MiB | 30 |
|  | B1 | 4.54 ms | 3.96 ms – 5.02 ms | 5.98 ms | 5.63 MiB | 30 |
|  | B0n | 3.89 ms | 3.76 ms – 3.99 ms | 4.75 ms | 5.63 MiB | 30 |
| mask one byte, one word in many spellings, 1 B, 1,000 words | R0 | 899 µs | 787 µs – 912 µs | 1.06 ms | 1.50 MiB | 30 |
|  | R1 | 698 µs | 607 µs – 788 µs | 1.01 ms | 1.44 MiB | 30 |
|  | R2 | 362 µs | 308 µs – 443 µs | 541 µs | 1.13 MiB | 30 |
|  | B0 | 331 µs | 290 µs – 350 µs | 473 µs | 1.25 MiB | 30 |
|  | B1 | 342 µs | 303 µs – 403 µs | 510 µs | 1.25 MiB | 30 |
|  | B0n | 311 µs | 287 µs – 359 µs | 485 µs | 1.25 MiB | 30 |

</details>

<!-- to here -->
