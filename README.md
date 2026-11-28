# Pixel Perfect Replica

A frontend project focused on reproducing a visual interface and documenting implementation and setup.

## Overview

This repository contains a web application implementation. Screenshots and a concise explanation of the target experience should be added here to help visitors understand the project's purpose.

## Technology

The project README and dependency manifest indicate a stack that includes:

- TanStack Start
- TypeScript
- React
- Tailwind CSS

Verify the current package manifest for exact versions and any additional dependencies.

## Administrative authentication configuration

The project documentation includes a Google authentication setup for an administrative entry point. Configuration steps:

1. In Supabase, enable Google under Authentication → Providers.
2. Configure OAuth credentials in Google Cloud Console.
3. Add the Supabase callback URL shown by Supabase to the OAuth provider.
4. Configure allowed redirect URLs in Supabase Authentication.
5. Test access with accounts that have and do not have the administrative role.

Administrative privileges must be validated server-side/database-side. Authentication alone must not grant admin access.

## Security notes

- Never place a Supabase `service_role` key in frontend code.
- Keep secrets in environment variables or server-side secret storage.
- Restrict administrative operations using database policies and backend authorization.
- Review configuration and policies before deploying.

## Validation checklist

- [ ] Verify environment variables
- [ ] Test sign-in and sign-out
- [ ] Confirm non-admin accounts cannot access administrative features
- [ ] Test relevant business workflows
- [ ] Run `npm run build`
- [ ] Run `npm run lint`, if available

## Development

Prerequisites: Node.js and npm.

```bash
git clone https://github.com/fernandolussath-cmyk/pixel-perfect-replica.git
cd pixel-perfect-replica
npm install
npm run dev
```

---

Document the current implementation and its limitations before production use.
