import { defineConfig } from "vite";
import fs from "node:fs";
import path from "node:path";

function copyCesiumAssets() {
  return {
    name: "copy-cesium-assets",
    closeBundle() {
      const srcBase = path.resolve("node_modules/cesium/Build/Cesium");
      const dstBase = path.resolve("dist/cesium");
      fs.mkdirSync(dstBase, { recursive: true });
      for (const dir of ["Workers", "ThirdParty", "Assets", "Widgets"]) {
        fs.cpSync(path.join(srcBase, dir), path.join(dstBase, dir), { recursive: true });
      }
    },
  };
}

export default defineConfig({
  base: "./",
  define: {
    CESIUM_BASE_URL: JSON.stringify("./cesium/"),
  },
  plugins: [copyCesiumAssets()],
  build: {
    outDir: "dist",
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 5500,
    rollupOptions: {
      input: {
        main: path.resolve("index.html"),
        household: path.resolve("household/index.html"),
      },
    },
  },
});
