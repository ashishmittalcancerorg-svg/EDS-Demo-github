import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
// The template engine is used only by this local development tool.
// eslint-disable-next-line import/no-extraneous-dependencies
import Mustache from 'mustache';

const root = resolve(import.meta.dirname, '../..');
const templatePath = resolve(root, 'cf-templates/press-release-page.html');
const fixturePath = process.env.PRESS_RELEASE_CF_JSON
  ? resolve(process.env.PRESS_RELEASE_CF_JSON)
  : resolve(root, 'fixtures/press-release.sample.json');
const port = Number(process.env.PRESS_RELEASE_CF_PORT || 3010);
const aemOrigin = process.env.AEM_CF_ORIGIN || 'http://localhost:4502';
const aemUser = process.env.AEM_CF_USER || 'admin';
const aemPassword = process.env.AEM_CF_PASSWORD || 'admin';
const indexPath = process.env.AEM_CF_INDEX || '/content/dam/acs/pressroom/press-releases.json';
const useAem = process.env.PRESS_RELEASE_CF_SOURCE !== 'fixture';

const publicDirectories = ['blocks', 'fonts', 'icons', 'scripts', 'styles'];
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

function aemHeaders() {
  return {
    Accept: 'application/json',
    Authorization: `Basic ${Buffer.from(`${aemUser}:${aemPassword}`).toString('base64')}`,
  };
}

async function serveProjectFile(pathname, response) {
  if (pathname.startsWith('/content/dam/')) {
    const aemResponse = await fetch(`${aemOrigin}${pathname}`, { headers: aemHeaders() });
    if (!aemResponse.ok) return false;
    response.writeHead(200, {
      'Content-Type': aemResponse.headers.get('content-type') || 'application/octet-stream',
    });
    response.end(Buffer.from(await aemResponse.arrayBuffer()));
    return true;
  }

  const topLevelDirectory = pathname.split('/')[1];
  if (!publicDirectories.includes(topLevelDirectory)) return false;

  const filePath = resolve(root, `.${pathname}`);
  if (!filePath.startsWith(`${root}\\`)) return false;

  try {
    const file = await readFile(filePath);
    response.writeHead(200, { 'Content-Type': contentTypes[extname(filePath)] || 'application/octet-stream' });
    response.end(file);
    return true;
  } catch {
    return false;
  }
}

async function fetchAemJson(pathname) {
  const response = await fetch(`${aemOrigin}${pathname}`, { headers: aemHeaders() });
  if (!response.ok) throw new Error(`AEM returned ${response.status} for ${pathname}`);
  return response.json();
}

function findFragmentPath(resource) {
  if (!resource || typeof resource !== 'object') return null;
  if (typeof resource.fragmentPath === 'string') return resource.fragmentPath;
  return Object.values(resource)
    .map((value) => findFragmentPath(value))
    .find((fragmentPath) => fragmentPath) || null;
}

async function fragmentPathForPage(slug) {
  const response = await fetch(
    `${aemOrigin}/content/acs/pressroom/${slug}.infinity.json`,
    { headers: aemHeaders() },
  );
  if (!response.ok) return null;
  return findFragmentPath(await response.json());
}

async function loadRelease(pathname) {
  if (process.env.PRESS_RELEASE_CF_JSON || !useAem) {
    return JSON.parse(await readFile(fixturePath, 'utf8'));
  }

  const slug = pathname.split('/').filter(Boolean).at(-1);
  const pageFragmentPath = await fragmentPathForPage(slug);
  if (pageFragmentPath) {
    return fetchAemJson(`${pageFragmentPath.replace('/content/dam', '/api/assets')}.json`);
  }

  const releases = await fetchAemJson(indexPath);
  const release = releases.find(({ name, path }) => name === slug || path?.endsWith(`/${slug}`));
  if (!release) throw new Error(`No Content Fragment found for /pressroom/${slug}`);

  const assetPath = release.path.replace('/content/dam', '/api/assets');
  return fetchAemJson(`${assetPath}.json`);
}

function normalizeRelease(release) {
  const publishDate = release.properties?.elements?.publishDate?.value;
  if (typeof publishDate === 'number') {
    release.properties.elements.publishDate.value = new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(publishDate));
  }
  return release;
}

async function renderRelease(pathname) {
  const [template, release] = await Promise.all([
    readFile(templatePath, 'utf8'),
    loadRelease(pathname),
  ]);
  const html = Mustache.render(template, normalizeRelease(release));
  return html.replace(
    '</head>',
    '<link rel="stylesheet" href="/styles/styles.css"><script src="/scripts/scripts.js" type="module"></script></head>',
  );
}

const server = createServer(async (request, response) => {
  const pathname = request.url?.split('?')[0] || '/';
  if (await serveProjectFile(pathname, response)) return;

  if (pathname === '/nav.plain.html') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end('<div><p><a href="/pressroom">ACS Pressroom</a></p></div><div><ul><li><a href="/pressroom/releases">News Releases</a></li><li><a href="/pressroom/media-relations-contacts">Media Contacts</a></li></ul></div><div><p><a href="https://www.cancer.org/">cancer.org</a></p></div>');
    return;
  }

  if (pathname === '/footer.plain.html') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end('<div><p><strong>Every cancer. Every life.</strong></p><p><a href="tel:8002272345">800.227.2345</a></p></div>');
    return;
  }

  if (!pathname.startsWith('/pressroom/')) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }

  try {
    const html = await renderRelease(pathname);
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(html);
  } catch (error) {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end(`Unable to render Content Fragment: ${error.message}`);
  }
});

server.listen(port, '127.0.0.1', () => {
  // eslint-disable-next-line no-console
  console.log(`Press Release EDS preview available at http://127.0.0.1:${port}/pressroom/living-alone`);
  // eslint-disable-next-line no-console
  console.log(`Content Fragment source: ${process.env.PRESS_RELEASE_CF_JSON || aemOrigin}`);
});
