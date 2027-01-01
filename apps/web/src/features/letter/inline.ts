// The weekly letter's signup at the end of a story: a line, an email field and a button, right
// after the donation line (give.ts), in the story's own type and colors. No box, banner or popup.
// The Worker adds it only where mail is on (features/mail), so staging and previews show none.
// Sending goes through POST /api/v1/mail; confirming lands back here with ?mail=letter.
import { GIVE_MARK } from "../stories/give";
import { MAIL_PATH } from "../mail/shape";

/** The line's words, as the reader sees them. */
export const LETTER_TEXT = "Pier reads hundreds of city datasets. When one turns up something surprising, we write it up. Get those stories by email, once a week.";

const SAY = {
  sent: "Check your inbox. We sent a link to confirm; nothing comes until you tap it.",
  done: "You’re subscribed. New stories come Saturday mornings.",
  email: "That address doesn’t look right.",
  domain: "That domain doesn’t receive email. Check the part after the @.",
  disposable: "Use an address you keep.",
  limit: "Too many tries today. Try again tomorrow.",
  off: "Signup isn’t working right now. Try again later.",
};

// Sizes in em, colors from the story's own text: the line fits whichever story it is in.
const STYLE =
  `<style>` +
  `[data-letter]{margin:1.6em 0 0;padding-top:1.1em;border-top:1px solid color-mix(in srgb,currentColor 18%,transparent)}` +
  `[data-letter] p{margin:0 0 .6em}` +
  `[data-letter] form{display:flex;gap:.5em;max-width:30em;margin:0}` +
  `[data-letter] input[type=email]{flex:1;min-width:0;font:inherit;font-size:.9em;color:inherit;background:transparent;border:1px solid color-mix(in srgb,currentColor 35%,transparent);border-radius:.45em;padding:.55em .7em}` +
  `[data-letter] button{font:inherit;font-size:.9em;font-weight:600;border:1px solid currentColor;border-radius:.45em;padding:.55em 1em;background:transparent;color:inherit;cursor:pointer}` +
  `[data-letter].lit button{background:currentColor}[data-letter].lit button span{color:var(--letter-bg)}` +
  `[data-letter] button:disabled{opacity:.6}` +
  `[data-letter] .fine{font-size:.78em;opacity:.7;margin:.6em 0 0}` +
  `[data-letter] .hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}` +
  `</style>`;

const BLOCK =
  `<div data-letter><p>${LETTER_TEXT}</p>` +
  `<form method="post" action="${MAIL_PATH}" novalidate><input type="email" name="email" required autocomplete="email" inputmode="email" placeholder="Your email" aria-label="Your email">` +
  `<span class="hp" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></span>` +
  `<button type="submit"><span>Subscribe</span></button></form>` +
  `<p class="fine" aria-live="polite">One-click unsubscribe. We don’t share your address.</p></div>`;

// Fills the button with the story's text color once the page's own background is known, posts the
// signup, and says what happened in the line under the field.
const SCRIPT =
  `<script>(()=>{var b=document.querySelector("[data-letter]");if(!b)return;var f=b.querySelector("form"),fine=b.querySelector(".fine"),` +
  `say=${JSON.stringify(SAY)},t0=Date.now();` +
  `for(var e=b;e;e=e.parentElement){var c=getComputedStyle(e).backgroundColor;if(c&&!/^transparent$|, 0\\)$/.test(c)){b.style.setProperty("--letter-bg",c);b.classList.add("lit");break}}` +
  `function done(m){b.replaceChildren();var p=document.createElement("p");p.textContent=m;b.appendChild(p)}` +
  `if(new URLSearchParams(location.search).get("mail")==="letter")done(say.done);` +
  `f&&f.addEventListener("submit",function(ev){ev.preventDefault();var btn=f.querySelector("button");btn.disabled=true;` +
  `fetch(${JSON.stringify(MAIL_PATH)},{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:f.email.value,list:"letter",topic:"",lang:"en",` +
  `page:location.pathname,website:f.website.value,ms:Date.now()-t0})}).then(function(r){return r.json()}).catch(function(){return{ok:false,reason:"off"}})` +
  `.then(function(x){if(x&&x.ok)return done(say.sent);btn.disabled=false;fine.textContent=say[x&&x.reason]||say.off})})})()</script>`;

/** The story page with the signup after its donation line; unchanged when mail is off. */
export function withLetter(html: string, on: boolean): string {
  if (!on || !html.includes(GIVE_MARK)) return html;
  return html.replace(GIVE_MARK, `${GIVE_MARK}${BLOCK}${STYLE}${SCRIPT}`);
}
