import { ref, watch, onBeforeUnmount } from "vue";
import "../styles/theme.css";
const key = "geoport-theme";
const choices = ["system", "light", "dark"];
export function useTheme() {
  let stored;
  try {
    stored = localStorage.getItem(key);
  } catch {
    /* Storage can be unavailable in private sessions. */
  }
  const preference = ref(choices.includes(stored) ? stored : "system"),
    media = window.matchMedia("(prefers-color-scheme: dark)");
  function apply() {
    document.documentElement.dataset.theme =
      preference.value === "system"
        ? media.matches
          ? "dark"
          : "light"
        : preference.value;
  }
  watch(
    preference,
    () => {
      apply();
      try {
        localStorage.setItem(key, preference.value);
      } catch {
        /* Keep the choice for the current session. */
      }
    },
    { immediate: true },
  );
  function sync(event) {
    if (event.key !== key) return;
    preference.value = choices.includes(event.newValue)
      ? event.newValue
      : "system";
  }
  media.addEventListener("change", apply);
  window.addEventListener("storage", sync);
  onBeforeUnmount(() => {
    media.removeEventListener("change", apply);
    window.removeEventListener("storage", sync);
  });
  return { preference };
}
