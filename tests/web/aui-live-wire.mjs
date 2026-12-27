// Observe a tee of the browser's actual response without buffering the UI or
// depending on Chromium retaining an already consumed streaming response.
export async function watchAnswerWire(page) {
  await page.evaluate(() => {
    const send = window.fetch;
    window.fetch = async function (...args) {
      const response = await send.apply(this, args);
      if (response.ok && response.url.endsWith('/__aui/interactive'))
        window.answerWire = response.clone().text();
      return response;
    };
  });
}
