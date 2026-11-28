# Lesson 07's Python notes server as a container for Cloud Run, Lambda or any container host.
# Build from the repository root:
#   docker build -f lessons/09-deploy/python/Dockerfile -t project-notes-py .
FROM python:3.13-slim

# The Lambda Web Adapter turns Lambda invocations into plain HTTP requests to this
# server. Outside Lambda the extension is never started, so one image serves both.
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app/python
COPY lessons/09-deploy/python/requirements.txt /app/requirements.txt
RUN pip install -r /app/requirements.txt

COPY lessons/07-project-notes/data/seed.sql /app/data/seed.sql
COPY lessons/07-project-notes/python/notes_store.py lessons/07-project-notes/python/notes_guards.py lessons/07-project-notes/python/notes_server.py ./
# The database is baked into the image and opened read-only, so the filesystem can be read-only too.
RUN python notes_store.py init /app/data/notes.db

RUN useradd --system --uid 10001 app
USER app

# HOST=0.0.0.0 so the platform can reach the server. Set ALLOWED_HOSTS to your public
# hostname at deploy time; requests addressed to any other host are refused.
ENV NOTES_DB=/app/data/notes.db \
    HOST=0.0.0.0 \
    PORT=8080 \
    AWS_LWA_READINESS_CHECK_PATH=/healthz
EXPOSE 8080
CMD ["python", "notes_server.py", "--transport", "http"]
