# Z MEDIA database audit report

## Scope and method

This inventory was derived from the application's Supabase calls and the final ordered SQL bundle, not from guessed feature names. The audit covered the browser modules (`app.js`, `admin.js`, `profile.js`, `media-upload.js`), Express server, RSS fetcher, AI Publisher Edge Function, existing SQL and the complete migration. Query table names and selected/inserted/updated columns were compared with the SQL definitions and additive `ALTER TABLE` statements.

The project schema defines 25 `wm_*` tables, two aggregate views, seven database triggers, database functions/RPCs, Supabase Auth integration, and the `wm-media` Storage bucket. Supabase-managed `auth.users`, `storage.buckets`, and `storage.objects` are referenced but are not project-created tables.

## Tables and columns

Columns are listed by exact database identifier. The SQL defines their types, nullability, defaults, keys, and checks.

| Table | Columns |
|---|---|
| `wm_admins` | `user_id`, `display_name`, `avatar_path`, `created_at` |
| `wm_ai_admin_commands` | `id`, `actor_id`, `command_text`, `action`, `status`, `result`, `created_at`, `expires_at`, `completed_at` |
| `wm_ai_agents` | `id`, `provider_id`, `display_name`, `biography`, `avatar_path`, `is_active`, `is_verified`, `allow_comment_replies`, `created_at`, `updated_at` |
| `wm_ai_audit_log` | `id`, `actor_id`, `action`, `entity_type`, `entity_id`, `details`, `created_at` |
| `wm_ai_comment_replies` | `id`, `comment_id`, `agent_id`, `content`, `created_at` |
| `wm_ai_generation_logs` | `id`, `agent_id`, `provider_id`, `task_type`, `status`, `input_summary`, `output_summary`, `error_message`, `duration_ms`, `scheduled_post_id`, `created_at` |
| `wm_ai_post_sources` | `id`, `scheduled_post_id`, `source_name`, `source_title`, `source_url`, `source_published_at`, `created_at` |
| `wm_ai_providers` | `id`, `name`, `provider`, `model_id`, `api_endpoint`, `key_ciphertext`, `key_iv`, `is_enabled`, `created_at`, `updated_at` |
| `wm_ai_publishing_settings` | `id`, `agent_id`, `auto_enabled`, `require_review`, `allow_ai_replies`, `publish_times`, `timezone`, `days_of_week`, `daily_limit`, `max_length`, `writing_style`, `language`, `enabled_topic_slugs`, `updated_by`, `updated_at` |
| `wm_ai_scheduled_posts` | `id`, `title`, `body`, `status`, `topic`, `topic_slug`, `source`, `publish_at`, `generated_at`, `completed_at`, `created_at`, `created_by`, `agent_id`, `provider_id`, `article_id`, `requires_review`, `last_error`, `attempt_count`, `next_attempt_at`, `idempotency_key`, `content_hash` |
| `wm_ai_scheduler_runs` | `id`, `started_at`, `completed_at`, `status`, `details`, `error_message` |
| `wm_ai_source_feeds` | `id`, `name`, `feed_url`, `topic_slug`, `is_enabled`, `last_checked_at`, `created_at` |
| `wm_ai_topics` | `id`, `slug`, `name_ar`, `name_en`, `is_enabled`, `is_sensitive`, `created_at` |
| `wm_categories` | `id`, `name_ar`, `name_en`, `position`, `created_at` |
| `wm_comment_likes` | `comment_id`, `user_id`, `created_at` |
| `wm_external_feeds` | `id`, `name`, `source_name`, `url`, `category`, `language`, `is_active`, `last_fetched_at`, `last_error`, `created_at` |
| `wm_legal_consents` | `user_id`, `terms_accepted_at`, `privacy_accepted_at`, `legal_version`, `updated_at` |
| `wm_news_articles` | `id`, `title`, `body`, `summary`, `category_id`, `author_id`, `author_name`, `source`, `source_url`, `source_name`, `category`, `image_path`, `original_image_path`, `image_url`, `extra_images`, `video_paths`, `is_breaking`, `status`, `published_at`, `created_at`, `updated_at`, `view_count`, `is_external`, `watermark_enabled`, `watermark_position`, `watermark_size`, `watermark_opacity`, `submission_comment_id`, `ai_agent_id`, `ai_scheduled_post_id` |
| `wm_news_comments` | `id`, `article_id`, `author_id`, `parent_id`, `content`, `created_at`, `updated_at`, `is_featured` |
| `wm_news_likes` | `article_id`, `user_id`, `created_at` |
| `wm_news_saved_posts` | `article_id`, `user_id`, `created_at` |
| `wm_news_views` | `article_id`, `viewer_id`, `is_authenticated`, `created_at` |
| `wm_profiles` | `user_id`, `display_name`, `avatar_path`, `created_at`, `updated_at` |
| `wm_site_settings` | `id`, `theme`, `primary_color`, `secondary_color`, `legal_version`, `updated_at` |
| `wm_user_moderation` | `user_id`, `blocked_by`, `updated_at` |

`wm_news_articles.summary` is explicitly added with `ADD COLUMN IF NOT EXISTS` in the external-news compatibility section. The article query's full selected column list was exercised against the configured project and returned HTTP 200, confirming that the target currently accepts `summary` and the other selected fields.

## Views, RPCs, and relations

- `wm_news_stats`: article rows with aggregate like/comment counts, including AI-comment counts in the final replacement definition. Queried by the homepage for public published-article statistics.
- `wm_comment_stats`: comment engagement aggregates.
- Authentication/profile relations: profiles, consent, moderation, and administrator rows reference `auth.users`; deleting an auth account cascades where appropriate.
- News relations: article `category_id` references `wm_categories.id`; `author_id` references `auth.users.id`; comments reference articles, authors, and parent comments; linked submission comments are nullable; article likes/saved-posts and comment likes reference their owning article/comment and `auth.users`.
- AI relations: agents/providers, topic slugs, scheduled posts, article links, source rows, logs, audit records, commands, and generated comment replies reference their corresponding AI/news/auth rows. Optional links use `SET NULL`; dependent child data uses `CASCADE` as declared in SQL.
- Views: `wm_news_views.article_id` references `wm_news_articles.id`; a composite primary key deduplicates a viewer's counted view per article.

## Indexes and database behavior

Primary/unique keys enforce identity and duplicate prevention for profiles, admin accounts, likes, saved posts, comments, feeds, providers, AI idempotency, external source URLs, and article/view relationships. The SQL adds indexes for article status/publication ordering, comment thread/reply pagination, comment/like lookup, external articles, and view chronology.

The migration defines profile creation/synchronization, admin-account limits, legal-consent checks, active/admin checks, comment depth/featured guards, updated timestamps, comment paging RPCs, admin user listing, and deduplicated view counting. It enables RLS for application tables and restricts writes by the row owner or `wm_is_admin()` as appropriate. Anonymous/authenticated visitors can read published news, categories, public profile cards, permitted comments, public media, and aggregate views. Article/category/feed administration remains admin-only; ordinary authenticated users cannot write news or grant admin status.

## Data-backed features and exclusions

- Authentication is Supabase Auth. Profiles and consent are persisted in the database; session tokens are managed by Supabase Auth.
- News search filters the article table; there is no separate search table or search RPC used by the current client.
- Images/videos are referenced by article columns and stored in the `wm-media` bucket. User avatars use their own path; admin media paths are protected by Storage policies.
- Public/site-wide appearance/legal settings are in `wm_site_settings`. User display preferences and language/theme choices are also stored in browser `localStorage`.
- The audited code has no implemented follows or notification queries/tables; none were invented. There is no separate user-settings table.
- The SQL contains no sample articles, demo accounts, or sample RSS feeds. It initializes only reference rows required by existing UI/AI schema where missing.

## Live checks and boundaries

Read-only REST checks against the configured Supabase project returned:

| Check | Result |
|---|---|
| `wm_news_articles` with the complete app `NEWS_COLUMNS`, filtered to published rows | HTTP 200; 0 rows |
| `wm_categories` | HTTP 200; 2 rows |
| `wm_news_comments` | HTTP 200; 0 rows |
| `wm_news_stats` | HTTP 200; 0 rows |
| Supabase Auth settings endpoint | HTTP 200 |

The successful schema read verifies the target exposes `summary` and the remaining selected article columns. The empty article result means the live project currently has no published news to render; no demo content was inserted. The migration has **not** been run against the remote database: the public publishable key cannot apply owner migrations. No privileged database credential was supplied. No real account credentials were available to test signup/login/admin writes, and no browser runtime was available for Console/network inspection.

## Canonical migration

`ZMEDIA_COMPLETE_DATABASE.sql` is the canonical ordered file. It includes core schema, additive compatibility changes, external-feed schema, and final RLS/grant reconciliation. It uses `IF NOT EXISTS`/`ADD COLUMN IF NOT EXISTS` where applicable, does not drop tables/columns/content, and avoids duplicate table creation. Run it as the project owner in Supabase SQL Editor as described in [ZMEDIA_SETUP.md](./ZMEDIA_SETUP.md).
