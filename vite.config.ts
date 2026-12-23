import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

export default defineConfig(({ mode }) => ({
  base: './',
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
    // Don't watch runtime files (DB, backups, builds): they change while the app runs and crash the watcher.
    watch: {
      ignored: ["**/data/**", "**/backups/**", "**/release/**", "**/*.db", "**/*.db-*"],
    },
    proxy: {
      '/api': 'http://localhost:3001'
    }
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
}));