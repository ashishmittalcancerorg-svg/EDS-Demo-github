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

Its `Press Release Reference` block uses an `aem-content-fragment` picker restricted to `/conf/global/settings/dam/cfm/models/press-release`. The block points to the `living-alone` Content Fragment. In cloud EDS, the referenced fragment is rendered through the JSON2HTML overlay under `/pressroom-content/`, and the block loads that same-origin HTML into the composition page. Preview the local UE-backed rendering at:

```text
http://127.0.0.1:3010/pressroom/universal-editor-living-alone
```

This demonstrates the composition-page pattern: Universal Editor selects the structured Content Fragment, while EDS resolves and renders it without exposing AEM credentials in browser code.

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

The local content server reads the JSON as Content Fragment data and applies `cf-templates/press-release.html`. The AEM CLI then serves the EDS blocks, scripts, and styles from this folder.

## Cloud Content Fragment configuration

- `config/cf-overlay.public.template.json` maps AEM Sites pages to the public root, maps `/content/dam/acs/pressroom/` to the internal `/pressroom-content/` delivery path, and allowlists the press-release model.
- `config/cf-overlay.content.template.json` configures the AEM content source and json2html overlay.
- `config/json2html.template.json` maps `/pressroom-content/` URLs to Content Fragment JSON and the Mustache template.

Apply `config/cf-overlay.public.template.json` to the site's `public.json` configuration and `config/cf-overlay.content.template.json` to its `content.json` configuration. Configure JSON2HTML by posting `config/json2html.template.json` to:

```text
https://json2html.adobeaem.workers.dev/config/ashishmittalcancerorg-svg/eds-demo-github/main
```

The JSON2HTML request requires `Authorization: token <admin-api-token>` and `Content-Type: application/json`. Do not commit the token.

Preview or publish the Content Fragment before previewing or publishing the composition page. The fragment must be available at `/pressroom-content/<fragment-relative-path>` for the `Press Release Reference` block to load it.

## Production placement

This folder is suitable for local prototyping. EDS Code Sync expects its frontend code at the root of its connected GitHub repository. Before connecting Code Sync, either move this folder into a dedicated repository or configure a supported monorepo deployment; otherwise `/blocks`, `/scripts`, and `/styles` will not be at the expected cloud paths.

## Validation

```powershell
npm.cmd run lint
```
