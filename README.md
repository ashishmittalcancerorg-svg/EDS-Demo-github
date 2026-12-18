# ACS Pressroom EDS

Local Edge Delivery Services frontend for rendering AEM Content Fragments created with `/conf/global/settings/dam/cfm/models/press-release`.

## Prerequisites

- Node.js 20 or newer
- AEM as a Cloud Service with XWalk/Universal Editor support
- Access to an exported press-release Content Fragment JSON payload for local rendering

## Install

From the repository root:

```powershell
npm.cmd install
```

## Render the local Content Fragment fixture

Start the local Content Fragment renderer and EDS asset server while AEM Author is running on port 4502:

```powershell
npm.cmd run dev
```

Then open `http://127.0.0.1:3010/pressroom/living-alone`.

The local server resolves the requested slug against `/content/dam/acs/pressroom/press-releases.json`, fetches the corresponding real Content Fragment through the AEM Assets API, applies the Mustache template, and serves the EDS CSS/JavaScript. By default it uses local AEM Author at `http://localhost:4502` with `admin/admin`.

A Universal Editor composition page is also included at:

```text
/content/acs/pressroom/universal-editor-living-alone
```

Its `Press Release Reference` block uses an `aem-content-fragment` picker restricted to `/conf/global/settings/dam/cfm/models/press-release`. The block points to the `living-alone` Content Fragment. In cloud EDS, the block loads the published fragment through an anonymous AEM Publish persisted GraphQL query. Preview the local UE-backed rendering at:

```text
http://127.0.0.1:3010/pressroom/universal-editor-living-alone
```

This demonstrates the composition-page pattern: Universal Editor selects the structured Content Fragment while the browser reads its published representation without exposing AEM credentials.

To render from a local AEM Publish instance instead:

```powershell
$env:AEM_CF_ORIGIN = 'http://localhost:4503'
$env:AEM_CF_USER = 'admin'
$env:AEM_CF_PASSWORD = 'admin'
npm.cmd run dev
```

If your local Publish instance denies admin access, provide a service user that can read `/content/dam/acs/pressroom` and DAM renditions. Keep those credentials in environment variables only.

For the standard AEM CLI workflow after moving this code into a standalone EDS repository, start the content server in one terminal and run `npm.cmd run dev:aem -- --url http://127.0.0.1:3010 --no-open` in another.

To force rendering of one exported JSON file instead of resolving from local AEM, provide its local file path:

```powershell
$env:PRESS_RELEASE_CF_JSON = 'C:\temp\living-alone.json'
npm.cmd run dev
```

To deliberately use the boilerplate fixture:

```powershell
$env:PRESS_RELEASE_CF_SOURCE = 'fixture'
npm.cmd run dev
```

The local content server reads the JSON as Content Fragment data and applies `cf-templates/press-release-page.html`. The AEM CLI then serves the EDS blocks, scripts, and styles from this folder.

## Cloud GraphQL configuration

- `config/public.template.json` maps AEM Sites pages to the public root.
- `config/content.template.json` configures the AEM content source.
- `config/press-release-by-path.graphql` defines the detail-page persisted query.
- `config/press-release-list.graphql` defines the landing-page listing query.

Use the existing `global` GraphQL endpoint. In GraphiQL, create persisted queries named `press-release-by-path` and `pressreleases-list` using the matching files under `config`, then publish both queries and the referenced Content Fragments.

The frontend endpoints are configured in `head.html`:

```text
https://publish-p54452-e359990.adobeaemcloud.com/graphql/execute.json/global/press-release-by-path
https://publish-p54452-e359990.adobeaemcloud.com/graphql/execute.json/global/pressreleases-list
```

Allow anonymous `GET` requests to `/graphql/execute.json/global/press-release-*` on AEM Publish. Configure AEM CORS to allow the EDS preview and live origins. The dispatcher already allows `/graphql/execute.json*`.

For the Pressroom landing page, create `/content/acs/pressroom/press-releases` in Universal Editor. Add a Section and then a Press Release Listing block. Configure its heading and use `/` as the detail page base path when detail pages are mapped to the public root.

The current listing endpoint returns all published releases in one response. The block sorts them by publication date, applies the year filter, and displays additional results in six-item increments in the browser.

The composition page displays the last published Content Fragment version. Unpublished Author changes require authenticated Author access and are intentionally not requested by browser code.

## Production placement

This folder is suitable for local prototyping. EDS Code Sync expects its frontend code at the root of its connected GitHub repository. Before connecting Code Sync, either move this folder into a dedicated repository or configure a supported monorepo deployment; otherwise `/blocks`, `/scripts`, and `/styles` will not be at the expected cloud paths.

## Validation

```powershell
npm.cmd run lint
```
