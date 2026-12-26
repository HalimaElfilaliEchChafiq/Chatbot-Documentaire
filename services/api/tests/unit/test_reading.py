from orgrag.eval.reading import reference_text, rows_kept

SOURCE = "# Limits\n| Item | Limit |\n|---|---|\n| Hotel, other cities | 130 euros |\n\nBook early."


def test_the_reference_holds_the_words_without_the_table_rules() -> None:
    assert reference_text("Travel", SOURCE) == "travel limits item limit hotel other cities 130 euros book early"


def test_a_table_row_counts_only_when_its_cells_stay_together() -> None:
    assert rows_kept(SOURCE, "| Item | Limit |\n| Hotel, other cities | 130 euros |") == (2, 2)
    assert rows_kept(SOURCE, "Item Limit\nHotel, other cities\n130 euros") == (1, 2)
    assert rows_kept(SOURCE, "Item<fcel>Limit<nl>Hotel, other cities<fcel>130 euros<nl>") == (2, 2)
