const settingsForm = document.querySelector("#settings-form");
const apiUrlField = document.querySelector("#sd-api-url");
const modelField = document.querySelector("#model");
const saveSettingsButton = document.querySelector("#save-settings");
const statusMessage = document.querySelector("#admin-status");
const themeButtons = document.querySelectorAll("[data-theme-choice]");
const savedPromptStorageToggle = document.querySelector("#saved-prompt-storage-toggle");
const savedPromptStorageState = document.querySelector("#saved-prompt-storage-state");
const clearSavedPromptsButton = document.querySelector("#clear-saved-prompts");
const savedPromptStorageStatus = document.querySelector("#saved-prompt-settings-status");
const savedPromptsStorageKey = "canvas-saved-prompts";
const savedPromptsPersistenceKey = "canvas-persist-saved-prompts";

let savedPromptsPersistenceEnabled = true;

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("is-error", isError);
}

function setPromptStorageStatus(message, isError = false) {
  savedPromptStorageStatus.textContent = message;
  savedPromptStorageStatus.classList.toggle("is-error", isError);
}

function updateSavedPromptStorageToggle() {
  savedPromptStorageToggle.setAttribute("aria-checked", String(savedPromptsPersistenceEnabled));
  savedPromptStorageState.textContent = savedPromptsPersistenceEnabled ? "Enabled" : "Disabled";
}

function applyTheme(theme) {
  document.body.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content =
    theme === "light" ? "#f4f6f2" : "#111513";
  themeButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.themeChoice === theme));
  });
}

let themeStorageWarning = "";
let savedTheme = "light";
try {
  const storedTheme = localStorage.getItem("canvas-theme");
  if (storedTheme === "light" || storedTheme === "dark") savedTheme = storedTheme;
} catch {
  themeStorageWarning = " Theme preference storage is unavailable.";
}
applyTheme(savedTheme);

try {
  savedPromptsPersistenceEnabled =
    localStorage.getItem(savedPromptsPersistenceKey) !== "false";
  updateSavedPromptStorageToggle();
} catch {
  savedPromptStorageToggle.disabled = true;
  clearSavedPromptsButton.disabled = true;
  setPromptStorageStatus("Saved prompt storage is unavailable in this browser.", true);
}

savedPromptStorageToggle.addEventListener("click", () => {
  const enablePersistence = !savedPromptsPersistenceEnabled;
  try {
    if (!enablePersistence) localStorage.removeItem(savedPromptsStorageKey);
    localStorage.setItem(savedPromptsPersistenceKey, String(enablePersistence));
    savedPromptsPersistenceEnabled = enablePersistence;
    updateSavedPromptStorageToggle();
    setPromptStorageStatus(enablePersistence
      ? "Persistent storage enabled for saved prompts."
      : "Persistent storage disabled. Stored prompts were removed; new prompts last until the studio page is reloaded.");
  } catch (error) {
    setPromptStorageStatus(`Could not update saved prompt storage: ${error.message}`, true);
  }
});

clearSavedPromptsButton.addEventListener("click", () => {
  window.location.href = "/admin/clear-saved-prompts";
});

themeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const theme = button.dataset.themeChoice;
    applyTheme(theme);
    try {
      localStorage.setItem("canvas-theme", theme);
    } catch {
      setStatus("Theme changed, but the preference couldn't be saved.", true);
    }
  });
});

async function loadSettings() {
  try {
    const response = await fetch("/api/admin/settings");
    const settings = await response.json();
    if (!response.ok) throw new Error(settings.error || `Settings unavailable (${response.status}).`);

    apiUrlField.value = settings.sd_api_url;
    modelField.value = settings.model;
    saveSettingsButton.disabled = false;
    setStatus(`Current global settings loaded.${themeStorageWarning}`);
  } catch (error) {
    setStatus(`Could not load global settings: ${error.message}`, true);
  }
}

settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  saveSettingsButton.disabled = true;
  setStatus("Saving global settings…");

  try {
    const response = await fetch("/api/admin/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sd_api_url: apiUrlField.value,
        model: modelField.value,
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Settings could not be saved (${response.status}).`);

    apiUrlField.value = result.sd_api_url;
    modelField.value = result.model;
    setStatus("Global settings saved. Future generations will use these values.");
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    saveSettingsButton.disabled = false;
  }
});

loadSettings();
