import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { CALLS } from './api.ts';
const api: Record<string, unknown> = Object.fromEntries(CALLS.map(c => [c, (...a: unknown[]) => ipcRenderer.invoke(c, ...a)]));
api.stream = (l: string[]) => ipcRenderer.send('stream', l);
api.dirty = (d: boolean) => ipcRenderer.send('dirty', d);
api.pathOf = (f: File) => webUtils.getPathForFile(f);
api.flushed = () => ipcRenderer.send('flushed');
api.on = (ev: string, f: (v: unknown) => void) => { if (!['state', 'log', 'streamfail', 'flush', 'dmx', 'mirrorend'].includes(ev)) return () => {}; const h = (_: unknown, v: unknown) => f(v); ipcRenderer.on(ev, h); return () => ipcRenderer.off(ev, h); };
contextBridge.exposeInMainWorld('lp', api);
