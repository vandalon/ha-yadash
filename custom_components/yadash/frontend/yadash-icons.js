/* YADASH's own icon for the sidebar: "yadash:logo" (a house with a Y). */
(() => {
  const path = "M12 2.2L22.6 11.2L21.3 12.7L20 11.6V21H4V11.6L2.7 12.7L1.4 11.2ZM6 9.9V19H18V9.9L12 4.8ZM8.4 10.8L9.9 9.5L12 12L14.1 9.5L15.6 10.8L13 13.9V17.5H11V13.9Z";
  window.customIcons = window.customIcons || {};
  window.customIcons.yadash = { getIcon: async () => ({ path, viewBox: "0 0 24 24" }), getIconList: async () => [{ name: "logo" }] };
})();
