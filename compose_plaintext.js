// Prefix of the marker text put on the clipboard by the background script,
// when attachments of a displayed message have been copied.
const COPIED_ATTACHMENTS_MARKER = "\u{1F4CE}\u2063";

document.addEventListener("paste", async event => {
  if (!event.clipboardData.files.length) {
    // Attachments copied from a displayed message are represented by a marker
    // text, the files are kept by the background script.
    const text = event.clipboardData.getData("text/plain");
    if (text.startsWith(COPIED_ATTACHMENTS_MARKER)) {
      event.preventDefault();
      const pasted = await messenger.runtime.sendMessage({ command: "pasteCopiedAttachments", marker: text });
      if (!pasted) {
        document.execCommand("insertText", false, text);
      }
    }
    return;
  }
  event.preventDefault();
  for (let file of event.clipboardData.files) {
    await messenger.runtime.sendMessage({ command: "addAttachment", file });
  }
});
