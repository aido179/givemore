import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  if (mode === "production") {
    const missing = ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"].filter(
      (key) => !(process.env[key] || env[key]),
    );
    if (missing.length) {
      throw new Error(
        `Missing ${missing.join(" and ")}. Set them before the production build. On Railway they must be service variables, because Vite bakes them into the client.`,
      );
    }
  }
  return {
    plugins: [react()],
    server: { proxy: { "/api": "http://localhost:3000" } },
  };
});
