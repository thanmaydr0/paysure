import argparse
import json
from pathlib import Path

from app.main import create_app

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
DOCS_OUTPUT = REPOSITORY_ROOT / "docs" / "openapi.json"
BACKEND_OUTPUT = Path(__file__).resolve().parents[1] / "openapi.json"


def export_schema(output: Path, *, sync_backend: bool = False) -> None:
    payload = json.dumps(create_app().openapi(), indent=2, sort_keys=True) + "\n"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(payload, encoding="utf-8")
    print(f"OpenAPI schema exported: {output}")
    if sync_backend and output.resolve() != BACKEND_OUTPUT.resolve():
        BACKEND_OUTPUT.write_text(payload, encoding="utf-8")
        print(f"OpenAPI schema synchronized: {BACKEND_OUTPUT}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Export the application's OpenAPI schema.")
    parser.add_argument("--output", type=Path, default=None)
    parser.add_argument(
        "--sync-all",
        action="store_true",
        help="Write both docs/openapi.json and backend/openapi.json when no --output is given.",
    )
    args = parser.parse_args()
    if args.output is not None:
        export_schema(args.output, sync_backend=False)
    else:
        export_schema(DOCS_OUTPUT, sync_backend=args.sync_all or True)


if __name__ == "__main__":
    main()
