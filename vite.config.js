import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';

/** @type {import('vite').UserConfig} */
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    return {
        plugins: [react(), tailwindcss()],
        server: {
            port: 3001
        },
        preview: {
            port: 3001
        },
        define: {
            'process.env.VITE_VAPID_PUBLIC_KEY': JSON.stringify(env.VITE_VAPID_PUBLIC_KEY || ''),
            'process.env.VITE_PUSH_API_URL': JSON.stringify(env.VITE_PUSH_API_URL || ''),
            'process.env.VITE_PUSH_API_KEY': JSON.stringify(env.VITE_PUSH_API_KEY || ''),
        },
    };
});
