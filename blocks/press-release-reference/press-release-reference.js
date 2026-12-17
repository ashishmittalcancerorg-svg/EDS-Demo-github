import { loadScript } from '../../scripts/aem.js';

const CONTENT_FRAGMENT_ROOT = '/content/dam/acs/pressroom/';
const DELIVERY_ROOT = '/pressroom-content/';

let domPurifyPromise;

function getFragmentPath(block) {
  const field = block.querySelector('[data-aue-prop="fragmentPath"]');
  return field?.querySelector('a')?.getAttribute('href')?.trim()
    || field?.textContent.trim()
    || block.querySelector('a')?.getAttribute('href')?.trim()
    || block.textContent.trim();
}

function getDeliveryPath(fragmentPath) {
  if (!fragmentPath.startsWith(CONTENT_FRAGMENT_ROOT)) {
    throw new Error(`Content Fragment must be under ${CONTENT_FRAGMENT_ROOT}`);
  }

  const relativePath = fragmentPath.slice(CONTENT_FRAGMENT_ROOT.length);
  const segments = relativePath.split('/').filter(Boolean);
  if (!segments.length || segments.includes('..')) {
    throw new Error('Content Fragment path is invalid');
  }

  return `${DELIVERY_ROOT}${segments.map(encodeURIComponent).join('/')}.plain.html`;
}

async function sanitizeContent(html) {
  if (!domPurifyPromise) {
    domPurifyPromise = loadScript(`${window.hlx.codeBasePath}/scripts/dompurify.min.js`);
  }
  await domPurifyPromise;
  return window.DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
}

function formatPublishDate(container) {
  const dateElement = container.querySelector('.press-release-hero-date');
  const dateValue = dateElement?.textContent.trim();
  if (!dateValue || !/^\d{10,13}$/.test(dateValue)) return;

  const timestamp = Number(dateValue) * (dateValue.length === 10 ? 1000 : 1);
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return;

  dateElement.textContent = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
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
    const response = await fetch(getDeliveryPath(fragmentPath), {
      headers: { Accept: 'text/html' },
    });
    if (!response.ok) {
      throw new Error(`Content Fragment delivery returned ${response.status}`);
    }

    const sanitizedHtml = await sanitizeContent(await response.text());
    const parsedDocument = new DOMParser().parseFromString(sanitizedHtml, 'text/html');
    const renderedContent = parsedDocument.querySelector('main') || parsedDocument.body;
    if (!renderedContent?.children.length) {
      throw new Error('Content Fragment delivery returned no renderable content');
    }

    block.replaceChildren(...renderedContent.children);
    formatPublishDate(block);
  } catch (error) {
    showError(block, error);
  } finally {
    block.removeAttribute('aria-busy');
  }
}
