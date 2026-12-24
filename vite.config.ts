import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the site from a folder with the name of the repository.
  base: command === "build" || isPreview ? "/liwa/" : "/",
  plugins: [react()],
  build: { target: "es2023" },
  test: { include: ["test/**/*.test.ts"] },
}));
