"""Write the API schema that the web client's types are generated from. Run from services/api."""

import json
from pathlib import Path

from orgrag.api.main import create_app

schema = json.dumps(create_app().openapi(), indent=2)
Path("openapi.json").write_text(schema + "\n", encoding="utf-8", newline="\n")
