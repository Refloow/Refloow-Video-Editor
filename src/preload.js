const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    openFile: () => ipcRenderer.invoke('dialog:openFile'),
    extractWaveform: (filePath) => ipcRenderer.invoke('extract-waveform', filePath),
    getRenderCapabilities: () => ipcRenderer.invoke('render:capabilities'),
    chooseExportPath: (options) => ipcRenderer.invoke('dialog:chooseExportPath', options),
    renderVideo: (payload) => ipcRenderer.invoke('render-video', payload),
    cancelRender: () => ipcRenderer.invoke('render:cancel'),
    onRenderProgress: (callback) => {
        const handler = (_event, value) => callback(value);
        ipcRenderer.on('render-progress', handler);
        return () => ipcRenderer.removeListener('render-progress', handler);
    },
    // Project Save / Load APIs
    saveProject: (projectData, existingPath) => ipcRenderer.invoke('project:save', { projectData, existingPath }),
    saveProjectAs: (projectData) => ipcRenderer.invoke('project:saveAs', { projectData }),
    openProject: () => ipcRenderer.invoke('project:open'),

    // Persistent User Library APIs
    getUserLibrary: () => ipcRenderer.invoke('library:get'),
    saveUserLibrary: (items) => ipcRenderer.invoke('library:save', items),

    // Settings, Autosave & Close Protection APIs
    getSettings: () => ipcRenderer.invoke('settings:get'),
    saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
    resetSettings: () => ipcRenderer.invoke('settings:reset'),
    browseFolder: (title) => ipcRenderer.invoke('dialog:browseFolder', title),
    showInFolder: (filePath) => ipcRenderer.send('shell:showInFolder', filePath),
    writeAutosave: (projectData) => ipcRenderer.invoke('autosave:write', projectData),
    checkAutosave: () => ipcRenderer.invoke('autosave:check'),
    clearAutosave: () => ipcRenderer.invoke('autosave:clear'),
    setProjectDirty: (dirty) => ipcRenderer.send('project:set-dirty', dirty),
    confirmForceClose: () => ipcRenderer.send('window-force-close'),
    onRequestSaveAndClose: (callback) => {
        const handler = () => callback();
        ipcRenderer.on('project:request-save-and-close', handler);
        return () => ipcRenderer.removeListener('project:request-save-and-close', handler);
    },

    minimize: () => ipcRenderer.send('window-minimize'),
    maximize: () => ipcRenderer.send('window-maximize'),
    close: () => ipcRenderer.send('window-close'),
    openLink: (url) => ipcRenderer.send('open-external-link', url)
});
