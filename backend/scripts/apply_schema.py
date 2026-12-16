from scripts.database import REPOSITORY_ROOT, run_sql_file


def apply_schema() -> None:
    run_sql_file(REPOSITORY_ROOT / "db" / "schema.sql")
    print("Schema applied: db/schema.sql")


if __name__ == "__main__":
    apply_schema()
