// Junta src/ num único ficheiro: dist/idml-viewer.html. Uso: node scripts/build.mjs
import{readFileSync,writeFileSync}from'node:fs';
const src=f=>readFileSync(new URL('../src/'+f,import.meta.url),'utf8');
const html=src('index.html')
 .replaceAll("'self' ",'')
 .replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,f)=>`<style>\n${src(f)}</style>`)
 .replace(/<script src="([^"]+)"><\/script>/g,(_,f)=>`<script>\n${src(f).replace(/<\/script/gi,'<\\/script')}\n</script>`);
writeFileSync(new URL('../dist/idml-viewer.html',import.meta.url),html);
console.log('dist/idml-viewer.html',Math.round(html.length/1024)+' KB');
