# Lesson 07's TypeScript notes server as a container for Cloud Run, Lambda or any container host.
# Build from the repository root:
#   docker build -f lessons/09-deploy/typescript/Dockerfile -t project-notes-ts .

# Build stage: compile TypeScript and create the database.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json tsconfig.build.json ./
RUN npm ci --ignore-scripts
COPY lessons/07-project-notes ./lessons/07-project-notes
RUN npx tsc -p tsconfig.build.json \
 && npx tsx lessons/07-project-notes/typescript/store.ts init /app/notes.db

# Runtime stage: production dependencies and compiled JavaScript only.
FROM node:24-slim
# The Lambda Web Adapter turns Lambda invocations into plain HTTP requests to this
# server. Outside Lambda the extension is never started, so one image serves both.
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/notes.db ./data/notes.db
USER node

# HOST=0.0.0.0 so the platform can reach the server. Set ALLOWED_HOSTS to your public
# hostname at deploy time; requests addressed to any other host are refused.
ENV NOTES_DB=/app/data/notes.db \
    HOST=0.0.0.0 \
    PORT=8080 \
    AWS_LWA_READINESS_CHECK_PATH=/healthz
EXPOSE 8080
CMD ["node", "dist/07-project-notes/typescript/server.js", "--transport", "http"]
