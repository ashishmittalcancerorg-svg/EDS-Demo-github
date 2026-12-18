import { getMetadata } from '../../scripts/aem.js';

const GRAPHQL_ENDPOINT_METADATA = 'press-release-list-graphql-endpoint';
const PAGE_SIZE = 6;

let listingInstance = 0;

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

function getReleaseYear(release) {
  const year = Number.parseInt(String(release.publishDate).slice(0, 4), 10);
  return Number.isInteger(year) ? year : null;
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

function createYearFilter(items) {
  listingInstance += 1;
  const wrapper = document.createElement('div');
  wrapper.className = 'press-release-listing-filter';

  const label = document.createElement('label');
  label.htmlFor = `press-release-year-${listingInstance}`;
  label.textContent = 'Filter by year';

  const select = document.createElement('select');
  select.id = label.htmlFor;
  select.name = 'press-release-year';

  const allYears = document.createElement('option');
  allYears.value = '';
  allYears.textContent = 'All years';
  select.append(allYears);

  const years = [...new Set(items.map(getReleaseYear).filter(Boolean))]
    .sort((first, second) => second - first);
  years.forEach((year) => {
    const option = document.createElement('option');
    option.value = String(year);
    option.textContent = String(year);
    select.append(option);
  });

  wrapper.append(label, select);
  return { wrapper, select };
}

async function fetchReleases(endpoint) {
  const response = await fetch(endpoint, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Persisted GraphQL query returned ${response.status}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(payload.errors.map(({ message }) => message).join('; '));
  }

  return (payload.data?.pressReleaseList?.items || [])
    .filter((release) => release.title)
    .sort((first, second) => new Date(second.publishDate) - new Date(first.publishDate));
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

  if (!endpoint) {
    const status = document.createElement('p');
    block.replaceChildren(status);
    showError(status, new Error(`Missing ${GRAPHQL_ENDPOINT_METADATA} metadata`));
    return;
  }

  block.setAttribute('aria-busy', 'true');
  try {
    const releases = await fetchReleases(endpoint);
    const heading = document.createElement('h2');
    heading.textContent = headingText;

    const { wrapper: filter, select } = createYearFilter(releases);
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

    const controls = document.createElement('div');
    controls.className = 'press-release-listing-controls';
    controls.append(loadMore);

    block.replaceChildren(header, grid, status, controls);

    let visibleCount = PAGE_SIZE;
    const render = () => {
      const selectedYear = Number.parseInt(select.value, 10);
      const filtered = select.value
        ? releases.filter((release) => getReleaseYear(release) === selectedYear)
        : releases;
      const visible = filtered.slice(0, visibleCount);
      grid.replaceChildren(...visible.map((release) => createCard(release, basePath)));
      loadMore.hidden = visible.length >= filtered.length;
      status.textContent = filtered.length
        ? `Showing ${visible.length} of ${filtered.length} press releases.`
        : 'No press releases were found for the selected year.';
    };

    select.addEventListener('change', () => {
      visibleCount = PAGE_SIZE;
      render();
    });
    loadMore.addEventListener('click', () => {
      visibleCount += PAGE_SIZE;
      render();
    });
    render();
  } catch (error) {
    const status = document.createElement('p');
    block.replaceChildren(status);
    showError(status, error);
  } finally {
    block.removeAttribute('aria-busy');
  }
}
