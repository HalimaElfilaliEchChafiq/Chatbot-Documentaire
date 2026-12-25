"""Errors that are safe to show to the caller."""


class AppError(Exception):
    """An expected failure with a message written for the user."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def not_found(what: str) -> AppError:
    """Return the same answer for missing and forbidden resources, so that neither can be probed."""
    return AppError(404, "not_found", f"{what} not found, or you do not have access to it.")
