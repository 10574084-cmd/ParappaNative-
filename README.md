# PaRappa Native

An independent experiment to rebuild a rhythm-game runtime for modern browsers using native web technologies — **not an emulator**.

**Current status:** the repository now has a deployable browser prototype, not a complete PaRappa the Rapper port. It demonstrates the initial web runtime: Canvas 2D rendering, Web Audio timing, keyboard/pad input, a test chart, scoring and a small cheats panel.

## Run on GitHub Pages

The workflow at `.github/workflows/pages.yml` deploys the repository root whenever code is pushed to `main`, or when manually started from the Actions tab.

In repository settings, open **Pages** and set **Source** to **GitHub Actions**. The first GitHub Actions deployment completed successfully on December 3, 2026. The site is published at:

`https://10574084-cmd.github.io/ParappaNative-/`

## Controls

- `A`, `S`, `D`, `F` — hit the prompted input.
- Arrow keys — alternate keyboard controls.
- Gamepad — face buttons or D-pad (standard browser mapping).
- On touch devices, use the four on-screen buttons.
- **Asset Lab** — inspect a local uncompressed `.TIM` image or extracted `.INT` resource file in the browser; files are not uploaded.
- **Disc Browser** — index the directory structure of a local raw BIN or ISO by reading only metadata and directory sectors. It never embeds the disc image in Pages or uploads it.

Audio begins after pressing Start because browsers require a user gesture before audio playback.

## Prototype cheats

- **Always COOL** — gives every registered hit the top timing rating.
- **Unlock all test levels** — opens all prototype charts.
- **Practice mode** — misses do not break the combo.
- **Score multiplier** — changes the score earned by future hits.
- **Starting score** — sets the score at the beginning of the next test session.

These settings affect only this browser prototype.

## Why this is not the complete game yet

The public [PaRappaSource decompilation](https://github.com/cuckydev/PaRappaSource) is PlayStation-oriented C code. Its build instructions require disc data extracted from a user's own copy. The repository links PS1 system libraries and contains hard-coded overlay entry points for multiple scenes; most scene implementations are not present in its checked-in source tree. It therefore cannot simply be compiled into a web page.

See [PORTING_STATUS.md](./PORTING_STATUS.md) for milestones, [docs/REVERSE_ENGINEERING.md](./docs/REVERSE_ENGINEERING.md) for the source-code findings, and [docs/CHART_FORMAT.md](./docs/CHART_FORMAT.md) for the prototype chart schema. The [TIM decoder notes](./docs/TIM_DECODER.md) describe the local image previewer and its limits. [Disc image notes](./docs/DISC_IMAGE.md) describe supported sector layouts and directory indexing.

## Asset policy

This public repository is for original browser code and assets that can be redistributed. Do not place a commercial disc image, extracted soundtrack, videos, character art or other protected game assets in the Pages build. Keep any privately held reference data out of the public deploy.

## Technology

- HTML
- CSS
- JavaScript modules
- Canvas 2D
- Web Audio API
- Local TIM decoding and INT resource indexing
- Local BIN/ISO directory indexing
- GitHub Actions + GitHub Pages
