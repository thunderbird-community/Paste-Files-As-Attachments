// Prefix of the marker text put on the clipboard by the background script,
// when attachments of a displayed message have been copied.
const COPIED_ATTACHMENTS_MARKER = "\u{1F4CE}\u2063";

function fileToDataUri(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      resolve(reader.result); // this will be the data URI
    };

    reader.onerror = (error) => {
      reject(error);
    };

    reader.readAsDataURL(file);
  });
}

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
    if (file.type.startsWith("image/")) {
      let attach = window.confirm(`Pasted image detected: Click OK to continue and attach "${file.name}", or abort to embed it into the message directly.`);
      if (!attach) {
        document.execCommand('insertHtml', false, `<img src="${await fileToDataUri(file)}" alt="">`);
        continue;
      }
    }
    await messenger.runtime.sendMessage({ command: "addAttachment", file });
  }
});
