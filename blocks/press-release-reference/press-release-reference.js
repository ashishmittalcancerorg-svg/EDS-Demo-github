import { getMetadata, loadScript } from '../../scripts/aem.js';
// eslint-disable-next-line import/no-cycle
import { moveInstrumentation } from '../../scripts/scripts.js';

const CONTENT_FRAGMENT_ROOT = '/content/dam/acs/pressroom/';
const GRAPHQL_ENDPOINT_METADATA = 'press-release-graphql-endpoint';

let domPurifyPromise;

function getFragmentPath(block) {
  const field = block.querySelector('[data-aue-prop="fragmentPath"]');
  return field?.querySelector('a')?.getAttribute('href')?.trim()
    || field?.textContent.trim()
    || block.querySelector('a')?.getAttribute('href')?.trim()
    || block.textContent.trim();
}

function validateFragmentPath(fragmentPath) {
  if (!fragmentPath.startsWith(CONTENT_FRAGMENT_ROOT)) {
    throw new Error(`Content Fragment must be under ${CONTENT_FRAGMENT_ROOT}`);
  }

  const segments = fragmentPath.slice(CONTENT_FRAGMENT_ROOT.length).split('/').filter(Boolean);
  if (!segments.length || segments.includes('..')) {
    throw new Error('Content Fragment path is invalid');
  }
}

async function sanitizeContent(html) {
  if (!domPurifyPromise) {
    domPurifyPromise = loadScript(`${window.hlx.codeBasePath}/scripts/dompurify.min.js`);
  }
  await domPurifyPromise;
  return window.DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
}

function formatPublishDate(value) {
  if (!value) return '';
  const numericValue = String(value);
  const normalizedValue = /^\d{10,13}$/.test(numericValue)
    ? Number(numericValue) * (numericValue.length === 10 ? 1000 : 1)
    : value;
  const date = new Date(normalizedValue);
  if (Number.isNaN(date.getTime())) return numericValue;

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function createRichText(className, html) {
  const element = document.createElement('div');
  element.className = className;
  element.innerHTML = html;
  return element;
}

function createImage(image, title, graphqlEndpoint) {
  /* eslint-disable no-underscore-dangle */
  if (!image?._publishUrl && !image?._path) return null;

  const paragraph = document.createElement('p');
  const picture = document.createElement('picture');
  const img = document.createElement('img');
  img.src = image._publishUrl || new URL(image._path, graphqlEndpoint).href;
  img.alt = title || '';
  img.loading = 'eager';
  if (image.width) img.width = image.width;
  if (image.height) img.height = image.height;
  picture.append(img);
  paragraph.append(picture);
  /* eslint-enable no-underscore-dangle */
  return paragraph;
}

async function renderRelease(block, release, graphqlEndpoint) {
  if (!release?.title) {
    throw new Error('Persisted GraphQL query returned no press release');
  }

  const [subtitle, body] = await Promise.all([
    sanitizeContent(release.subtitle?.html || ''),
    sanitizeContent(release.body?.html || ''),
  ]);

  const hero = document.createElement('div');
  hero.className = 'press-release-hero';
  const image = createImage(release.heroImage, release.title, graphqlEndpoint);
  if (image) hero.append(image);

  const date = document.createElement('p');
  date.className = 'press-release-hero-date';
  date.textContent = formatPublishDate(release.publishDate);
  hero.append(date);

  const heading = document.createElement('h1');
  heading.textContent = release.title;
  hero.append(heading);
  if (subtitle) hero.append(createRichText('press-release-hero-subtitle', subtitle));

  const fragmentField = block.querySelector('[data-aue-prop="fragmentPath"]');
  if (fragmentField) moveInstrumentation(fragmentField, hero);

  const content = [hero];
  if (release.summary?.plaintext) {
    const summary = document.createElement('div');
    summary.className = 'press-release-body press-release-summary';
    const summaryContent = document.createElement('div');
    const label = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = 'Key information';
    label.append(strong);
    const text = document.createElement('p');
    text.textContent = release.summary.plaintext;
    summaryContent.append(label, text);
    summary.append(summaryContent);
    content.push(summary);
  }

  if (body) {
    const bodyBlock = document.createElement('div');
    bodyBlock.className = 'press-release-body';
    bodyBlock.append(createRichText('press-release-body-content', body));
    content.push(bodyBlock);
  }

  block.replaceChildren(...content);
}

function showError(block, error) {
  const message = document.createElement('p');
  message.className = 'press-release-reference-error';
  message.setAttribute('role', 'alert');
  message.textContent = 'Unable to load this press release. Please try again later.';
  block.replaceChildren(message);
  // eslint-disable-next-line no-console
  console.error('Failed to load the referenced press release Content Fragment', error);
}

export default async function decorate(block) {
  const fragmentPath = getFragmentPath(block);
  block.dataset.releasePath = fragmentPath;
  block.setAttribute('aria-busy', 'true');

  try {
    validateFragmentPath(fragmentPath);
    const graphqlEndpoint = getMetadata(GRAPHQL_ENDPOINT_METADATA);
    if (!graphqlEndpoint) {
      throw new Error(`Missing ${GRAPHQL_ENDPOINT_METADATA} metadata`);
    }

    const encodedFragmentPath = encodeURIComponent(fragmentPath).replace(/%2F/gi, '/');
    const response = await fetch(`${graphqlEndpoint};path=${encodedFragmentPath}`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Persisted GraphQL query returned ${response.status}`);
    }

    const payload = await response.json();
    if (payload.errors?.length) {
      throw new Error(payload.errors.map(({ message }) => message).join('; '));
    }
    await renderRelease(block, payload.data?.pressReleaseByPath?.item, graphqlEndpoint);
  } catch (error) {
    showError(block, error);
  } finally {
    block.removeAttribute('aria-busy');
  }
}
