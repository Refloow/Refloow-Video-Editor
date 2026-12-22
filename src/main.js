const { app, BrowserWindow, Tray, Menu, nativeImage, dialog, ipcMain, net, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ProcessManager = require('./src/processManager');
const PluginManager = require('./src/pluginManager');

autoUpdater.autoDownload = false;

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
    app.quit();
} else {
    let mainWindow = null;
    let splashWindow = null;
    let tray = null;
    let isQuitting = false;
    let isCleaningUp = false;
    let hasShownTrayNotice = false;
    let processManager = null;
    let pluginManager = null;

    app.setAppUserModelId('com.refloow.processmanager');

    // --- Settings Persistence ---
    function getSettingsPath() {
        return path.join(app.getPath('userData'), 'app-settings.json');
    }

    function loadSettings() {
        try {
            const raw = fs.readFileSync(getSettingsPath(), 'utf8');
            return {
                autoStartInitialized: false,
                autoStart: true,
                autoUpdate: true,
                minimizeToTray: true,
                staggerDelaySec: 3,
                ...JSON.parse(raw)
            };
        } catch {
            return {
                autoStartInitialized: false,
                autoStart: true,
                autoUpdate: true,
                minimizeToTray: true,
                staggerDelaySec: 3
            };
        }
    }

    function saveSettings(settings) {
        try {
            fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2));
        } catch (err) {
            console.error('Failed to save settings:', err.message);
        }
    }

    // --- Cross-Platform Auto-Start (Windows, macOS, Linux XDG) ---
    function applyAutoStart(enabled) {
        if (!app.isPackaged) return;

        if (process.platform === 'linux') {
            const autostartDir = path.join(os.homedir(), '.config', 'autostart');
            const desktopFile = path.join(autostartDir, 'refloow-process-manager.desktop');
            try {
                if (enabled) {
                    fs.mkdirSync(autostartDir, { recursive: true });
                    const execPath = process.env.APPIMAGE || app.getPath('exe');
                    const content = [
                        '[Desktop Entry]',
                        'Type=Application',
                        'Name=Refloow Process Manager',
                        'Comment=Auto-start, keep alive, and monitor scripts and jobs',
                        `Exec="${execPath}" --hidden`,
                        'X-GNOME-Autostart-enabled=true',
                        'Terminal=false'
                    ].join('\n');
                    fs.writeFileSync(desktopFile, content, 'utf8');
                } else if (fs.existsSync(desktopFile)) {
                    fs.unlinkSync(desktopFile);
                }
            } catch (err) {
                console.error('Failed to update Linux autostart:', err.message);
            }
            return;
        }

        app.setLoginItemSettings({
            openAtLogin: enabled,
            path: app.getPath('exe'),
            args: ['--hidden']
        });
    }

    // --- GitHub Auto-Updater (Disabled on Microsoft Store) ---
    function checkForAppUpdates(manualTrigger = false) {
        if (process.windowsStore) {
            console.log('Running as a Microsoft Store app. GitHub auto-updater disabled.');
            return;
        }
        if (!app.isPackaged) {
            if (manualTrigger) {
                dialog.showMessageBox({
                    type: 'info',
                    title: 'Development Mode',
                    message: 'Auto-updates only run in packaged builds.'
                });
            }
            return;
        }
        if (!net.isOnline()) return;

        autoUpdater.checkForUpdates().catch((err) => {
            console.warn('Update check skipped/failed:', err.message || err);
        });
    }

    autoUpdater.on('error', (err) => {
        console.warn('Updater error:', err.message || err);
    });

    autoUpdater.on('update-available', async (info) => {
        const { response } = await dialog.showMessageBox({
            type: 'info',
            title: 'Update Available',
            message: `Version ${info.version} of Refloow Process Manager is available. Download and install it?`,
            buttons: ['Yes, Upgrade', 'No, Cancel']
        });
        if (response === 0) autoUpdater.downloadUpdate();
    });

    autoUpdater.on('update-downloaded', async () => {
        const { response } = await dialog.showMessageBox({
            type: 'info',
            title: 'Update Ready',
            message: 'The update has been downloaded. Restart Refloow Process Manager to apply changes?',
            buttons: ['Restart Now', 'Later']
        });
        if (response === 0) {
            isQuitting = true;
            if (processManager) await processManager.stopAll();
            autoUpdater.quitAndInstall(true, true);
        }
    });

    autoUpdater.on('before-quit-for-update', () => {
        isQuitting = true;
    });

    // --- Icons & Tray ---
    function getIconPath() {
        const baseDir = app.isPackaged ? process.resourcesPath : __dirname;
        const candidates = [
            path.join(baseDir, 'build', 'icon.ico'),
            path.join(baseDir, 'build', 'refloow-process-manager-logo.png'),
            path.join(baseDir, 'build', 'icon.png')
        ];
        if (process.platform !== 'win32') candidates.reverse();
        for (const p of candidates) {
            if (fs.existsSync(p)) return p;
        }
        return null;
    }

    function getTrayIcon() {
        const iconPath = getIconPath();
        if (iconPath) return nativeImage.createFromPath(iconPath);
        const fallback = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAH0lEQVR42mP8z8BQz0BAwMDAwMDIQCRgJEYNo2EwNAEAz60BA+6M8pUAAAAASUVORK5CYII=';
        return nativeImage.createFromDataURL(fallback);
    }

    function refreshTrayMenu(settings) {
        if (!tray) return;
        const summary = processManager ? processManager.getSummary() : { running: 0, total: 0 };
        tray.setToolTip(`Refloow Process Manager — ${summary.running}/${summary.total} running`);

        const template = [
            { label: 'Open Refloow Process Manager', click: () => showMainWindow() },
            { label: `Status: ${summary.running} active / ${summary.total} configured`, enabled: false },
            { type: 'separator' },
            { label: 'Start All Enabled', click: () => processManager?.startAllAuto(settings.staggerDelaySec) },
            { label: 'Stop All Processes', click: () => processManager?.stopAll() },
            { label: 'Open Plugins Folder', click: () => pluginManager?.openPluginsFolder() },
            { type: 'separator' },
            {
                label: process.platform === 'linux' ? 'Start on Login' : 'Start with Windows',
                type: 'checkbox',
                checked: settings.autoStart,
                click: (menuItem) => {
                    settings.autoStart = menuItem.checked;
                    settings.autoStartInitialized = true;
                    saveSettings(settings);
                    applyAutoStart(settings.autoStart);
                    refreshTrayMenu(settings);
                }
            }
        ];

        if (!process.windowsStore) {
            template.push(
                {
                    label: 'Auto-Check for Updates',
                    type: 'checkbox',
                    checked: settings.autoUpdate !== false,
                    click: (menuItem) => {
                        settings.autoUpdate = menuItem.checked;
                        saveSettings(settings);
                        refreshTrayMenu(settings);
                    }
                },
                {
                    label: 'Check for Updates Now',
                    click: () => checkForAppUpdates(true)
                }
            );
        }

        template.push(
            { type: 'separator' },
            {
                label: 'Quit & Stop All Scripts',
                click: () => {
                    isQuitting = true;
                    app.quit();
                }
            }
        );

        tray.setContextMenu(Menu.buildFromTemplate(template));
    }

    function createTray(settings) {
        tray = new Tray(getTrayIcon());
        refreshTrayMenu(settings);
        tray.on('click', () => showMainWindow());
        tray.on('double-click', () => showMainWindow());
    }

    function showMainWindow() {
        if (!mainWindow || mainWindow.isDestroyed()) {
            createWindow(false);
            return;
        }
        if (!mainWindow.isVisible()) mainWindow.show();
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
    }

    function sendToRenderer(channel, payload) {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send(channel, payload);
        }
    }

    // --- Main Window ---
    function createWindow(startHidden = false) {
        const splashPath = path.join(__dirname, 'splash.html');
        const hasSplash = fs.existsSync(splashPath);

        if (!startHidden && hasSplash) {
            splashWindow = new BrowserWindow({
                width: 450,
                height: 350,
                frame: false,
                transparent: true,
                alwaysOnTop: true,
                center: true,
                show: false,
                skipTaskbar: true,
                icon: getIconPath() || undefined,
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
            width: 1220,
            height: 780,
            minWidth: 900,
            minHeight: 620,
            show: false,
            title: 'Refloow Process Manager',
            backgroundColor: '#0d0d0f',
            autoHideMenuBar: true,
            titleBarStyle: 'hidden',
            ...(process.platform !== 'darwin' ? {
                titleBarOverlay: {
                    color: '#16161a',
                    symbolColor: '#94a3b8',
                    height: 34
                }
            } : {}),
            icon: getIconPath() || undefined,
            webPreferences: {
                preload: path.join(__dirname, 'preload.js'),
                nodeIntegration: true,
                contextIsolation: false
            }
        });

        mainWindow.loadFile('index.html');

        mainWindow.webContents.once('did-finish-load', () => {
            if (startHidden) return;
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
            const settings = loadSettings();
            if (!isQuitting && settings.minimizeToTray !== false) {
                event.preventDefault();
                mainWindow.hide();

                if (process.platform === 'win32' && tray && !hasShownTrayNotice) {
                    hasShownTrayNotice = true;
                    tray.displayBalloon({
                        iconType: 'info',
                        title: 'Refloow Process Manager is still running',
                        content: 'Minimized to the system tray to keep your scripts alive. Right-click the tray icon to quit.'
                    });
                }
            }
        });
    }

    // --- IPC Handlers ---
    function registerIpc(settingsRef) {
        ipcMain.on('check-updates', (_event, enabled) => {
            if (enabled === 'true' || enabled === true) checkForAppUpdates(false);
        });
        ipcMain.handle('get-app-version', () => app.getVersion());

        // Process management
        ipcMain.handle('rpm:get-processes', () => processManager.list());
        ipcMain.handle('rpm:save-process', (_e, config) => {
            const saved = processManager.save(config);
            refreshTrayMenu(settingsRef.current);
            return saved;
        });
        ipcMain.handle('rpm:clone-process', (_e, id) => {
            const cloned = processManager.clone(id);
            refreshTrayMenu(settingsRef.current);
            return cloned;
        });
        ipcMain.handle('rpm:delete-process', async (_e, id) => {
            await processManager.remove(id);
            refreshTrayMenu(settingsRef.current);
            return true;
        });
        ipcMain.handle('rpm:start-process', (_e, id) => processManager.start(id));
        ipcMain.handle('rpm:stop-process', (_e, id) => processManager.stop(id));
        ipcMain.handle('rpm:restart-process', (_e, id) => processManager.restart(id));
        ipcMain.handle('rpm:start-all', () => processManager.startAll(settingsRef.current.staggerDelaySec));
        ipcMain.handle('rpm:stop-all', () => processManager.stopAll());

        // Export & Import JSON
        ipcMain.handle('rpm:export-processes', async () => {
            const payload = processManager.exportConfigs();
            const stamp = new Date().toISOString().slice(0, 10);
            const result = await dialog.showSaveDialog(mainWindow, {
                title: 'Export Process Configurations',
                defaultPath: `refloow-processes-${stamp}.json`,
                filters: [{ name: 'JSON Backup', extensions: ['json'] }]
            });
            if (result.canceled || !result.filePath) return { canceled: true };
            fs.writeFileSync(result.filePath, JSON.stringify(payload, null, 2), 'utf8');
            return { canceled: false, filePath: result.filePath, count: payload.processes.length };
        });

        ipcMain.handle('rpm:import-processes', async () => {
            const pick = await dialog.showOpenDialog(mainWindow, {
                title: 'Import Process Configurations',
                properties: ['openFile'],
                filters: [{ name: 'JSON Backup', extensions: ['json'] }]
            });
            if (pick.canceled || !pick.filePaths || !pick.filePaths[0]) {
                return { canceled: true };
            }

            let parsed;
            try {
                parsed = JSON.parse(fs.readFileSync(pick.filePaths[0], 'utf8'));
            } catch (err) {
                return { canceled: false, error: `Could not parse JSON file: ${err.message}` };
            }

            const existingCount = processManager.list().length;
            let replace = false;

            if (existingCount > 0) {
                const choice = await dialog.showMessageBox(mainWindow, {
                    type: 'question',
                    title: 'Import Mode',
                    message: 'How would you like to import these process configurations?',
                    detail: 'Merge adds imported items alongside your current list. Replace stops and clears current processes first.',
                    buttons: ['Merge (Keep Existing)', 'Replace All', 'Cancel'],
                    defaultId: 0,
                    cancelId: 2
                });
                if (choice.response === 2) return { canceled: true };
                replace = choice.response === 1;
            }

            try {
                const res = await processManager.importConfigs(parsed, { replace });
                refreshTrayMenu(settingsRef.current);
                return { canceled: false, count: res.count, processes: res.processes };
            } catch (err) {
                return { canceled: false, error: err.message };
            }
        });

        // Logs
        ipcMain.handle('rpm:get-logs', (_e, id) => processManager.getLogs(id));
        ipcMain.handle('rpm:clear-logs', (_e, id) => processManager.clearLogs(id));
        ipcMain.handle('rpm:open-log-file', (_e, id) => {
            const logFile = processManager.getLogFilePath(id);
            if (fs.existsSync(logFile)) shell.showItemInFolder(logFile);
            else shell.openPath(path.dirname(logFile));
        });

        // Native file & folder pickers
        ipcMain.handle('rpm:browse-file', async (_e, title = 'Select Script or Executable') => {
            const result = await dialog.showOpenDialog(mainWindow, {
                title,
                properties: ['openFile']
            });
            return result.canceled ? null : result.filePaths[0];
        });

        ipcMain.handle('rpm:browse-folder', async (_e, title = 'Select Working Directory') => {
            const result = await dialog.showOpenDialog(mainWindow, {
                title,
                properties: ['openDirectory']
            });
            return result.canceled ? null : result.filePaths[0];
        });

        // Settings
        ipcMain.handle('rpm:get-settings', () => settingsRef.current);
        ipcMain.handle('rpm:update-settings', (_e, patch) => {
            const next = { ...settingsRef.current, ...patch };
            if (typeof next.staggerDelaySec !== 'number' || !Number.isFinite(next.staggerDelaySec)) {
                next.staggerDelaySec = 3;
            }
            next.staggerDelaySec = Math.max(0, Math.round(next.staggerDelaySec));
            settingsRef.current = next;
            saveSettings(settingsRef.current);
            if (typeof patch.autoStart === 'boolean') {
                applyAutoStart(patch.autoStart);
            }
            refreshTrayMenu(settingsRef.current);
            return settingsRef.current;
        });

        // Pingdoe & External Links
        ipcMain.handle('rpm:test-pingdoe', (_e, url) => processManager.sendPingdoePing(url));
        ipcMain.handle('rpm:open-external', (_e, url) => {
            if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
                return shell.openExternal(url);
            }
        });

        // Plugins
        ipcMain.handle('rpm:get-plugins', () => pluginManager.list());
        ipcMain.handle('rpm:reload-plugins', () => pluginManager.scan());
        ipcMain.handle('rpm:open-plugins-folder', () => pluginManager.openPluginsFolder());

        // Safe per-process config access for plugins
        ipcMain.handle('rpm:list-process-configs', (_e, id) => {
            const snap = processManager.getSnapshot(id);
            if (!snap) return [];
            return pluginManager.listProcessConfigs(snap.cwd);
        });

        ipcMain.handle('rpm:read-process-file', (_e, id, relPath) => {
            const snap = processManager.getSnapshot(id);
            if (!snap) throw new Error('Process not found.');
            return pluginManager.readProcessFile(snap.cwd, relPath);
        });

        ipcMain.handle('rpm:write-process-file', (_e, id, relPath, content) => {
            const snap = processManager.getSnapshot(id);
            if (!snap) throw new Error('Process not found.');
            return pluginManager.writeProcessFile(snap.cwd, relPath, content);
        });
    }

    // --- App Lifecycle ---
    app.on('second-instance', () => showMainWindow());

    app.on('before-quit', async (event) => {
        isQuitting = true;
        if (processManager && !isCleaningUp) {
            event.preventDefault();
            isCleaningUp = true;
            try {
                await processManager.stopAll();
            } catch (err) {
                console.error('Error stopping child processes on quit:', err);
            }
            app.quit();
        }
    });

    app.whenReady().then(() => {
        const settingsRef = { current: loadSettings() };

        if (!settingsRef.current.autoStartInitialized) {
            settingsRef.current.autoStart = true;
            settingsRef.current.autoStartInitialized = true;
            saveSettings(settingsRef.current);
        }
        applyAutoStart(settingsRef.current.autoStart);

        const dataDir = app.getPath('userData');
        processManager = new ProcessManager(dataDir);
        pluginManager = new PluginManager(dataDir);

        let trayDebounce = null;
        processManager.on('state', (snapshot) => {
            sendToRenderer('rpm:process-state', snapshot);
            clearTimeout(trayDebounce);
            trayDebounce = setTimeout(() => refreshTrayMenu(settingsRef.current), 250);
        });

        processManager.on('log', (entry) => {
            sendToRenderer('rpm:process-log', entry);
        });

        processManager.on('metric', (payload) => {
            sendToRenderer('rpm:process-metric', payload);
        });

        registerIpc(settingsRef);
        createTray(settingsRef.current);

        const startHidden = process.argv.includes('--hidden');
        createWindow(startHidden);

        // Stagger auto-started scripts on launch
        processManager.startAllAuto(settingsRef.current.staggerDelaySec);

        if (settingsRef.current.autoUpdate !== false) {
            setTimeout(() => checkForAppUpdates(false), 5000);
            setInterval(() => {
                const latest = loadSettings();
                if (latest.autoUpdate !== false) checkForAppUpdates(false);
            }, 12 * 60 * 60 * 1000);
        }

        app.on('activate', () => showMainWindow());
    });

    app.on('window-all-closed', () => {
        if (isQuitting && process.platform !== 'darwin') {
            app.quit();
        }
    });
}

// Copyright notice

/* Refloow Process Manager
 * Copyright (C) 2026  Veljko Vuckovic (Refloow) <legal@refloow.com>
 * Code origin: https://github.com/Refloow/Refloow-Process-Manager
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
