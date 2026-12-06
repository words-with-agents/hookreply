import { defineConfig, type UserConfig } from "tsdown";

const config: UserConfig = defineConfig({
  entry: { index: "src/index.ts" },
  format: ["esm"],
  fixedExtension: true,
  dts: true,
  clean: true,
  publint: true,
});

export default config;
