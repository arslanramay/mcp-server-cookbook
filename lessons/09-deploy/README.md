# 09 · Packaging and deployment

Container images for the [lesson 07](../07-project-notes/README.md) notes server in both languages, and the files to run them on AWS Lambda (with the Lambda Web Adapter) and Google Cloud Run.

> **Not deployed.** Nothing in this lesson was built with Docker or deployed to AWS or Google Cloud as part of this repository's checks. The servers, the production TypeScript build and the production dependency install were run locally (see [What was verified](#what-was-verified)). Treat the Dockerfiles and templates as a reviewed starting point and test them in your own account.

## What you will learn

- How to package an MCP server as one image that runs on Lambda, Cloud Run or any container host.
- Why the 2026-07-28 protocol makes serverless hosting straightforward.
- The settings that make a deployed MCP server fail on its first request, and how to set them.

## Files

| File | What it is |
|---|---|
| [python/Dockerfile](python/Dockerfile) | Python 3.13 slim image; installs [python/requirements.txt](python/requirements.txt), bakes the database in, runs as a non-root user |
| [typescript/Dockerfile](typescript/Dockerfile) | Two stages: compile with `tsc -p tsconfig.build.json` and create the database, then a runtime stage with production dependencies and compiled JavaScript only |
| [lambda/template.yaml](lambda/template.yaml) | AWS SAM template: a container-image function with a Function URL |
| [cloud-run/service.yaml](cloud-run/service.yaml) | Cloud Run service definition |
| [../../.dockerignore](../../.dockerignore) | Keeps virtual environments, `node_modules` and local databases out of the build context |

Both images include the [Lambda Web Adapter](https://github.com/awslabs/aws-lambda-web-adapter) (version 1.1.0) as a Lambda extension. On Lambda it turns invocations into ordinary HTTP requests to the server on port 8080. Everywhere else the extension never starts, so the same image runs on Cloud Run, ECS, Kubernetes or your laptop.

## Why serverless works well for MCP now

Under the 2026-07-28 specification every request is a self-contained `POST`: no `initialize` handshake, no `Mcp-Session-Id`, no long-lived `GET` stream. Any instance can answer any request, so there is nothing to make sticky.

Older clients (protocol 2025-11-25 and earlier) still use sessions. The TypeScript handler serves them statelessly by default. The Python server passes `stateless_http=True` to `run()` for the same effect; the cost is the server-to-client back-channel for those clients, which this server does not use.

## Settings that matter

| Setting | Why | Value |
|---|---|---|
| `HOST=0.0.0.0` | The platform must reach the server from outside the container | Set in both Dockerfiles |
| `PORT=8080` | Lambda Web Adapter and Cloud Run both default to 8080 | Set in both Dockerfiles; Cloud Run also sets it |
| `ALLOWED_HOSTS` | The server refuses any `Host` header that is not localhost or listed here (DNS-rebinding protection). **Without it, every request to a deployed server fails**: `421` from Python, `403` from TypeScript. | Your public hostname, such as `abc123.lambda-url.eu-west-1.on.aws` or `project-notes-xxxx.europe-west1.run.app` |
| `AWS_LWA_READINESS_CHECK_PATH=/healthz` | The adapter waits for this route before sending traffic | Set in both Dockerfiles |
| `NOTES_DB` | Database path inside the image | `/app/data/notes.db` |

The database is created at build time and opened read-only, so the server works on read-only filesystems such as Lambda's.

## Build and run locally

From the repository root:

```bash
docker build -f lessons/09-deploy/python/Dockerfile -t project-notes-py .
docker build -f lessons/09-deploy/typescript/Dockerfile -t project-notes-ts .
docker run --rm -p 8108:8080 project-notes-py
```

Then connect to `http://127.0.0.1:8108/mcp` as in lesson 07. Port mapping keeps the `Host` header as `127.0.0.1:8108`, which the localhost allowlist accepts.

## AWS Lambda

With the [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) installed and AWS credentials configured:

```bash
cd lessons/09-deploy/lambda
sam build --parameter-overrides Language=python
sam deploy --guided
```

Then redeploy with the Function URL's hostname as `AllowedHosts` (`sam deploy --parameter-overrides Language=python AllowedHosts=<host>`).

The template sets the Function URL's `AuthType` to `AWS_IAM`, because the notes server has no authentication of its own. Callers must sign requests with SigV4, which MCP hosts do not do themselves, so you need a signing proxy in front of the host, or add [lesson 06](../06-auth/README.md)'s bearer-token checks and switch to `AuthType: NONE`. Do not publish an unauthenticated server on a public URL.

Not verified: whether the adapter forwards the original `Host` header to the server unchanged (this affects `ALLOWED_HOSTS`), cold-start times, and response streaming. The template uses the adapter's default buffered mode, which is fine for this server because no tool streams progress.

## Google Cloud Run

With the [gcloud CLI](https://cloud.google.com/sdk/docs/install) installed and a project selected, push the image to Artifact Registry and deploy it:

```bash
gcloud artifacts repositories create mcp --repository-format=docker --location=europe-west1
docker build -f lessons/09-deploy/python/Dockerfile -t europe-west1-docker.pkg.dev/PROJECT_ID/mcp/project-notes-py .
docker push europe-west1-docker.pkg.dev/PROJECT_ID/mcp/project-notes-py
gcloud run deploy project-notes --image europe-west1-docker.pkg.dev/PROJECT_ID/mcp/project-notes-py --region europe-west1 --no-allow-unauthenticated
```

Then set `ALLOWED_HOSTS` to the service hostname (`gcloud run services update project-notes --region europe-west1 --update-env-vars ALLOWED_HOSTS=<host>`), or apply [cloud-run/service.yaml](cloud-run/service.yaml) with `gcloud run services replace`.

`--no-allow-unauthenticated` keeps the service private behind Google IAM. To use it from a local MCP host, `gcloud run services proxy project-notes --region europe-west1 --port 8108` forwards `http://127.0.0.1:8108` to the service with your credentials attached; point the host at `http://127.0.0.1:8108/mcp`.

Not verified: any `gcloud` command above (the CLI is not installed where this was written), and the proxy's behaviour with Streamable HTTP.

## What was verified

| Check | Result |
|---|---|
| `npx tsc -p tsconfig.build.json` produces `dist/07-project-notes/typescript/*.js` | Ran; compiled server answered `tools/call` over stdio through the Inspector |
| `npm ci --omit=dev --ignore-scripts` from the lockfile, then `node dist/.../server.js --transport http` | Ran in a scratch directory; `/healthz` and `tools/list` answered |
| Python server with only `requirements.txt` installed, in the image's `/app/python` + `/app/data` layout, with `ALLOWED_HOSTS` set | Ran; `/healthz` and `tools/call` answered, a foreign `Host` was refused |
| `docker build`, `docker run` | Not run |
| `sam build`, `sam deploy`, Lambda behaviour | Not run |
| `gcloud` commands, Cloud Run behaviour | Not run |

## Things that trip people up

- **421 or 403 on every request after deploying.** That is the `Host` allowlist. Set `ALLOWED_HOSTS`.
- **Building from the wrong directory.** The Dockerfiles copy from `lessons/07-project-notes`, so the build context is the repository root (the final `.` in `docker build`).
- **Secrets in images.** Nothing secret belongs in a Dockerfile or `template.yaml`. Use AWS Secrets Manager or Google Secret Manager and read the value from the environment at startup.
- **Platform timeouts.** Lambda Function URLs and Cloud Run both cut long requests. Keep tool calls short, or move long work to a job and return a handle the model can poll.

Next: [10 · Security checklist](../10-security/README.md).
