// node tools/build.mjs        src + resources → dist/index.html (단일 파일)
// node tools/build.mjs --dev  개발 서버 (새로고침하면 다시 번들링)
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as esbuild from 'esbuild';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT_TAG = '<script type="module" src="./main.js"></script>';

const readHtml = () => readFile(join(ROOT, 'src/index.html'), 'utf8');
const readResource = (path) => readFile(join(ROOT, 'resources', path));

// 게임에 쓰는 리소스 목록. 개발 서버도 이 목록에 있는 파일만 내보내므로
// 등록을 빠뜨리면 빌드 후가 아니라 개발 중에 바로 드러난다.
const readResourceList = async () =>
  JSON.parse(await readFile(join(ROOT, 'src/data/resources.json'), 'utf8'));

async function bundle(options) {
  const { outputFiles } = await esbuild.build({
    entryPoints: [join(ROOT, 'src/main.js')],
    outdir: join(ROOT, 'dist'),
    bundle: true,
    format: 'esm',
    target: 'es2022',
    write: false,
    ...options,
  });
  if (outputFiles.length !== 1) {
    throw new Error('번들 결과가 JS 하나가 아닙니다. CSS는 JS에서 import하지 말고 index.html에 넣으세요.');
  }
  return outputFiles[0].text;
}

async function build() {
  const html = await readHtml();
  if (!html.includes(SCRIPT_TAG)) {
    throw new Error(`src/index.html에 ${SCRIPT_TAG} 태그가 없습니다.`);
  }

  const resources = await Promise.all(
    (await readResourceList()).map(async (path) => {
      // 모델은 압축하면 크게 줄어든다. 브라우저에 들어 있는 DecompressionStream으로 푼다.
      const base64 = gzipSync(await readResource(path), { level: 9 }).toString('base64');
      return `<script type="text/plain" data-resource="${path}">${base64}</script>`;
    }),
  );

  // 코드 안의 문자열이 인라인 <script>를 일찍 닫지 않게 한다.
  const code = (await bundle({ minify: true, define: { __DEV__: 'false' } })).replaceAll('</script', '<\\/script');
  const output = html.replace(
    SCRIPT_TAG,
    () => `${resources.join('\n')}\n<script type="module">${code}</script>`,
  );

  await mkdir(join(ROOT, 'dist'), { recursive: true });
  await writeFile(join(ROOT, 'dist/index.html'), output);
  const mb = (Buffer.byteLength(output) / 1024 / 1024).toFixed(1);
  console.log(`dist/index.html  ${mb} MB  (리소스 ${resources.length}개 포함)`);
}

async function handleRequest(url) {
  if (url === '/') return ['text/html; charset=utf-8', await readHtml()];
  if (url === '/main.js') {
    return ['text/javascript; charset=utf-8', await bundle({ sourcemap: 'inline', define: { __DEV__: 'true' } })];
  }
  if (url.startsWith('/resources/')) {
    const path = url.slice('/resources/'.length);
    if ((await readResourceList()).includes(path)) {
      return ['application/octet-stream', await readResource(path)];
    }
  }
  return null;
}

function dev() {
  const port = Number(process.env.PORT ?? 5173);
  const server = createServer(async (req, res) => {
    try {
      const result = await handleRequest(decodeURIComponent(req.url.split('?')[0]));
      if (!result) return res.writeHead(404).end('Not found');
      res.writeHead(200, { 'Content-Type': result[0], 'Cache-Control': 'no-store' });
      res.end(result[1]);
    } catch (error) {
      console.error(error.message);
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(error.message);
    }
  });
  // 비공개 리소스를 내보내므로 이 컴퓨터에서만 접속할 수 있게 한다.
  server.listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
}

if (process.argv.includes('--dev')) dev();
else await build();
