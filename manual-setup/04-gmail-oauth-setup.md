# Gmail API and OAuth Setup

Google's Cloud Console and OAuth requirements can change. Follow current official Gmail API and Google OAuth documentation.

## Manual setup sequence

1. Create or select a Google Cloud project.
2. Enable the Gmail API.
3. Configure the OAuth consent screen and app identity.
4. Add development/test users where required by the consent-screen mode.
5. Configure an OAuth client appropriate for an installed desktop application, following Google's current recommendation.
6. Request only the minimum read-only scopes needed for initial mail access.
7. Record the client configuration securely in local development secrets.
8. Never commit client secrets, refresh tokens, downloaded credentials, or `.env` files.
9. Run the OAuth flow with a test account first.
10. Verify that authorization only connects the account and does not import any email.
11. Review current Google policy, verification, test-user and quota requirements before distribution.

## Security rules

- Do not use a broad Gmail modify/send scope by default.
- Do not place refresh tokens in frontend storage or API responses.
- Do not copy a real OAuth token into logs or screenshots.
- Do not connect another person's account without their explicit authorization.
- The app must make it clear which account and scopes were granted.
- If scope expansion is ever added, explain why and request new consent.

## Official references

- Gmail API documentation: https://developers.google.com/workspace/gmail/api
- Gmail API scopes: https://developers.google.com/workspace/gmail/api/auth/scopes
- Google OAuth for installed applications: https://developers.google.com/identity/protocols/oauth2/native-app
- Gmail users.messages.list: https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list
- Gmail users.history.list: https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list
