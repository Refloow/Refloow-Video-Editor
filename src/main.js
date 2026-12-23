// main.js

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const fs = require('fs');

if (!app) {
    console.error("This script must be run through the Electron runtime.");
    console.error("Please run the app using 'npm start' from your project directory.");
    process.exit(1);
}

let mainWindow = null;
let splashWindow = null;
let ffmpegPath;
let ffprobePath;
let ffplayPath;
let supportedXfadesCache = null;
let renderCapabilitiesCache = null;
let activeRenderProcess = null;
let isRenderCancelled = false;
let isProjectDirtyState = false;
let isForceClosing = false;

const DEFAULT_APP_SETTINGS = {
    autosaveIntervalMin: 5,
    defaultExportDir: '',
    defaultTextDuration: 4,
    defaultImageDuration: 4,
    defaultTransitionDuration: 0.75,
    defaultSnapEnabled: true,
    snapThresholdPx: 10,
    enableThumbnails: true,
    enableWaveforms: true,
    frameStepFps: 30,
    rememberRenderSettings: true,
    openFolderAfterRender: false,
    lastRenderSettings: null
};

function getSettingsPath() {
    return path.join(app.getPath('userData'), 'app-settings.json');
}

function loadAppSettings() {
    try {
        const raw = fs.readFileSync(getSettingsPath(), 'utf-8');
        return { ...DEFAULT_APP_SETTINGS, ...JSON.parse(raw) };
    } catch {
        return { ...DEFAULT_APP_SETTINGS };
    }
}

function saveAppSettings(patch) {
    const merged = { ...loadAppSettings(), ...patch };
    try {
        fs.writeFileSync(getSettingsPath(), JSON.stringify(merged, null, 2), 'utf-8');
    } catch (err) {
        console.error('Failed to save app settings:', err.message);
    }
    return merged;
}

function getAutosavePath() {
    return path.join(app.getPath('userData'), 'autosave-recovery.rve');
}

function clearAutosaveFile() {
    try {
        const p = getAutosavePath();
        if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch (err) {
        console.warn('Could not remove autosave file:', err.message);
    }
}

function getUserLibraryPath() {
    return path.join(app.getPath('userData'), 'user-library.json');
}

function loadUserLibrary() {
    try {
        const p = getUserLibraryPath();
        if (!fs.existsSync(p)) return [];
        const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
        if (!Array.isArray(parsed)) return [];
        return parsed.map((item) => ({
            ...item,
            exists: Boolean(item.path && fs.existsSync(item.path))
        }));
    } catch (err) {
        console.warn('Failed to load user library:', err.message);
        return [];
    }
}

function saveUserLibrary(items) {
    try {
        const sanitized = (Array.isArray(items) ? items : []).map(({ exists, ...rest }) => rest);
        fs.writeFileSync(getUserLibraryPath(), JSON.stringify(sanitized, null, 2), 'utf-8');
        return { success: true };
    } catch (err) {
        console.error('Failed to save user library:', err.message);
        return { success: false, message: err.message };
    }
}

function getSupportedXfades() {
    if (supportedXfadesCache) return Promise.resolve(supportedXfadesCache);
    return new Promise((resolve) => {
        const proc = spawn(ffmpegPath, ['-hide_banner', '-h', 'filter=xfade']);
        let out = '';
        proc.stdout.on('data', (d) => { out += d.toString(); });
        proc.stderr.on('data', (d) => { out += d.toString(); });
        proc.on('close', () => {
            supportedXfadesCache = out;
            resolve(out);
        });
        proc.on('error', () => {
            supportedXfadesCache = '';
            resolve('');
        });
    });
}

function getMediaProperties(filePath) {
    return new Promise((resolve, reject) => {
        const args = [
            '-v', 'error',
            '-show_entries', 'stream=codec_type,width,height,duration',
            '-show_entries', 'format=duration',
            '-of', 'json',
            filePath
        ];

        let jsonData = '';
        const ffprobeProcess = spawn(ffprobePath, args);

        ffprobeProcess.stdout.on('data', (data) => { jsonData += data.toString(); });
        ffprobeProcess.stderr.on('data', (data) => { console.error(`ffprobe stderr: ${data}`); });

        ffprobeProcess.on('close', (code) => {
            if (code !== 0) return reject(new Error(`ffprobe exited with code ${code} for file ${filePath}`));
            try {
                const parsedData = JSON.parse(jsonData);
                const streams = parsedData.streams || [];
                const videoStream = streams.find((s) => s.codec_type === 'video');
                const audioStream = streams.find((s) => s.codec_type === 'audio');
                const duration = parseFloat(videoStream?.duration || parsedData.format?.duration || 0);
                resolve({
                    width: videoStream ? videoStream.width : 1920,
                    height: videoStream ? videoStream.height : 1080,
                    duration: Number.isFinite(duration) ? duration : 0,
                    hasAudio: Boolean(audioStream)
                });
            } catch (e) {
                reject(new Error(`Failed to parse ffprobe output for ${filePath}. Error: ${e.message}`));
            }
        });

        ffprobeProcess.on('error', (err) => {
            reject(new Error(`Failed to start ffprobe process for ${filePath}. Error: ${err.message}`));
        });
    });
}

function createWindow() {
    const iconPath = path.join(__dirname, 'img', 'icon.ico');
    const splashPath = path.join(__dirname, 'splash.html');
    const hasSplash = fs.existsSync(splashPath);

    if (hasSplash) {
        splashWindow = new BrowserWindow({
            width: 450,
            height: 350,
            frame: false,
            transparent: true,
            alwaysOnTop: true,
            center: true,
            show: false,
            skipTaskbar: true,
            icon: iconPath,
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: true
            }
        });

        splashWindow.setAlwaysOnTop(true, 'screen-saver');
        splashWindow.setVisibleOnAllWorkspaces(true);
        splashWindow.loadFile(splashPath);
        splashWindow.once('ready-to-show', () => {
            if (splashWindow && !splashWindow.isDestroyed()) splashWindow.show();
        });
    }

    mainWindow = new BrowserWindow({
        width: 1280,
        height: 720,
        show: false,
        frame: false,
        backgroundColor: '#1f2937',
        icon: iconPath,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
        autoHideMenuBar: true,
    });

    mainWindow.loadFile('index.html');

    mainWindow.webContents.once('did-finish-load', () => {
        const revealDelay = hasSplash ? 900 : 50;
        setTimeout(() => {
            if (splashWindow && !splashWindow.isDestroyed()) {
                splashWindow.close();
                splashWindow = null;
            }
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.show();
                mainWindow.focus();
            }
        }, revealDelay);
    });

    mainWindow.on('close', (event) => {
        if (isForceClosing) return;

        if (activeRenderProcess && !activeRenderProcess.killed) {
            event.preventDefault();
            const choice = dialog.showMessageBoxSync(mainWindow, {
                type: 'warning',
                title: 'Render in Progress',
                message: 'A video is currently being exported.',
                detail: 'Closing now will cancel the export and delete the incomplete video file.',
                buttons: ['Cancel Render & Close', 'Keep Rendering'],
                defaultId: 1,
                cancelId: 1
            });
            if (choice === 0) {
                isRenderCancelled = true;
                try { activeRenderProcess.kill(); } catch (_) { /* ignore */ }
                activeRenderProcess = null;
                clearAutosaveFile();
                isForceClosing = true;
                mainWindow.close();
            }
            return;
        }

        if (isProjectDirtyState) {
            event.preventDefault();
            const choice = dialog.showMessageBoxSync(mainWindow, {
                type: 'warning',
                title: 'Unsaved Changes',
                message: 'Do you want to save changes to your project before closing?',
                detail: 'Your unsaved edits will be lost if you close without saving.',
                buttons: ['Save', "Don't Save", 'Cancel'],
                defaultId: 0,
                cancelId: 2
            });

            if (choice === 0) {
                mainWindow.webContents.send('project:request-save-and-close');
            } else if (choice === 1) {
                clearAutosaveFile();
                isForceClosing = true;
                mainWindow.close();
            }
            return;
        }

        // Clean close with no unsaved edits — remove recovery snapshot
        clearAutosaveFile();
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
        isForceClosing = false;
        isProjectDirtyState = false;
        if (activeRenderProcess && !activeRenderProcess.killed) {
            isRenderCancelled = true;
            try { activeRenderProcess.kill(); } catch (_) { /* ignore */ }
            activeRenderProcess = null;
        }
        if (splashWindow && !splashWindow.isDestroyed()) {
            splashWindow.close();
            splashWindow = null;
        }
    });
}

app.whenReady().then(() => {
    const isDev = !app.isPackaged;
    const ffmpegExecutable = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    const ffprobeExecutable = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
    const ffplayExecutable = process.platform === 'win32' ? 'ffplay.exe' : 'ffplay';

    if (isDev) {
        ffmpegPath = path.join(__dirname, 'resources', ffmpegExecutable);
        ffprobePath = path.join(__dirname, 'resources', ffprobeExecutable);
        ffplayPath = path.join(__dirname, 'resources', ffplayExecutable);
    } else {
        const unpackedResourcesPath = path.join(process.resourcesPath, 'app.asar.unpacked', 'resources');

        if (!fs.existsSync(unpackedResourcesPath)) {
            console.error(`Error: Unpacked resources path not found: ${unpackedResourcesPath}`);
            dialog.showErrorBox('Initialization Error', `Required media tools not found. Please ensure the app is correctly installed. Path: ${unpackedResourcesPath}`);
            app.quit();
            return;
        }

        ffmpegPath = path.join(unpackedResourcesPath, ffmpegExecutable);
        ffprobePath = path.join(unpackedResourcesPath, ffprobeExecutable);
        ffplayPath = path.join(unpackedResourcesPath, ffplayExecutable);

        if (!fs.existsSync(ffmpegPath)) console.error(`FFmpeg not found at: ${ffmpegPath}`);
        if (!fs.existsSync(ffprobePath)) console.error(`FFprobe not found at: ${ffprobePath}`);
        if (!fs.existsSync(ffplayPath)) console.error(`FFplay not found at: ${ffplayPath}`);
    }

    createWindow();
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

// Import Videos, Audio, and Images
ipcMain.handle('dialog:openFile', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters: [
            { name: 'All Supported Media', extensions: ['mkv', 'avi', 'mp4', 'mov', 'webm', 'mp3', 'wav', 'aac', 'm4a', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] },
            { name: 'Video Files', extensions: ['mkv', 'avi', 'mp4', 'mov', 'webm'] },
            { name: 'Audio Files', extensions: ['mp3', 'wav', 'aac', 'm4a'] },
            { name: 'Image Files', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }
        ]
    });
    return canceled ? [] : filePaths;
});

// ==========================================
// PROJECT SAVE / OPEN HANDLERS (.rve)
// ==========================================
ipcMain.handle('project:save', async (_event, { projectData, existingPath }) => {
    try {
        let targetPath = existingPath;
        if (!targetPath) {
            const { canceled, filePath } = await dialog.showSaveDialog({
                title: 'Save Refloow Project',
                defaultPath: `project-${Date.now()}.rve`,
                filters: [{ name: 'Refloow Video Project', extensions: ['rve'] }]
            });
            if (canceled || !filePath) return { success: false, canceled: true };
            targetPath = filePath;
        }
        fs.writeFileSync(targetPath, JSON.stringify(projectData, null, 2), 'utf-8');
        return { success: true, filePath: targetPath };
    } catch (err) {
        return { success: false, message: err.message };
    }
});

ipcMain.handle('project:saveAs', async (_event, { projectData }) => {
    try {
        const { canceled, filePath } = await dialog.showSaveDialog({
            title: 'Save Refloow Project As',
            defaultPath: `project-${Date.now()}.rve`,
            filters: [{ name: 'Refloow Video Project', extensions: ['rve'] }]
        });
        if (canceled || !filePath) return { success: false, canceled: true };
        fs.writeFileSync(filePath, JSON.stringify(projectData, null, 2), 'utf-8');
        return { success: true, filePath };
    } catch (err) {
        return { success: false, message: err.message };
    }
});

ipcMain.handle('project:open', async () => {
    try {
        const { canceled, filePaths } = await dialog.showOpenDialog({
            title: 'Open Refloow Project',
            properties: ['openFile'],
            filters: [{ name: 'Refloow Video Project', extensions: ['rve'] }]
        });
        if (canceled || !filePaths || filePaths.length === 0) return { success: false, canceled: true };

        const filePath = filePaths[0];
        const raw = fs.readFileSync(filePath, 'utf-8');
        const projectData = JSON.parse(raw);

        // Verify referenced files exist on disk
        const missingFiles = [];
        const checked = new Set();
        const checkPath = (p) => {
            if (!p || checked.has(p)) return;
            checked.add(p);
            if (!fs.existsSync(p)) missingFiles.push(p);
        };

        (projectData.mediaFiles || []).forEach((m) => checkPath(m.path));
        (projectData.editDecisionList?.video || []).forEach((c) => checkPath(c.filePath));
        (projectData.editDecisionList?.audio || []).forEach((c) => checkPath(c.filePath));
        (projectData.editDecisionList?.overlays || []).forEach((o) => {
            if (o.overlayType === 'image') checkPath(o.filePath);
        });

        return { success: true, filePath, projectData, missingFiles };
    } catch (err) {
        return { success: false, message: `Failed to open project: ${err.message}` };
    }
});

// ==========================================
// WAVEFORM EXTRACTION
// ==========================================
ipcMain.handle('extract-waveform', async (_event, filePath) => {
    return new Promise((resolve) => {
        const TOTAL_BUCKETS = 1200;
        const args = [
            '-i', filePath,
            '-vn',
            '-ac', '1',
            '-ar', '4000',
            '-f', 's16le',
            '-acodec', 'pcm_s16le',
            'pipe:1'
        ];

        const ff = spawn(ffmpegPath, args);
        const chunkMaxima = [];
        let sampleCarry = null;

        ff.stdout.on('data', (buf) => {
            let offset = 0;
            if (sampleCarry !== null && buf.length > 0) {
                const sample = Buffer.from([sampleCarry, buf[0]]).readInt16LE(0);
                chunkMaxima.push(Math.abs(sample) / 32768);
                sampleCarry = null;
                offset = 1;
            }
            const step = 64;
            for (let i = offset; i <= buf.length - 2; i += step) {
                const sample = buf.readInt16LE(i);
                chunkMaxima.push(Math.abs(sample) / 32768);
            }
            if ((buf.length - offset) % 2 === 1) {
                sampleCarry = buf[buf.length - 1];
            }
        });

        ff.on('close', () => {
            if (chunkMaxima.length === 0) return resolve(null);
            const peaks = new Array(TOTAL_BUCKETS).fill(0);
            const ratio = chunkMaxima.length / TOTAL_BUCKETS;
            let globalMax = 0.01;

            for (let i = 0; i < TOTAL_BUCKETS; i++) {
                const start = Math.floor(i * ratio);
                const end = Math.max(start + 1, Math.floor((i + 1) * ratio));
                let max = 0;
                for (let j = start; j < end && j < chunkMaxima.length; j++) {
                    if (chunkMaxima[j] > max) max = chunkMaxima[j];
                }
                peaks[i] = max;
                if (max > globalMax) globalMax = max;
            }

            for (let i = 0; i < TOTAL_BUCKETS; i++) {
                peaks[i] = Math.min(1, peaks[i] / globalMax);
            }
            resolve(peaks);
        });

        ff.on('error', () => resolve(null));
    });
});

// ==========================================
// RENDER CAPABILITIES PROBE (CPU + GPU ENCODERS)
// ==========================================
function getCompiledEncoders() {
    return new Promise((resolve) => {
        const proc = spawn(ffmpegPath, ['-hide_banner', '-encoders']);
        let out = '';
        proc.stdout.on('data', (d) => { out += d.toString(); });
        proc.on('close', () => resolve(out));
        proc.on('error', () => resolve(''));
    });
}

function testHardwareEncoder(encoderName) {
    return new Promise((resolve) => {
        const proc = spawn(ffmpegPath, [
            '-hide_banner', '-loglevel', 'error',
            '-f', 'lavfi', '-i', 'color=c=black:s=256x256:d=0.1',
            '-frames:v', '1',
            '-pix_fmt', 'yuv420p',
            '-c:v', encoderName,
            '-f', 'null', '-'
        ]);
        const timer = setTimeout(() => {
            try { proc.kill(); } catch (_) { /* ignore */ }
            resolve(false);
        }, 2500);
        proc.on('close', (code) => {
            clearTimeout(timer);
            resolve(code === 0);
        });
        proc.on('error', () => {
            clearTimeout(timer);
            resolve(false);
        });
    });
}

async function detectRenderCapabilities() {
    if (renderCapabilitiesCache) return renderCapabilitiesCache;

    const raw = await getCompiledEncoders();
    const hasEncoder = (name) => new RegExp(`\\s${name}\\s`).test(raw);

    const hwCandidates = [
        { id: 'h264_nvenc', label: 'H.264 (NVIDIA NVENC GPU)', family: 'h264', hardware: true, containers: ['mp4', 'mov', 'mkv'] },
        { id: 'h264_amf', label: 'H.264 (AMD AMF GPU)', family: 'h264', hardware: true, containers: ['mp4', 'mov', 'mkv'] },
        { id: 'h264_qsv', label: 'H.264 (Intel Quick Sync GPU)', family: 'h264', hardware: true, containers: ['mp4', 'mov', 'mkv'] },
        { id: 'h264_videotoolbox', label: 'H.264 (Apple VideoToolbox)', family: 'h264', hardware: true, containers: ['mp4', 'mov', 'mkv'] },
        { id: 'hevc_nvenc', label: 'H.265 / HEVC (NVIDIA NVENC GPU)', family: 'hevc', hardware: true, containers: ['mp4', 'mov', 'mkv'] },
        { id: 'hevc_amf', label: 'H.265 / HEVC (AMD AMF GPU)', family: 'hevc', hardware: true, containers: ['mp4', 'mov', 'mkv'] },
        { id: 'hevc_qsv', label: 'H.265 / HEVC (Intel Quick Sync GPU)', family: 'hevc', hardware: true, containers: ['mp4', 'mov', 'mkv'] },
        { id: 'hevc_videotoolbox', label: 'H.265 / HEVC (Apple VideoToolbox)', family: 'hevc', hardware: true, containers: ['mp4', 'mov', 'mkv'] }
    ];

    const compiledHw = hwCandidates.filter((c) => hasEncoder(c.id));
    const hwResults = await Promise.all(compiledHw.map(async (c) => ({ ...c, ok: await testHardwareEncoder(c.id) })));
    const workingHw = hwResults.filter((c) => c.ok).map(({ ok, ...rest }) => rest);

    const encoders = [];
    if (hasEncoder('libx264')) {
        encoders.push({ id: 'libx264', label: 'H.264 (CPU — Universal)', family: 'h264', hardware: false, containers: ['mp4', 'mov', 'mkv'] });
    }
    encoders.push(...workingHw.filter((e) => e.family === 'h264'));
    if (hasEncoder('libx265')) {
        encoders.push({ id: 'libx265', label: 'H.265 / HEVC (CPU — Smaller Files)', family: 'hevc', hardware: false, containers: ['mp4', 'mov', 'mkv'] });
    }
    encoders.push(...workingHw.filter((e) => e.family === 'hevc'));
    if (hasEncoder('libvpx-vp9')) {
        encoders.push({ id: 'libvpx-vp9', label: 'VP9 (CPU — WebM)', family: 'vp9', hardware: false, containers: ['webm', 'mkv'] });
    }

    // Fallback safety if ffmpeg -encoders output was unexpected
    if (encoders.length === 0) {
        encoders.push({ id: 'libx264', label: 'H.264 (CPU — Universal)', family: 'h264', hardware: false, containers: ['mp4', 'mov', 'mkv'] });
    }

    const formats = [
        { id: 'mp4', label: 'MP4 (.mp4) — Recommended', ext: 'mp4' },
        { id: 'mov', label: 'MOV (.mov) — QuickTime', ext: 'mov' },
        { id: 'mkv', label: 'MKV (.mkv) — Matroska', ext: 'mkv' }
    ];
    if (hasEncoder('libvpx-vp9') && (hasEncoder('libopus') || hasEncoder('libvorbis'))) {
        formats.push({ id: 'webm', label: 'WebM (.webm) — Web Video', ext: 'webm' });
    }

    renderCapabilitiesCache = {
        encoders,
        formats,
        hasHardware: workingHw.length > 0,
        audioCodecs: {
            aac: hasEncoder('aac'),
            libopus: hasEncoder('libopus'),
            libvorbis: hasEncoder('libvorbis')
        }
    };
    return renderCapabilitiesCache;
}

ipcMain.handle('render:capabilities', async () => {
    return await detectRenderCapabilities();
});

ipcMain.handle('dialog:chooseExportPath', async (_event, options = {}) => {
    const ext = (options.format || 'mp4').toLowerCase();
    const filterNames = { mp4: 'MP4 Video', mov: 'QuickTime Movie', mkv: 'Matroska Video', webm: 'WebM Video' };
    const defaultName = options.defaultName || `rendered-video-${Date.now()}.${ext}`;
    const savedDir = loadAppSettings().defaultExportDir;
    const defaultPath = (savedDir && fs.existsSync(savedDir))
        ? path.join(savedDir, defaultName)
        : defaultName;

    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Choose Export Location',
        defaultPath,
        filters: [{ name: filterNames[ext] || 'Video File', extensions: [ext] }]
    });
    return canceled ? { canceled: true } : { canceled: false, filePath };
});

ipcMain.handle('render:cancel', async () => {
    if (!activeRenderProcess || activeRenderProcess.killed) {
        return { success: false, message: 'No active render.' };
    }
    isRenderCancelled = true;
    const proc = activeRenderProcess;
    try {
        if (proc.stdin && !proc.stdin.destroyed) {
            proc.stdin.write('q\n');
            proc.stdin.end();
        }
    } catch (_) { /* ignore */ }

    setTimeout(() => {
        if (proc && proc.exitCode === null && !proc.killed) {
            try { proc.kill('SIGKILL'); } catch (_) { /* ignore */ }
        }
    }, 1500);

    return { success: true };
});

function buildVideoCodecArgs(encoder, quality, speedPreset) {
    const crfMap = { master: 16, high: 19, balanced: 22, web: 26, small: 30 };
    const crf = crfMap[quality] ?? 22;

    if (encoder === 'libx264') {
        const presetMap = { ultrafast: 'ultrafast', fast: 'fast', medium: 'medium', slow: 'slow' };
        return ['-c:v', 'libx264', '-preset', presetMap[speedPreset] || 'fast', '-crf', String(crf), '-pix_fmt', 'yuv420p'];
    }
    if (encoder === 'libx265') {
        const presetMap = { ultrafast: 'ultrafast', fast: 'fast', medium: 'medium', slow: 'slow' };
        return ['-c:v', 'libx265', '-preset', presetMap[speedPreset] || 'fast', '-crf', String(crf + 2), '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1'];
    }
    if (encoder === 'h264_nvenc' || encoder === 'hevc_nvenc') {
        const presetMap = { ultrafast: 'p1', fast: 'p3', medium: 'p5', slow: 'p7' };
        const extra = encoder === 'hevc_nvenc' ? ['-tag:v', 'hvc1'] : [];
        return ['-c:v', encoder, '-preset', presetMap[speedPreset] || 'p4', '-rc', 'vbr', '-cq', String(crf), '-b:v', '0', '-pix_fmt', 'yuv420p', ...extra];
    }
    if (encoder === 'h264_amf' || encoder === 'hevc_amf') {
        const qualMap = { ultrafast: 'speed', fast: 'speed', medium: 'balanced', slow: 'quality' };
        const extra = encoder === 'hevc_amf' ? ['-tag:v', 'hvc1'] : [];
        return ['-c:v', encoder, '-quality', qualMap[speedPreset] || 'balanced', '-rc', 'cqp', '-qp_i', String(crf), '-qp_p', String(crf), ...extra];
    }
    if (encoder === 'h264_qsv' || encoder === 'hevc_qsv') {
        const presetMap = { ultrafast: 'veryfast', fast: 'fast', medium: 'medium', slow: 'slow' };
        const extra = encoder === 'hevc_qsv' ? ['-tag:v', 'hvc1'] : [];
        return ['-c:v', encoder, '-preset', presetMap[speedPreset] || 'fast', '-global_quality', String(crf), ...extra];
    }
    if (encoder === 'h264_videotoolbox' || encoder === 'hevc_videotoolbox') {
        const vtMap = { master: 85, high: 75, balanced: 65, web: 52, small: 40 };
        const extra = encoder === 'hevc_videotoolbox' ? ['-tag:v', 'hvc1'] : [];
        return ['-c:v', encoder, '-q:v', String(vtMap[quality] ?? 65), ...extra];
    }
    if (encoder === 'libvpx-vp9') {
        const cpuUsedMap = { ultrafast: '5', fast: '4', medium: '2', slow: '1' };
        return ['-c:v', 'libvpx-vp9', '-crf', String(crf + 6), '-b:v', '0', '-cpu-used', cpuUsedMap[speedPreset] || '4', '-row-mt', '1'];
    }
    return ['-c:v', 'libx264', '-preset', 'fast', '-crf', '22', '-pix_fmt', 'yuv420p'];
}

// ==========================================
// RENDER VIDEO (WITH SETTINGS, TRANSITIONS, OVERLAYS & CANCEL)
// ==========================================
ipcMain.handle('render-video', async (_event, payload) => {
    if (activeRenderProcess) {
        return { success: false, message: 'A render is already in progress.' };
    }

    const edl = payload?.edl || payload || {};
    const settings = payload?.settings || {};

    const format = (settings.format || 'mp4').toLowerCase();
    const encoder = settings.encoder || (format === 'webm' ? 'libvpx-vp9' : 'libx264');
    const resolutionPreset = settings.resolution || 'source';
    const targetFps = [24, 30, 60].includes(Number(settings.fps)) ? Number(settings.fps) : 30;
    const quality = settings.quality || 'balanced';
    const speedPreset = settings.speedPreset || 'fast';
    const includeAudio = settings.includeAudio !== false;
    const audioBitrate = settings.audioBitrate || '192k';
    const effectiveSampleRate = format === 'webm' ? 48000 : (Number(settings.sampleRate) === 48000 ? 48000 : 44100);

    let filePath = settings.outputPath;
    if (!filePath) {
        const filterNames = { mp4: 'MP4 Video', mov: 'QuickTime Movie', mkv: 'Matroska Video', webm: 'WebM Video' };
        const { canceled, filePath: picked } = await dialog.showSaveDialog(mainWindow, {
            title: 'Save Video',
            defaultPath: `rendered-video-${Date.now()}.${format}`,
            filters: [{ name: filterNames[format] || 'Video File', extensions: [format] }]
        });
        if (canceled || !picked) return { success: false, canceled: true, message: 'Render cancelled.' };
        filePath = picked;
    }

    const videoClips = edl.video || [];
    const audioClips = edl.audio || [];
    const overlayClips = edl.overlays || [];

    if (videoClips.length === 0) {
        return { success: false, message: 'No video clips to render.' };
    }

    const tempFilesToCleanup = [];
    const cleanupTempFiles = () => {
        for (const tf of tempFilesToCleanup) {
            try { if (fs.existsSync(tf)) fs.unlinkSync(tf); } catch (_) { /* ignore */ }
        }
    };

    try {
        const uniqueVideoPaths = [...new Set(videoClips.map((c) => c.filePath))];
        const videoPropsMap = new Map();
        for (const vp of uniqueVideoPaths) {
            const props = await getMediaProperties(vp);
            videoPropsMap.set(vp, props);
        }

        const firstClipProps = videoPropsMap.get(videoClips[0].filePath);
        const resPresets = {
            '2160p': [3840, 2160],
            '1440p': [2560, 1440],
            '1080p': [1920, 1080],
            '720p': [1280, 720],
            '480p': [854, 480],
            'vertical_1080p': [1080, 1920]
        };

        let rawW = firstClipProps.width;
        let rawH = firstClipProps.height;
        if (resPresets[resolutionPreset]) {
            [rawW, rawH] = resPresets[resolutionPreset];
        }
        const targetWidth = Math.max(2, rawW - (rawW % 2));
        const targetHeight = Math.max(2, rawH - (rawH % 2));

        const resolvedOverlays = [];
        for (let i = 0; i < overlayClips.length; i++) {
            const ov = overlayClips[i];
            if (ov.overlayType === 'text' && ov.renderedPngDataUrl) {
                const base64Data = ov.renderedPngDataUrl.replace(/^data:image\/png;base64,/, '');
                const tempPng = path.join(os.tmpdir(), `refloow_txt_${Date.now()}_${i}.png`);
                fs.writeFileSync(tempPng, Buffer.from(base64Data, 'base64'));
                tempFilesToCleanup.push(tempPng);
                resolvedOverlays.push({ ...ov, resolvedFilePath: tempPng });
            } else if (ov.overlayType === 'image' && ov.filePath && fs.existsSync(ov.filePath)) {
                resolvedOverlays.push({ ...ov, resolvedFilePath: ov.filePath });
            }
        }

        const inputs = [];
        let nextInputIndex = 0;

        const videoInputIndices = videoClips.map((clip) => {
            const idx = nextInputIndex++;
            inputs.push(
                '-ss', clip.startOffset.toFixed(4),
                '-t', (clip.duration + 0.25).toFixed(4),
                '-i', clip.filePath
            );
            return idx;
        });

        const overlayInputIndices = resolvedOverlays.map((ov) => {
            const idx = nextInputIndex++;
            inputs.push('-i', ov.resolvedFilePath);
            return idx;
        });

        const audioInputIndices = includeAudio
            ? audioClips.map((clip) => {
                const idx = nextInputIndex++;
                inputs.push(
                    '-ss', clip.startOffset.toFixed(4),
                    '-t', (clip.duration + 0.25).toFixed(4),
                    '-i', clip.filePath
                );
                return idx;
            })
            : [];

        const xfadeHelp = await getSupportedXfades();
        const resolveXfadeName = (type) => {
            const allowed = [
                'fade', 'fadeblack', 'dissolve', 'slideleft', 'slideright',
                'slideup', 'slidedown', 'wipeleft', 'wiperight', 'circleopen',
                'radial', 'zoomin'
            ];
            let chosen = allowed.includes(type) ? type : 'fade';
            if (chosen === 'zoomin' && !xfadeHelp.includes('zoomin')) {
                chosen = 'circleopen';
            }
            return chosen;
        };

        let filterComplex = '';

        videoClips.forEach((clip, index) => {
            const inputIndex = videoInputIndices[index];
            const props = videoPropsMap.get(clip.filePath);
            const volFilter = clip.isMuted ? ',volume=0' : '';

            let extraIntroFilter = '';
            if (index === 0 && clip.transitionIn && clip.transitionIn.duration > 0.05) {
                const introDur = Math.min(clip.transitionIn.duration, Math.max(0.05, clip.duration - 0.1));
                extraIntroFilter = `,fade=t=in:st=0:d=${introDur.toFixed(3)}`;
            }

            filterComplex += `[${inputIndex}:v:0]fps=${targetFps},scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=decrease,pad=${targetWidth}:${targetHeight}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,trim=0:${clip.duration.toFixed(4)},setpts=PTS-STARTPTS,settb=1/30000${extraIntroFilter}[v${index}];`;

            if (includeAudio) {
                if (props && props.hasAudio) {
                    filterComplex += `[${inputIndex}:a:0]aresample=${effectiveSampleRate},aformat=sample_fmts=fltp:sample_rates=${effectiveSampleRate}:channel_layouts=stereo,apad,atrim=0:${clip.duration.toFixed(4)},asetpts=PTS-STARTPTS${volFilter}[a${index}];`;
                } else {
                    filterComplex += `anullsrc=r=${effectiveSampleRate}:cl=stereo,aformat=sample_fmts=fltp:sample_rates=${effectiveSampleRate}:channel_layouts=stereo,atrim=0:${clip.duration.toFixed(4)},asetpts=PTS-STARTPTS[a${index}];`;
                }
            }
        });

        let curV = 'v0';
        let curA = 'a0';
        let accumDuration = videoClips[0].duration;
        const transitionShifts = [];

        for (let i = 1; i < videoClips.length; i++) {
            const clip = videoClips[i];
            const trans = clip.transitionIn;
            const maxSafeTrans = Math.min(accumDuration - 0.1, clip.duration - 0.1);
            const tDur = (trans && trans.duration > 0) ? Math.min(trans.duration, maxSafeTrans) : 0;

            if (tDur >= 0.05) {
                const xfType = resolveXfadeName(trans.type);
                const offset = Math.max(0, accumDuration - tDur);
                filterComplex += `[${curV}][v${i}]xfade=transition=${xfType}:duration=${tDur.toFixed(4)}:offset=${offset.toFixed(4)},settb=1/30000[vx${i}];`;
                if (includeAudio) {
                    filterComplex += `[${curA}][a${i}]acrossfade=d=${tDur.toFixed(4)}:c1=tri:c2=tri[ax${i}];`;
                    curA = `ax${i}`;
                }
                curV = `vx${i}`;
                transitionShifts.push({ timelineTime: clip.timelineStart, shiftDur: tDur });
                accumDuration = accumDuration + clip.duration - tDur;
            } else {
                filterComplex += `[${curV}][v${i}]concat=n=2:v=1:a=0,settb=1/30000,format=yuv420p[vc${i}];`;
                if (includeAudio) {
                    filterComplex += `[${curA}][a${i}]concat=n=2:v=0:a=1[ac${i}];`;
                    curA = `ac${i}`;
                }
                curV = `vc${i}`;
                accumDuration += clip.duration;
            }
        }

        const totalDuration = Math.max(0.1, accumDuration);

        const mapTimelineToOutputTime = (t) => {
            let shift = 0;
            for (const ts of transitionShifts) {
                if (t >= ts.timelineTime) shift += ts.shiftDur;
            }
            return Math.max(0, t - shift);
        };

        resolvedOverlays.forEach((ov, idx) => {
            const inputIndex = overlayInputIndices[idx];
            const wPx = Math.max(2, Math.round((ov.width || 0.2) * targetWidth) & ~1);
            const hPx = Math.max(2, Math.round((ov.height || 0.15) * targetHeight) & ~1);
            const xPx = Math.round((ov.x || 0) * targetWidth);
            const yPx = Math.round((ov.y || 0) * targetHeight);
            const alpha = Math.max(0, Math.min(1, ov.opacity !== undefined ? ov.opacity : 1));
            const startSec = mapTimelineToOutputTime(ov.timelineStart);
            const endSec = Math.max(startSec + 0.02, mapTimelineToOutputTime(ov.timelineStart + ov.duration));

            filterComplex += `[${inputIndex}:v]scale=${wPx}:${hPx},format=rgba,colorchannelmixer=aa=${alpha.toFixed(3)},settb=1/30000[ov_s${idx}];`;
            filterComplex += `[${curV}][ov_s${idx}]overlay=x=${xPx}:y=${yPx}:eof_action=repeat:shortest=0:enable='between(t,${startSec.toFixed(3)},${endSec.toFixed(3)})'[v_ov${idx}];`;
            curV = `v_ov${idx}`;
        });

        filterComplex += `[${curV}]format=yuv420p[outv]`;

        if (includeAudio) {
            filterComplex += ';';
            if (audioClips.length > 0) {
                let amixInputs = `[${curA}]`;
                audioClips.forEach((clip, index) => {
                    const inputIndex = audioInputIndices[index];
                    const mappedStart = mapTimelineToOutputTime(clip.timelineStart);
                    const delayMs = Math.round(mappedStart * 1000);
                    const volFilter = clip.isMuted ? ',volume=0' : '';

                    filterComplex += `[${inputIndex}:a:0]aresample=${effectiveSampleRate},aformat=sample_fmts=fltp:sample_rates=${effectiveSampleRate}:channel_layouts=stereo,atrim=0:${clip.duration.toFixed(4)},asetpts=PTS-STARTPTS${volFilter},adelay=${delayMs}|${delayMs}[aud${index}];`;
                    amixInputs += `[aud${index}]`;
                });
                filterComplex += `${amixInputs}amix=inputs=${1 + audioClips.length}:duration=first:dropout_transition=2:normalize=0[outa]`;
            } else {
                filterComplex += `[${curA}]anull[outa]`;
            }
        }

        const caps = await detectRenderCapabilities();
        const videoCodecArgs = buildVideoCodecArgs(encoder, quality, speedPreset);
        const audioCodecArgs = includeAudio
            ? (format === 'webm'
                ? ['-map', '[outa]', '-c:a', caps.audioCodecs.libopus ? 'libopus' : 'libvorbis', '-b:a', audioBitrate]
                : ['-map', '[outa]', '-c:a', 'aac', '-b:a', audioBitrate])
            : ['-an'];
        const containerArgs = (format === 'mp4' || format === 'mov') ? ['-movflags', '+faststart'] : [];

        const args = [
            '-progress', 'pipe:1',
            ...inputs,
            '-filter_threads', '1',
            '-filter_complex', filterComplex,
            '-map', '[outv]',
            ...videoCodecArgs,
            ...audioCodecArgs,
            ...containerArgs,
            '-max_muxing_queue_size', '1024',
            '-y',
            filePath
        ];

        isRenderCancelled = false;

        return await new Promise((resolve) => {
            const ffmpegProcess = spawn(ffmpegPath, args);
            activeRenderProcess = ffmpegProcess;

            let latestSpeed = '';
            const sendProgress = (payloadObj) => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('render-progress', payloadObj);
                }
            };

            ffmpegProcess.stdout.on('data', (data) => {
                const output = data.toString();
                const speedMatch = output.match(/speed=\s*([^\s]+)/);
                if (speedMatch) latestSpeed = speedMatch[1];

                const timeMatch = output.match(/out_time_ms=(\d+)/);
                if (timeMatch) {
                    const currentSec = parseInt(timeMatch[1], 10) / 1000000;
                    const progress = Math.min(100, (currentSec / totalDuration) * 100);
                    sendProgress({
                        progress: progress.toFixed(2),
                        currentSec,
                        totalDuration,
                        speed: latestSpeed
                    });
                }
            });

            let stderr = '';
            ffmpegProcess.stderr.on('data', (data) => { stderr += data.toString(); });

            ffmpegProcess.on('close', (code) => {
                activeRenderProcess = null;
                cleanupTempFiles();

                if (isRenderCancelled) {
                    isRenderCancelled = false;
                    try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (_) { /* ignore */ }
                    resolve({ success: false, canceled: true, message: 'Render cancelled.' });
                    return;
                }

                if (code === 0) {
                    sendProgress({ progress: 100, currentSec: totalDuration, totalDuration, speed: latestSpeed });
                    resolve({ success: true, filePath });
                } else {
                    const meaningfulErrors = stderr
                        .split(/\r?\n/)
                        .filter((line) => line.trim() && !line.startsWith('frame='))
                        .slice(-12)
                        .join(' | ');
                    console.error('FFmpeg Error:', stderr);
                    resolve({
                        success: false,
                        message: `FFmpeg failed with code ${code}. Details: ${(meaningfulErrors || stderr).slice(-500)}`
                    });
                }
            });

            ffmpegProcess.on('error', (err) => {
                activeRenderProcess = null;
                cleanupTempFiles();
                resolve({ success: false, message: `Failed to start FFmpeg. Error: ${err.message}` });
            });
        });
    } catch (error) {
        activeRenderProcess = null;
        cleanupTempFiles();
        console.error('Render setup error:', error);
        return { success: false, message: `Render error: ${error.message}` };
    }
});

// ==========================================
// SETTINGS, AUTOSAVE & CLOSE PROTECTION IPC
// ==========================================
ipcMain.handle('settings:get', () => loadAppSettings());

ipcMain.handle('settings:save', (_event, patch) => saveAppSettings(patch || {}));

ipcMain.handle('settings:reset', () => {
    try {
        fs.writeFileSync(getSettingsPath(), JSON.stringify(DEFAULT_APP_SETTINGS, null, 2), 'utf-8');
    } catch (err) {
        console.error('Failed to reset settings:', err.message);
    }
    return { ...DEFAULT_APP_SETTINGS };
});

ipcMain.handle('dialog:browseFolder', async (_event, title = 'Select Default Export Folder') => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
        title,
        properties: ['openDirectory', 'createDirectory']
    });
    return canceled || !filePaths.length ? null : filePaths[0];
});

ipcMain.on('shell:showInFolder', (_event, filePath) => {
    if (filePath && fs.existsSync(filePath)) {
        shell.showItemInFolder(filePath);
    }
});

ipcMain.handle('autosave:write', (_event, projectData) => {
    try {
        fs.writeFileSync(getAutosavePath(), JSON.stringify(projectData), 'utf-8');
        return { success: true };
    } catch (err) {
        return { success: false, message: err.message };
    }
});

ipcMain.handle('autosave:check', () => {
    try {
        const p = getAutosavePath();
        if (!fs.existsSync(p)) return { exists: false };
        const projectData = JSON.parse(fs.readFileSync(p, 'utf-8'));

        const missingFiles = [];
        const checked = new Set();
        const checkPath = (fp) => {
            if (!fp || checked.has(fp)) return;
            checked.add(fp);
            if (!fs.existsSync(fp)) missingFiles.push(fp);
        };
        (projectData.mediaFiles || []).forEach((m) => checkPath(m.path));
        (projectData.editDecisionList?.video || []).forEach((c) => checkPath(c.filePath));
        (projectData.editDecisionList?.audio || []).forEach((c) => checkPath(c.filePath));
        (projectData.editDecisionList?.overlays || []).forEach((o) => {
            if (o.overlayType === 'image') checkPath(o.filePath);
        });

        return { exists: true, projectData, savedAt: projectData.savedAt || null, missingFiles };
    } catch {
        clearAutosaveFile();
        return { exists: false };
    }
});

ipcMain.handle('autosave:clear', () => {
    clearAutosaveFile();
    return { success: true };
});

ipcMain.handle('library:get', () => loadUserLibrary());

ipcMain.handle('library:save', (_event, items) => saveUserLibrary(items));

ipcMain.on('project:set-dirty', (_event, dirty) => {
    isProjectDirtyState = Boolean(dirty);
});

ipcMain.on('window-force-close', () => {
    clearAutosaveFile();
    isForceClosing = true;
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.close();
    }
});

// Window Control IPC Listeners
ipcMain.on('window-minimize', (event) => BrowserWindow.fromWebContents(event.sender)?.minimize());
ipcMain.on('window-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    win.isMaximized() ? win.unmaximize() : win.maximize();
});
ipcMain.on('window-close', (event) => BrowserWindow.fromWebContents(event.sender)?.close());
ipcMain.on('open-external-link', (event, url) => shell.openExternal(url));

/* Refloow Video Editor
 * Copyright (C) 2025-2026  Veljko Vuckovic (Refloow) <legal@refloow.com>
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */
