import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: ['@molly/shared', '@molly/database', '@molly/provider-registry', '@molly/model-router', '@molly/usage-tracker', '@molly/workspace-engine', '@molly/research-engine', '@molly/artifact-engine', '@molly/session-manager', '@molly/tool-engine', '@molly/verification-engine', '@molly/agent-core'] })],
    build: {
      rollupOptions: {
        external: ['node:sqlite'],
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
      },
    },
    plugins: [react(), tailwindcss()],
  },
});
