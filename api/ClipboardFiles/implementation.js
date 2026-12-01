/* global ExtensionCommon, ChromeUtils, Cc, Ci, Cu */

"use strict";

// The paste event (and nsIClipboard) only ever return the first file of a file
// list on the clipboard, because Gecko reads clipboard data at item index 0
// only. This API asks Windows directly for the complete list (CF_HDROP).

var { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);

try {
  Cu.importGlobalProperties(["File"]);
} catch (ex) {
  // Already available.
}

const CF_HDROP = 15;
const QUERY_FILE_COUNT = 0xffffffff;
const OPEN_CLIPBOARD_ATTEMPTS = 5;

function readWindowsClipboardFilePaths() {
  const { ctypes } = ChromeUtils.importESModule(
    "resource://gre/modules/ctypes.sys.mjs"
  );
  const user32 = ctypes.open("user32.dll");
  const shell32 = ctypes.open("shell32.dll");
  try {
    const abi = ctypes.winapi_abi;
    const IsClipboardFormatAvailable = user32.declare(
      "IsClipboardFormatAvailable",
      abi,
      ctypes.int32_t,
      ctypes.uint32_t
    );
    const OpenClipboard = user32.declare(
      "OpenClipboard",
      abi,
      ctypes.int32_t,
      ctypes.voidptr_t
    );
    const CloseClipboard = user32.declare(
      "CloseClipboard",
      abi,
      ctypes.int32_t
    );
    const GetClipboardData = user32.declare(
      "GetClipboardData",
      abi,
      ctypes.voidptr_t,
      ctypes.uint32_t
    );
    const DragQueryFileW = shell32.declare(
      "DragQueryFileW",
      abi,
      ctypes.uint32_t,
      ctypes.voidptr_t,
      ctypes.uint32_t,
      ctypes.char16_t.ptr,
      ctypes.uint32_t
    );

    const paths = [];
    if (!IsClipboardFormatAvailable(CF_HDROP)) {
      return paths;
    }
    // Another process may hold the clipboard for a moment.
    let opened = false;
    for (let i = 0; i < OPEN_CLIPBOARD_ATTEMPTS && !opened; i++) {
      opened = !!OpenClipboard(null);
    }
    if (!opened) {
      return paths;
    }
    try {
      // The handle is owned by the clipboard and must not be freed.
      const hDrop = GetClipboardData(CF_HDROP);
      if (hDrop.isNull()) {
        return paths;
      }
      const count = DragQueryFileW(hDrop, QUERY_FILE_COUNT, null, 0);
      for (let i = 0; i < count; i++) {
        const length = DragQueryFileW(hDrop, i, null, 0);
        if (!length) {
          continue;
        }
        const buffer = ctypes.char16_t.array(length + 1)();
        DragQueryFileW(hDrop, i, buffer, length + 1);
        paths.push(buffer.readString());
      }
    } finally {
      CloseClipboard();
    }
    return paths;
  } finally {
    user32.close();
    shell32.close();
  }
}

var ClipboardFiles = class extends ExtensionCommon.ExtensionAPI {
  getAPI() {
    return {
      ClipboardFiles: {
        async getFiles() {
          if (AppConstants.platform != "win") {
            return [];
          }
          const files = [];
          for (const path of readWindowsClipboardFilePaths()) {
            try {
              const nsFile = Cc["@mozilla.org/file/local;1"].createInstance(
                Ci.nsIFile
              );
              nsFile.initWithPath(path);
              // Folders cannot be attached.
              if (!nsFile.exists() || !nsFile.isFile()) {
                continue;
              }
              files.push(await File.createFromNsIFile(nsFile));
            } catch (ex) {
              console.error(`ClipboardFiles: skipping "${path}"`, ex);
            }
          }
          return files;
        },
      },
    };
  }
};
