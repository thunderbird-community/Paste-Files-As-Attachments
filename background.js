async function prepareComposeTab(tab) {
    if (tab.type != "messageCompose") {
        return;
    }

    const { isPlainText } = await messenger.compose.getComposeDetails(tab.id);
    if (isPlainText) {
        await messenger.tabs.executeScript(tab.id, {
            file: "compose_plaintext.js"
        });
    } else {
        await messenger.tabs.executeScript(tab.id, {
            file: "compose.js"
        });
    }
}

// The paste event only carries the first file of a file list on the clipboard.
// Ask the system clipboard for the complete list and attach all of its files.
// Returns false, if there is no list with more than one file, so the compose
// script handles the file carried by the paste event.
async function attachClipboardFileList(tabId) {
    try {
        const files = await messenger.ClipboardFiles.getFiles();
        if (files.length < 2) {
            return false;
        }
        for (let file of files) {
            await messenger.compose.addAttachment(tabId, { file });
        }
        return true;
    } catch (ex) {
        console.error(ex);
        return false;
    }
}

// Listen for messages from the compose script.
messenger.runtime.onMessage.addListener((info, sender, sendResponse) => {
    switch (info.command) {
        case "addAttachment":
            return browser.compose.addAttachment(sender.tab.id, { file: info.file });
        case "attachClipboardFileList":
            return attachClipboardFileList(sender.tab.id);
        default:
            return false;
    }
});

// Load compose script into all open compose windows.
messenger.tabs.query({ type: "messageCompose" }).then(async composeTabs => {
    for (let composeTab of composeTabs) {
        await prepareComposeTab(composeTab);
    }
});

// Load compose script into any new compose window being opened.
messenger.tabs.onCreated.addListener(prepareComposeTab);
