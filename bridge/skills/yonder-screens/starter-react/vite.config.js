// The build of a theme: one dist/index.html with each script, style sheet, picture and font in it. The page on the
// phone has no network, so nothing may load from the web.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({ plugins: [react(), viteSingleFile()], build: { outDir: "dist" } });
