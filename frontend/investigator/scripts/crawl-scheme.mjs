/** Makes every page of this browser open in one colour scheme, where nothing else has chosen one. */
export async function openIn(browser, base, scheme, timeout) {
  const plain = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await plain(options);
    await context.addInitScript((c) => localStorage.getItem('ffr.color') ?? localStorage.setItem('ffr.color', c), scheme);
    return context;
  };
  // A scheme that the app does not have would crawl its default and pass.
  const probe = await (await browser.newContext()).newPage();
  await probe.goto(base);
  await probe.waitForSelector(`html[data-color="${scheme}"]`, { state: 'attached', timeout });
  await probe.context().close();
}
