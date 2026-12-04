# Canvas — Stable Diffusion image studio

A chat-style image generation UI for Stable Diffusion WebUI. Create images from text prompts or upload/drop a reference image to transform it. The Keep prompt toggle controls whether the editor retains prompt text after you submit a generation request; it is off by default. Save prompts and generation settings locally in your browser, reload them into the editor, and select one or more saved prompts to delete. The canvas history also supports selecting or clearing prompts; a confirmation page explains that associated generated images will be deleted too. Click any generated image for a full-screen viewer with pan and zoom controls. Admin settings let you disable persistence or clear saved prompts from the browser through a themed confirmation page. Select generated images to download them together as a ZIP or delete them. Choose dark or light mode from the header; the preference is saved in your browser. The Node.js service proxies requests to the WebUI API so the browser does not need direct access to the API server.

Open global API settings from the gear icon in the header to change the Stable Diffusion server URL and checkpoint model. These settings are shared by all clients and saved in the `app-data` Docker volume. The admin page has no login; only expose the app to a trusted network.

Choose one or two image variants and use the square, widescreen (16:9), vertical (9:16), portrait (3:4), or landscape (4:3) ratio presets. Presets update the image dimensions; custom dimensions remain available in generation settings.

## Run locally with Docker Compose

The defaults target the services requested for this deployment:

- Image registry: `zone6-server:5000`
- Stable Diffusion API: `http://zone6-server:7860`
- Checkpoint: `v1-5-pruned-emaonly.safetensors`

```sh
docker compose up --build
```

Open http://localhost:3000. The API server must be reachable from the app container and have its API enabled. `SD_API_URL` and `SD_MODEL` provide the initial settings when no saved admin settings exist; change them later from the gear icon. The Compose `app-data` volume preserves admin settings across container recreation.

## Build and push the image

Authenticate to the registry if required, then build and push:

```sh
docker build -t zone6-server:5000/zone6-server:latest .
docker push zone6-server:5000/zone6-server:latest
```

The registry must use HTTPS or be configured as an insecure registry in Docker. For a plain-HTTP registry on Docker Desktop, add `"insecure-registries": ["zone6-server:5000"]` to Docker Engine settings, apply the change, and restart Docker. Prefer HTTPS for production registries.

For production, tag releases immutably (for example `zone6-server:5000/zone6-server:1.0.0`) and set `APP_IMAGE` to that tag before deploying.

## Stable Diffusion API payload

Text generation posts to `/sdapi/v1/txt2img` with `prompt`, `negative_prompt`, `steps`, `width`, `height`, `cfg_scale`, `sampler_name`, `n_iter` (one or two variants), `batch_size`, and `override_settings.sd_model_checkpoint`.

Image-to-image posts to `/sdapi/v1/img2img` with the same generation options plus `init_images` (a base64-encoded upload) and `denoising_strength`. The UI accepts PNG, JPEG, and WebP files up to 8 MB.

## Environments and tests

Development (live reload):

```sh
docker compose -f compose.yaml -f compose.dev.yaml up --build
```

Run tests in a disposable container:

```sh
docker compose -f compose.yaml -f compose.test.yaml run --build --rm app
```

Health check:

```sh
curl --fail http://localhost:3000/health
```

Or run the test suite directly:

```sh
npm test
```

Keep registry credentials and production secrets out of the image and repository. Supply them through your host or secret manager.
