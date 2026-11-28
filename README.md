# Class Binder

A free website where classmates share notes, past papers, photos, video guides and files, organised by class.

- **Class cards**, each with sections (Lecture notes, Past papers, Assignments, Video guides) and tags
- **Notes** with headings, bullets, bold text, code blocks and links
- **Uploads:** images (shrunk automatically), videos, PDFs and other files. YouTube links play inside the note.
- **Drafts:** save a note to finish later. Only you can see it. Notes also autosave on your device while you type.
- **Sign in with Google** or with an emailed link
- **Admin panel:** edit classes and sections, approve or remove members, make other admins, pin or delete notes, see how much storage is used
- Built for phones first, with a bottom tab bar on mobile and a top bar on desktop

The website is plain HTML, CSS and JavaScript with no build step. Logins, the database and file storage run on **Supabase**'s free plan. The site itself runs on **GitHub Pages** for free.

---

## Setup (about 20 minutes)

### 1. Create a Supabase project
1. Sign up at [supabase.com](https://supabase.com). No card is needed.
2. Click **New project**. Name it `class-binder`, set a database password (save it somewhere), pick the region closest to you, and click **Create**.
3. Wait a minute or two for it to finish setting up.

### 2. Set up the database
1. In Supabase, open **SQL Editor** and click **New query**.
2. Open `supabase/schema.sql` from this folder, copy all of it, paste it in, and click **Run**.
3. You should see "Success". This creates the tables and security rules, the private file storage, and the 8 starter classes.

### 3. Connect the website to Supabase
1. In Supabase, go to **Project Settings → API** (on some versions it's **Project Settings → Data API**, and the keys are under **API Keys**).
2. Copy the **Project URL** and the **anon / public** key.
3. Open `js/config.js` and paste them in:
   ```js
   export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
   export const SUPABASE_ANON_KEY = 'eyJhbGciOi...';
   ```
   These are safe to put on GitHub. The anon key is meant to be public, and the security rules from step 2 decide what anyone can see or do.
   **Never** paste the `service_role` key anywhere in this project.

### 4. Put it on GitHub Pages
1. Create a new repository on GitHub, for example `class-binder`.
2. Upload every file and folder from this project, including the `.github` folder and the `.nojekyll` file. The simplest way is **Add file → Upload files** and dragging everything in.
3. Go to **Settings → Pages**. Under **Source**, choose **Deploy from a branch**, then pick **main** and **/ (root)**, and click **Save**.
4. After a minute your site is live at `https://YOUR-USERNAME.github.io/class-binder/`.

### 5. Tell Supabase your site's address
In Supabase, go to **Authentication → URL Configuration**:
- **Site URL:** `https://YOUR-USERNAME.github.io/class-binder/`
- **Redirect URLs:** add `https://YOUR-USERNAME.github.io/class-binder/**`

If you skip this, sign-in links will send people to the wrong place.

### 6. Turn on Google sign-in (optional but nicer)
Email-link sign-in works right away. To add **Continue with Google**:
1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a project.
2. Open **APIs & Services → OAuth consent screen**. Choose **External**, fill in the app name and your email, and save. Then **publish** the app so anyone can sign in, not just test users.
3. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorised JavaScript origins: `https://YOUR-USERNAME.github.io`
   - Authorised redirect URIs: `https://YOUR-PROJECT-ID.supabase.co/auth/v1/callback`
     (Supabase shows this exact address on its Google provider page.)
4. Copy the **Client ID** and **Client secret**.
5. In Supabase, go to **Authentication → Sign In / Providers → Google**, switch it on, paste both values, and save.

If you don't want Google, set `GOOGLE_LOGIN = false` in `js/config.js`.

### 7. Make yourself the admin
1. Open your site and sign in once.
2. In Supabase, go to **SQL Editor** and run this, using your own email:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'YOUR-EMAIL@gmail.com');
   ```
3. Refresh the site. **Admin** now appears in the top bar on desktop and under **Me** on phones.

From there you can rename **Class 7** and **Class 8**, change colours and sections, and make trusted classmates admins too.

### 8. Keep the database awake (recommended)
Free Supabase projects **pause after 7 days with no visits**, for example over the Christmas break. Your notes aren't deleted, but the site stops working until you click **Restore** in Supabase. To stop it pausing:
1. In your GitHub repo, go to **Settings → Secrets and variables → Actions → New repository secret**.
2. Add `SUPABASE_URL` and `SUPABASE_ANON_KEY` with the same values as step 3.
3. Go to the **Actions** tab, open **Keep Supabase awake**, and click **Run workflow** once to test it.

It then runs by itself every 3 days. GitHub turns off scheduled workflows in repos with no commits for 60 days, so if the Actions tab ever says it's disabled, click **Enable workflow**.

---

## Free plan limits (Supabase, late 2026)

| What | Free limit | What that means here |
|---|---|---|
| File storage | 1 GB | Thousands of photos (they're shrunk to about 300 KB each), but only a few uploaded videos |
| Max file size | 50 MB | Upload long videos to YouTube and paste the link instead |
| Database | 500 MB | Text notes are tiny, so this is effectively unlimited |
| Bandwidth | 5 GB / month | Watching uploaded videos uses this up fastest. YouTube links use none. |
| Sign-ins | 50,000 users / month | More than enough |
| Email sign-in | A few emails per hour | Use Google sign-in for the class. Email is a backup. |

The Admin page shows how much storage you've used. **Deleting a note also deletes its files**, which frees up space.

## Keeping strangers out
Anyone with the link can sign in. If you're worried, go to **Admin → Members** and turn on **New sign-ups need my approval**. New people then wait on an approval screen until an admin lets them in. Only signed-in, approved members can see classes, notes or files.

## Using another host
The site is fully static, so the same files work on **Netlify**, **Vercel** or **Cloudflare Pages**: point them at the repo with no build command and publish the root folder. Just add the new address to Supabase in step 5 (and to Google in step 6).

## Files
```
index.html                 the page shell
css/style.css              all styling (mobile first, automatic dark mode)
js/config.js               your Supabase keys and site name  ← edit this
js/app.js                  the app: pages, editor, drafts, uploads, admin
supabase/schema.sql        database tables, security rules, storage, starter classes
.github/workflows/         the keep-awake job
favicon.svg, .nojekyll     icon, and a flag that makes GitHub Pages serve files as-is
```
