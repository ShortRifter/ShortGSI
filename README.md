# ShortGSI

Mirror any direct HTTP(S) download URL into the [ShortGSI SourceForge File Release System](https://sourceforge.net/projects/shortgsi/files/) using GitHub Actions.

## Run a mirror

1. Open the **Actions** tab in this repository.
2. Select **Mirror download to SourceForge**.
3. Click **Run workflow**.
4. Paste the direct download URL.
5. Enter the SourceForge destination folder path, for example `Pixel/Mantainer/ShortRifter/OneUI9`.
6. Optionally enter a filename. Leave it blank to use the filename from the URL.
7. Start the workflow.

The destination path is an input. You can use nested folders; every missing folder is created automatically. An empty path uploads to the SourceForge project root. The default path is `Pixel/Mantainer/ShortRifter`.

## Configure GitHub Actions secrets

In this repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:

| Secret | Value |
| --- | --- |
| `SOURCEFORGE_USERNAME` | Your SourceForge login username |
| `SOURCEFORGE_PASSWORD` | Your SourceForge account password |

The workflow uses password authentication with `sshpass` over SSH/SFTP. The password is stored only as a GitHub Actions secret; do not paste it into workflow inputs or commit it to the repository.

**MFA note:** If SourceForge multifactor authentication is enabled, SourceForge requires the password plus a current six-digit authentication code for shell services. A static password secret by itself will not satisfy that prompt. See [SourceForge's MFA documentation](https://sourceforge.net/p/forge/documentation/Multifactor%20Authentication/). SSH-key authentication is the recommended alternative for fully unattended automation.

You must have permission to manage ShortGSI's SourceForge release files.

## What it does

- Downloads the direct URL on the GitHub Actions runner.
- Validates the folder path and filename.
- Verifies the SourceForge SSH host key against SourceForge's published fingerprints.
- Creates each missing destination directory on SourceForge.
- Uploads via SFTP, using resumable rsync for files of 100 MiB or larger.
- Prints the destination, file size, SHA-256 checksum, and download link in the Actions run summary.

The file is uploaded to:

```
/home/frs/project/shortgsi/<destination_path>/<filename>
```

The source URL must be a direct, publicly accessible HTTP(S) link. A webpage that requires clicking a download button is not a direct link.

SourceForge does not replicate individual files larger than 10 GB to its download mirrors, so the workflow rejects files over that limit.
