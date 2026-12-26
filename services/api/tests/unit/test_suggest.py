"""Which headings become questions."""

import pytest

from orgrag.generation.suggest import topic


@pytest.mark.parametrize(
    ("title", "section", "expected"),
    [
        ("Leave Policy 2027", "Parental Leave", "parental leave"),
        ("Budget Process", "Budget Process / Changes During the Year", "changes during the year"),
        ("Leave Policy 2027", "Leave Policy", None),
        ("Code of Conduct", "Purpose", None),
        ("Press Maintenance Record", "SERVICE DETAILS", None),
        ("Company Strategy", "Three Priorities for Growth", None),
        ("Company Strategy", "Where We Are", None),
        ("Report", "A heading that is far too long to stand inside a short question", None),
    ],
)
def test_a_topic_is_a_short_heading_that_adds_to_the_title(title: str, section: str, expected: str | None) -> None:
    assert topic(title, section) == expected
