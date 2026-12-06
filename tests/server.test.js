const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { createServer, parseCommandLineArguments } = require("../server");

const upstreamCalls = [];
let upstreamStatus = 200;
const testDataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-ai-image-studio-test-"));
const settingsPath = path.join(testDataDirectory, "settings.json");
const server = createServer({
  sdApiUrl: "http://stable-diffusion:7860/",
  model: "test-model.safetensors",
  settingsPath,
  fetchImpl: async (url, options) => {
    upstreamCalls.push({ url, options, payload: JSON.parse(options.body) });
    return new Response(
      JSON.stringify(upstreamStatus === 200
        ? { images: ["generated-image"] }
        : { error: "upstream unavailable" }),
      { status: upstreamStatus, headers: { "Content-Type": "application/json" } },
    );
  },
});
let origin;

test("parses CLI options for server configuration", () => {
  assert.deepEqual(parseCommandLineArguments([
    "--port=4321",
    "--sd-api-url", "http://stable-diffusion:7860",
    "--sd-model", "custom-model.safetensors",
    "--settings-file=/tmp/settings.json",
  ]), {
    port: "4321",
    sdApiUrl: "http://stable-diffusion:7860",
    model: "custom-model.safetensors",
    settingsPath: "/tmp/settings.json",
  });
});

test("rejects unknown or incomplete CLI options", () => {
  assert.throws(() => parseCommandLineArguments(["--unknown"]), /Unknown option/);
  assert.throws(() => parseCommandLineArguments(["--port"]), /requires a value/);
});

test("requires both TLS certificate and key files to enable HTTPS", () => {
  assert.throws(
    () => createServer({ tlsCertFile: "cert.pem", tlsKeyFile: "" }),
    /TLS_CERT_FILE and TLS_KEY_FILE must both be set/,
  );
  assert.throws(
    () => createServer({ tlsCertFile: "", tlsKeyFile: "key.pem" }),
    /TLS_CERT_FILE and TLS_KEY_FILE must both be set/,
  );
});

before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  fs.rmSync(testDataDirectory, { recursive: true, force: true });
});

async function generate(payload) {
  return fetch(`${origin}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

function txt2imgPayload() {
  return {
    mode: "txt2img",
    prompt: "a moonlit forest",
    num_variants: 1,
    negative_prompt: "blurry",
    steps: 20,
    width: 512,
    height: 512,
    cfg_scale: 7,
  };
}

test("serves the image studio and configured model", async () => {
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  const pageHtml = await page.text();
  assert.match(pageHtml, /Text to image/);
  assert.match(pageHtml, /<title>Canvas AI image studio<\/title>/);
  assert.match(pageHtml, /<link rel="icon" type="image\/svg\+xml" href="\/favicon\.svg">/);

  const config = await fetch(`${origin}/api/config`);
  assert.deepEqual(await config.json(), { model: "test-model.safetensors" });

  const adminSettings = await fetch(`${origin}/api/admin/settings`);
  assert.deepEqual(await adminSettings.json(), {
    sd_api_url: "http://stable-diffusion:7860",
    model: "test-model.safetensors",
  });

  const health = await fetch(`${origin}/health`);
  assert.deepEqual(await health.json(), { status: "ok" });
});

test("links the help icon to the project README on each page", async () => {
  const readmeUrl = "https://github.com/z0ne6-dev/canvas-ai-image-studio/blob/main/README.md";
  for (const page of ["/", "/admin", "/admin/clear-saved-prompts"]) {
    const response = await fetch(`${origin}${page}`);
    const html = await response.text();
    assert.ok(html.includes(`class="help-link" href="${readmeUrl}"`));
    assert.doesNotMatch(html, /class="top-link"/);
  }
});

test("serves the studio assets", async () => {
  for (const [file, contentType] of [
    ["/app.js", "text/javascript"],
    ["/styles.css", "text/css"],
    ["/favicon.svg", "image/svg\\+xml"],
    ["/admin", "text/html"],
    ["/admin.js", "text/javascript"],
    ["/admin/clear-saved-prompts", "text/html"],
    ["/clear-saved-prompts.js", "text/javascript"],
    ["/confirm-canvas-prompt-deletion", "text/html"],
    ["/image-viewer", "text/html"],
  ]) {
    const response = await fetch(`${origin}${file}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), new RegExp(contentType));
  }

  const confirmationPage = await fetch(`${origin}/admin/clear-saved-prompts`);
  assert.match(await confirmationPage.text(), /Clear all <em>saved prompts\?<\/em>/);

  const promptDeletionPage = await fetch(`${origin}/confirm-canvas-prompt-deletion`);
  const promptDeletionHtml = await promptDeletionPage.text();
  assert.match(promptDeletionHtml, /id="prompt-deletion-page"/);
  assert.match(promptDeletionHtml, /all generated images from those prompts/);

  const imageViewerPage = await fetch(`${origin}/image-viewer`);
  assert.match(await imageViewerPage.text(), /id="image-viewer-page"/);
});

test("posts text generation options to the Stable Diffusion txt2img endpoint", async () => {
  const response = await generate(txt2imgPayload());

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { images: ["generated-image"] });
  assert.equal(upstreamCalls.at(-1).url, "http://stable-diffusion:7860/sdapi/v1/txt2img");
  assert.deepEqual(upstreamCalls.at(-1).payload, {
    prompt: "a moonlit forest",
    negative_prompt: "blurry",
    seed: -1,
    steps: 20,
    width: 512,
    height: 512,
    cfg_scale: 7,
    sampler_name: "DPM++ 2M",
    n_iter: 1,
    batch_size: 1,
    override_settings: { sd_model_checkpoint: "test-model.safetensors" },
  });
});

test("requests two variants with sequential iterations", async () => {
  const response = await generate({ ...txt2imgPayload(), num_variants: 2 });

  assert.equal(response.status, 200);
  assert.equal(upstreamCalls.at(-1).payload.n_iter, 2);
  assert.equal(upstreamCalls.at(-1).payload.batch_size, 1);
});

test("posts the uploaded base64 image and denoising strength to img2img", async () => {
  const response = await generate({
    ...txt2imgPayload(),
    mode: "img2img",
    init_image: "data:image/png;base64,iVBORw0KGgo=",
    denoising_strength: 0.45,
  });

  assert.equal(response.status, 200);
  assert.equal(upstreamCalls.at(-1).url, "http://stable-diffusion:7860/sdapi/v1/img2img");
  assert.deepEqual(upstreamCalls.at(-1).payload.init_images, ["iVBORw0KGgo="]);
  assert.equal(upstreamCalls.at(-1).payload.denoising_strength, 0.45);
});

test("rejects malformed or incomplete generation requests", async () => {
  const missingImage = await generate({ ...txt2imgPayload(), mode: "img2img" });
  assert.equal(missingImage.status, 400);
  assert.match((await missingImage.json()).error, /Choose an image/);

  const invalidSteps = await generate({ ...txt2imgPayload(), steps: 101 });
  assert.equal(invalidSteps.status, 400);
  assert.match((await invalidSteps.json()).error, /Steps/);

  const tooManyVariants = await generate({ ...txt2imgPayload(), num_variants: 3 });
  assert.equal(tooManyVariants.status, 400);
  assert.match((await tooManyVariants.json()).error, /variants must be 1 or 2/i);
});

test("returns upstream failures as explicit errors", async () => {
  upstreamStatus = 503;
  const response = await generate(txt2imgPayload());
  upstreamStatus = 200;

  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /503/);
});

test("returns 404 for unknown paths", async () => {
  const response = await fetch(`${origin}/missing`);
  assert.equal(response.status, 404);
});

test("saves global settings and uses them for future generations", async () => {
  const invalid = await fetch(`${origin}/api/admin/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sd_api_url: "file:///etc/passwd",
      model: "changed-model.safetensors",
    }),
  });
  assert.equal(invalid.status, 400);

  const settings = {
    sd_api_url: "http://new-stable-diffusion:7860/",
    model: "new-model.safetensors",
  };
  const saved = await fetch(`${origin}/api/admin/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), {
    sd_api_url: "http://new-stable-diffusion:7860",
    model: "new-model.safetensors",
  });
  assert.deepEqual(JSON.parse(fs.readFileSync(settingsPath, "utf8")), {
    sd_api_url: "http://new-stable-diffusion:7860",
    model: "new-model.safetensors",
  });

  const generated = await generate(txt2imgPayload());
  assert.equal(generated.status, 200);
  assert.equal(upstreamCalls.at(-1).url, "http://new-stable-diffusion:7860/sdapi/v1/txt2img");
  assert.equal(upstreamCalls.at(-1).payload.override_settings.sd_model_checkpoint, "new-model.safetensors");

  const restartedServer = createServer({ settingsPath });
  await new Promise((resolve) => restartedServer.listen(0, "127.0.0.1", resolve));
  const restartedOrigin = `http://127.0.0.1:${restartedServer.address().port}`;
  try {
    const restartedSettings = await fetch(`${restartedOrigin}/api/admin/settings`);
    assert.deepEqual(await restartedSettings.json(), {
      sd_api_url: "http://new-stable-diffusion:7860",
      model: "new-model.safetensors",
    });
  } finally {
    await new Promise((resolve, reject) => {
      restartedServer.close((error) => error ? reject(error) : resolve());
    });
  }
});
