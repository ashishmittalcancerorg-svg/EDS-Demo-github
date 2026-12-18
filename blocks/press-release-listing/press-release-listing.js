import { getMetadata } from '../../scripts/aem.js';

const GRAPHQL_ENDPOINT_METADATA = 'press-release-list-graphql-endpoint';
const PAGE_SIZE = 6;
const ALL_YEARS_START = '1900-01-01T00:00:00.000Z';
const ALL_YEARS_END = '2100-01-01T00:00:00.000Z';
const EARLIEST_FILTER_YEAR = 2010;

function getFieldValue(block, propertyName, rowIndex) {
  const field = block.querySelector(`[data-aue-prop="${propertyName}"]`);
  return field?.textContent.trim()
    || block.children[rowIndex]?.textContent.trim()
    || '';
}

function normalizeBasePath(value) {
  const path = value.trim() || '/';
  return `/${path.replace(/^\/+|\/+$/g, '')}${path === '/' ? '' : '/'}`;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function getReleaseUrl(fragmentPath, basePath) {
  const slug = fragmentPath?.split('/').filter(Boolean).pop();
  return slug ? `${basePath}${encodeURIComponent(slug)}` : basePath;
}

function createImage(image) {
  /* eslint-disable no-underscore-dangle */
  if (!image?._publishUrl) return null;

  const img = document.createElement('img');
  img.src = image._publishUrl;
  img.alt = '';
  img.loading = 'lazy';
  if (image.width) img.width = image.width;
  if (image.height) img.height = image.height;
  /* eslint-enable no-underscore-dangle */
  return img;
}

function createCard(release, basePath) {
  /* eslint-disable no-underscore-dangle */
  const article = document.createElement('article');
  article.className = 'press-release-listing-card';

  const url = getReleaseUrl(release._path, basePath);
  const image = createImage(release.heroImage);
  if (image) {
    const imageLink = document.createElement('a');
    imageLink.className = 'press-release-listing-card-image';
    imageLink.href = url;
    imageLink.setAttribute('aria-label', release.title);
    imageLink.append(image);
    article.append(imageLink);
  }

  const content = document.createElement('div');
  content.className = 'press-release-listing-card-content';

  const date = document.createElement('p');
  date.className = 'press-release-listing-card-date';
  date.textContent = formatDate(release.publishDate);

  const heading = document.createElement('h3');
  const link = document.createElement('a');
  link.href = url;
  link.textContent = release.title;
  heading.append(link);
  content.append(date, heading);

  if (release.summary?.plaintext) {
    const summary = document.createElement('p');
    summary.className = 'press-release-listing-card-summary';
    summary.textContent = release.summary.plaintext;
    content.append(summary);
  }

  article.append(content);
  /* eslint-enable no-underscore-dangle */
  return article;
}

function createYearFilter() {
  const wrapper = document.createElement('div');
  wrapper.className = 'press-release-listing-filter';

  const label = document.createElement('label');
  label.htmlFor = 'press-release-year';
  label.textContent = 'Filter by year';

  const select = document.createElement('select');
  select.id = 'press-release-year';
  select.name = 'press-release-year';

  const allYears = document.createElement('option');
  allYears.value = '';
  allYears.textContent = 'All years';
  select.append(allYears);

  const currentYear = new Date().getUTCFullYear();
  for (let year = currentYear; year >= EARLIEST_FILTER_YEAR; year -= 1) {
    const option = document.createElement('option');
    option.value = String(year);
    option.textContent = String(year);
    select.append(option);
  }

  wrapper.append(label, select);
  return { wrapper, select };
}

function getDateRange(year) {
  if (!year) {
    return { startDate: ALL_YEARS_START, endDate: ALL_YEARS_END };
  }

  const numericYear = Number(year);
  return {
    startDate: `${numericYear}-01-01T00:00:00.000Z`,
    endDate: `${numericYear + 1}-01-01T00:00:00.000Z`,
  };
}

function encodePersistedQueryValue(value) {
  return encodeURI(String(value))
    .replace(/;/g, '%3B')
    .replace(/=/g, '%3D');
}

function buildQueryUrl(endpoint, variables) {
  const parameters = Object.entries(variables)
    .map(([name, value]) => `${name}=${encodePersistedQueryValue(value)}`)
    .join(';');
  return `${endpoint};${parameters}`;
}

async function fetchReleases(endpoint, offset, year) {
  const { startDate, endDate } = getDateRange(year);
  const response = await fetch(buildQueryUrl(endpoint, {
    offset,
    limit: PAGE_SIZE + 1,
    startDate,
    endDate,
  }), {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Persisted GraphQL query returned ${response.status}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(payload.errors.map(({ message }) => message).join('; '));
  }

  return payload.data?.pressReleaseList?.items || [];
}

function showError(status, error) {
  status.className = 'press-release-listing-status is-error';
  status.textContent = 'Unable to load press releases. Please try again later.';
  // eslint-disable-next-line no-console
  console.error('Failed to load the press release listing', error);
}

export default async function decorate(block) {
  const headingText = getFieldValue(block, 'heading', 0) || 'Latest press releases';
  const basePath = normalizeBasePath(getFieldValue(block, 'detailPageBasePath', 1));
  const endpoint = getMetadata(GRAPHQL_ENDPOINT_METADATA);

  const heading = document.createElement('h2');
  heading.textContent = headingText;

  const { wrapper: filter, select } = createYearFilter();
  const header = document.createElement('div');
  header.className = 'press-release-listing-header';
  header.append(heading, filter);

  const grid = document.createElement('div');
  grid.className = 'press-release-listing-grid';

  const status = document.createElement('p');
  status.className = 'press-release-listing-status';
  status.setAttribute('aria-live', 'polite');

  const loadMore = document.createElement('button');
  loadMore.className = 'button primary press-release-listing-load-more';
  loadMore.type = 'button';
  loadMore.textContent = 'Load more';
  loadMore.hidden = true;

  const controls = document.createElement('div');
  controls.className = 'press-release-listing-controls';
  controls.append(loadMore);

  block.replaceChildren(header, grid, status, controls);

  if (!endpoint) {
    showError(status, new Error(`Missing ${GRAPHQL_ENDPOINT_METADATA} metadata`));
    return;
  }

  let offset = 0;
  let loading = false;

  async function load(reset = false) {
    if (loading) return;
    loading = true;
    block.setAttribute('aria-busy', 'true');
    select.disabled = true;
    loadMore.disabled = true;
    status.className = 'press-release-listing-status';
    status.textContent = reset ? 'Loading press releases…' : 'Loading more press releases…';

    if (reset) {
      offset = 0;
      grid.replaceChildren();
      loadMore.hidden = true;
    }

    try {
      const releases = await fetchReleases(endpoint, offset, select.value);
      const visibleReleases = releases.slice(0, PAGE_SIZE);
      const cards = visibleReleases.map((release) => createCard(release, basePath));
      grid.append(...cards);
      offset += visibleReleases.length;
      loadMore.hidden = releases.length <= PAGE_SIZE;
      status.textContent = grid.children.length
        ? ''
        : 'No press releases were found for the selected year.';
    } catch (error) {
      showError(status, error);
      loadMore.hidden = true;
    } finally {
      loading = false;
      block.removeAttribute('aria-busy');
      select.disabled = false;
      loadMore.disabled = false;
    }
  }

  select.addEventListener('change', () => load(true));
  loadMore.addEventListener('click', () => load());
  await load(true);
}
