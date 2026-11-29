"""Package the editable Ember Kettle studio and verify the extracted files."""

import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile


PROJECT = Path(__file__).resolve().parents[1]
PACKAGE = PROJECT / "Ember Kettle Live2D.zip"


def source_files():
    files = [PROJECT / "README.md", PROJECT / "Start Ember Kettle.cmd"]
    files.extend((PROJECT / "art").glob("*.png"))
    for directory in ("preview", "tools"):
        folder = PROJECT / directory
        files.extend(path for path in folder.iterdir() if path.suffix in {".mjs", ".cjs", ".py", ".html", ".css"})
        files.extend((folder / "package.json", folder / "package-lock.json"))
    files.extend(path for path in (PROJECT / "runtime").rglob("*") if path.is_file())
    build = PROJECT / "build"
    files.extend(build.glob("*.cmo3"))
    for name in (
        "Ember Kettle - Cubism import.psd",
        "Ember Kettle - Cubism source.psd",
        "Ember Kettle - side profile layers.psd",
        "Ember Kettle - layered preview.png",
        "layers.json",
    ):
        files.append(build / name)
    return sorted(files)


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def build_package():
    files = source_files()
    with TemporaryDirectory(dir=PROJECT) as scratch:
        staged = Path(scratch) / PACKAGE.name
        extracted = Path(scratch) / "verified"
        with ZipFile(staged, "w", compression=ZIP_DEFLATED, compresslevel=3) as archive:
            for path in files:
                compression = ZIP_STORED if path.suffix == ".png" else ZIP_DEFLATED
                archive.write(path, path.relative_to(PROJECT), compress_type=compression)
        with ZipFile(staged) as archive:
            archive.extractall(extracted)
        for path in files:
            if sha256(path) != sha256(extracted / path.relative_to(PROJECT)):
                raise ValueError(f"Extracted file differs from source: {path}")
        checksum = sha256(staged)
        staged.replace(PACKAGE)
    print(f"{len(files)} extracted files verified. SHA-256 {checksum}")


if __name__ == "__main__":
    build_package()
