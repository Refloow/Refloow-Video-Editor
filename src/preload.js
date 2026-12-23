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

    minimize: () => ipcRenderer.send('window-minimize'),
    maximize: () => ipcRenderer.send('window-maximize'),
    close: () => ipcRenderer.send('window-close'),
    openLink: (url) => ipcRenderer.send('open-external-link', url)
});
