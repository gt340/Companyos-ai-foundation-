# CompanyOS Storage Access Review — 2026-11-29

**Source branch:** `security/ceo-action-hardening`  
**Source commit:** `5ddf18ab5b93d23fb0a072715eaf8989a3254259`  
**Review branch:** `db/staging-baseline-review`

## Confirmed Storage surfaces

### 1. `avatars` bucket — browser upload

Source: `src/app/(dashboard)/profile/page.tsx`

- Browser Supabase client uploads directly to bucket `avatars`.
- Object key is `<authenticated-user-id>/avatar-<timestamp>.<extension>`.
- Client-side checks allow JPEG, PNG, WebP, GIF and enforce a 5 MiB file-size limit.
- The component obtains a public URL using `getPublicUrl` and stores it in profile state for saving.
- This requires Storage object policies for authenticated upload/update and a deliberate decision that reads are public. Client-side MIME/size checks are not a security boundary; Storage policy and server-side validation must be considered.

### 2. `knowledge-base` bucket — server/service-role writes

Sources:
- `src/app/api/knowledge/upload/route.ts`
- `src/app/api/knowledge/upload-url/route.ts`
- `src/lib/assistant/tool-executors.ts`
- `src/lib/knowledge/process-document.ts`

Confirmed behavior:

- Knowledge upload routes authenticate the user, resolve the active organization, and check `canManageKnowledgeBase(membership.role.key)` before using a service-role client.
- File upload route caps files at 4 MiB and rejects MIME types outside its document/image/video/audio resolver. It stores objects under an organization-prefixed path.
- URL ingestion validates that the URL is public HTTP/HTTPS and resolves only to public addresses before processing.
- Assistant-generated images are uploaded through a service-role client to `knowledge-base` under an organization-prefixed path.
- The assistant image helper creates signed URLs valid for approximately **one year**.

## Risks and required verification

1. **One-year signed URL lifetime:** this is a long-lived bearer credential. Anyone who obtains the URL can access the object until expiry (subject to Supabase signed URL semantics). Prefer short-lived signed URLs generated when a user requests a document/image, or an authenticated proxy. Do not persist or broadly expose year-long signed URLs.
2. **Avatar public-read decision:** `getPublicUrl` does not itself make a private bucket public. Verify whether `avatars` is configured as public and whether that is intended. If public, use unguessable or user-scoped object names and ensure no sensitive uploads are allowed.
3. **Object ownership policy:** verify upload/update/delete paths are restricted to the authenticated user's own `avatars/<uid>/...` prefix. Prevent users from writing to another user's folder.
4. **MIME spoofing and active content:** browser-provided MIME and filename extension are attacker-controlled. Validate actual content server-side where practical; explicitly decide whether SVG/HTML-like content is allowed. Consider image re-encoding for avatars.
5. **Knowledge object isolation:** ensure the `knowledge-base` bucket is private and all signed URL creation is performed only after server-side organization membership and document authorization checks. Organization-prefixed object paths are not an authorization control by themselves.
6. **Orphan cleanup:** upload route creates the Storage object before inserting the document row. If the database insert fails, clean up the uploaded object or record a retryable cleanup task.
7. **Storage policy evidence missing:** the current schema export is public-schema DDL and does not establish the live `storage.buckets` configuration or `storage.objects` policies.

## Live policy inspection status

A read-only query against the Production Supabase project for `storage.buckets` and `pg_policies` was attempted through the connected Supabase integration, but the connected account returned a permission-denied response. No fallback credential or mutation was attempted. Therefore, bucket visibility and object-policy behavior remain **unverified**.

## Required before Staging baseline approval

- Obtain read-only visibility of Production Storage bucket metadata and `storage.objects` policies, or export them through an authorized Supabase dashboard/account.
- Decide whether avatars are intentionally public; if so, implement and test per-user upload/update/delete policies.
- Make `knowledge-base` private and enforce server-side object authorization; shorten signed URL lifetime.
- Add tests for cross-user avatar path writes, cross-organization knowledge object reads, expired/revoked signed URLs, and cleanup after failed document-row creation.
- Keep Storage policy migration separate from public table grants/RLS migration.

**Decision:** Storage policy review is incomplete. No Storage bucket or object policy was changed.
