[简体中文](./README.md) · **English** · [日本語](./README.ja.md) · [한국어](./README.ko.md) · [Español](./README.es.md)

# Fast Recover

**[↓ Chrome ZIP](https://github.com/Sakuraity/fast-recover/raw/refs/heads/main/Fast-Recover-Chrome.zip)**　·　**[↓ Edge ZIP](https://github.com/Sakuraity/fast-recover/raw/refs/heads/main/Fast-Recover-Edge.zip)**

A forum changed domains. The old links no longer work, but you still have a dozen posts open in your browser. **Don’t refresh those tabs or wake sleeping ones.** If the tab titles are still visible, you can use them to find the posts on the new site.

Select the tabs and enter the new address. Fast Recover searches for each title. When exactly one post matches, it opens immediately to the right of the original tab, leaving the original open.

![Browser diagram showing two forum posts, Export bookmarks and Tab groups. After the search, each original tab has a matching new tab on its right.](./docs/images/tabs-en.svg)

*Green marks the two new tabs in this illustration. In your browser, check the domain in the address bar to tell the tabs apart.*

## Download and install

Use the **desktop browser and profile that still has the old tabs**. Chrome and Edge keep separate tabs and backups. Both downloads contain the same extension. You only need one.

| Official guide | Open in a new tab |
| --- | --- |
| [Chrome ↗](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) | `chrome://extensions/` |
| [Edge ↗](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading) | `edge://extensions/` |

1. Extract the ZIP to a folder you intend to keep.
2. Open the extensions page for your browser, turn on **Developer mode** and click **Load unpacked**.
3. Select **the folder that directly contains `manifest.json`**. If the file is visible but grayed out, choose the current folder.

![Chrome example. Extract the ZIP and select the green Fast-Recover-Chrome folder containing manifest.json.](./docs/images/folder-en.svg)

The illustrations use English. The extension itself uses **Simplified Chinese**. The steps below include the Chinese labels so you can find each button.

> **Save the titles first.** From a new tab, open **找回页面** in the toolbar. Click **从标签页选** (Choose from tabs), allow tab access, select the old domain, clear the filter and click **导出标题 TXT** (Export titles). Check the file. This reads cached tab titles without visiting the old URLs.

## Recover several posts

1. **Choose tabs.** Click **批量找回** (Batch recovery), choose the old domain, check the posts and click **下一步** (Next). Changing the filter keeps your selection. Switching domains clears it.
2. **Check the search terms.** With **去掉站名** (Remove site name) enabled, “Export bookmarks - Tech Forum” becomes “Export bookmarks”. Edit any line or use **指定要去掉的站名** to specify the name to remove.
3. **Enter the new address.** Paste the new domain or search page URL into **新站地址**. Click **开始逐个搜索** (Search one by one) and allow access to the new site when prompted.

![Select two of three tabs on the left. On the right, review the titles without the site name and enter the new address in the globe field.](./docs/images/batch-en.png)

You can close the popup while the browser stays open. Reopen it to see progress or click **完成当前项后停止** to stop after the current post. If several results match, none match or sign-in is required, check the corresponding **待查看** tab yourself.

**Just one post?** Click **从标签页选** or paste a saved title, enter the new address and click **在新站搜索** (Search the new site). You supply the new address. The extension never searches your browsing history.

## Compare before closing anything

**Search leaves the originals open.** If every selected post opens automatically, click **核对新旧帖子** (Compare posts). Allow access to the old site for a local comparison of the original post’s title, text, links and readable images.

- A mismatch, sleeping or unreadable tab, or detected unsaved input keeps the whole batch open. Save important drafts, replies and attachments separately. The check cannot cover everything on a page.
- If all pairs match, review the list and click **确认关闭 N 个旧标签页** (Close N old tabs). The extension checks again, saves the titles locally and reads them back before closing only the selected originals. A failed backup prevents closure.
- Click **保留旧页并完成** to keep the tabs and finish. This clears the pairing without creating an automatic backup.

Open **标题备份** (Title backups) at the bottom right to copy, export or clear one batch or all backups. Each record contains titles and a timestamp. It cannot restore the post body. Clearing records leaves tabs and exported TXT files intact.

## Troubleshooting

<details>
<summary><strong>Search stops at the new homepage</strong></summary>

1. Search the new site manually for `fr123`.
2. If `fr123` appears in the results URL, paste the **entire URL** into **新站地址**. A path like `/search?keyword=fr123` becomes `/search?keyword={q}`. Never paste a URL with credentials or personal tokens.
3. If the address does not change, try the page that contains the search form. Use the final address after any redirects. You may need to handle sign-in, CAPTCHA or custom search controls manually.

**未提交** means the search was never sent. Click **重选未提交项**, review the titles and retry in new tabs. **待查看** may already have been submitted, so check first. **已跳过** means the old tab closed, its address changed or a new tab could not open. Clicking or scrolling the results page stops automatic selection.

</details>

<details>
<summary><strong>Missing manifest or updating the extension</strong></summary>

Extract the ZIP and go one folder deeper if necessary. Choose the folder where you see `manifest.json`. If you downloaded the source code, choose either the project root or `extension/`.

Before updating, finish the batch and export important titles. Replace the files in the same folder and reload only **Fast Recover** on the extensions page. Quitting the browser or reloading the extension interrupts a batch. Uninstalling can erase local backups.

</details>

<details>
<summary><strong>Permissions and privacy</strong></summary>

Opening the extension allows it to read the current page. Listing tabs requires tab access. It requests site access separately for searching the new site and comparing the old posts. You can review saved permissions in the browser. Incognito and InPrivate windows are unsupported.

The site you specify receives the search terms. Fast Recover uses no third-party search or analytics. Settings and title backups stay in the current browser profile. Batch progress, pairing data and site-name rules are session-only. Post bodies are compared locally in memory and never saved or uploaded.

</details>

<details>
<summary><strong>Development and tests</strong></summary>

The source is in `extension/`. With Node.js 22 or later, run `npm install`, `npm test` and `npm run package` from the project root. Packaging requires `zip` and `unzip`.

Use `npm run test:chrome` or `npm run test:edge` with the corresponding desktop browser installed. `npm run test:browsers` runs both suites. Tests use temporary profiles and local fixtures. Keep `test-results/`, browser profiles, exports and site logs out of commits.

</details>
