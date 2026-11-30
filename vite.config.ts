import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const FORBIDDEN_CLIENT_ENV_VARS = [
  'VITE_SUPABASE_SERVICE_ROLE_KEY',
  'VITE_SMTP_PASS',
  'VITE_GMAIL_APP_PASSWORD',
  'VITE_TURNSTILE_SECRET_KEY',
  'VITE_CLOUDINARY_API_SECRET',
  'VITE_ADMIN_PASSCODE',
  'VITE_SESSION_SECRET',
  'NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY',
  'NEXT_PUBLIC_SMTP_PASS',
  'NEXT_PUBLIC_TURNSTILE_SECRET_KEY',
] as const;

const SERVER_ONLY_SECRET_KEYS = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'SMTP_PASS',
  'GMAIL_APP_PASSWORD',
  'TURNSTILE_SECRET_KEY',
  'CLOUDINARY_API_SECRET',
  'ADMIN_PASSCODE',
  'SESSION_SECRET',
] as const;

function collectTextBundleFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTextBundleFiles(full));
    } else if (/\.(?:js|mjs|cjs|css|html|json)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

export default defineConfig(() => {
  return {
    // Strictly restrict client-exposed env vars to explicit public VITE_ keys only
    envPrefix: ['VITE_'],
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'verify-no-leaked-server-secrets',
        configResolved(): void {
          for (const forbidden of FORBIDDEN_CLIENT_ENV_VARS) {
            if (process.env[forbidden] && process.env[forbidden]?.trim() !== '') {
              throw new Error(
                `[Raasa Security] Forbidden public env var "${forbidden}" detected! Never prefix server secrets with VITE_ or NEXT_PUBLIC_.`
              );
            }
          }
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const files = collectTextBundleFiles(distDir);
          const activeSecrets = SERVER_ONLY_SECRET_KEYS.map((key) => ({
            key,
            val: (process.env[key] || '').trim(),
          })).filter((entry) => entry.val.length >= 6 && !entry.val.startsWith('MY_'));

          for (const file of files) {
            const content = fs.readFileSync(file, 'utf8');
            for (const forbidden of FORBIDDEN_CLIENT_ENV_VARS) {
              if (content.includes(forbidden)) {
                throw new Error(
                  `[Raasa Security] Client bundle "${path.basename(file)}" references forbidden secret "${forbidden}".`
                );
              }
            }
            if (/sb_secret_[A-Za-z0-9_-]{12,}/.test(content)) {
              throw new Error(
                `[Raasa Security] Supabase secret key pattern detected inside client bundle "${path.basename(file)}".`
              );
            }
            for (const secret of activeSecrets) {
              if (content.includes(secret.val)) {
                throw new Error(
                  `[Raasa Security] Value of server secret "${secret.key}" leaked into client bundle "${path.basename(file)}"!`
                );
              }
            }
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
      dedupe: ['react', 'react-dom'],
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'motion/react', 'lucide-react'],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
