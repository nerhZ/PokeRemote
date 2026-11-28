import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import stylex from '@stylexjs/unplugin';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter({ fallback: '404.html' }),
			paths: {
				base:
					process.env.NODE_ENV === 'production' || process.argv.includes('preview')
						? (process.env.BASE_PATH as `/${string}` | undefined)
						: ''
			}
		}),

		{
			...stylex.vite({
				useCSSLayers: true,
				enableFontSizePxToRem: true
			}),
			// The StyleX plugin defaults to enforce: 'pre', which would run it
			// before the Svelte compiler. Reset it so sveltekit() transforms
			// .svelte files first.
			enforce: undefined,
			// SvelteKit does not support Vite's transformIndexHtml hook; dev
			// CSS and runtime HMR are already wired in src/routes/+layout.svelte.
			transformIndexHtml: undefined
		}
	]
});
