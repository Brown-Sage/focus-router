import { contextBridge, ipcRenderer } from 'electron';
import type {
  GamifySnapshot,
  HelperStateLite,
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
  getStats: (rangeDays?: number) => ipcRenderer.invoke('stats:get', rangeDays),
  getBlocklist: () => ipcRenderer.invoke('blocklist:get'),
  setPresetEnabled: (domain, enabled) =>
    ipcRenderer.invoke('blocklist:set-preset', domain, enabled),
  addCustomDomain: (domain) => ipcRenderer.invoke('blocklist:add-custom', domain),
  removeCustomDomain: (domain) =>
    ipcRenderer.invoke('blocklist:remove-custom', domain),
  buyDomainPass: (domain) => ipcRenderer.invoke('passes:buy-domain', domain),
  buyBreakPass: () => ipcRenderer.invoke('passes:buy-break'),
  setStrict: (strict) => ipcRenderer.invoke('settings:set-strict', strict),
  getPrefs: () => ipcRenderer.invoke('settings:get-prefs'),
  setAutostart: (enabled) => ipcRenderer.invoke('settings:set-autostart', enabled),
  setNotifications: (enabled) =>
    ipcRenderer.invoke('settings:set-notifications', enabled),
  setSounds: (enabled) => ipcRenderer.invoke('settings:set-sounds', enabled),
  setTheme: (id) => ipcRenderer.invoke('settings:set-theme', id),
  setSessionMode: (mode) => ipcRenderer.invoke('sites:set-mode', mode),
  setDailyGoal: (sessions) =>
    ipcRenderer.invoke('settings:set-daily-goal', sessions),
  exportCsv: () => ipcRenderer.invoke('stats:export-csv'),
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
  onHelper: (cb: (state: HelperStateLite) => void) => {
    const listener = (_event: unknown, state: HelperStateLite) => cb(state);
    ipcRenderer.on('helper:update', listener);
    return () => {
      ipcRenderer.removeListener('helper:update', listener);
    };
  },
};

contextBridge.exposeInMainWorld('api', api);
