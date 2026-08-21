import { contextBridge, ipcRenderer } from 'electron';
import type {
  GamifySnapshot,
  SessionApi,
  SessionSettings,
  SessionSnapshot,
} from './shared/types';

const api: SessionApi = {
  getSnapshot: () => ipcRenderer.invoke('session:get'),
  start: () => ipcRenderer.invoke('session:start'),
  pause: () => ipcRenderer.invoke('session:pause'),
  resume: () => ipcRenderer.invoke('session:resume'),
  reset: () => ipcRenderer.invoke('session:reset'),
  skip: () => ipcRenderer.invoke('session:skip'),
  setSettings: (settings: SessionSettings) =>
    ipcRenderer.invoke('session:set-settings', settings),
  getGamify: () => ipcRenderer.invoke('gamify:get'),
  getStats: () => ipcRenderer.invoke('stats:get'),
  onUpdate: (cb: (snapshot: SessionSnapshot) => void) => {
    const listener = (_event: unknown, snapshot: SessionSnapshot) => cb(snapshot);
    ipcRenderer.on('session:update', listener);
    return () => {
      ipcRenderer.removeListener('session:update', listener);
    };
  },
  onGamify: (cb: (snapshot: GamifySnapshot) => void) => {
    const listener = (_event: unknown, snapshot: GamifySnapshot) => cb(snapshot);
    ipcRenderer.on('gamify:update', listener);
    return () => {
      ipcRenderer.removeListener('gamify:update', listener);
    };
  },
};

contextBridge.exposeInMainWorld('api', api);
