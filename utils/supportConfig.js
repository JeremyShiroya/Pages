// Where "Support the Project" sends people. Fill these in, then the matching
// option appears on Settings → Support the Project; an empty value hides it.
//
// paystackUrl: the public link of a Paystack Payment Page (Dashboard →
//   Payment Pages → New, "Donation" type, amount left open). It takes cards
//   and M-Pesa and pays out to the settlement account set up in Paystack.
//   Payments only go through once the Paystack business is activated (Live).
// mpesaNumber: the M-Pesa number people can send to directly, as written for
//   people to read, e.g. '0712 345 678'.
// mpesaName: the registered name M-Pesa shows the sender before they confirm.
// statusUrl: the switch that shows the whole Support entry once Paystack has
//   approved the business (see composables/useSupportAvailability.js).
export const SUPPORT_CONFIG = Object.freeze({
  paystackUrl: 'https://paystack.shop/pay/support-pages',
  mpesaNumber: '0113 562 018',
  mpesaName: 'Jeremy Shiroya',
  statusUrl: 'https://raw.githubusercontent.com/JeremyShiroya/Pages/master/support.json',
})

export const supportOptionsAvailable = (config = SUPPORT_CONFIG) =>
  Boolean(config.paystackUrl || config.mpesaNumber)
