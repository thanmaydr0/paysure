import json
import sys
from pathlib import Path
from typing import Any

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_REPORT = REPOSITORY_ROOT / "coverage" / "backend-coverage.json"
THRESHOLDS = {"app": 85.0, "app/core": 90.0, "app/services": 90.0}


def main() -> int:
    report_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_REPORT
    report: dict[str, Any] = json.loads(report_path.read_text(encoding="utf-8"))
    file_reports: dict[str, Any] = report["files"]
    groups: dict[str, list[dict[str, int]]] = {name: [] for name in THRESHOLDS}
    for path, data in file_reports.items():
        normalized = path.replace("\\", "/")
        summary = data["summary"]
        if normalized.startswith("app/"):
            groups["app"].append(summary)
        for group in ("app/core", "app/services"):
            if normalized.startswith(f"{group}/"):
                groups[group].append(summary)

    failed = False
    for group, minimum in THRESHOLDS.items():
        statements = sum(item["num_statements"] for item in groups[group])
        covered = sum(item["covered_lines"] for item in groups[group])
        percentage = (covered / statements * 100) if statements else 100.0
        print(f"{group}: {percentage:.2f}% ({covered}/{statements} lines), minimum {minimum:.0f}%")
        failed |= percentage < minimum
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
