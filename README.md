# Canvas AI image studio

A chat-style image generation UI for Stable Diffusion WebUI. Create images from text prompts or upload/drop a reference image to transform it. The Keep prompt toggle controls whether the editor retains prompt text after you submit a generation request; it is off by default. Save prompts and generation settings locally in your browser, reload them into the editor, and select one or more saved prompts to delete. The generation history also supports selecting or clearing prompts; a confirmation page explains that associated generated images will be deleted too. Click any generated image for a full-screen viewer with pan and zoom controls. Admin settings let you disable persistence or clear saved prompts from the browser through a themed confirmation page. Select generated images to download them together as a ZIP or delete them. Choose dark or light mode from the header; the preference is saved in your browser. The Node.js service proxies requests to the WebUI API so the browser does not need direct access to the API server.

Open global API settings from the gear icon in the header to change the Stable Diffusion server URL and checkpoint model. These settings are shared by all clients and saved in the `APP_DATA_VOLUME` host directory. The admin page has no login; only expose the app to a trusted network.

Choose one or two image variants and use the square, widescreen (16:9), vertical (9:16), portrait (3:4), or landscape (4:3) ratio presets. Presets update the image dimensions; custom dimensions remain available in generation settings.

## Run locally with Docker Compose

Copy `.env.example` to `.env` and set the service addresses and ports for your deployment:

```sh
cp .env.example .env
```

- `CR_PATH`: Container registry path used to tag the Docker image. Defaults to `localhost:5000`.
- `IMAGE_TAG`: Docker image tag. Defaults to `latest`; set it from the newest Git tag with `IMAGE_TAG="$(git describe --tags --abbrev=0)"`.
- `APP_DATA_VOLUME`: Host directory mounted at `/data` to persist admin settings. Defaults to `./app-data`.
- `SD_API_URL`: Full Stable Diffusion backend URL, including scheme and port. The app container must be able to reach it. In Docker, `localhost` refers to the app container, so use a reachable service URL if the backend runs elsewhere.
- `PORT`: App listening and published port. Defaults to `3860`; the Canvas URL is `http://localhost:3860`.
- `APP_IMAGE`: Optional full image name and tag. Overrides `CR_PATH` and `IMAGE_TAG`; otherwise defaults to `${CR_PATH}/canvas-ai-image-studio:${IMAGE_TAG}`.
- `SD_MODEL`: Stable Diffusion checkpoint model. Defaults to `v1-5-pruned-emaonly.safetensors`.
- `TLS_CERTS_DIR`: Host directory mounted read-only at `/certs` for HTTPS certificate files. Defaults to `./certs`.
- `TLS_CERT_FILE` and `TLS_KEY_FILE`: Optional certificate and private-key paths inside the container (for example, `/certs/fullchain.pem` and `/certs/privkey.pem`). Set both to enable HTTPS.

```sh
docker compose up --build --detach
```

Open `http://localhost:${PORT}` (by default, http://localhost:3860). To enable HTTPS, place a certificate and its private key in `TLS_CERTS_DIR`, then set `TLS_CERT_FILE=/certs/fullchain.pem` and `TLS_KEY_FILE=/certs/privkey.pem` in `.env`; the app then serves HTTPS on the same port. Use a certificate valid for the hostname you visit; a self-signed certificate will trigger a browser warning. The app reports an error at startup if only one TLS path is set. Keep private keys out of Git. The API server must have its API enabled. `SD_API_URL` and `SD_MODEL` provide the initial settings when no saved admin settings exist; change them later from the gear icon. The `APP_DATA_VOLUME` directory preserves admin settings across container recreation.

### Generate a self-signed certificate for local testing

Create a certificate with `localhost` and `127.0.0.1` in its subject alternative names:

```sh
mkdir -p certs
openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 365 \
  -keyout certs/privkey.pem \
  -out certs/fullchain.pem \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
chmod 600 certs/privkey.pem
```

Set these paths in `.env`, then start or restart the app with `docker compose up --build --detach`:

```env
TLS_CERTS_DIR=./certs
TLS_CERT_FILE=/certs/fullchain.pem
TLS_KEY_FILE=/certs/privkey.pem
```

Open `https://localhost:${PORT}`. Browsers will warn that the certificate is self-signed; use this only for local testing. For public deployments, use a certificate issued by a trusted certificate authority.

For direct startup, load `.env` and pass optional CLI overrides. Command-line options take precedence over environment variables:

```sh
node --env-file=.env server.js --port 3860 --sd-api-url http://localhost:7860 --sd-model v1-5-pruned-emaonly.safetensors
```

Supported options are `--port`, `--sd-api-url`, `--sd-model`, and `--settings-file`.

## Build and push the image

Authenticate to the registry if required, then build and push:

```sh
IMAGE_TAG="$(git describe --tags --abbrev=0)" docker compose -f compose.yaml -f compose.multiplatform.yaml build --push app
```

This builds and pushes a single multi-platform image for `linux/amd64` and `linux/arm64`. Add targets to `compose.multiplatform.yaml` to support more platforms.

The registry must use HTTPS or be configured as an insecure registry in Docker. For a plain-HTTP registry on Docker Desktop, add the value `${CR_PATH}` (by default, `localhost:5000`) to Docker Engine's `insecure-registries` setting, apply the change, and restart Docker. Prefer HTTPS for production registries.

The build command uses the latest Git tag as the image tag (for example, `v1.0.2`). `APP_IMAGE` can still be set explicitly when you need a custom image name or tag.

## Stable Diffusion API payload

The studio uses the Stable Diffusion WebUI API for image generation. See the [API documentation](https://github.com/AUTOMATIC1111/stable-diffusion-webui/wiki/API) for endpoint details.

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
curl --fail http://localhost:3860/health
```

Or run the test suite directly:

```sh
npm test
```

Keep registry credentials and production secrets out of the image and repository. Supply them through your host or secret manager.
