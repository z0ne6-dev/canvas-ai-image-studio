const themeButtons = document.querySelectorAll("[data-theme-choice]");
const confirmationTitle = document.querySelector("#confirmation-title");
const confirmationDescription = document.querySelector("#confirmation-description");
const confirmationSymbol = document.querySelector("#confirmation-symbol");
const confirmationCancel = document.querySelector("#confirmation-cancel");
const confirmationStatus = document.querySelector("#confirmation-status");
const confirmClearButton = document.querySelector("#confirm-clear-prompts");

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
  const storedTheme = localStorage.getItem("canvas-theme");
  if (storedTheme === "light" || storedTheme === "dark") savedTheme = storedTheme;
} catch {
  confirmationStatus.textContent = "Theme preference storage is unavailable; using light mode.";
}
applyTheme(savedTheme);

themeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const theme = button.dataset.themeChoice;
    applyTheme(theme);
    try {
      localStorage.setItem("canvas-theme", theme);
      confirmationStatus.textContent = "";
    } catch {
      confirmationStatus.textContent = "Theme changed, but the preference couldn't be saved.";
    }
  });
});

window.addEventListener("storage", (event) => {
  if (event.key === "canvas-theme") {
    applyTheme(event.newValue === "dark" ? "dark" : "light");
  }
});

confirmClearButton.addEventListener("click", () => {
  confirmClearButton.disabled = true;
  try {
    localStorage.removeItem("canvas-saved-prompts");
    confirmationSymbol.textContent = "✓";
    confirmationSymbol.classList.add("is-success");
    confirmationTitle.innerHTML = "Saved prompts <em>cleared.</em>";
    confirmationDescription.textContent =
      "All saved prompts stored in this browser have been removed.";
    confirmationCancel.textContent = "Back to administration";
    confirmationCancel.setAttribute("aria-label", "Back to administration");
    confirmClearButton.hidden = true;
    confirmationStatus.textContent = "Your prompt storage has been cleared.";
  } catch (error) {
    confirmClearButton.disabled = false;
    confirmationStatus.textContent = `Could not clear saved prompts: ${error.message}`;
    confirmationStatus.classList.add("is-error");
  }
});
