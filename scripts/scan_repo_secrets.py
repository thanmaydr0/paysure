from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from detect_secrets.core.baseline import format_for_output
from detect_secrets.core.secrets_collection import SecretsCollection
from detect_secrets.settings import default_settings

ROOT = Path.cwd().resolve()
IGNORED_DIRECTORIES = {
    ".git",
    ".pgdata",
    "node_modules",
    "coverage",
    "dist",
    "test-results",
    "playwright-report",
    "__pycache__",
    ".pytest_cache",
    ".ruff_cache",
    ".mypy_cache",
    "screenshots",
}


def repository_files() -> list[str]:
    paths: list[str] = []
    for directory, child_directories, filenames in os.walk(ROOT):
        child_directories[:] = sorted(
            name
            for name in child_directories
            if name not in IGNORED_DIRECTORIES and not name.startswith(".venv")
        )
        for filename in filenames:
            if filename in {".env", ".coverage", ".secrets.baseline"}:
                continue
            file_path = Path(directory, filename)
            paths.append(file_path.relative_to(ROOT).as_posix())
    return sorted(paths)


def main() -> None:
    paths = repository_files()
    secrets = SecretsCollection(root=str(ROOT))
    with default_settings() as settings:
        settings.disable_plugins("KeywordDetector")
        secrets.scan_files(*paths, num_processors=4)
        output: dict[str, Any] = format_for_output(secrets)

    print(json.dumps({"baseline": output, "scanned_files": len(paths)}))


if __name__ == "__main__":
    main()
