const form = document.querySelector("#generation-form");
const promptField = document.querySelector("#prompt");
const imageInput = document.querySelector("#image-input");
const dropZone = document.querySelector("#drop-zone");
const imagePreview = document.querySelector("#image-preview");
const imageField = document.querySelector("#image-field");
const removeImageButton = document.querySelector("#remove-image");
const denoisingSetting = document.querySelector("#denoising-setting");
const messages = document.querySelector("#messages");
const emptyState = document.querySelector("#empty-state");
const working = document.querySelector("#working");
const generateButton = document.querySelector("#generate-button");
const keepPromptToggle = document.querySelector("#keep-prompt-toggle");
const creationCount = document.querySelector("#creation-count");
const canvasPage = document.querySelector("#canvas-page");
const promptDeletionPage = document.querySelector("#prompt-deletion-page");
const promptDeletionTitle = document.querySelector("#prompt-deletion-title");
const promptDeletionDescription = document.querySelector("#prompt-deletion-description");
const promptDeletionStatus = document.querySelector("#prompt-deletion-status");
const cancelPromptDeletionButton = document.querySelector("#cancel-prompt-deletion");
const confirmPromptDeletionButton = document.querySelector("#confirm-prompt-deletion");
const imageViewerPage = document.querySelector("#image-viewer-page");
const imageViewerViewport = document.querySelector("#image-viewer-viewport");
const imageViewerImage = document.querySelector("#image-viewer-image");
const imageViewerTitle = document.querySelector("#image-viewer-title");
const imageViewerStatus = document.querySelector("#image-viewer-status");
const imageViewerZoom = document.querySelector("#image-viewer-zoom");
const closeImageViewerButton = document.querySelector("#close-image-viewer");
const zoomOutButton = document.querySelector("#zoom-out");
const zoomInButton = document.querySelector("#zoom-in");
const resetImageViewButton = document.querySelector("#reset-image-view");
const topbar = document.querySelector(".topbar");
const studioFooter = document.querySelector(".footer");
const canvasPromptActions = document.querySelector("#canvas-prompt-actions");
const selectAllPrompts = document.querySelector("#select-all-prompts");
const promptSelectionCount = document.querySelector("#prompt-selection-count");
const deleteSelectedPromptsButton = document.querySelector("#delete-selected-prompts");
const clearAllPromptsButton = document.querySelector("#clear-all-prompts");
const variantCountOutput = document.querySelector("#variant-count");
const decreaseVariantsButton = document.querySelector("#decrease-variants");
const increaseVariantsButton = document.querySelector("#increase-variants");
const aspectRatioSelect = document.querySelector("#aspect-ratio");
const widthField = document.querySelector("#width");
const heightField = document.querySelector("#height");
const galleryActions = document.querySelector("#gallery-actions");
const selectAll = document.querySelector("#select-all");
const selectedCount = document.querySelector("#selected-count");
const downloadSelected = document.querySelector("#download-selected");
const deleteSelected = document.querySelector("#delete-selected");
const savePromptButton = document.querySelector("#save-prompt");
const savedPromptsPanel = document.querySelector("#saved-prompts");
const savedPromptsCount = document.querySelector("#saved-prompts-count");
const savedPromptControls = document.querySelector("#saved-prompt-controls");
const savedSelectAll = document.querySelector("#saved-select-all");
const savedSelectionCount = document.querySelector("#saved-selection-count");
const deleteSavedPromptsButton = document.querySelector("#delete-saved-prompts");
const savedPromptList = document.querySelector("#saved-prompt-list");
const savedPromptsEmpty = document.querySelector("#saved-prompts-empty");
const toast = document.querySelector("#toast");
const themeButtons = document.querySelectorAll("[data-theme-choice]");
const themeStorageKey = "canvas-theme";
const savedPromptsStorageKey = "canvas-saved-prompts";
const savedPromptsPersistenceKey = "canvas-persist-saved-prompts";
const promptDeletionRoute = "/confirm-canvas-prompt-deletion";
const imageViewerRoute = "/image-viewer";

let mode = "txt2img";
let variantCount = 1;
let selectedImage = null;
let imageCount = 0;
let nextImageId = 0;
let nextTurnId = 0;
let generationInProgress = false;
let pendingPromptDeletionIds = [];
let viewerImageSource = "";
let viewerScale = 1;
let viewerOffsetX = 0;
let viewerOffsetY = 0;
let viewerDrag = null;
const selectedImages = new Set();
const selectedPromptTurns = new Set();
const selectedSavedPrompts = new Set();
let savedPrompts = [];
let savedPromptSequence = 0;
let toastTimer;
const crc32Table = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return crc >>> 0;
});
const aspectRatios = {
  "1:1": { width: 512, height: 512 },
  "16:9": { width: 640, height: 360 },
  "9:16": { width: 360, height: 640 },
  "3:4": { width: 384, height: 512 },
  "4:3": { width: 512, height: 384 },
};

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3000);
}

function loadSavedPrompts() {
  try {
    if (localStorage.getItem(savedPromptsPersistenceKey) === "false") return [];
    const stored = JSON.parse(localStorage.getItem(savedPromptsStorageKey) || "[]");
    if (!Array.isArray(stored)) throw new Error("Saved prompts data is not a list.");
    return stored.filter((item) =>
      item && typeof item.id === "string" && typeof item.prompt === "string");
  } catch (error) {
    showToast(`Saved prompts couldn't be loaded: ${error.message}`);
    return [];
  }
}

function persistSavedPrompts() {
  try {
    if (localStorage.getItem(savedPromptsPersistenceKey) === "false") return true;
    localStorage.setItem(savedPromptsStorageKey, JSON.stringify(savedPrompts));
    return true;
  } catch (error) {
    showToast(`Saved prompt changes couldn't be stored: ${error.message}`);
    return false;
  }
}

function updateSavedPromptControls() {
  const selected = savedPrompts.filter((item) => selectedSavedPrompts.has(item.id)).length;
  savedSelectionCount.textContent = `${selected} selected`;
  savedSelectAll.checked = savedPrompts.length > 0 && selected === savedPrompts.length;
  savedSelectAll.indeterminate = selected > 0 && selected < savedPrompts.length;
  deleteSavedPromptsButton.disabled = selected === 0;
}

function renderSavedPrompts() {
  savedPromptsCount.textContent = String(savedPrompts.length);
  savedPromptControls.hidden = savedPrompts.length === 0;
  savedPromptsEmpty.hidden = savedPrompts.length > 0;
  savedPromptList.querySelectorAll(".saved-prompt-row").forEach((row) => row.remove());

  savedPrompts.forEach((item) => {
    const row = document.createElement("article");
    row.className = "saved-prompt-row";
    row.classList.toggle("is-selected", selectedSavedPrompts.has(item.id));

    const checkboxLabel = document.createElement("label");
    checkboxLabel.className = "saved-prompt-select";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.savedPromptId = item.id;
    checkbox.checked = selectedSavedPrompts.has(item.id);
    checkbox.setAttribute("aria-label", `Select saved prompt: ${item.prompt}`);
    checkboxLabel.append(checkbox);

    const content = document.createElement("button");
    content.type = "button";
    content.className = "saved-prompt-content";
    content.dataset.loadPromptId = item.id;
    content.title = "Load saved prompt";
    const promptText = document.createElement("span");
    promptText.className = "saved-prompt-text";
    promptText.textContent = item.prompt;
    const details = document.createElement("small");
    details.textContent = `${item.mode === "img2img" ? "IMAGE TO IMAGE" : "TEXT TO IMAGE"} · ${item.width} × ${item.height} · ${item.num_variants || 1} variant${item.num_variants === 2 ? "s" : ""}`;
    content.append(promptText, details);

    row.append(checkboxLabel, content);
    savedPromptList.append(row);
  });

  updateSavedPromptControls();
}

function applyTheme(theme) {
  document.body.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content =
    theme === "light" ? "#f4f6f2" : "#111513";
  themeButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.themeChoice === theme));
  });
}

let savedTheme = "light";
try {
  const storedTheme = localStorage.getItem(themeStorageKey);
  if (storedTheme === "light" || storedTheme === "dark") savedTheme = storedTheme;
} catch {
  showToast("Theme preference storage is unavailable.");
}
applyTheme(savedTheme);
savedPrompts = loadSavedPrompts();
renderSavedPrompts();
savedPromptsPanel.open = savedPrompts.length > 0;
savePromptButton.disabled = !promptField.value.trim();

themeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const theme = button.dataset.themeChoice;
    applyTheme(theme);
    try {
      localStorage.setItem(themeStorageKey, theme);
    } catch {
      showToast("Theme changed, but the preference couldn't be saved.");
    }
  });
});

window.addEventListener("storage", (event) => {
  if (event.key === savedPromptsPersistenceKey) {
    if (event.newValue === "false") {
      savedPrompts = [];
    } else if (event.newValue === "true") {
      persistSavedPrompts();
    } else {
      savedPrompts = loadSavedPrompts();
    }
  } else if (event.key === savedPromptsStorageKey) {
    savedPrompts = loadSavedPrompts();
  } else {
    return;
  }

  selectedSavedPrompts.clear();
  renderSavedPrompts();
  savedPromptsPanel.open = savedPrompts.length > 0;
});

function setMode(nextMode) {
  mode = nextMode;
  document.querySelectorAll(".mode-button").forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  imageField.hidden = mode !== "img2img";
  denoisingSetting.hidden = mode !== "img2img";
  emptyState.hidden = mode === "img2img" || getImageCards().length > 0;
  updateVariantControls();
}

function updateVariantControls() {
  variantCountOutput.value = String(variantCount);
  variantCountOutput.textContent = String(variantCount);
  decreaseVariantsButton.disabled = variantCount <= 1;
  increaseVariantsButton.disabled = variantCount >= 2;
  generateButton.querySelector("span").textContent =
    `Generate ${variantCount === 1 ? "image" : "images"}`;
}

function setVariantCount(count) {
  variantCount = Math.max(1, Math.min(2, count));
  updateVariantControls();
}

function getMatchingAspectRatio(width, height) {
  return Object.entries(aspectRatios).find(([, dimensions]) =>
    dimensions.width === Number(width) && dimensions.height === Number(height))?.[0] || "custom";
}

function applyAspectRatio(ratio) {
  const dimensions = aspectRatios[ratio];
  if (!dimensions) return;
  widthField.value = String(dimensions.width);
  heightField.value = String(dimensions.height);
  aspectRatioSelect.value = ratio;
}

function syncAspectRatio() {
  aspectRatioSelect.value = getMatchingAspectRatio(widthField.value, heightField.value);
}

setMode(mode);
applyAspectRatio(aspectRatioSelect.value);

function setSelectedImage(file) {
  if (!file) return;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    showToast("Choose a PNG, JPEG, or WebP image.");
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    showToast("Images must be 8 MB or smaller.");
    return;
  }

  const reader = new FileReader();
  reader.addEventListener("load", () => {
    selectedImage = { dataUrl: reader.result, file };
    imagePreview.src = reader.result;
    imagePreview.hidden = false;
    dropZone.classList.add("has-image");
    dropZone.querySelector("span.upload-icon").hidden = true;
    dropZone.querySelector("span:not(.upload-icon)").hidden = true;
    removeImageButton.hidden = false;
  });
  reader.addEventListener("error", () => showToast("Unable to read that image file."));
  reader.readAsDataURL(file);
}

function clearSelectedImage() {
  selectedImage = null;
  imageInput.value = "";
  imagePreview.removeAttribute("src");
  imagePreview.hidden = true;
  dropZone.classList.remove("has-image");
  dropZone.querySelector("span.upload-icon").hidden = false;
  dropZone.querySelector("span:not(.upload-icon)").hidden = false;
  removeImageButton.hidden = true;
}

function loadPromptIntoEditor(item) {
  promptField.value = item.prompt;
  document.querySelector("#negative-prompt").value = item.negative_prompt || "";
  document.querySelector("#steps").value = item.steps || 20;
  widthField.value = item.width || 512;
  heightField.value = item.height || 512;
  aspectRatioSelect.value = aspectRatios[item.aspect_ratio] || item.aspect_ratio === "custom"
    ? item.aspect_ratio
    : getMatchingAspectRatio(widthField.value, heightField.value);
  document.querySelector("#cfg-scale").value = item.cfg_scale || 7;
  document.querySelector("#denoising").value = item.denoising_strength ?? 0.5;
  setVariantCount(item.num_variants || 1);
  clearSelectedImage();
  setMode(item.mode === "img2img" ? "img2img" : "txt2img");
  savePromptButton.disabled = !promptField.value.trim();
  promptField.focus();
}

function addUserMessage(prompt, imageUrl) {
  const turn = document.createElement("section");
  turn.className = "conversation-turn";
  turn.dataset.turnId = `${Date.now()}-${nextTurnId++}`;

  const message = document.createElement("article");
  message.className = "message user-message";
  const header = document.createElement("div");
  header.className = "message-header";
  const author = document.createElement("span");
  author.textContent = "YOU";
  const selectLabel = document.createElement("label");
  selectLabel.className = "prompt-turn-select";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.dataset.promptTurnSelect = "";
  checkbox.dataset.turnId = turn.dataset.turnId;
  checkbox.setAttribute("aria-label", `Select prompt: ${prompt}`);
  const selectText = document.createElement("span");
  selectText.setAttribute("aria-hidden", "true");
  selectText.textContent = "Select";
  selectLabel.append(checkbox, selectText);
  header.append(author, selectLabel);
  message.append(header);
  if (imageUrl) {
    const image = document.createElement("img");
    image.className = "reference-image";
    image.src = imageUrl;
    image.alt = "Image used as a generation reference";
    message.append(image);
  }
  const text = document.createElement("button");
  text.type = "button";
  text.className = "canvas-prompt-load";
  text.dataset.canvasPromptLoad = "";
  text.title = "Click to load this prompt into the editor";
  text.setAttribute("aria-label", `Load prompt into editor: ${prompt}`);
  text.textContent = prompt;
  message.append(text);
  turn.append(message);
  messages.append(turn);
  updateCanvasPromptActions();
  return turn;
}

function addGeneratedImages(prompt, images, turn) {
  const result = document.createElement("article");
  result.className = "message result-message";
  const heading = document.createElement("div");
  heading.className = "message-header";
  heading.textContent = "CANVAS · " + new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  result.append(heading);

  const imageGrid = document.createElement("div");
  imageGrid.className = "result-grid";
  images.forEach((value, index) => {
    const card = document.createElement("div");
    card.className = "result-card";
    card.dataset.imageId = String(nextImageId++);
    const image = document.createElement("img");
    image.alt = `Generated image ${index + 1} for: ${prompt}`;
    image.src = value.startsWith("data:image/") ? value : `data:image/png;base64,${value}`;
    const viewButton = document.createElement("button");
    viewButton.type = "button";
    viewButton.className = "image-view-button";
    viewButton.title = "Open full-screen image view";
    viewButton.setAttribute("aria-label", `Open full-screen view: ${image.alt}`);
    viewButton.append(image);
    viewButton.addEventListener("click", () => openImageViewer(image.src, image.alt));
    const selectLabel = document.createElement("label");
    selectLabel.className = "image-select";
    selectLabel.title = "Select image";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.setAttribute("aria-label", `Select generated image ${imageCount + index + 1}`);
    const checkmark = document.createElement("span");
    checkmark.setAttribute("aria-hidden", "true");
    selectLabel.append(checkbox, checkmark);
    const download = document.createElement("a");
    download.className = "download-button";
    download.href = image.src;
    download.download = `canvas-ai-image-studio-${Date.now()}-${index + 1}.png`;
    download.textContent = "↓ Download";
    card.append(viewButton, selectLabel, download);
    imageGrid.append(card);
  });
  result.append(imageGrid);
  turn.append(result);
  imageCount += images.length;
  creationCount.textContent = `${imageCount} ${imageCount === 1 ? "IMAGE" : "IMAGES"}`;
  updateGalleryActions();
  result.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function getImageCards() {
  return [...messages.querySelectorAll(".result-card[data-image-id]")];
}

function updateGalleryActions() {
  const cards = getImageCards();
  const selected = cards.filter((card) => selectedImages.has(card.dataset.imageId)).length;
  galleryActions.hidden = cards.length === 0;
  selectedCount.textContent = `${selected} selected`;
  selectAll.checked = cards.length > 0 && selected === cards.length;
  selectAll.indeterminate = selected > 0 && selected < cards.length;
  downloadSelected.disabled = selected === 0;
  deleteSelected.disabled = selected === 0;
}

function getConversationTurns() {
  return [...messages.querySelectorAll(".conversation-turn[data-turn-id]")];
}

function updateCanvasPromptActions() {
  const turns = getConversationTurns();
  const selected = turns.filter((turn) => selectedPromptTurns.has(turn.dataset.turnId)).length;
  canvasPromptActions.hidden = turns.length === 0;
  promptSelectionCount.textContent = `${selected} selected`;
  selectAllPrompts.checked = turns.length > 0 && selected === turns.length;
  selectAllPrompts.indeterminate = selected > 0 && selected < turns.length;
  selectAllPrompts.disabled = generationInProgress;
  deleteSelectedPromptsButton.disabled = selected === 0 || generationInProgress;
  clearAllPromptsButton.disabled = turns.length === 0 || generationInProgress;
}

function showPromptDeletionPage(turnIds) {
  pendingPromptDeletionIds = turnIds;
  const promptWord = turnIds.length === 1 ? "prompt" : "prompts";
  promptDeletionTitle.textContent = `Delete ${turnIds.length} ${promptWord}?`;
  promptDeletionDescription.textContent =
    `Deleting ${turnIds.length} ${promptWord} will also permanently delete all generated images from those prompts.`;
  promptDeletionStatus.textContent = "";
  promptDeletionStatus.classList.remove("is-error");
  confirmPromptDeletionButton.disabled = turnIds.length === 0;
  canvasPage.hidden = true;
  promptDeletionPage.hidden = false;
  imageViewerPage.hidden = true;
  viewerDrag = null;
  imageViewerViewport.classList.remove("is-dragging");
  topbar.hidden = false;
  studioFooter.hidden = false;
  toast.hidden = false;
}

function openPromptDeletionConfirmation(turnIds) {
  try {
    history.pushState({ view: "prompt-deletion", turnIds }, "", promptDeletionRoute);
    showPromptDeletionPage(turnIds);
  } catch (error) {
    showToast(`Unable to open prompt deletion confirmation: ${error.message}`);
  }
}

function showCanvasPage() {
  promptDeletionPage.hidden = true;
  imageViewerPage.hidden = true;
  viewerDrag = null;
  imageViewerViewport.classList.remove("is-dragging");
  canvasPage.hidden = false;
  topbar.hidden = false;
  studioFooter.hidden = false;
  toast.hidden = false;
  pendingPromptDeletionIds = [];
}

function updateImageViewerTransform() {
  imageViewerImage.style.transform =
    `translate(${viewerOffsetX}px, ${viewerOffsetY}px) scale(${viewerScale})`;
  imageViewerZoom.textContent = `${Math.round(viewerScale * 100)}%`;
}

function setImageViewerZoom(nextScale, clientX, clientY) {
  const scale = Math.max(0.25, Math.min(8, nextScale));
  const rectangle = imageViewerViewport.getBoundingClientRect();
  const pointX = clientX - rectangle.left - rectangle.width / 2;
  const pointY = clientY - rectangle.top - rectangle.height / 2;
  const ratio = scale / viewerScale;
  viewerOffsetX = pointX - (pointX - viewerOffsetX) * ratio;
  viewerOffsetY = pointY - (pointY - viewerOffsetY) * ratio;
  viewerScale = scale;
  updateImageViewerTransform();
}

function zoomImageViewerAtCenter(factor) {
  const rectangle = imageViewerViewport.getBoundingClientRect();
  setImageViewerZoom(
    viewerScale * factor,
    rectangle.left + rectangle.width / 2,
    rectangle.top + rectangle.height / 2,
  );
}

function resetImageViewer() {
  viewerScale = 1;
  viewerOffsetX = 0;
  viewerOffsetY = 0;
  updateImageViewerTransform();
}

function showImageViewerPage() {
  canvasPage.hidden = true;
  promptDeletionPage.hidden = true;
  imageViewerPage.hidden = false;
  topbar.hidden = true;
  studioFooter.hidden = true;
  toast.hidden = true;
  viewerDrag = null;
  imageViewerViewport.classList.remove("is-dragging");

  if (!viewerImageSource) {
    imageViewerImage.hidden = true;
    imageViewerStatus.hidden = false;
    zoomOutButton.disabled = true;
    zoomInButton.disabled = true;
    resetImageViewButton.disabled = true;
    return;
  }

  imageViewerImage.src = viewerImageSource;
  imageViewerImage.alt = imageViewerTitle.textContent;
  imageViewerImage.hidden = false;
  imageViewerStatus.hidden = true;
  zoomOutButton.disabled = false;
  zoomInButton.disabled = false;
  resetImageViewButton.disabled = false;
  resetImageViewer();
}

function openImageViewer(source, alt) {
  try {
    viewerImageSource = source;
    imageViewerTitle.textContent = alt || "Generated image";
    history.pushState({ view: "image-viewer" }, "", imageViewerRoute);
    showImageViewerPage();
    imageViewerViewport.focus();
  } catch (error) {
    showToast(`Unable to open image viewer: ${error.message}`);
  }
}

function closeImageViewer() {
  if (history.state?.view === "image-viewer" && location.pathname === imageViewerRoute) {
    history.back();
  } else {
    history.replaceState(null, "", "/");
    showCanvasPage();
  }
}

function deleteConversationTurns(turnIds) {
  const turns = getConversationTurns().filter((turn) => turnIds.has(turn.dataset.turnId));
  let deletedImages = 0;
  turns.forEach((turn) => {
    const cards = turn.querySelectorAll(".result-card[data-image-id]");
    cards.forEach((card) => selectedImages.delete(card.dataset.imageId));
    deletedImages += cards.length;
    selectedPromptTurns.delete(turn.dataset.turnId);
    turn.remove();
  });

  imageCount = Math.max(0, imageCount - deletedImages);
  creationCount.textContent = `${imageCount} ${imageCount === 1 ? "IMAGE" : "IMAGES"}`;
  emptyState.hidden = mode === "img2img" || getImageCards().length > 0;
  updateGalleryActions();
  updateCanvasPromptActions();
  return { deletedTurns: turns.length, deletedImages };
}

function confirmPromptDeletion() {
  if (pendingPromptDeletionIds.length === 0) return;

  const promptIds = new Set(pendingPromptDeletionIds);
  history.replaceState(null, "", "/");
  showCanvasPage();
  const result = deleteConversationTurns(promptIds);
  showToast(`Deleted ${result.deletedTurns} prompt${result.deletedTurns === 1 ? "" : "s"} and ${result.deletedImages} generated image${result.deletedImages === 1 ? "" : "s"}.`);
}

function cancelPromptDeletion() {
  if (history.state?.view === "prompt-deletion") {
    history.back();
  } else {
    history.replaceState(null, "", "/");
    showCanvasPage();
  }
}

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function zipImages(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;

  files.forEach(({ name, bytes }) => {
    const filename = encoder.encode(name);
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crc32Table[(crc ^ byte) & 0xff];
    crc = (crc ^ 0xffffffff) >>> 0;

    const localHeader = new Uint8Array(30 + filename.length);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, bytes.length, true);
    localView.setUint32(22, bytes.length, true);
    localView.setUint16(26, filename.length, true);
    localHeader.set(filename, 30);
    localParts.push(localHeader, bytes);

    const centralHeader = new Uint8Array(46 + filename.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, bytes.length, true);
    centralView.setUint32(24, bytes.length, true);
    centralView.setUint16(28, filename.length, true);
    centralView.setUint32(42, localOffset, true);
    centralHeader.set(filename, 46);
    centralParts.push(centralHeader);
    localOffset += localHeader.length + bytes.length;
  });

  const centralSize = centralParts.reduce((size, part) => size + part.length, 0);
  const endRecord = new Uint8Array(22);
  const endView = new DataView(endRecord.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  return new Blob([...localParts, ...centralParts, endRecord], { type: "application/zip" });
}

document.querySelectorAll(".mode-button").forEach((button) => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});

decreaseVariantsButton.addEventListener("click", () => setVariantCount(variantCount - 1));
increaseVariantsButton.addEventListener("click", () => setVariantCount(variantCount + 1));
aspectRatioSelect.addEventListener("change", () => applyAspectRatio(aspectRatioSelect.value));
widthField.addEventListener("input", syncAspectRatio);
heightField.addEventListener("input", syncAspectRatio);

dropZone.addEventListener("click", () => imageInput.click());
imageInput.addEventListener("change", () => setSelectedImage(imageInput.files[0]));
removeImageButton.addEventListener("click", clearSelectedImage);

["dragenter", "dragover"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("dragging");
  });
});
["dragleave", "drop"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragging");
  });
});
dropZone.addEventListener("drop", (event) => {
  const [file] = event.dataTransfer.files;
  setSelectedImage(file);
});

messages.addEventListener("change", (event) => {
  const promptCheckbox = event.target.closest("[data-prompt-turn-select]");
  if (promptCheckbox) {
    const turn = promptCheckbox.closest(".conversation-turn");
    if (promptCheckbox.checked) {
      selectedPromptTurns.add(promptCheckbox.dataset.turnId);
    } else {
      selectedPromptTurns.delete(promptCheckbox.dataset.turnId);
    }
    turn.classList.toggle("is-selected", promptCheckbox.checked);
    updateCanvasPromptActions();
    return;
  }

  const checkbox = event.target.closest(".image-select input");
  if (!checkbox) return;
  const card = checkbox.closest(".result-card");
  if (checkbox.checked) {
    selectedImages.add(card.dataset.imageId);
  } else {
    selectedImages.delete(card.dataset.imageId);
  }
  card.classList.toggle("is-selected", checkbox.checked);
  updateGalleryActions();
});

messages.addEventListener("click", (event) => {
  const button = event.target.closest("[data-canvas-prompt-load]");
  if (!button) return;
  promptField.value = button.textContent;
  savePromptButton.disabled = !promptField.value.trim();
  promptField.focus();
});

closeImageViewerButton.addEventListener("click", closeImageViewer);
zoomInButton.addEventListener("click", () => zoomImageViewerAtCenter(1.2));
zoomOutButton.addEventListener("click", () => zoomImageViewerAtCenter(1 / 1.2));
resetImageViewButton.addEventListener("click", resetImageViewer);

imageViewerViewport.addEventListener("wheel", (event) => {
  if (!viewerImageSource) return;
  event.preventDefault();
  setImageViewerZoom(viewerScale * (event.deltaY < 0 ? 1.15 : 1 / 1.15), event.clientX, event.clientY);
}, { passive: false });

imageViewerViewport.addEventListener("pointerdown", (event) => {
  if (!viewerImageSource || event.button !== 0) return;
  viewerDrag = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    offsetX: viewerOffsetX,
    offsetY: viewerOffsetY,
  };
  imageViewerViewport.setPointerCapture(event.pointerId);
  imageViewerViewport.classList.add("is-dragging");
});

imageViewerViewport.addEventListener("pointermove", (event) => {
  if (!viewerDrag || viewerDrag.pointerId !== event.pointerId) return;
  viewerOffsetX = viewerDrag.offsetX + event.clientX - viewerDrag.x;
  viewerOffsetY = viewerDrag.offsetY + event.clientY - viewerDrag.y;
  updateImageViewerTransform();
});

function finishViewerPan(event) {
  if (!viewerDrag || viewerDrag.pointerId !== event.pointerId) return;
  viewerDrag = null;
  imageViewerViewport.classList.remove("is-dragging");
  if (imageViewerViewport.hasPointerCapture(event.pointerId)) {
    imageViewerViewport.releasePointerCapture(event.pointerId);
  }
}

imageViewerViewport.addEventListener("pointerup", finishViewerPan);
imageViewerViewport.addEventListener("pointercancel", finishViewerPan);

document.addEventListener("keydown", (event) => {
  if (imageViewerPage.hidden) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeImageViewer();
  } else if (event.key === "+" || event.key === "=") {
    event.preventDefault();
    zoomImageViewerAtCenter(1.2);
  } else if (event.key === "-") {
    event.preventDefault();
    zoomImageViewerAtCenter(1 / 1.2);
  } else if (event.key.startsWith("Arrow")) {
    event.preventDefault();
    const distance = event.shiftKey ? 100 : 40;
    viewerOffsetX += event.key === "ArrowLeft" ? -distance : event.key === "ArrowRight" ? distance : 0;
    viewerOffsetY += event.key === "ArrowUp" ? -distance : event.key === "ArrowDown" ? distance : 0;
    updateImageViewerTransform();
  } else if (event.key.toLowerCase() === "r") {
    resetImageViewer();
  }
});

selectAllPrompts.addEventListener("change", () => {
  getConversationTurns().forEach((turn) => {
    const checkbox = turn.querySelector("[data-prompt-turn-select]");
    checkbox.checked = selectAllPrompts.checked;
    turn.classList.toggle("is-selected", checkbox.checked);
    if (checkbox.checked) {
      selectedPromptTurns.add(turn.dataset.turnId);
    } else {
      selectedPromptTurns.delete(turn.dataset.turnId);
    }
  });
  updateCanvasPromptActions();
});

deleteSelectedPromptsButton.addEventListener("click", () => {
  const selectedIds = getConversationTurns()
    .filter((turn) => selectedPromptTurns.has(turn.dataset.turnId))
    .map((turn) => turn.dataset.turnId);
  if (selectedIds.length > 0) openPromptDeletionConfirmation(selectedIds);
});

clearAllPromptsButton.addEventListener("click", () => {
  const turnIds = getConversationTurns().map((turn) => turn.dataset.turnId);
  if (turnIds.length > 0) openPromptDeletionConfirmation(turnIds);
});

selectAll.addEventListener("change", () => {
  getImageCards().forEach((card) => {
    const checkbox = card.querySelector(".image-select input");
    checkbox.checked = selectAll.checked;
    card.classList.toggle("is-selected", checkbox.checked);
    if (checkbox.checked) {
      selectedImages.add(card.dataset.imageId);
    } else {
      selectedImages.delete(card.dataset.imageId);
    }
  });
  updateGalleryActions();
});

downloadSelected.addEventListener("click", () => {
  try {
    const cards = getImageCards().filter((card) => selectedImages.has(card.dataset.imageId));
    const files = cards.map((card, index) => ({
      name: `canvas-ai-image-studio-${index + 1}.png`,
      bytes: dataUrlToBytes(card.querySelector("img").src),
    }));
    const downloadUrl = URL.createObjectURL(zipImages(files));
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `canvas-ai-image-studio-${Date.now()}.zip`;
    document.body.append(link);
    link.click();
    setTimeout(() => {
      URL.revokeObjectURL(downloadUrl);
      link.remove();
    }, 1000);
  } catch (error) {
    showToast(`Unable to download selected images: ${error.message}`);
  }
});

deleteSelected.addEventListener("click", () => {
  const cards = getImageCards().filter((card) => selectedImages.has(card.dataset.imageId));
  cards.forEach((card) => {
    selectedImages.delete(card.dataset.imageId);
    const result = card.closest(".result-message");
    card.remove();
    if (!result.querySelector(".result-card")) result.remove();
  });
  imageCount -= cards.length;
  creationCount.textContent = `${imageCount} ${imageCount === 1 ? "IMAGE" : "IMAGES"}`;
  emptyState.hidden = mode === "img2img" || getImageCards().length > 0;
  updateGalleryActions();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (mode === "img2img" && !selectedImage) {
    showToast("Add a reference image before generating.");
    return;
  }

  const prompt = promptField.value.trim();
  if (!prompt) {
    promptField.focus();
    return;
  }

  const payload = {
    mode,
    prompt,
    num_variants: variantCount,
    negative_prompt: document.querySelector("#negative-prompt").value,
    steps: Number(document.querySelector("#steps").value),
    width: Number(widthField.value),
    height: Number(heightField.value),
    cfg_scale: Number(document.querySelector("#cfg-scale").value),
  };
  if (mode === "img2img") {
    payload.init_image = selectedImage.dataUrl;
    payload.denoising_strength = Number(document.querySelector("#denoising").value);
  }

  emptyState.hidden = true;
  const turn = addUserMessage(prompt, selectedImage?.dataUrl);
  if (keepPromptToggle.getAttribute("aria-pressed") !== "true") {
    promptField.value = "";
    savePromptButton.disabled = true;
  }
  generationInProgress = true;
  updateCanvasPromptActions();
  working.hidden = false;
  generateButton.disabled = true;
  generateButton.classList.add("is-working");

  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Generation failed (${response.status}).`);
    if (!result.images.length) throw new Error("The API returned no images.");
    addGeneratedImages(prompt, result.images, turn);
  } catch (error) {
    const errorMessage = document.createElement("p");
    errorMessage.className = "generation-error";
    errorMessage.textContent = error.message;
    turn.append(errorMessage);
    showToast("Generation failed. Check the message in your studio.");
  } finally {
    working.hidden = true;
    generateButton.disabled = false;
    generateButton.classList.remove("is-working");
    generationInProgress = false;
    updateCanvasPromptActions();
  }
});

keepPromptToggle.addEventListener("click", () => {
  const keepPrompt = keepPromptToggle.getAttribute("aria-pressed") !== "true";
  keepPromptToggle.setAttribute("aria-pressed", String(keepPrompt));
});

promptField.addEventListener("input", () => {
  savePromptButton.disabled = !promptField.value.trim();
});

savePromptButton.addEventListener("click", () => {
  const prompt = promptField.value.trim();
  if (!prompt) return;

  savedPrompts.unshift({
    id: `${Date.now()}-${savedPromptSequence++}`,
    prompt,
    negative_prompt: document.querySelector("#negative-prompt").value,
    mode,
    steps: Number(document.querySelector("#steps").value),
    num_variants: variantCount,
    aspect_ratio: aspectRatioSelect.value,
    width: Number(widthField.value),
    height: Number(heightField.value),
    cfg_scale: Number(document.querySelector("#cfg-scale").value),
    denoising_strength: Number(document.querySelector("#denoising").value),
  });
  if (persistSavedPrompts()) showToast("Prompt saved");
  renderSavedPrompts();
  savedPromptsPanel.open = true;
});

savedPromptList.addEventListener("change", (event) => {
  const checkbox = event.target.closest("[data-saved-prompt-id]");
  if (!checkbox) return;
  if (checkbox.checked) {
    selectedSavedPrompts.add(checkbox.dataset.savedPromptId);
  } else {
    selectedSavedPrompts.delete(checkbox.dataset.savedPromptId);
  }
  checkbox.closest(".saved-prompt-row").classList.toggle("is-selected", checkbox.checked);
  updateSavedPromptControls();
});

savedPromptList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-load-prompt-id]");
  if (!button) return;
  const item = savedPrompts.find((savedPrompt) => savedPrompt.id === button.dataset.loadPromptId);
  if (item) loadPromptIntoEditor(item);
});

savedSelectAll.addEventListener("change", () => {
  savedPrompts.forEach((item) => {
    if (savedSelectAll.checked) {
      selectedSavedPrompts.add(item.id);
    } else {
      selectedSavedPrompts.delete(item.id);
    }
  });
  renderSavedPrompts();
});

deleteSavedPromptsButton.addEventListener("click", () => {
  if (selectedSavedPrompts.size === 0) return;
  savedPrompts = savedPrompts.filter((item) => !selectedSavedPrompts.has(item.id));
  selectedSavedPrompts.clear();
  persistSavedPrompts();
  renderSavedPrompts();
});

cancelPromptDeletionButton.addEventListener("click", cancelPromptDeletion);
confirmPromptDeletionButton.addEventListener("click", confirmPromptDeletion);
window.addEventListener("popstate", (event) => {
  if (location.pathname === imageViewerRoute && event.state?.view === "image-viewer") {
    showImageViewerPage();
    return;
  }
  if (location.pathname === promptDeletionRoute && event.state?.view === "prompt-deletion" &&
      Array.isArray(event.state.turnIds)) {
    showPromptDeletionPage(event.state.turnIds);
    return;
  }
  showCanvasPage();
});

if (location.pathname === imageViewerRoute) {
  showImageViewerPage();
} else if (location.pathname === promptDeletionRoute) {
  showPromptDeletionPage([]);
  promptDeletionStatus.textContent = "No selected prompts are available to delete.";
  promptDeletionStatus.classList.add("is-error");
} else {
  showCanvasPage();
}

fetch("/api/config")
  .then((response) => response.ok ? response.json() : Promise.reject(new Error("Config unavailable")))
  .then((config) => {
    document.querySelector("#model-name").textContent = config.model;
  })
  .catch(() => showToast("Could not load the configured model name."));
