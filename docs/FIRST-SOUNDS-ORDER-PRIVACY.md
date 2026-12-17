# First Sounds order privacy notice — release review
Draft only. Before publishing, verify processor retention and deletion settings and the UK transfer safeguards that apply to the actual production accounts. Seller identity and trading address are rendered on the checkout by server configuration; do not put the address in this repository.

## Who handles your information
Sapiver Press is responsible for order information it uses to supply and support your order. The legal seller name, business address and contact details are shown before payment. Contact support@sapiverpress.co.uk for questions about your order or privacy.

## What we use and why
We use the email address you enter at checkout, order details, payment status and the record of your acceptance of immediate digital delivery to process and fulfil your order (contract). We use payment and order records to meet applicable accounting and tax requirements (legal obligation). A short-lived checkout cookie keeps your order linked to your browser. We use minimal delivery and security records to prevent duplicate emails, handle payment disputes and investigate delivery failures (legitimate interests). We do not receive your full card number. Buying a pack does not subscribe you to marketing, and order emails do not track opens or clicks.

## Who receives it
Stripe takes the payment and deals with payment security. Netlify hosts the site, stores the pack and runs the checkout. MailerSend sends the order confirmation and private download link. An order email contains the link, your order reference and purchase terms, not your card details. The [Stripe privacy policy](https://stripe.com/gb/privacy), [Netlify processing agreement](https://www.netlify.com/pdf/netlify-dpa.pdf) and [MailerSend processing agreement](https://www.mailersend.com/legal/data-processing-addendum) describe their roles and safeguards. These services may process data outside the UK. Contact us for details of the applicable safeguards and how to obtain a copy.

## How long we use it
Your emailed link expires seven days after issue. We keep the information needed to deliver and support the order while it is needed for that purpose, and retain accounting and tax evidence for the period the law requires. We keep dispute records for as long as reasonably necessary to resolve an open issue and defend a claim. Link expiry is not deletion of your order.

## Your choices and rights
You can ask for a copy or correction of your information. Where the law applies, you can ask for deletion, restriction or portability, or object to processing based on legitimate interests. Contact support@sapiverpress.co.uk. You can also [complain to the ICO](https://ico.org.uk/make-a-complaint/).

## Before switching on checkout
- Review this text against current processor accounts and the [ICO right-to-be-informed checklist](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/).
- Link the reviewed notice visibly on the product and checkout review pages, before the consent checkbox.
- Smoke-test the static product page on an Android-width and desktop screen. Verify that its button stays hidden when the service is closed.
- Confirm the current site deploy preserves both First Sounds functions. Do not put real cards through a live-mode test.
- Set a named owner for receipt alerts and use the Netlify operations log to reconcile paid orders. Check MailerSend acceptance before retrying an ambiguous send.
