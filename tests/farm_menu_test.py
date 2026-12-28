"""Open the responsive disclosure before interacting with existing game actions."""
def click_farm_menu(page, action):
    target=page.locator(f'#farm-actions [data-action="{action}"]')
    if not target.is_visible() and page.locator('#farm-menu-toggle').is_visible():
        page.locator('#farm-menu-toggle').click()
    target.click()

async def aclick_farm_menu(page, action):
    target=page.locator(f'#farm-actions [data-action="{action}"]')
    if not await target.is_visible() and await page.locator('#farm-menu-toggle').is_visible():
        await page.locator('#farm-menu-toggle').click()
    await target.click()
