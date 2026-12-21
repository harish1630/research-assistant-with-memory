# Make.com ingestion scenario contract

Create this scenario in the Make account; webhook URLs and connections are account-specific and must stay outside the repository.

## Modules

1. **Webhooks → Custom webhook** receives `{ "url": "https://example.com/article" }`. Configure a webhook API key; the frontend sends it in `x-make-apikey`.
2. **HTTP → Make a request** calls `POST {{BACKEND_API_URL}}/automation/ingest` with:
   - `Content-Type: application/json`
   - `Authorization: Bearer {{MAKE_INGEST_TOKEN}}`
   - JSON body mapped from the custom webhook: `{ "url": {{1.url}} }`
3. **Webhooks → Webhook response** returns the HTTP status and JSON body from module 2.

`BACKEND_API_URL` must be the public HTTPS origin of the deployed Python API. `MAKE_INGEST_TOKEN` must match the backend environment variable. Do not use localhost for the Make-to-backend request.

## Request and response

Request:

```json
{ "url": "https://example.com/article" }
```

Successful response (HTTP 201):

```json
{
  "status": "ok",
  "url": "https://example.com/article",
  "title": "Example article",
  "chunks_stored": 8
}
```

Duplicates return HTTP 409; pages with no readable text return HTTP 422; invalid requests return HTTP 400. Map the backend response status and body through the final Webhook response module.
