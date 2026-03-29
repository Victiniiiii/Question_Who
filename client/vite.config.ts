import { defineConfig } from "vite";

export default defineConfig({
	root: ".",
	publicDir: "public", // put images/ and style.css here
	build: {
		outDir: "dist",
		emptyOutDir: true,
	},
	server: {
		port: 5173,
	},
});
