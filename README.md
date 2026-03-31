# TTS Say

A macOS desktop app for text-to-speech with audio effects. Wraps the native `say` command with a clean UI and adds FFmpeg-powered post-processing.

## Features

- **All macOS voices** — browse by language, preview sample text
- **Text input** — type, paste, or drag-and-drop a `.txt` file
- **Speech rate** — 50–500 words per minute
- **Audio effects** (via bundled FFmpeg):
  - **Speed** — 0.25x to 3x without pitch change
  - **Pitch** — 0.5x to 2x without speed change
  - **Loop** — repeat audio to fill a target duration (up to 300s)
- **Export** — save as MP3, M4A, WAV, AIFF, or OGG
- **Play / Stop** — instant preview with one click
- **Self-contained** — FFmpeg is bundled, nothing extra to install

## Install

Download the latest `.dmg` from [Releases](../../releases), open it, and drag **TTS Say** to Applications.

On first launch, macOS may warn about an unidentified developer. Right-click the app and choose **Open**, then click **Open** in the dialog. You only need to do this once.

If macOS says the app is "damaged," run this in Terminal:

```bash
xattr -cr /Applications/TTS\ Say.app
```

## Development

Requires Node.js 18+.

```bash
# Install dependencies
npm install

# Run in dev mode
npm start

# Build the .app and .dmg
npm run dist
```

The built DMG lands in `dist/`.

### Bundling FFmpeg

The build includes a self-contained FFmpeg bundle (`ffmpeg-bundle/`) with all required dylibs. To regenerate it from your local Homebrew install:

```bash
brew install ffmpeg dylibbundler
rm -rf ffmpeg-bundle && mkdir -p ffmpeg-bundle/lib
cp /opt/homebrew/bin/ffmpeg ffmpeg-bundle/ffmpeg
dylibbundler -od -b -x ffmpeg-bundle/ffmpeg -d ffmpeg-bundle/lib/ -p @executable_path/lib/
```

## How it works

1. Text is synthesized to AIFF using the macOS `say` command
2. If any effects are applied, the AIFF is processed through FFmpeg (`atempo` for speed, `rubberband` for pitch, `-stream_loop` for looping)
3. The result is played back with `afplay` or exported to the chosen format

## Tech stack

- [Electron](https://www.electronjs.org/) — app shell
- [macOS `say`](https://ss64.com/mac/say.html) — speech synthesis
- [FFmpeg](https://ffmpeg.org/) — audio effects and format conversion (bundled)

## License

MIT

## Author

R3D347HR4Y
