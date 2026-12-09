# Render + Neon backend integration

## Intended service boundaries

- Render hosts the Jerry Docker API and bundled web application.
- Neon PostgreSQL is the durable application database. `DATABASE_URL` is the runtime connection; a Neon pooled endpoint is suitable for normal application traffic.
- `MIGRATION_DATABASE_URL` targets the same intended database using Neon's direct (non-pooler) endpoint. The release migration job runs once, before application traffic is routed to a new version.
- Neon private object storage is a separate optional capability. The API signs S3-compatible requests using `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, and `JERRY_STORAGE_BUCKET`. It stores owner-scoped object metadata in PostgreSQL.
- Firebase remains the identity provider. It is not the PostgreSQL database or application host.

## Render configuration contract

Set these values only in Render's secret/environment configuration after the owner selects and authorizes the target services:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon runtime PostgreSQL URL; pooled connection is acceptable |
| `MIGRATION_DATABASE_URL` | Neon direct PostgreSQL URL for migrations |
| `AWS_ACCESS_KEY_ID` | Neon private-storage access key |
| `AWS_SECRET_ACCESS_KEY` | Neon private-storage secret |
| `AWS_ENDPOINT_URL_S3` | Branch-specific Neon S3-compatible HTTPS endpoint |
| `AWS_REGION` | Must match the region encoded in the Neon endpoint hostname |
| `JERRY_STORAGE_BUCKET` | Private bucket name |

Do not put any of these credentials in Git, GitHub workflow variables, Android resources, APK assets, or chat. The Render blueprint intentionally does not provision Neon resources and does not contain credentials. Storage may remain unconfigured; when enabled, all three storage credentials plus a valid region and bucket must be supplied together.

## Runtime safeguards already present

- PostgreSQL connections use TLS with certificate verification enabled.
- Production migrations require `MIGRATION_DATABASE_URL`; the database migration runner uses a PostgreSQL advisory transaction lock and records applied migration names.
- Neon storage signing rejects non-HTTPS endpoints, endpoint/region mismatch, unsafe object keys, invalid bucket names, and URL expiries above 15 minutes.
- File routes require Firebase authentication, constrain object keys to the authenticated owner's namespace, and persist owner-scoped metadata.
- Upload and deletion operations are fenced by Jerry's shared execution-stop controls; upload failure attempts compensating object deletion.
- Storage signing credentials remain server-side. Signed download URLs are short-lived.

## Verification and upgrade sequence

1. Run the offline backend configuration preflight. It checks that Neon storage credentials are either all absent or complete, that the endpoint is a valid Neon HTTPS endpoint, and that its region matches `AWS_REGION`.
2. For Neon PostgreSQL, the preflight rejects a pooled hostname for `MIGRATION_DATABASE_URL` while allowing the runtime URL to use a pooler.
3. Run unit tests and the existing disposable PostgreSQL integration suite. CI uses synthetic credentials and a disposable database; it must not contact a real Neon account.
4. When the owner later authorizes actual provisioning, configure the Render secrets and Neon database/storage separately, apply migrations once, and verify `/readyz`, owner authentication, tenant isolation, storage upload/download/delete, and financial journal integrity before connecting Android.
5. Keep Render auto-deploy disabled until a separate deployment authorization. Keep `JERRY_PAID_SERVICES_ENABLED=0`; hosting/database plan upgrades and hosted AI-provider spending are separate decisions.

## Explicit limitations

The current source implements Neon private object storage and generic PostgreSQL connections, but does not automatically create a Neon project, database, branch, bucket, or Render service. It does not automatically upgrade a free plan when revenue arrives. The realized-revenue policy and hosted-provider spending gate are evidence/authorization controls, not a cloud billing automation workflow. Any future revenue-triggered plan change must be a separate owner-approved workflow with verified settled revenue, a price/limit check, an auditable approval, and a no-charge fallback.

No live credentials, cloud resources, plans, production records, or deployments are changed by the configuration preflight or its tests.
