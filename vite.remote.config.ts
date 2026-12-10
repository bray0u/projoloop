import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * The phone page as one file: its script and style sheet go inside the
 * HTML, so Remote's server has one file to serve and no path to resolve.
 */
function oneFile(): Plugin {
  return {
    name: 'projoloop-one-file',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') throw new Error('No page was built.');
      let html = String(page.source);
      for (const [name, file] of Object.entries(bundle)) {
        if (file === page) continue;
        const inside =
          file.type === 'chunk'
            ? `<script type="module">${file.code.replaceAll('</script', '<\\/script')}</script>`
            : `<style>${String(file.source).replaceAll('</style', '<\\/style')}</style>`;
        const tag = new RegExp(
          `<(script|link)[^>]*["']\\./${name.replaceAll('.', '\\.')}["'][^>]*>(</script>)?`,
        );
        if (!tag.test(html)) throw new Error(`${name} is not in the page.`);
        html = html.replace(tag, () => inside);
        Reflect.deleteProperty(bundle, name);
      }
      page.source = html;
    },
  };
}

// Remote's phone page: the kit's parts and style sheets, in one HTML file.
export default defineConfig({
  root: 'src/remote',
  base: './',
  plugins: [react(), oneFile()],
  build: {
    outDir: '../../dist/remote',
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: () => true,
  },
});
