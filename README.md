# ShortGSI

Mirror direct HTTP(S) download links into the [ShortGSI SourceForge File Release System](https://sourceforge.net/projects/shortgsi/files/) with GitHub Actions.

## Run a mirror

1. Open the **Actions** tab.
2. Select **Mirror download to SourceForge** and click **Run workflow**.
3. Paste the direct download URL.
4. Enter the destination folder path. For example: `Pixel/Mantainer/ShortRifter/OneUI9`.
5. Optionally enter the downloaded filename.
6. Choose whether to extract the archive.
7. Start the workflow.

The destination path can contain nested folders. The workflow creates the path automatically. An empty path uploads to the project root. The default is `Pixel/Mantainer/ShortRifter`.

The URL can be entered with or without a scheme: `example.com/file.zip` is automatically treated as `https://example.com/file.zip`. Explicit `http://` URLs remain HTTP; `https://` URLs remain HTTPS. Other schemes are rejected.

### Filename and extension

The filename field is an **optional override**. Normally, leave it blank: the workflow detects the actual filename from the server's `Content-Disposition` response header, including after redirects. If the server does not provide that header, it falls back to the final URL path. Only enter a filename (including its extension, such as `ROM.zip`) when you want to override the server's name. The detected or overridden extension is used for archive extraction.

### Archive extraction

Enable **Extract archive** to unpack the downloaded file before uploading. Supported formats:

- ZIP: `.zip`
- Gzip: `.gz`
- XZ: `.xz`
- TAR + gzip: `.tar.gz` and `.tgz`
- TAR + XZ: `.tar.xz` and `.txz`
- Uncompressed TAR: `.tar`

For a plain `.gz` or `.xz` file, the compression suffix is removed from the extracted filename. TAR and ZIP directory structures are preserved. Extracted files are uploaded into the chosen SourceForge folder, not nested under the archive's filename.

Extraction is optional; leave it disabled to mirror the original archive unchanged. The extractor rejects path traversal, symlinks, special TAR entries, unsupported formats, and extracted content above the 10 GB workflow limit.

## Configure repository secrets

Open **Settings → Secrets and variables → Actions → Repository secrets** and add:

| Secret | Value |
| --- | --- |
| `SOURCEFORGE_USERNAME` | Your SourceForge login username |
| `SOURCEFORGE_SSH_KEY` | A dedicated OpenSSH private key for GitHub Actions |

Generate a dedicated key for automated transfers:

```bash
ssh-keygen -t ed25519 -C "ShortGSI GitHub Actions" -N "" -f shortgsi_sourceforge_ed25519
```

Add the contents of `shortgsi_sourceforge_ed25519.pub` to your SourceForge account's [SSH Keys settings](https://sourceforge.net/auth/shell_services). Add the full private-key file `shortgsi_sourceforge_ed25519` as the `SOURCEFORGE_SSH_KEY` repository secret. **Never upload the private key to SourceForge or commit it to GitHub.** The `SOURCEFORGE_USERNAME` secret must belong to the same SourceForge account that owns the public key.

The workflows pin the ED25519 host fingerprint published by SourceForge and use the matching private key. They suppress only OpenSSH's post-quantum warning for this legacy endpoint; the server itself still needs a cryptographic upgrade. The old `SOURCEFORGE_PASSWORD` secret is no longer used.

You must be a SourceForge project member and have project-admin or release-technician permission to manage the project's files.

## Upload details

Files are downloaded by the GitHub Actions runner, then uploaded to:

```
/home/frs/project/shortgsi/<destination_path>/
```

Downloads run on the public GitHub-hosted `ubuntu-24.04` runner and use aria2 with up to 16 connections per server when the source supports ranged downloads. More connections do not guarantee higher speed; the source host, CDN, and runner network can still be bottlenecks.

PixelDrain single-file links in the form `pixeldrain.com/u/<file-id>` are automatically converted to `https://cdn.pixeldrain.eu.cc/<file-id>?download` before downloading. This is a third-party CDN endpoint, not an official PixelDrain domain; check important files with a trusted checksum where available.

The upload uses rsync over SSH, which supports resuming interrupted large transfers. SourceForge does not replicate individual files larger than 10 GB to its download mirrors. Multiple extracted files appear as separate entries in the selected folder.


## SourceForge bulk file manager

The ShortGSI website uploader at \`/upload/\` can queue multiple SourceForge changes into one GitHub Actions run:

- **Create a folder or a new empty file** in the folder currently being browsed. Type its name and press Enter.
- **Edit an existing file** by opening its name. The inline editor reads and queues UTF-8 text files up to 24 KiB; binary and larger files stay read-only.
- **Upload file** from a direct HTTP(S) URL, optionally extracting ZIP, GZ, XZ, TAR.GZ, TAR.XZ, or TAR archives.
- **Delete selected files** and **delete selected empty folders**.
- **Move selected files or folders** into the folder currently being browsed.

The uploader shows an ordered action plan before dispatch. Text edits are uploaded as replacements only when the reviewed batch runs. Review the plan, remove mistakes, then execute it as one workflow. The bulk workflow uses SFTP against \`frs.sourceforge.net\` and keeps SourceForge credentials in repository secrets. Folder deletion uses SFTP \`rmdir\`, so folders must be empty; queue child-file deletions before deleting their parent folders.

The open folder is automatically the upload and move destination. Creating a file queues an empty file and refuses to replace an existing path. The action plan is capped at 50 actions per run. The operations run sequentially and are not transactional: if one operation fails, earlier operations may already have completed. Always review the plan carefully before confirming.
