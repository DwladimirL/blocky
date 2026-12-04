import { defineConfig } from 'vite';

// BL-MCP: empaqueta el servidor en un solo archivo para Node (`npm run mcp:build` → tools/mcp/dist/blocky-mcp.mjs).
// Todo va dentro (Rapier con su WebAssembly, Three, el SDK de MCP y zod): basta `node blocky-mcp.mjs`, sin node_modules al lado.
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'tools/mcp/servidor.ts',
    outDir: 'tools/mcp/dist',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: { output: { format: 'es', entryFileNames: 'blocky-mcp.mjs', inlineDynamicImports: true } },
  },
  ssr: { noExternal: true, target: 'node' },
});
