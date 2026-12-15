# ShortGSI

Mirror direct download URLs into the [ShortGSI SourceForge File Release System](https://sourceforge.net/projects/shortgsi/files/) using GitHub Actions.

## Use it

1. Open the **Actions** tab in this repository.
2. Select **Mirror download to SourceForge**.
3. Click **Run workflow**.
4. Paste the direct HTTP(S) download URL.
5. Paste the destination folder path. For example: `Pixel/Mantainer/ShortRifter/OneUI9`.
6. Optionally set the output filename. Leave it blank to use the filename from the URL.
7. Run the workflow.

The destination path can be nested. The workflow creates every missing folder automatically. An empty path sends the file to the SourceForge project root. The default path is `Pixel/Mantainer/ShortRifter`.

## One-time setup: GitHub Actions secrets

In this repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:

| Secret | Value |
| --- | --- |
| `SOURCEFORGE_USERNAME` | Your SourceForge account username |
| `SOURCEFORGE_SSH_PRIVATE_KEY` | A dedicated private SSH key whose public key is registered with your SourceForge account |

Use a dedicated CI key with no passphrase, and never commit the private key to this repository. SourceForge documents SSH key authentication and its FRS SFTP/rsync endpoints in its [SFTP documentation](https://sourceforge.net/p/forge/documentation/SFTP/) and [FRS documentation](https://sourceforge.net/p/forge/documentation/Release%20Files%20for%20Download/).

You must have project-admin or release-technician permission to manage ShortGSI release files.

## What the workflow does

- Downloads the URL on the GitHub Actions runner.
- Validates the destination path and filename against SourceForge's allowed characters.
- Connects to `frs.sourceforge.net` using your SourceForge SSH key.
- Verifies the server against SourceForge's published SSH host fingerprints.
- Creates missing destination directories.
- Uploads the file to `/home/frs/project/shortgsi/<destination_path>/`.
- Uses resumable rsync for files of 100 MiB or larger; smaller files use SFTP.
- Prints the resulting download link, file size, and SHA-256 in the Actions run summary.

The source must be a direct, publicly accessible HTTP(S) download URL. A webpage that requires clicking a download button is not a direct download link.

SourceForge states that individual files larger than 10 GB will not replicate to its download mirrors, so the workflow rejects files over that limit.
