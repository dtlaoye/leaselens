/**
 * Service worker. Its only job is to open the side panel when the toolbar button is clicked.
 * All research happens on demand inside the side panel; there is no background scraping.
 */
export default defineBackground(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
});
