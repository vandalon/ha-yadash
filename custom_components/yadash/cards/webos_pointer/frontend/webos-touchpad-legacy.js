// Bundled backend only: keep existing cards working when standalone LG Remote does not supply these tags.
customElements.whenDefined("yadash-webos-touchpad-base").then(Card => {
  if (!customElements.get("webos-touchpad")) customElements.define("webos-touchpad", class extends Card {});
});
customElements.whenDefined("yadash-webos-touchpad-editor").then(Editor => {
  if (!customElements.get("webos-touchpad-editor")) customElements.define("webos-touchpad-editor", class extends Editor {});
});
