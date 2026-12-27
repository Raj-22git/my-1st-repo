# Roam

A small, mobile-first trip expense ledger for friends. Roam supports equal and custom splits, calculates balances, and suggests a short list of repayments.

## Run it locally

This first version is a static app with no build step or dependencies:

1. Open `index.html` in a modern browser to preview the screens.
2. Choose “Preview the app with sample trip data” to use the ledger before connecting authentication.
3. To use sign-up, sign-in, and password reset, configure Supabase as described below.

The starter trip is sample data. It is there to make the first screen easier to understand and can be removed expense by expense.

## Current scope

- One trip ledger per browser.
- Add friends and record equal or custom per-person splits.
- See total spending, your balance, and suggested payments.
- Mark a suggested payment as settled.
- Rename the trip and profile, and remove friends who have no saved expense or settlement history.

This version does not sync data between different people or devices. Publishing the static app will make the interface available online; shared group data needs a backend and access rules, which can be added in a later step.

## Turn on real accounts

The authentication screens use Supabase Auth. The UI is ready, but account creation and password reset stay inactive until you connect a Supabase project.

1. Create a free project at [supabase.com/dashboard](https://supabase.com/dashboard). Keep the database password somewhere safe; this app does not need it.
2. In the project dashboard, open the **Connect** dialog or **Project Settings → API Keys**. Copy the **Project URL** and **publishable** key. A legacy **anon/public** key also works. Never copy a secret or `service_role` key into this app.
3. Paste those two public values into `auth-config.js` as `url` and `anonKey`.
4. In **Authentication → URL Configuration**, set the site URL to the app’s public URL and add that same URL to the allowed redirect URLs. Password reset links return to this page, so the deployed URL must be allowed.
5. Email/password sign-in is enabled by default in hosted Supabase projects. You can keep email confirmation on; new users then confirm through the email before signing in.
6. The built-in email sender is restricted to project team addresses. To send signup-confirmation and password-reset emails to other people, configure custom SMTP in Supabase Auth settings.

After configuration, sign-up creates accounts, sign-in opens the app, and “Forgot password?” sends a reset link. The recovery link lets the user set a new password. “Keep me signed in” controls whether the session lasts after the browser closes.
