#!/usr/bin/env python3
"""Safely extract ZIP, TAR, TAR.GZ, TAR.XZ, GZ, and XZ downloads."""

import gzip
import lzma
import shutil
import stat
import sys
import tarfile
import zipfile
from pathlib import Path, PurePosixPath

MAX_TOTAL_BYTES = 10_000_000_000
ALLOWED = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_ +.,=+#~@!()-[]")


def fail(message):
    raise SystemExit(f"ERROR: {message}")


def safe_relative(raw_name):
    if not raw_name or "\\" in raw_name or raw_name.startswith("/"):
        fail(f"unsafe archive path: {raw_name!r}")
    trimmed = raw_name.rstrip("/")
    parts = [part for part in trimmed.split("/") if part not in ("", ".")]
    if any(part == ".." for part in parts):
        fail(f"unsafe archive path: {raw_name!r}")
    if not parts:
        if raw_name.rstrip("/") == ".":
            return None
        fail(f"unsafe archive path: {raw_name!r}")
    for part in parts:
        if (len(part) > 255 or not all(ch in ALLOWED for ch in part)
                or part.startswith((".", " ")) or part.endswith(" ")):
            fail(f"SourceForge does not allow this archive path component: {part!r}")
    return PurePosixPath(*parts)


def destination_for(root, relative):
    target = root.joinpath(*relative.parts)
    if not target.resolve().is_relative_to(root.resolve()):
        fail(f"archive path escapes the extraction directory: {relative}")
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        fail(f"archive contains duplicate output path: {relative}")
    return target


def write_stream(stream, target, expected_size, counter):
    written = 0
    with target.open("xb") as output:
        while True:
            chunk = stream.read(1024 * 1024)
            if not chunk:
                break
            written += len(chunk)
            counter[0] += len(chunk)
            if counter[0] > MAX_TOTAL_BYTES:
                fail("extracted data exceeds the 10 GB safety limit.")
            output.write(chunk)
    if expected_size is not None and written != expected_size:
        fail(f"truncated archive member: {target.name}")
    if written > MAX_TOTAL_BYTES:
        fail("an extracted file exceeds the 10 GB SourceForge file limit.")
    return written


def extract_zip(source, root, counter):
    count = 0
    with zipfile.ZipFile(source) as archive:
        for info in archive.infolist():
            relative = safe_relative(info.filename)
            if relative is None:
                continue
            mode = (info.external_attr >> 16) & 0xFFFF
            if stat.S_ISLNK(mode):
                fail(f"symbolic links are not allowed in ZIP archives: {info.filename}")
            if info.is_dir():
                root.joinpath(*relative.parts).mkdir(parents=True, exist_ok=True)
                continue
            if mode and not (stat.S_ISREG(mode) or stat.S_IFMT(mode) == 0):
                fail(f"special filesystem entry is not allowed: {info.filename}")
            target = destination_for(root, relative)
            with archive.open(info, "r") as member:
                write_stream(member, target, info.file_size, counter)
            count += 1
    return count


def extract_tar(source, root, counter):
    count = 0
    with tarfile.open(source, "r:*") as archive:
        for member in archive:
            relative = safe_relative(member.name)
            if relative is None:
                continue
            if member.isdir():
                root.joinpath(*relative.parts).mkdir(parents=True, exist_ok=True)
                continue
            if not member.isfile():
                fail(f"links and special TAR entries are not allowed: {member.name}")
            target = destination_for(root, relative)
            stream = archive.extractfile(member)
            if stream is None:
                fail(f"could not read archive member: {member.name}")
            with stream:
                write_stream(stream, target, member.size, counter)
            count += 1
    return count


def extract_single_compressed(source, root, counter, kind):
    name = source.name[:-len(kind)]
    relative = safe_relative(name)
    target = destination_for(root, relative)
    opener = gzip.open if kind == ".gz" else lzma.open
    with opener(source, "rb") as stream:
        write_stream(stream, target, None, counter)
    return 1


def main():
    if len(sys.argv) != 3:
        fail("usage: extract_archive.py INPUT_FILE OUTPUT_DIRECTORY")

    source = Path(sys.argv[1])
    root = Path(sys.argv[2])
    if not source.is_file():
        fail("downloaded archive does not exist.")
    root.mkdir(parents=True, exist_ok=True)

    name = source.name.lower()
    counter = [0]

    try:
        if name.endswith(".zip"):
            count = extract_zip(source, root, counter)
            kind = "ZIP"
        elif name.endswith((".tar.gz", ".tgz", ".tar.xz", ".txz", ".tar")):
            count = extract_tar(source, root, counter)
            kind = "TAR archive"
        elif name.endswith(".gz"):
            count = extract_single_compressed(source, root, counter, ".gz")
            kind = "GZ-compressed file"
        elif name.endswith(".xz"):
            count = extract_single_compressed(source, root, counter, ".xz")
            kind = "XZ-compressed file"
        else:
            fail("unsupported extension. Supported: .zip, .gz, .xz, .tar.gz, .tar.xz, .tgz, .txz, .tar")
    except (zipfile.BadZipFile, tarfile.TarError, OSError, EOFError, lzma.LZMAError) as exc:
        fail(f"could not extract {source.name}: {exc}")

    if count == 0:
        fail("the archive contains no files to upload.")
    print(f"Extracted {count} file(s), {counter[0]} bytes from {kind}.")


if __name__ == "__main__":
    main()
