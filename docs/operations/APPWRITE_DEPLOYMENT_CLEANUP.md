# Appwrite deployment cleanup

The repository workflow `.github/workflows/appwrite-deployment-cleanup.yml` runs every Monday at 08:00 UTC. It only manages deployments for the Wathaeqi Appwrite Site; it does not access document files, Storage buckets, TablesDB, users, or databases.

## Required GitHub Actions secret

Add a repository Actions secret named `APPWRITE_API_KEY`:

1. In Appwrite Console, open project `wathaeqi` in the Frankfurt (`fra`) region.
2. Create a dedicated API key for this automation.
3. Grant only `sites.read` and `sites.write` scopes. The latter is required because the workflow deletes old Site deployments.
4. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**.
5. Set the name to `APPWRITE_API_KEY` and paste the key value. Never commit the key or print it in workflow logs.

The project ID, region endpoint, and Site ID are already configured in the workflow. The key is the only required secret.

## Retention and safety

- Keep the current active production deployment.
- Keep the four newest inactive deployments whose status is `ready`.
- Consider only older inactive `ready` deployments for deletion. Failed, queued, processing, and building deployments are left untouched.
- Before each deletion, re-read the Site and deployment and verify that the production deployment has not changed and the candidate remains inactive and ready.
- Verify the active production deployment and retained backups after cleanup. Any uncertain state stops the job.
- The workflow has read-only repository permissions and serializes cleanup runs.

## Running it manually

Open **Actions → Weekly Appwrite deployment cleanup → Run workflow**. The default is a dry run. Set `dry_run=false` only when you intend to perform cleanup. Scheduled runs perform the guarded cleanup automatically.

The cleanup script's retention-policy tests run on pushes to `main` that modify the workflow or cleanup scripts.
