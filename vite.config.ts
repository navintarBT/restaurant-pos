/// <reference types="vitest" />

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // manifest is managed in public/manifest.json
      manifest: false,
      workbox: {
        // Precache all build output
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff,woff2}"],
        // Default 2 MiB is too small now that the app has grown — raise the cap
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // SPA fallback — serve index.html for all navigation requests
        navigateFallback: "/index.html",
        // Don't intercept Firebase or emulator requests
        navigateFallbackDenylist: [/^\/__/, /\/firestore\.googleapis\.com/],
        runtimeCaching: [
          {
            // Cache Google Fonts (if used)
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com/,
            handler: "CacheFirst",
            options: { cacheName: "google-fonts", expiration: { maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // Split vendor libraries into their own chunks, separate from app
        // code. Vendor code barely ever changes between deploys, so once a
        // returning visitor has it cached, an app update only re-downloads
        // the (much smaller) app chunk instead of re-fetching everything.
        //
        // React must stay in the same chunk as the libraries built on it
        // (react-easy-crop, react-colorful, prop-types, scheduler, ...). A
        // separate "vendor-react" chunk made vendor <-> vendor-react import
        // each other in a cycle, so react-easy-crop's `extends React.Component`
        // ran before React existed and the whole app crashed on load.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("firebase")) return "vendor-firebase";
          if (id.includes("@ionic") || id.includes("ionicons")) return "vendor-ionic";
          return "vendor";
        },
      },
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/setupTests.ts",
  },
});
