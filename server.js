const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const publicDirectory = path.join(__dirname, "public");
const maxRequestBytes = 12 * 1024 * 1024;
const commandLineOptions = new Map([
  ["--port", "port"],
  ["--sd-api-url", "sdApiUrl"],
  ["--sd-model", "model"],
  ["--settings-file", "settingsPath"],
]);
const publicFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/admin", ["admin.html", "text/html; charset=utf-8"]],
  ["/admin/clear-saved-prompts", ["clear-saved-prompts.html", "text/html; charset=utf-8"]],
  ["/confirm-canvas-prompt-deletion", ["index.html", "text/html; charset=utf-8"]],
  ["/image-viewer", ["index.html", "text/html; charset=utf-8"]],
  ["/favicon.svg", ["favicon.svg", "image/svg+xml"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/admin.js", ["admin.js", "text/javascript; charset=utf-8"]],
  ["/clear-saved-prompts.js", ["clear-saved-prompts.js", "text/javascript; charset=utf-8"]],
]);

function parseCommandLineArguments(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--help" || argument === "-h") {
      return { ...options, help: true };
    }

    const separatorIndex = argument.indexOf("=");
    const name = separatorIndex === -1 ? argument : argument.slice(0, separatorIndex);
    const option = commandLineOptions.get(name);
    if (!option) {
      throw new Error(`Unknown option "${name}". Use --help to see available options.`);
    }

    const value = separatorIndex === -1
      ? args[++index]
      : argument.slice(separatorIndex + 1);
    if (!value || value.startsWith("--")) {
      throw new Error(`Option "${name}" requires a value.`);
    }
    options[option] = value;
  }

  return options;
}

function parsePort(value) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Port must be an integer between 1 and 65535.");
  }
  return port;
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function validateAdminSettings(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "Settings must be a JSON object." };
  }
  if (typeof input.sd_api_url !== "string" || !input.sd_api_url.trim() ||
      input.sd_api_url.length > 2048) {
    return { error: "Stable Diffusion API URL is required and must be 2048 characters or fewer." };
  }
  if (typeof input.model !== "string" || !input.model.trim() ||
      input.model.trim().length > 255 || /[\u0000-\u001f\u007f]/.test(input.model)) {
    return { error: "Model name is required and must be 255 characters or fewer." };
  }

  let apiUrl;
  try {
    apiUrl = new URL(input.sd_api_url.trim());
  } catch {
    return { error: "Enter a valid Stable Diffusion API server URL." };
  }
  if (!["http:", "https:"].includes(apiUrl.protocol) || apiUrl.username || apiUrl.password ||
      apiUrl.search || apiUrl.hash) {
    return { error: "API URL must use HTTP or HTTPS and must not include credentials, a query, or a fragment." };
  }

  return {
    settings: {
      sd_api_url: apiUrl.href.replace(/\/+$/, ""),
      model: input.model.trim(),
    },
  };
}

function readAdminSettings(settingsPath, defaults) {
  let savedSettings;
  try {
    savedSettings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return defaults;
    throw error;
  }

  const validation = validateAdminSettings(savedSettings);
  if (validation.error) {
    throw new Error(`Saved admin settings are invalid: ${validation.error}`);
  }
  return validation.settings;
}

function writeAdminSettings(settingsPath, settings) {
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  const temporaryPath = `${settingsPath}.${randomUUID()}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(settings, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
    mode: 0o600,
  });
  fs.renameSync(temporaryPath, settingsPath);
}

async function readJson(request) {
  const chunks = [];
  let bytesRead = 0;

  for await (const chunk of request) {
    bytesRead += chunk.length;
    if (bytesRead > maxRequestBytes) {
      throw Object.assign(new Error("Request is too large (maximum 12 MB)."), { status: 413 });
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
  }
}

function validateGeneration(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return "Request body must be a JSON object.";
  }
  if (input.mode !== "txt2img" && input.mode !== "img2img") {
    return "Mode must be txt2img or img2img.";
  }
  if (typeof input.prompt !== "string" || !input.prompt.trim() || input.prompt.length > 2000) {
    return "Prompt is required and must be 2000 characters or fewer.";
  }
  if (!Number.isInteger(input.num_variants) || input.num_variants < 1 || input.num_variants > 2) {
    return "Image variants must be 1 or 2.";
  }
  if (input.negative_prompt !== undefined &&
      (typeof input.negative_prompt !== "string" || input.negative_prompt.length > 2000)) {
    return "Negative prompt must be 2000 characters or fewer.";
  }
  if (!Number.isInteger(input.steps) || input.steps < 1 || input.steps > 100) {
    return "Steps must be an integer between 1 and 100.";
  }
  if (!Number.isInteger(input.width) || input.width < 64 || input.width > 2048 ||
      !Number.isInteger(input.height) || input.height < 64 || input.height > 2048) {
    return "Image width and height must be integers between 64 and 2048.";
  }
  if (typeof input.cfg_scale !== "number" || input.cfg_scale < 1 || input.cfg_scale > 30) {
    return "Guidance scale must be between 1 and 30.";
  }

  if (input.mode === "img2img") {
    if (typeof input.init_image !== "string") {
      return "Choose an image to use for image-to-image generation.";
    }
    const match = input.init_image.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match) {
      return "The uploaded image must be a PNG, JPEG, or WebP file.";
    }
    const imageBytes = Buffer.from(match[2], "base64");
    const validImage =
      (match[1] === "png" && imageBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
      (match[1] === "jpeg" && imageBytes[0] === 255 && imageBytes[1] === 216 && imageBytes[2] === 255) ||
      (match[1] === "webp" && imageBytes.toString("ascii", 0, 4) === "RIFF" &&
        imageBytes.toString("ascii", 8, 12) === "WEBP");
    if (!validImage || imageBytes.length > 8 * 1024 * 1024) {
      return "The uploaded image is invalid or exceeds the 8 MB limit.";
    }
  }

  if (input.mode === "img2img" &&
      (typeof input.denoising_strength !== "number" ||
       input.denoising_strength < 0 || input.denoising_strength > 1)) {
    return "Denoising strength must be between 0 and 1.";
  }
  return null;
}

function createServer({
  fetchImpl = fetch,
  sdApiUrl = process.env.SD_API_URL || "http://localhost:7860",
  model = process.env.SD_MODEL || "v1-5-pruned-emaonly.safetensors",
  settingsPath = process.env.SETTINGS_FILE || path.join(__dirname, "data", "settings.json"),
  tlsCertFile = process.env.TLS_CERT_FILE,
  tlsKeyFile = process.env.TLS_KEY_FILE,
} = {}) {
  if (Boolean(tlsCertFile) !== Boolean(tlsKeyFile)) {
    throw new Error("TLS_CERT_FILE and TLS_KEY_FILE must both be set to enable HTTPS.");
  }

  const defaultValidation = validateAdminSettings({ sd_api_url: sdApiUrl, model });
  if (defaultValidation.error) {
    throw new Error(`Invalid default Stable Diffusion settings: ${defaultValidation.error}`);
  }
  let settings = readAdminSettings(settingsPath, defaultValidation.settings);

  const requestHandler = async (request, response) => {
    const requestPath = new URL(request.url, "http://localhost").pathname;

    if (requestPath === "/health") {
      sendJson(response, 200, { status: "ok" });
      return;
    }

    if (requestPath === "/api/config" && request.method === "GET") {
      sendJson(response, 200, { model: settings.model });
      return;
    }

    if (requestPath === "/api/admin/settings") {
      if (request.method === "GET") {
        sendJson(response, 200, settings);
        return;
      }
      if (request.method !== "PUT") {
        response.setHeader("Allow", "GET, PUT");
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      if (!request.headers["content-type"]?.startsWith("application/json")) {
        sendJson(response, 415, { error: "Content-Type must be application/json." });
        return;
      }

      try {
        const input = await readJson(request);
        const validation = validateAdminSettings(input);
        if (validation.error) {
          sendJson(response, 400, { error: validation.error });
          return;
        }
        writeAdminSettings(settingsPath, validation.settings);
        settings = validation.settings;
        sendJson(response, 200, settings);
      } catch (error) {
        if (error.status) {
          sendJson(response, error.status, { error: error.message });
          return;
        }
        sendJson(response, 500, { error: `Unable to save admin settings: ${error.message}` });
      }
      return;
    }

    if (requestPath === "/api/generate") {
      if (request.method !== "POST") {
        response.setHeader("Allow", "POST");
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }

      if (!request.headers["content-type"]?.startsWith("application/json")) {
        sendJson(response, 415, { error: "Content-Type must be application/json." });
        return;
      }

      try {
        const input = await readJson(request);
        const validationError = validateGeneration(input);
        if (validationError) {
          sendJson(response, 400, { error: validationError });
          return;
        }

        const payload = {
          prompt: input.prompt.trim(),
          negative_prompt: input.negative_prompt || "",
          seed: -1,
          steps: input.steps,
          width: input.width,
          height: input.height,
          cfg_scale: input.cfg_scale,
          sampler_name: "DPM++ 2M",
          n_iter: input.num_variants,
          batch_size: 1,
          override_settings: { sd_model_checkpoint: settings.model },
        };
        const endpoint = input.mode === "img2img" ? "img2img" : "txt2img";
        if (endpoint === "img2img") {
          payload.init_images = [input.init_image.split(",")[1]];
          payload.denoising_strength = input.denoising_strength;
        }

        const upstream = await fetchImpl(
          `${settings.sd_api_url}/sdapi/v1/${endpoint}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(180_000),
          },
        );
        if (!upstream.ok) {
          const detail = (await upstream.text()).slice(0, 1000);
          sendJson(response, 502, {
            error: `Stable Diffusion API returned ${upstream.status}${detail ? `: ${detail}` : "."}`,
          });
          return;
        }

        const result = await upstream.json();
        if (!Array.isArray(result.images) || result.images.some((image) => typeof image !== "string")) {
          sendJson(response, 502, { error: "Stable Diffusion API returned no valid images." });
          return;
        }
        sendJson(response, 200, { images: result.images });
      } catch (error) {
        if (response.headersSent) return;
        if (error.status) {
          sendJson(response, error.status, { error: error.message });
          return;
        }
        const message = error.name === "TimeoutError"
          ? "Image generation timed out. Try again or lower the image dimensions."
          : `Unable to reach Stable Diffusion API: ${error.message}`;
        sendJson(response, 502, { error: message });
      }
      return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      response.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Method not allowed");
      return;
    }

    const file = publicFiles.get(requestPath);
    if (!file) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    const [fileName, contentType] = file;
    const content = fs.readFileSync(path.join(publicDirectory, fileName));
    response.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": content.length,
      "X-Content-Type-Options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : content);
  };

  if (tlsCertFile && tlsKeyFile) {
    return https.createServer({
      cert: fs.readFileSync(tlsCertFile),
      key: fs.readFileSync(tlsKeyFile),
    }, requestHandler);
  }

  return http.createServer(requestHandler);
}

if (require.main === module) {
  const options = parseCommandLineArguments(process.argv.slice(2));
  if (options.help) {
    console.log("Usage: node server.js [--port PORT] [--sd-api-url URL] [--sd-model MODEL] [--settings-file PATH]");
  } else {
    const port = parsePort(options.port ?? process.env.PORT ?? "3860");
    const server = createServer({
      sdApiUrl: options.sdApiUrl ?? process.env.SD_API_URL ?? "http://localhost:7860",
      model: options.model ?? process.env.SD_MODEL ?? "v1-5-pruned-emaonly.safetensors",
      settingsPath: options.settingsPath ?? process.env.SETTINGS_FILE ??
        path.join(__dirname, "data", "settings.json"),
      tlsCertFile: process.env.TLS_CERT_FILE,
      tlsKeyFile: process.env.TLS_KEY_FILE,
    });

    server.listen(port, "0.0.0.0", () => {
      const protocol = process.env.TLS_CERT_FILE && process.env.TLS_KEY_FILE ? "https" : "http";
      console.log(`Server listening at ${protocol}://localhost:${port}`);
    });
  }
}

module.exports = { createServer, parseCommandLineArguments };
