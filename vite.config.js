import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  base: "/asset/",
  plugins: [vue()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./tests/setup.js"],
    include: ["src/**/*.test.js", "tests/**/*.test.js"],
    coverage: {
      provider: "v8",
      reportsDirectory: "./coverage",
      reporter: ["text", "html"],
      include: ["src/**/*.{js,vue}"],
      exclude: ["src/**/*.test.js"],
      all: true,
      // presence 方式 (src 全体を対象) への移行中。目標は全て 100 で、
      // ここは現時点で到達済みの水準を下回らないための床 (ratchet)。
      // 残りは主に features/*ViewModel とチャート部品の分岐。
      thresholds: {
        lines: 98,
        functions: 97,
        branches: 93,
        statements: 97,
      },
    },
  },
});
