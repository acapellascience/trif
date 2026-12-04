// Where people get the TRIF app for their phone: TestFlight's public link for the TRIF browser app's beta
// (iPhone only for now). null until that link exists: while it is, nothing shows a link or a code for it.
//
// >>> At the release: put the public link here (https://testflight.apple.com/join/…). That is the only edit:
// >>> Settings' Connect a phone (phonelink.js) and timsrobot.com (site/src/pages.js, its home page and /phone)
// >>> read it from here. tests/phone-app-link.test.js checks its shape, and that no doc names another link.
//
// Its own module, with no imports, so the site's Worker can import it without the extension's code.
export const PHONE_APP_URL = 'https://testflight.apple.com/join/Gk1ZDe3s';

/** `url` if it is a link TRIF may show for the app (https, no spaces or quotes), else null. */
export function phoneAppLink(url = PHONE_APP_URL) {
  if (typeof url !== 'string' || url.length > 200) return null;
  return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/[^\s"'<>`\\]*$/i.test(url) ? url : null;
}
