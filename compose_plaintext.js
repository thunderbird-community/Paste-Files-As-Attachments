document.addEventListener("paste", async event => {
  if (!event.clipboardData.files.length) {
    return;
  }
  event.preventDefault();
  // The clipboard data is only accessible while the event is being dispatched.
  const files = [...event.clipboardData.files];
  // The event only carries the first file of a copied file list. Let the
  // background attach the complete list, if there is one.
  if (await messenger.runtime.sendMessage({ command: "attachClipboardFileList" })) {
    return;
  }
  for (let file of files) {
    await messenger.runtime.sendMessage({ command: "addAttachment", file });
  }
});
