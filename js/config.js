// =====================================================================
// Class Binder settings — fill these in (see README, step 3).
// Both values are safe to put on GitHub: the anon key is meant to be public,
// and the database's security rules decide who can see or change anything.
// =====================================================================

export const SUPABASE_URL = 'https://rnfyzbqubvdvruzqsphm.supabase.co/rest/v1/';
export const SUPABASE_ANON_KEY = 'sb_publishable_407VP-Vrw88ke1CL7GH1mQ_QsHDCSDc';

// Shown in the header and on the sign-in page
export const SITE_NAME = 'Class Binder';
export const TAGLINE = 'Notes, past papers and video guides for every class — shared by the class.';

// Show the "Sign in with Google" button (turn on Google in Supabase first, README step 4)
export const GOOGLE_LOGIN = true;
// Also allow sign-in with an emailed link (works without any Google setup)
export const EMAIL_LOGIN = true;
