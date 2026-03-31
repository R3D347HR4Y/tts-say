const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const { spawn } = require('child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const TMP = path.join(os.tmpdir(), 'tts-say');
let win, ffmpegPath;
const active = new Set();

app.whenReady().then(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  ffmpegPath = findFfmpeg();

  win = new BrowserWindow({
    width: 660,
    height: 780,
    minWidth: 480,
    minHeight: 620,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 15, y: 15 },
    backgroundColor: '#111118',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile('index.html');
  win.once('ready-to-show', () => win.show());
});

app.on('window-all-closed', () => {
  killActive();
  cleanTmp();
  app.quit();
});

// ── Helpers ────────────────────────────────────────────────────

function findFfmpeg() {
  const candidates = [
    // Bundled inside the app
    path.join(process.resourcesPath || '', 'ffmpeg-bundle', 'ffmpeg'),
    // Common macOS install locations
    '/opt/homebrew/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    '/usr/bin/ffmpeg',
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p) && fs.statSync(p).isFile()) return p; } catch {}
  }
  return null;
}

function tmpFile(ext) {
  return path.join(TMP, `tts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);
}

function cleanTmp() {
  try {
    for (const f of fs.readdirSync(TMP)) {
      try { fs.unlinkSync(path.join(TMP, f)); } catch {}
    }
  } catch {}
}

function killActive() {
  for (const p of active) try { p.kill(); } catch {}
  active.clear();
}

function tracked(cmd, args, stdinData) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    active.add(p);
    let stderr = '';
    p.stderr?.on('data', d => (stderr += d));
    p.on('close', code => {
      active.delete(p);
      code === 0 ? resolve() : reject(new Error(stderr.trim() || `${cmd} exited ${code}`));
    });
    p.on('error', err => {
      active.delete(p);
      reject(err);
    });
    if (stdinData != null) {
      p.stdin.write(stdinData);
      p.stdin.end();
    }
  });
}

// ── Core logic ─────────────────────────────────────────────────

async function getVoices() {
  return new Promise((resolve, reject) => {
    const p = spawn('say', ['-v', '?']);
    let out = '';
    p.stdout.on('data', d => (out += d));
    p.on('close', () => {
      const voices = [];
      for (const line of out.split('\n')) {
        const m = line.match(/^(.+?)\s{2,}(\S+)\s+#\s+(.*)$/);
        if (m) voices.push({ name: m[1].trim(), locale: m[2], sample: m[3] });
      }
      resolve(voices);
    });
    p.on('error', reject);
  });
}

async function generateSpeech(text, voice, rate) {
  const out = tmpFile('aiff');
  await tracked('say', ['-v', voice, '-r', String(rate), '-o', out, '-f', '-'], text);
  return out;
}

function buildFilters(speed, pitch) {
  const f = [];
  if (Math.abs(speed - 1) > 0.01) {
    let s = speed;
    while (s < 0.5) { f.push('atempo=0.5'); s /= 0.5; }
    while (s > 100) { f.push('atempo=100'); s /= 100; }
    f.push(`atempo=${s}`);
  }
  if (Math.abs(pitch - 1) > 0.01) f.push(`rubberband=pitch=${pitch}`);
  return f;
}

async function processAudio(input, output, { speed = 1, pitch = 1, loopDuration = 0, format = 'mp3' } = {}) {
  const args = [];
  if (loopDuration > 0) args.push('-stream_loop', '-1');
  args.push('-i', input);
  if (loopDuration > 0) args.push('-t', String(loopDuration));

  const filters = buildFilters(speed, pitch);
  if (filters.length) args.push('-af', filters.join(','));

  switch (format) {
    case 'mp3':  args.push('-codec:a', 'libmp3lame', '-q:a', '2'); break;
    case 'm4a':  args.push('-codec:a', 'aac', '-b:a', '192k'); break;
    case 'wav':  args.push('-codec:a', 'pcm_s16le'); break;
    case 'ogg':  args.push('-codec:a', 'libvorbis', '-q:a', '6'); break;
    case 'aiff': args.push('-codec:a', 'pcm_s16be'); break;
  }

  args.push('-y', output);
  await tracked(ffmpegPath, args);
}

// ── IPC handlers ───────────────────────────────────────────────

ipcMain.handle('get-init-data', async () => ({
  voices: await getVoices(),
  ffmpegAvailable: !!ffmpegPath,
}));

ipcMain.handle('speak', async (_, opts) => {
  killActive();
  cleanTmp();
  const { text, voice, rate, speed, pitch, loopDuration } = opts;

  const aiff = await generateSpeech(text, voice, rate);
  const needsFx = ffmpegPath && (Math.abs(speed - 1) > 0.01 || Math.abs(pitch - 1) > 0.01 || loopDuration > 0);
  let toPlay = aiff;

  if (needsFx) {
    toPlay = tmpFile('wav');
    await processAudio(aiff, toPlay, { speed, pitch, loopDuration, format: 'wav' });
  }

  await tracked('afplay', [toPlay]);
});

ipcMain.handle('stop', () => killActive());

ipcMain.handle('save', async (_, opts) => {
  const { text, voice, rate, speed, pitch, loopDuration, format } = opts;
  const slug = text.split(/\s+/).slice(0, 4).join('_').replace(/[^a-zA-Z0-9_-]/g, '') || 'speech';

  const { filePath } = await dialog.showSaveDialog(win, {
    defaultPath: `${slug}.${format}`,
    filters: [{ name: `${format.toUpperCase()} Audio`, extensions: [format] }],
  });
  if (!filePath) return { cancelled: true };

  killActive();
  cleanTmp();
  const aiff = await generateSpeech(text, voice, rate);
  const needsFx = Math.abs(speed - 1) > 0.01 || Math.abs(pitch - 1) > 0.01 || loopDuration > 0 || format !== 'aiff';

  if (ffmpegPath && needsFx) {
    await processAudio(aiff, filePath, { speed, pitch, loopDuration, format });
  } else {
    fs.copyFileSync(aiff, filePath);
  }

  return { filePath };
});

ipcMain.handle('read-file', async () => {
  const { filePaths } = await dialog.showOpenDialog(win, {
    filters: [{ name: 'Text Files', extensions: ['txt', 'md', 'text'] }],
    properties: ['openFile'],
  });
  if (!filePaths?.length) return null;
  return fs.readFileSync(filePaths[0], 'utf-8');
});
