// Marker text put on the clipboard when attachments of a displayed message
// are copied. Must match the prefix used in the compose scripts.
const COPIED_ATTACHMENTS_MARKER = "\u{1F4CE}\u2063";
const MENU_COPY_ATTACHMENTS = "copy-attachments";
const COMMAND_COPY_ATTACHMENTS = "copy-attachments";

// Attachments copied from a displayed message, kept until the next copy.
let copiedAttachments = { marker: null, files: [] };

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

// Attach the attachments copied from a displayed message, if the marker text
// on the clipboard still belongs to them.
async function pasteCopiedAttachments(tabId, marker) {
    if (!copiedAttachments.files.length || marker != copiedAttachments.marker) {
        return false;
    }
    for (let file of copiedAttachments.files) {
        await messenger.compose.addAttachment(tabId, { file });
    }
    return true;
}

function notify(messageName, substitutions) {
    return messenger.notifications.create({
        type: "basic",
        iconUrl: "assets/icon64.png",
        title: messenger.i18n.getMessage("notificationTitle"),
        message: messenger.i18n.getMessage(messageName, substitutions)
    });
}

async function getDisplayedMessageOfTab(tabId) {
    try {
        let displayed = await messenger.messageDisplay.getDisplayedMessages(tabId);
        // Older versions return an array, newer versions a MessageList.
        let messages = Array.isArray(displayed) ? displayed : displayed.messages;
        return messages.length == 1 ? messages[0] : null;
    } catch (ex) {
        // Not a tab displaying messages.
        return null;
    }
}

// Returns the message displayed in the given tab. A click in the context menu
// of an attachment reports the embedded message pane instead of the tab the
// user is looking at, which has no displayed message, so fall back to the
// active tab of its window.
async function getDisplayedMessage(tab) {
    let message = await getDisplayedMessageOfTab(tab.id);
    if (message) {
        return message;
    }
    let queries = [{ active: true, lastFocusedWindow: true }];
    if (tab.windowId !== undefined) {
        queries.unshift({ active: true, windowId: tab.windowId });
    }
    for (let query of queries) {
        try {
            for (let activeTab of await messenger.tabs.query(query)) {
                message = await getDisplayedMessageOfTab(activeTab.id);
                if (message) {
                    return message;
                }
            }
        } catch (ex) {
            console.error(ex);
        }
    }
    return null;
}

// Copy the given attachments (or all attachments) of the message displayed in
// the given tab, so they can be pasted into a message being composed. Web
// APIs cannot put files onto the clipboard, so the files are kept here and a
// marker text is put onto the clipboard, which the compose scripts recognize.
async function copyAttachments(tab, attachments) {
    let message = await getDisplayedMessage(tab);
    if (!message) {
        // Stay silent for the shortcut being used somewhere else.
        if (attachments) {
            await notify("notificationCopyFailed");
        }
        return;
    }

    try {
        if (!attachments) {
            attachments = await messenger.messages.listAttachments(message.id);
        }
        if (!attachments.length) {
            await notify("notificationNoAttachments");
            return;
        }

        let files = [];
        for (let attachment of attachments) {
            files.push(await messenger.messages.getAttachmentFile(message.id, attachment.partName));
        }
        let marker = `${COPIED_ATTACHMENTS_MARKER} ${files.map(f => f.name).join(", ")}`;
        await navigator.clipboard.writeText(marker);
        copiedAttachments = { marker, files };
        await notify("notificationCopied", [`${files.length}`]);
    } catch (ex) {
        console.error(ex);
        await notify("notificationCopyFailed");
    }
}

// Listen for messages from the compose script.
messenger.runtime.onMessage.addListener((info, sender, sendResponse) => {
    switch (info.command) {
        case "addAttachment":
            return browser.compose.addAttachment(sender.tab.id, { file: info.file });
        case "pasteCopiedAttachments":
            return pasteCopiedAttachments(sender.tab.id, info.marker);
        default:
            return false;
    }
});

// Context menu entry on the attachments of a displayed message.
messenger.menus.create({
    id: MENU_COPY_ATTACHMENTS,
    title: messenger.i18n.getMessage("menuCopyAttachments"),
    contexts: ["message_attachments", "all_message_attachments"]
});
messenger.menus.onClicked.addListener((info, tab) => {
    if (info.menuItemId == MENU_COPY_ATTACHMENTS) {
        copyAttachments(tab, info.attachments);
    }
});

// Keyboard shortcut to copy all attachments of the displayed message.
messenger.commands.onCommand.addListener(async (command, tab) => {
    if (command != COMMAND_COPY_ATTACHMENTS) {
        return;
    }
    if (!tab) {
        [tab] = await messenger.tabs.query({ active: true, currentWindow: true });
    }
    if (tab) {
        copyAttachments(tab);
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
