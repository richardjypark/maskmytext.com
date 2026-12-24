# Mask My Text

[![Build, Test, and Deploy](https://github.com/richardjypark/maskmytext.com/actions/workflows/deploy.yml/badge.svg?branch=master)](https://github.com/richardjypark/maskmytext.com/actions/workflows/deploy.yml)

A privacy-focused text masking tool that works entirely in your browser. Uses WebAssembly and [Blood](https://github.com/anomalyco/blood).

![Mask My Text](maskmytext.gif)

The page needs Chrome 97, Firefox 102 or Safari 16.4, or a newer version.

## Development Setup

1. **Install the tools:**

   - Blood 0.0.19, the version that `blood/package.blood` names. It runs on Linux, and on Macs with Apple Silicon and macOS 15 or newer.

     ```bash
     curl -fsSLO https://raw.githubusercontent.com/anomalyco/blood/v0.0.19/tools/install/install.sh
     sh install.sh --version 0.0.19
     export PATH="$HOME/.blood/bin:$PATH"
     ```

   - Clang 19 or newer, with LLD. Ubuntu 24.04 has an older one by default:

     ```bash
     sudo apt install clang-20 lld-20
     export PATH="/usr/lib/llvm-20/bin:$PATH"
     ```

   - Node.js 24 and pnpm 10.

2. **Clone the repository:**

   ```bash
   git clone https://github.com/richardjypark/maskmytext.com.git
   cd maskmytext.com
   ```

3. **Install dependencies:**

   ```bash
   cd www
   pnpm install
   ```

4. **Run the project:**

   ```bash
   pnpm run dev
   ```

[diagram.md](diagram.md) shows how the parts fit together.

## Testing

This builds the text core and runs all the tests:

```bash
cd www
pnpm test
```

After `pnpm run wasm:build`, each part can also run by itself:

- `pnpm run test:core` tests the text core. It also checks that the core still gives the outputs recorded in `parity/`.
- `pnpm run test:unit` runs the frontend unit tests.
- `pnpm run test:e2e` runs the Playwright tests in Chromium.

The deployment workflow also runs the Playwright tests in Firefox and WebKit, including every output recorded in `parity/`. And it runs the text core's tests with checks for memory errors (`--asan`) and undefined behavior (`--ubsan`), once as they are and once with more random input:

```bash
cd blood
blood test . --release --asan
blood test . --release --asan --seeds 2000
```

## Deployment

The application is automatically built, tested, and deployed to **GitHub Pages** whenever the `master` branch is updated. The workflow responsible for this lives at `.github/workflows/deploy.yml`.

### Quick deploy

1. Make sure all tests pass locally (`pnpm test` inside `www`).
2. Commit your changes and push (or merge a pull-request) to `master`.
3. Watch the **Actions → Build, Test, and Deploy** workflow – it will:
   - Check out the repository and install Blood, after checking its SHA-256 hash
   - Build and test the text core
   - Build the production bundle and test it in three browsers
   - Publish the `www/dist` folder that it tested to GitHub Pages
4. When the workflow finishes successfully your changes will be live at **https://maskmytext.com** (or the GitHub Pages URL for forks).

### Manual redeploy

Need to redeploy without new commits? Open **Actions → Build, Test, and Deploy → Run workflow** to trigger the pipeline manually (enabled by the `workflow_dispatch` event).

### Roll back

Revert what caused the problem, and push to `master`:

```bash
git revert <commit>          # for a merge commit: git revert -m 1 <commit>
git push
```

To go back to the Rust text core, revert the merge that brought in Blood. That also restores the workflow that builds the Rust core. Browsers switch to the deployed version on the next visit, and people's word lists work with every version. Their obfuscated texts may not: versions from before the numbers of the fields were saved (`www/src/state/word-list.js`) number the words by length, and drop the saved numbers as soon as the page opens. From then on, newer texts can decode to the wrong names, also after going forward again.

### Upgrade Blood

Blood is pre-alpha. Every release can change the language, and only the latest one gets fixes. The workflow shows a warning when there is a newer one. To move to it:

1. Read `UPGRADE.md` in the [new release](https://github.com/anomalyco/blood/releases).
2. Change `toolchain` in `blood/package.blood`. In `.github/workflows/deploy.yml`, change `BLOOD_SHA256` to the hash that `SHA256SUMS.txt` in the release gives for the `linux-x86_64` archive.
3. Install the new version, and run `blood pkg update` in `blood/`.
4. Run all the tests, including those with memory checks.

If `parity/check.mjs` fails, the text core now hides something else than before. When that is right, for example because Blood knows a newer version of Unicode, add `--accept` to its command and review what changes in `parity/changes.jsonl`.

## License

MIT
