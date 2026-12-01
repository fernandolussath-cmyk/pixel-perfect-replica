"""Live regression checks; run after `lovable auth-session --json --create-test-user`.

Uses a temporary signed-in account and removes its own probe upload afterwards.
Never changes existing products, photos, bank settings, or user roles.
"""
import asyncio
from playwright.async_api import async_playwright
from lovable_playwright_defaults import signed_in_context

APP = "http://localhost:8080"
SUSPENDED_PHOTO = "460ac7c3-a1b5-4ca0-802b-e028077c9fff/2d6b4d6d-acb5-4dcb-a7f3-717cc822435c.jpg"
UNLINKED_PHOTO = "ce89a6cf-dbf0-4bde-a789-14f39a5348b1/d51cb366-2dd6-459e-9f56-df1c6732ea0d.jpg"


async def check_access(page, signed_in):
    result = await page.evaluate("""async ({suspended, unlinked, signedIn}) => {
      const {supabase} = await import('/src/integrations/supabase/client.ts');
      const {data: session} = await supabase.auth.getSession();
      if (Boolean(session.session) !== signedIn) throw new Error('Unexpected session state');
      if (signedIn) {
        const {data: roles, error} = await supabase.from('user_roles').select('role');
        if (error || roles.some(r => r.role === 'admin')) throw new Error('Requires a non-admin test account');
      }
      const {data: products, error} = await supabase.from('products')
        .select('product_images(url)').eq('status', 'aprovado').limit(40);
      if (error) throw new Error('Cannot load public catalog');
      const approved = products.flatMap(p => p.product_images).map(i => i.url)
        .find(url => !/^https?:|^data:/.test(url));
      if (!approved) throw new Error('No approved photo fixture');
      const sign = async path => {
        const result = await supabase.storage.from('product-images').createSignedUrl(path, 60);
        return Boolean(!result.error && result.data?.signedUrl);
      };
      const bank = await supabase.from('bank_settings').select('id');
      return {
        bankHidden: bank.error ? bank.error.code === '42501' : bank.data.length === 0,
        approvedVisible: await sign(approved),
        suspendedHidden: !await sign(suspended),
        unlinkedHidden: !await sign(unlinked)
      };
    }""", {"suspended": SUSPENDED_PHOTO, "unlinked": UNLINKED_PHOTO, "signedIn": signed_in})
    assert result["bankHidden"], "Non-admin must not read bank settings"
    assert result["approvedVisible"], "Approved marketplace photo must remain visible"
    assert result["suspendedHidden"], "Other users must not sign suspended photos"
    assert result["unlinkedHidden"], "Other users must not sign unlinked uploads"
    print(("Signed-in non-admin" if signed_in else "Visitor") + ": four access checks passed")


async def check_owner_upload(page):
    result = await page.evaluate("""async () => {
      const {supabase} = await import('/src/integrations/supabase/client.ts');
      const {data} = await supabase.auth.getSession();
      if (!data.session) throw new Error('Owner test needs a session');
      const path = `${data.session.user.id}/${crypto.randomUUID()}.png`;
      const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1cAAAAASUVORK5CYII='), c => c.charCodeAt(0));
      const bucket = supabase.storage.from('product-images');
      const uploaded = await bucket.upload(path, bytes, {contentType: 'image/png'});
      if (uploaded.error) throw new Error('Owner upload failed');
      try {
        const signed = await bucket.createSignedUrl(path, 60);
        return Boolean(!signed.error && signed.data?.signedUrl);
      } finally {
        const removed = await bucket.remove([path]);
        if (removed.error) throw new Error('Temporary upload cleanup failed');
      }
    }""")
    assert result, "Owner must be able to sign their own unlinked upload"
    print("Owner: upload, private preview and cleanup passed")


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        visitor = await browser.new_context()
        page = await visitor.new_page()
        await page.goto(APP, wait_until="networkidle")
        await check_access(page, False)
        signed = await signed_in_context(browser)
        signed_page = await signed.new_page()
        await signed_page.goto(APP, wait_until="networkidle")
        await signed_page.locator('a[href="/painel"]').first.wait_for(state="attached")
        await check_access(signed_page, True)
        await check_owner_upload(signed_page)
        await browser.close()


if __name__ == "__main__":
    asyncio.run(main())