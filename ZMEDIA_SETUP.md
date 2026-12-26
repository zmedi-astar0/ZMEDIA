# Z MEDIA Supabase setup

## Project connection

The browser publishable connection is centralized in `js/supabase-config.js`:

- Project URL: `https://pvlhpvxalycthuqdhdxc.supabase.co`
- Key type: Supabase publishable key

The publishable key is designed for browser use. It does not grant administrator access by itself; PostgreSQL grants and RLS are the security boundary. Never substitute a service-role/secret key in the browser module or commit one to GitHub.

The frontend scripts are ES modules and import this shared file. This relative import works both at the local site root and under the repository path used by GitHub Pages. Do not duplicate the public URL/key in individual frontend files.

## Apply the database SQL

1. Open the matching Supabase project and go to **SQL Editor**.
2. Review and run the complete [`ZMEDIA_COMPLETE_DATABASE.sql`](./ZMEDIA_COMPLETE_DATABASE.sql) as the project owner.
3. Run only this complete bundle; do not separately apply component SQL files afterwards. The bundle orders the base schema, compatibility repairs, external-news schema, and final grants/policies.
4. Review the SQL Editor result for errors before deploying. It is designed to be additive/re-runnable: it does not drop tables, columns, or existing content. It does not create example users, sample articles, or sample RSS feeds.

The article selection includes `summary`; the bundle adds it if absent. Public clients can select published article rows and categories. Only authenticated users recognized by `wm_is_admin()` may insert/update/delete news, categories, or feed configuration. Do not disable RLS or grant public writes to work around permission errors.

## Auth configuration

In Supabase **Authentication → URL Configuration**:

- Set Site URL to `https://youremoaz-sys.github.io/WARM_MEDIA/`.
- Add `https://youremoaz-sys.github.io/WARM_MEDIA/` and `http://localhost:3000/` to allowed redirect URLs.
- Configure email confirmation and SMTP/delivery as desired. The UI uses email/password; it does not require phone authentication.

Registration, password reset, and email verification require correctly configured Auth email delivery and the allowed redirect URLs.

## Administrator bootstrap

1. Register the real administrator accounts through the site and complete email confirmation.
2. As the project owner, look up their UUIDs:

   ```sql
   select id, email
   from auth.users
   where email in ('admin1@example.com', 'admin2@example.com');
   ```

3. Insert only the actual intended UUIDs and names into `public.wm_admins`:

   ```sql
   insert into public.wm_admins (user_id, display_name, avatar_path)
   values ('REAL-USER-UUID', 'Administrator name', null);
   ```

   Replace the example email and UUID before running. Never send account passwords to SQL or place them in project files. The migration enforces its administrator limit and authorizes grants/revocations through database policy/function checks.
4. Sign in at `/admin.html`; the page checks the authenticated session and database role before enabling administration.

## GitHub Pages and local usage

- For local development, install Node.js 20+, run `npm install`, then `npm start`, and open `http://localhost:3000`.
- The public site can be hosted on GitHub Pages; its static pages call Supabase directly through the publishable key and RLS. The module import paths are relative and preserve the repository subpath.
- Apply the database SQL and Auth URL configuration before expecting news/account functionality. The current live endpoint returned no published articles, so the home page can correctly show an empty state until actual articles are added by an administrator.
- Run `npm run check` and `npm test` for local static/test validation.

GitHub Pages does not run Node.js server routes. The optional Express server is required for server-rendered share metadata, user moderation endpoints, and scheduled RSS aggregation. It is not required for public Supabase article reads, category filters, or browser Auth.

## Optional Node server and secrets

Copy `.env.example` to a private `.env` only when running the Express server. The public connection is imported from `js/supabase-config.js`; do not add a duplicate `SUPABASE_URL` or publishable key in environment files.

Set `SUPABASE_SERVICE_ROLE_KEY` only in the private environment of a trusted Node host when server-side moderation or RSS fetching is enabled. It is not needed for GitHub Pages and must never be exposed to browser code, HTML, static assets, or GitHub. The AI Publisher Edge Function uses Supabase Dashboard function secrets for its server-side credentials and encryption key.

For Render, set `PUBLIC_SITE_URL`, `CORS_ORIGINS`, and the service-role key only if the optional server features need it. Keep a single active server instance when its RSS scheduler is enabled. The checked-in `render.yaml` contains no secret value.

## Safe verification checklist

1. Confirm the browser can read `wm_news_articles` including `summary` and that the response is filtered to `status = published`.
2. Confirm categories and public comment/statistics reads work without a signed-in session.
3. Confirm an ordinary account cannot write or delete news, change categories, or manage feeds; verify these only with test accounts/data you control.
4. Confirm a configured admin can manage news and that a non-admin receives an RLS denial.
5. Test signup/login/reset only with an account you control and configured email delivery.
6. Inspect browser Console/Network and the Supabase logs. Do not use a service-role key from the browser as a debugging workaround.

The current repository-session verification was read-only against the public project endpoints. The migration was not applied remotely, and signup/admin mutation/real-browser Console checks remain pending owner access and a browser environment.
