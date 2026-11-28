PYTHON ?= python3
VENV := .venv
PY := $(VENV)/bin/python
NOTES_DB := lessons/07-project-notes/data/notes.db

.PHONY: install install-python install-node init-db test-all test-python test-node typecheck clean

install: install-python install-node init-db ## Set up both languages and the lesson 07 database

install-python: $(VENV)/.installed
$(VENV)/.installed: requirements.txt requirements-dev.txt
	$(PYTHON) -m venv $(VENV)
	$(PY) -m pip install --quiet --upgrade pip
	$(PY) -m pip install --quiet -r requirements-dev.txt
	touch $@

install-node: node_modules/.package-lock.json
node_modules/.package-lock.json: package.json package-lock.json
	npm ci

init-db: $(NOTES_DB)
$(NOTES_DB): lessons/07-project-notes/data/seed.sql
	rm -f $@
	$(PY) lessons/07-project-notes/python/notes_store.py init $@

test-all: test-python typecheck test-node ## Every test in both languages

test-python: install-python
	$(PY) -m pytest

test-node: install-node
	npx vitest run

typecheck: install-node
	npx tsc -p .

clean:
	rm -rf $(VENV) node_modules dist $(NOTES_DB)
	find . -name __pycache__ -type d -prune -exec rm -rf {} +
