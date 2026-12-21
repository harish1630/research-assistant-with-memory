# Legacy Make/n8n ingestion

The old shared-token Make/n8n ingestion workflow is disabled for the user-scoped app. The backend now requires a valid Supabase access token and derives the source owner from that verified token. A shared webhook token or a caller-supplied user ID is not accepted as an owner identity.

The authenticated Next.js source route calls the Python backend directly. Do not reactivate the old workflow unless it is redesigned to authenticate and forward the signed-in user's Supabase access token securely.
