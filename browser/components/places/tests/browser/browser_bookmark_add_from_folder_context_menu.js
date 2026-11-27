/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Adding a bookmark from the context menu of a Bookmarks Toolbar item prefills
 * the dialog with the page loaded in the selected tab, and saves it inside the
 * right-clicked folder, or at the end of the folder holding the right-clicked
 * bookmark.
 */

const BOOKMARK_DIALOG_URL =
  "chrome://browser/content/places/bookmarkProperties.xhtml";
const TEST_URL =
  "https://example.com/browser/browser/components/places/tests/browser/keyword_form.html";

add_setup(async function () {
  await PlacesUtils.bookmarks.eraseEverything();

  let toolbar = document.getElementById("PersonalToolbar");
  let wasCollapsed = toolbar.collapsed;
  if (wasCollapsed) {
    await promiseSetToolbarVisibility(toolbar, true);
  }

  registerCleanupFunction(async () => {
    if (wasCollapsed) {
      await promiseSetToolbarVisibility(toolbar, false);
    }
    await PlacesUtils.bookmarks.eraseEverything();
  });
});

async function addBookmarkFromContextMenu(itemGuid, dialogCallback) {
  let node = await TestUtils.waitForCondition(
    () => getToolbarNodeForItemGuid(itemGuid),
    "Waiting for the item in the toolbar"
  );

  let contextMenu = document.getElementById("placesContext");
  let shown = BrowserTestUtils.waitForPopupEvent(contextMenu, "shown");
  EventUtils.synthesizeMouseAtCenter(node, {
    type: "contextmenu",
    button: 2,
  });
  await shown;

  let dialogClosed = BrowserTestUtils.promiseAlertDialogOpen(
    null,
    BOOKMARK_DIALOG_URL,
    { isSubDialog: true, callback: dialogCallback }
  );
  contextMenu.activateItem(
    document.getElementById("placesContext_new:bookmark")
  );
  await dialogClosed;
  await PlacesUIUtils.lastBookmarkDialogDeferred.promise;
}

async function acceptPrefilledDialog(win, fields) {
  await win.document.mozSubdialogReady;
  fields.title = win.document.getElementById("editBMPanel_namePicker").value;
  fields.url = win.document.getElementById("editBMPanel_locationField").value;
  EventUtils.synthesizeKey("VK_RETURN", {}, win);
}

add_task(async function test_right_click_folder() {
  let folder = await PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.toolbarGuid,
    type: PlacesUtils.bookmarks.TYPE_FOLDER,
    title: "Target folder",
  });
  await PlacesUtils.bookmarks.insert({
    parentGuid: folder.guid,
    url: "https://example.org/existing",
    title: "Existing",
  });

  await BrowserTestUtils.withNewTab(TEST_URL, async browser => {
    let expectedTitle = browser.contentTitle || TEST_URL;
    let fields = {};
    await addBookmarkFromContextMenu(folder.guid, win =>
      acceptPrefilledDialog(win, fields)
    );

    Assert.equal(fields.url, TEST_URL, "The location is the selected tab URL");
    Assert.equal(fields.title, expectedTitle, "The title is the tab title");

    let bookmark = await PlacesUtils.bookmarks.fetch({ url: TEST_URL });
    Assert.ok(bookmark, "The bookmark was created");
    Assert.equal(
      bookmark.parentGuid,
      folder.guid,
      "The bookmark was added inside the right-clicked folder"
    );
    Assert.equal(bookmark.index, 1, "The bookmark was added at the end");
    await PlacesUtils.bookmarks.remove(bookmark);
  });
});

add_task(async function test_right_click_bookmark() {
  let first = await PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.toolbarGuid,
    url: "https://example.org/first",
    title: "First",
  });
  await PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.toolbarGuid,
    url: "https://example.org/second",
    title: "Second",
  });
  let toolbarChildren = (
    await PlacesUtils.promiseBookmarksTree(PlacesUtils.bookmarks.toolbarGuid)
  ).children.length;

  await BrowserTestUtils.withNewTab(TEST_URL, async () => {
    let fields = {};
    await addBookmarkFromContextMenu(first.guid, win =>
      acceptPrefilledDialog(win, fields)
    );

    Assert.equal(fields.url, TEST_URL, "The location is the selected tab URL");

    let bookmark = await PlacesUtils.bookmarks.fetch({ url: TEST_URL });
    Assert.ok(bookmark, "The bookmark was created");
    Assert.equal(
      bookmark.parentGuid,
      PlacesUtils.bookmarks.toolbarGuid,
      "The bookmark was added next to the right-clicked bookmark"
    );
    Assert.equal(
      bookmark.index,
      toolbarChildren,
      "The bookmark was added at the end"
    );
    await PlacesUtils.bookmarks.remove(bookmark);
  });
});

add_task(async function test_no_prefill_for_blank_tab() {
  let folder = await PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.toolbarGuid,
    type: PlacesUtils.bookmarks.TYPE_FOLDER,
    title: "Blank folder",
  });

  await BrowserTestUtils.withNewTab("about:blank", async () => {
    let url;
    await addBookmarkFromContextMenu(folder.guid, async win => {
      await win.document.mozSubdialogReady;
      url = win.document.getElementById("editBMPanel_locationField").value;
      EventUtils.synthesizeKey("VK_ESCAPE", {}, win);
    });
    Assert.equal(url, "", "The location is left empty for about:blank");
  });
});
