import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("todo", {
  platform: process.platform,
  invoke: (method: string, ...args: unknown[]) =>
    ipcRenderer.invoke("todo:invoke", method, ...args),
  onEvent: (callback: (event: unknown) => void) => {
    const listener = (_: unknown, event: unknown) => callback(event);
    ipcRenderer.on("todo:event", listener);
    return () => ipcRenderer.removeListener("todo:event", listener);
  },
});
