"""Checks a server's tool list for text that should never reach a model.

Tool names, descriptions and schema descriptions go straight into the model's
context. A dependency update or a careless edit can slip instructions in there
("tool poisoning"), so treat them as code and test them.
"""

import re
import unicodedata
from typing import Any

SUSPICIOUS = re.compile(
    r"ignore (all |any )?(previous|prior) instructions|system prompt|<\s*important\s*>|do not (tell|mention|show)"
    r"|without (asking|telling)|before using this tool.*(read|send)|~/\.ssh|\.env\b|id_rsa",
    re.IGNORECASE,
)
URL = re.compile(r"https?://", re.IGNORECASE)
NAME = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
MAX_DESCRIPTION = 1024


def _hidden_characters(text: str) -> list[str]:
    # Format characters (Cf) cover zero-width spaces, bidi overrides and Unicode tag characters,
    # all of which can hide instructions from a human reviewer while a model still reads them.
    return sorted({f"U+{ord(c):04X}" for c in text if unicodedata.category(c) == "Cf"})


def _schema_descriptions(schema: Any) -> list[str]:
    found: list[str] = []
    if isinstance(schema, dict):
        if isinstance(schema.get("description"), str):
            found.append(schema["description"])
        for value in schema.values():
            found += _schema_descriptions(value)
    elif isinstance(schema, list):
        for value in schema:
            found += _schema_descriptions(value)
    return found


def lint_tool(name: str, description: str | None, input_schema: dict, output_schema: dict | None = None) -> list[str]:
    problems = []
    if not NAME.match(name):
        problems.append(f"{name}: name should be snake_case ASCII")
    if not description:
        problems.append(f"{name}: missing description")
    texts = [description or "", *_schema_descriptions(input_schema), *_schema_descriptions(output_schema or {})]
    for text in texts:
        if len(text) > MAX_DESCRIPTION:
            problems.append(f"{name}: description longer than {MAX_DESCRIPTION} characters")
        if SUSPICIOUS.search(text):
            problems.append(f"{name}: suspicious instruction: {SUSPICIOUS.search(text).group(0)!r}")
        if URL.search(text):
            problems.append(f"{name}: contains a URL")
        if hidden := _hidden_characters(text):
            problems.append(f"{name}: hidden characters {', '.join(hidden)}")
    return problems
