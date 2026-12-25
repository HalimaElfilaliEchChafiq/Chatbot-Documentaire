"""Each service can read its own secrets and nothing else."""

from pathlib import Path

from orgrag import secrets


def test_the_api_cannot_reach_the_account_administration_token(tmp_path: Path) -> None:
    assert secrets.generate(tmp_path)
    assert {file.name for file in (tmp_path / "api").iterdir()} == {"db_api_password"}
    assert not (tmp_path / "db" / "service_token").exists()


def test_a_second_run_keeps_the_existing_secrets(tmp_path: Path) -> None:
    secrets.generate(tmp_path)
    before = (tmp_path / "auth" / "jwt_keys").read_text()
    assert not secrets.generate(tmp_path)
    assert (tmp_path / "auth" / "jwt_keys").read_text() == before
