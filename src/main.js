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

    mainWindow.on('closed', () => {
        mainWindow = null;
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
// RENDER VIDEO (WITH TRANSITIONS, TEXT & IMAGE OVERLAYS)
// ==========================================
ipcMain.handle('render-video', async (_event, edl) => {
    const { canceled, filePath } = await dialog.showSaveDialog({
        title: 'Save Video',
        defaultPath: `rendered-video-${Date.now()}.mp4`,
        filters: [{ name: 'MP4 Video', extensions: ['mp4'] }]
    });

    if (canceled || !filePath) return { success: false, message: 'Render cancelled.' };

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
        // Probe all unique video files for resolution & audio presence
        const uniqueVideoPaths = [...new Set(videoClips.map((c) => c.filePath))];
        const videoPropsMap = new Map();
        for (const vp of uniqueVideoPaths) {
            const props = await getMediaProperties(vp);
            videoPropsMap.set(vp, props);
        }

        const firstClipProps = videoPropsMap.get(videoClips[0].filePath);
        // Ensure even dimensions for libx264 yuv420p
        const targetWidth = Math.max(2, firstClipProps.width - (firstClipProps.width % 2));
        const targetHeight = Math.max(2, firstClipProps.height - (firstClipProps.height % 2));

        // Write rasterized text overlay PNGs to temp files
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

        // Build independent -i inputs per clip/overlay (prevents shared-stream memory bloat & 0xC0000005 crashes on splits)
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

        const audioInputIndices = audioClips.map((clip) => {
            const idx = nextInputIndex++;
            inputs.push(
                '-ss', clip.startOffset.toFixed(4),
                '-t', (clip.duration + 0.25).toFixed(4),
                '-i', clip.filePath
            );
            return idx;
        });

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

        // Prepare each video & embedded audio stream with locked fps, timebase, and sample format
        videoClips.forEach((clip, index) => {
            const inputIndex = videoInputIndices[index];
            const props = videoPropsMap.get(clip.filePath);
            const volFilter = clip.isMuted ? ',volume=0' : '';

            let extraIntroFilter = '';
            if (index === 0 && clip.transitionIn && clip.transitionIn.duration > 0.05) {
                const introDur = Math.min(clip.transitionIn.duration, Math.max(0.05, clip.duration - 0.1));
                extraIntroFilter = `,fade=t=in:st=0:d=${introDur.toFixed(3)}`;
            }

            filterComplex += `[${inputIndex}:v:0]fps=30,scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=decrease,pad=${targetWidth}:${targetHeight}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,trim=0:${clip.duration.toFixed(4)},setpts=PTS-STARTPTS,settb=1/30000${extraIntroFilter}[v${index}];`;

            if (props && props.hasAudio) {
                filterComplex += `[${inputIndex}:a:0]aresample=44100,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,apad,atrim=0:${clip.duration.toFixed(4)},asetpts=PTS-STARTPTS${volFilter}[a${index}];`;
            } else {
                filterComplex += `anullsrc=r=44100:cl=stereo,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,atrim=0:${clip.duration.toFixed(4)},asetpts=PTS-STARTPTS[a${index}];`;
            }
        });

        // Chain video clips using xfade (if transitionIn is applied) or concat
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
                filterComplex += `[${curA}][a${i}]acrossfade=d=${tDur.toFixed(4)}:c1=tri:c2=tri[ax${i}];`;
                curV = `vx${i}`;
                curA = `ax${i}`;
                transitionShifts.push({ timelineTime: clip.timelineStart, shiftDur: tDur });
                accumDuration = accumDuration + clip.duration - tDur;
            } else {
                filterComplex += `[${curV}][v${i}]concat=n=2:v=1:a=0,settb=1/30000,format=yuv420p[vc${i}];`;
                filterComplex += `[${curA}][a${i}]concat=n=2:v=0:a=1[ac${i}];`;
                curV = `vc${i}`;
                curA = `ac${i}`;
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

        // Composite Text & Image Overlays with even dimensions and matching timebase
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

        filterComplex += `[${curV}]format=yuv420p[outv];`;

        // Mix separate Audio Clips
        if (audioClips.length > 0) {
            let amixInputs = `[${curA}]`;
            audioClips.forEach((clip, index) => {
                const inputIndex = audioInputIndices[index];
                const mappedStart = mapTimelineToOutputTime(clip.timelineStart);
                const delayMs = Math.round(mappedStart * 1000);
                const volFilter = clip.isMuted ? ',volume=0' : '';

                filterComplex += `[${inputIndex}:a:0]aresample=44100,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,atrim=0:${clip.duration.toFixed(4)},asetpts=PTS-STARTPTS${volFilter},adelay=${delayMs}|${delayMs}[aud${index}];`;
                amixInputs += `[aud${index}]`;
            });

            filterComplex += `${amixInputs}amix=inputs=${1 + audioClips.length}:duration=first:dropout_transition=2:normalize=0[outa]`;
        } else {
            filterComplex += `[${curA}]anull[outa]`;
        }

        const args = [
            '-progress', 'pipe:1',
            ...inputs,
            '-filter_threads', '1',
            '-filter_complex', filterComplex,
            '-map', '[outv]',
            '-map', '[outa]',
            '-c:v', 'libx264',
            '-preset', 'fast',
            '-crf', '22',
            '-c:a', 'aac',
            '-b:a', '192k',
            '-max_muxing_queue_size', '1024',
            '-y',
            filePath
        ];

        return await new Promise((resolve) => {
            const ffmpegProcess = spawn(ffmpegPath, args);
            const sendProgress = (progress) => mainWindow.webContents.send('render-progress', { progress });

            ffmpegProcess.stdout.on('data', (data) => {
                const output = data.toString();
                const timeMatch = output.match(/out_time_ms=(\d+)/);
                if (timeMatch) {
                    const currentTimeMs = parseInt(timeMatch[1], 10) / 1000000;
                    const progress = Math.min(100, (currentTimeMs / totalDuration) * 100);
                    sendProgress(progress.toFixed(2));
                }
            });

            let stderr = '';
            ffmpegProcess.stderr.on('data', (data) => { stderr += data.toString(); });

            ffmpegProcess.on('close', (code) => {
                cleanupTempFiles();
                if (code === 0) {
                    sendProgress(100);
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
                cleanupTempFiles();
                resolve({ success: false, message: `Failed to start FFmpeg. Error: ${err.message}` });
            });
        });
    } catch (error) {
        cleanupTempFiles();
        console.error('Render setup error:', error);
        return { success: false, message: `Render error: ${error.message}` };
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
