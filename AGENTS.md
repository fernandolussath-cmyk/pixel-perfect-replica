<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Bazar Seguro lifecycle and eligibility are enforced transactionally by database functions; public verification uses only the narrow token RPC to avoid personal-data leaks.
- Safety-card tokens use a private cryptographic database key and per-card HMAC, with only token hashes stored on cards; owner-only RPC retrieves the reproducible opaque QR token without plaintext persistence.
- Safety-card printing is isolated to its CR80 print stylesheet so existing pages and global styles remain unchanged.
- Shared site branding and homepage sharing metadata import the same immutable asset pointer instead of loading a database logo, so the requested logo is consistent from first render.
- Use the shared WhatsApp brand glyph for the floating contact button and footer; mobile contact positioning and footer clearance must reserve space for the fixed bottom navigation to keep account access and attribution unobstructed.
- Product-photo signing is permitted for owner folders, admins, or images linked to approved/sold products; keep the bucket private so unpublished uploads cannot be accessed by other callers.
- Product-photo transport uses bearer-verified uploads with an RLS-scoped Storage fallback only for transport/service failures; share one owner object path across channels to avoid duplicate files after interrupted responses.
- Direct and cart checkout reuse one product-option line validator so the selected option cannot be stripped in one purchase path.
- Buyer WhatsApp confirmations use the linked connector server-side, an opt-in outbox, and a signature-verified transactional webhook inbox; recovery runs on subsequent checkouts/callbacks, and ambiguous sends are not blindly retried to avoid duplicates.
- Seller recovery verifies Auth recovery OTP and owner-scoped registered phones server-side; keep its session in a short-lived encrypted HttpOnly cookie, never expose a recovery bearer before phone verification or use editable user metadata as authorization.
- Buyer checkout contact schemas reuse Angola normalization; service-only transactional wrappers save the optional alternate with reservations and a sale trigger carries it forward, while WhatsApp keeps using only the primary number to prevent duplicate sends.
- Home-screen installation uses a manifest and proportion-preserving icons derived from the immutable official logo; do not add offline caching or change the existing messaging worker for installability.
- Serve Android Digital Asset Links as static public/.well-known/assetlinks.json matching the distributed package and certificate; verified website ownership enables the TWA without browser controls, and Play App Signing requires adding its final certificate when distributing through Play.
- Catalog recommendations use a browser-safe pure ranker and a hydration-only local preference hook; bound and expire category/location signals, keep reset and recent ordering available, and load approved candidates without a recency cutoff so older listings remain eligible without storing personal data server-side.
- Keep the native iPhone and Android app in Expo; shared data and account operations use versioned routes under `src/routes/api/public/` so installed app releases remain compatible.
