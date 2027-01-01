import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		globals: true,
		environment: "node",
		globalSetup: ["./src/tests/global-setup.ts"],
		setupFiles: ["./src/tests/setup.ts"],
		fileParallelism: false,
		testTimeout: 15000,
		hookTimeout: 30000,
	},
});
